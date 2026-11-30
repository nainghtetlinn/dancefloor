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

function makeTrack(id: string, status: "draft" | "published") {
  return {
    id,
    title: `Track ${id.slice(0, 4)}`,
    artist: "Creator",
    description: "Choreography track",
    status,
    duration: 120,
    keyPosesCount: 12,
    audioUrl: `https://cdn.example.com/${id}.mp3`,
    choreographyUrl: `https://cdn.example.com/${id}.json`,
  };
}

test("GET /api/studio/tracks returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const response = await GET();
  assert.equal(response.status, 401);
});

test("GET /api/studio/tracks returns owned tracks and quota for non-admin Creator", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));

  const owned = [
    makeTrack("550e8400-e29b-41d4-a716-446655440001", "draft"),
    makeTrack("550e8400-e29b-41d4-a716-446655440002", "published"),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => owned,
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: unknown[];
    quota: { count: number; limit: number | null; canCreate: boolean };
  };
  assert.deepEqual(body.tracks, owned);
  assert.deepEqual(body.quota, { count: 2, limit: 3, canCreate: true });
});

test("GET /api/studio/tracks sets canCreate=false when non-admin Creator owns 3 tracks", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const owned = [
    makeTrack("550e8400-e29b-41d4-a716-446655440001", "draft"),
    makeTrack("550e8400-e29b-41d4-a716-446655440002", "published"),
    makeTrack("550e8400-e29b-41d4-a716-446655440003", "published"),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => owned,
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: unknown[];
    quota: { count: number; limit: number | null; canCreate: boolean };
  };
  assert.deepEqual(body.quota, { count: 3, limit: 3, canCreate: false });
});

test("GET /api/studio/tracks exempts Admins from the 3-Track cap", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const owned = [
    makeTrack("550e8400-e29b-41d4-a716-446655440001", "published"),
    makeTrack("550e8400-e29b-41d4-a716-446655440002", "published"),
    makeTrack("550e8400-e29b-41d4-a716-446655440003", "draft"),
    makeTrack("550e8400-e29b-41d4-a716-446655440004", "published"),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => owned,
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: unknown[];
    quota: { count: number; limit: number | null; canCreate: boolean };
  };
  assert.deepEqual(body.quota, { count: 4, limit: null, canCreate: true });
});

test("GET /api/studio/tracks returns 500 when query fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => {
          throw new Error("DB failure");
        },
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 500);
});
