import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let db: typeof import("@/db")["db"];
let auth: typeof import("@/lib/auth/server")["auth"];
let GET: typeof import("./route")["GET"];
let originalListUsers: typeof auth.admin.listUsers;

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ db } = await import("@/db"));
  ({ auth } = await import("@/lib/auth/server"));
  ({ GET } = await import("./route"));

  // Cache and seed own properties on the Neon Auth Proxy so node:test mock.method can intercept listUsers.
  const adminApi = auth.admin;
  auth.admin = adminApi;
  originalListUsers = adminApi.listUsers;
  adminApi.listUsers = originalListUsers;
});

afterEach(() => {
  mock.restoreAll();
  auth.admin.listUsers = originalListUsers;
});

function makeDbTrack(
  id: string,
  status: "draft" | "published",
  createdBy: string,
  createdAt: Date,
) {
  return {
    id,
    title: `Track ${id.slice(-4)}`,
    artist: "Creator",
    description: "Choreography track",
    status,
    duration: 120,
    keyPosesCount: 12,
    audioUrl: `https://cdn.example.com/${id}.mp3`,
    choreographyUrl: `https://cdn.example.com/${id}.json`,
    createdBy,
    createdAt,
  };
}

test("GET /api/admin/tracks returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const response = await GET();
  assert.equal(response.status, 401);
});

test("GET /api/admin/tracks returns 403 when requester is not an Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));

  const response = await GET();
  assert.equal(response.status, 403);
});

test("GET /api/admin/tracks returns all tracks newest-first enriched with Creator name and email", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const newerDate = new Date("2026-11-30T10:00:00.000Z");
  const olderDate = new Date("2026-11-29T10:00:00.000Z");

  const rows = [
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440002",
      "draft",
      "creator-2",
      newerDate,
    ),
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "creator-1",
      olderDate,
    ),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      orderBy: async () => rows,
    }),
  }));

  mock.method(auth.admin, "listUsers", async () => ({
    data: {
      users: [
        {
          id: "creator-1",
          name: "Alice Dancer",
          email: "alice@example.com",
          role: "user",
          emailVerified: true,
          createdAt: olderDate,
          updatedAt: olderDate,
        },
        {
          id: "creator-2",
          name: "Bob Choreo",
          email: "bob@example.com",
          role: "user",
          emailVerified: true,
          createdAt: newerDate,
          updatedAt: newerDate,
        },
      ],
      total: 2,
    },
    error: null,
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: Array<{
      id: string;
      status: string;
      createdBy: string;
      createdAt: string;
      creator: { id: string; name: string | null; email: string | null };
    }>;
  };

  assert.equal(body.tracks.length, 2);
  assert.equal(body.tracks[0]?.id, "550e8400-e29b-41d4-a716-446655440002");
  assert.equal(body.tracks[0]?.createdAt, newerDate.toISOString());
  assert.deepEqual(body.tracks[0]?.creator, {
    id: "creator-2",
    name: "Bob Choreo",
    email: "bob@example.com",
  });
  assert.deepEqual(body.tracks[1]?.creator, {
    id: "creator-1",
    name: "Alice Dancer",
    email: "alice@example.com",
  });
});

test("GET /api/admin/tracks falls back to createdBy when Creator is missing or listUsers fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const createdAt = new Date("2026-11-30T10:00:00.000Z");
  const rows = [
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "missing-user-id",
      createdAt,
    ),
  ];

  mock.method(db, "select", () => ({
    from: () => ({
      orderBy: async () => rows,
    }),
  }));

  mock.method(auth.admin, "listUsers", async () => ({
    data: null,
    error: {
      message: "Upstream auth error",
      status: 502,
      statusText: "Bad Gateway",
      code: "NETWORK_ERROR",
    },
  }));

  const response = await GET();
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: Array<{
      createdBy: string;
      creator: { id: string; name: string | null; email: string | null };
    }>;
  };

  assert.equal(body.tracks.length, 1);
  assert.equal(body.tracks[0]?.createdBy, "missing-user-id");
  assert.deepEqual(body.tracks[0]?.creator, {
    id: "missing-user-id",
    name: null,
    email: null,
  });
});

test("GET /api/admin/tracks skips listUsers when there are no tracks and returns 200", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  mock.method(db, "select", () => ({
    from: () => ({
      orderBy: async () => [],
    }),
  }));

  let listUsersCalled = false;
  mock.method(auth.admin, "listUsers", async () => {
    listUsersCalled = true;
    return { data: { users: [], total: 0 }, error: null };
  });

  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal(listUsersCalled, false);

  const body = (await response.json()) as { tracks: unknown[] };
  assert.deepEqual(body.tracks, []);
});

test("GET /api/admin/tracks returns 500 when database query fails", async () => {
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
