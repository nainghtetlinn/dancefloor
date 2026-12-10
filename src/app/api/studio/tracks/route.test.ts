import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let db: typeof import("@/db")["db"];
let auth: typeof import("@/lib/auth/server")["auth"];
let GET: typeof import("./route")["GET"];

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ db } = await import("@/db"));
  ({ auth } = await import("@/lib/auth/server"));
  ({ GET } = await import("./route"));
});

afterEach(() => {
  mock.restoreAll();
});

function makeTrack(
  id: string,
  status: "draft" | "published",
  videoUrl: string | null = `https://cdn.example.com/${id}.mp4`,
) {
  return {
    id,
    title: `Track ${id.slice(0, 4)}`,
    artist: "Artist",
    description: "Choreography track",
    status,
    duration: 120,
    keyPosesCount: 12,
    videoUrl,
    audioUrl: `https://cdn.example.com/${id}.mp3`,
    choreographyUrl: `https://cdn.example.com/${id}.json`,
  };
}

test("GET /api/studio/tracks returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const response = await GET();
  assert.equal(response.status, 401);
});

test("GET /api/studio/tracks returns 403 when requester is not an Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "user-1", role: "user" } },
  }));

  const response = await GET();
  assert.equal(response.status, 403);
});

test("GET /api/studio/tracks returns all tracks for Admin without quota", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const studioTracks = [
    makeTrack("550e8400-e29b-41d4-a716-446655440001", "published"),
    makeTrack("550e8400-e29b-41d4-a716-446655440002", "draft"),
    makeTrack("550e8400-e29b-41d4-a716-446655440003", "published"),
    makeTrack("550e8400-e29b-41d4-a716-446655440004", "published"),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      orderBy: async () => studioTracks,
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: unknown[];
    quota?: unknown;
  };
  assert.deepEqual(body.tracks, studioTracks);
  assert.equal("quota" in body, false);
});

test("GET /api/studio/tracks returns 500 when query fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  mock.method(db, "select", () => ({
    from: () => ({
      orderBy: async () => {
        throw new Error("DB failure");
      },
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 500);
});
