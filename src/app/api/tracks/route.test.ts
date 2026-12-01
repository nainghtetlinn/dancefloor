import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";
import { QueryBuilder } from "drizzle-orm/pg-core";

let db: typeof import("@/db")["db"];
let auth: typeof import("@/lib/auth/server")["auth"];
let GET: typeof import("./route")["GET"];
let POST: typeof import("./route")["POST"];

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ db } = await import("@/db"));
  ({ auth } = await import("@/lib/auth/server"));
  ({ GET, POST } = await import("./route"));
});

const VALID_TRACK_PAYLOAD = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  title: "Neon Pulse",
  artist: "Synth Runner",
  description: "Fast cyber beat",
  status: "published" as const,
  duration: 185,
  audioKey: "tracks/550e8400-e29b-41d4-a716-446655440000/audio.mp3",
  audioUrl: "https://cdn.example.com/neon-pulse.mp3",
  choreographyKey:
    "tracks/550e8400-e29b-41d4-a716-446655440000/choreography.json",
  choreographyUrl: "https://cdn.example.com/neon-pulse.json",
  framesCount: 300,
  keyPosesCount: 24,
};

afterEach(() => {
  mock.restoreAll();
});

test("GET /api/tracks returns published tracks with 200", async () => {
  const sampleTrack = {
    id: VALID_TRACK_PAYLOAD.id,
    title: VALID_TRACK_PAYLOAD.title,
    artist: VALID_TRACK_PAYLOAD.artist,
    description: VALID_TRACK_PAYLOAD.description,
    duration: VALID_TRACK_PAYLOAD.duration,
    keyPosesCount: VALID_TRACK_PAYLOAD.keyPosesCount,
    audioUrl: VALID_TRACK_PAYLOAD.audioUrl,
    choreographyUrl: VALID_TRACK_PAYLOAD.choreographyUrl,
  };

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => [sampleTrack],
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as { tracks: unknown[] };
  assert.deepEqual(body.tracks, [sampleTrack]);
});

test("GET /api/tracks returns 500 when query fails", async () => {
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => {
          throw new Error("DB connection failed");
        },
      }),
    }),
  }));

  const response = await GET();
  assert.equal(response.status, 500);

  const body = (await response.json()) as { error: string };
  assert.equal(body.error, "Failed to load published tracks");
});

test("POST /api/tracks returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const request = new Request("http://localhost/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(VALID_TRACK_PAYLOAD),
  });

  const response = await POST(request);
  assert.equal(response.status, 401);
});

test("POST /api/tracks returns 400 for invalid payload", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request("http://localhost/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "" }),
  });

  const response = await POST(request);
  assert.equal(response.status, 400);

  const body = (await response.json()) as {
    error: string;
    details: Record<string, string[]>;
  };
  assert.equal(body.error, "Invalid track payload");
  assert.ok(body.details.id);
});

test("POST /api/tracks inserts track atomically for non-admin Creator under 3-Track limit and returns 201", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));

  let builtQuery: unknown;
  mock.method(db, "insert", () => ({
    select: (builder: (qb: QueryBuilder) => unknown) => {
      builtQuery = builder(new QueryBuilder());
      return {
        returning: async () => [
          { ...VALID_TRACK_PAYLOAD, createdBy: "creator-1" },
        ],
      };
    },
  }));

  const request = new Request("http://localhost/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(VALID_TRACK_PAYLOAD),
  });

  const response = await POST(request);
  assert.equal(response.status, 201);
  assert.ok(builtQuery);

  const body = (await response.json()) as { track: Record<string, unknown> };
  assert.equal(body.track.id, VALID_TRACK_PAYLOAD.id);
  assert.equal(body.track.createdBy, "creator-1");
});

test("POST /api/tracks returns 403 when non-admin Creator is at 3-Track limit", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));

  mock.method(db, "insert", () => ({
    select: (builder: (qb: QueryBuilder) => unknown) => {
      builder(new QueryBuilder());
      return {
        returning: async () => [],
      };
    },
  }));

  const request = new Request("http://localhost/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(VALID_TRACK_PAYLOAD),
  });

  const response = await POST(request);
  assert.equal(response.status, 403);

  const body = (await response.json()) as { error: string };
  assert.match(body.error, /limit/i);
});

test("POST /api/tracks exempts Admins from the 3-Track limit and returns 201", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const captured: Record<string, unknown>[] = [];
  mock.method(db, "insert", () => ({
    values: (vals: Record<string, unknown>) => {
      captured.push(vals);
      return {
        returning: async () => [vals],
      };
    },
  }));

  const request = new Request("http://localhost/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(VALID_TRACK_PAYLOAD),
  });

  const response = await POST(request);
  assert.equal(response.status, 201);

  const body = (await response.json()) as { track: Record<string, unknown> };
  assert.equal(body.track.id, VALID_TRACK_PAYLOAD.id);
  assert.equal(captured[0]?.createdBy, "admin-1");
});
