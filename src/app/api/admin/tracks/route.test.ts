import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

type AdminUsersClient = {
  listUsers: (args?: {
    query?: { limit?: number; offset?: number };
  }) => Promise<{
    data: {
      users: Array<{
        id: string;
        name?: string | null;
        email?: string | null;
        role?: string;
        emailVerified?: boolean;
        createdAt?: Date;
        updatedAt?: Date;
      }>;
      total: number;
    } | null;
    error: {
      message: string;
      status?: number;
      statusText?: string;
      code?: string;
    } | null;
  }>;
};

let db: typeof import("@/db")["db"];
let auth: typeof import("@/lib/auth/server")["auth"];
let GET: typeof import("./route")["GET"];
let originalListUsers: AdminUsersClient["listUsers"];

const dialect = new PgDialect();

interface FakeDbTrack {
  id: string;
  title: string;
  artist: string;
  description: string;
  status: "draft" | "published";
  duration: number;
  keyPosesCount: number;
  audioUrl: string;
  choreographyUrl: string;
  createdBy: string;
  createdAt: Date;
}

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ db } = await import("@/db"));
  ({ auth } = await import("@/lib/auth/server"));
  ({ GET } = await import("./route"));

  // Cache and seed own properties on the Neon Auth Proxy so node:test mock.method can intercept listUsers.
  const adminApi = auth.admin as AdminUsersClient;
  (auth as unknown as { admin: AdminUsersClient }).admin = adminApi;
  originalListUsers = adminApi.listUsers;
  adminApi.listUsers = originalListUsers;
});

afterEach(() => {
  mock.restoreAll();
  (auth.admin as AdminUsersClient).listUsers = originalListUsers;
});

function makeDbTrack(
  id: string,
  status: "draft" | "published",
  createdBy: string,
  createdAt: Date,
  overrides: Partial<
    Pick<FakeDbTrack, "title" | "artist" | "description">
  > = {},
): FakeDbTrack {
  return {
    id,
    title: overrides.title ?? `Track ${id.slice(-4)}`,
    artist: overrides.artist ?? "Creator",
    description: overrides.description ?? "Choreography track",
    status,
    duration: 120,
    keyPosesCount: 12,
    audioUrl: `https://cdn.example.com/${id}.mp3`,
    choreographyUrl: `https://cdn.example.com/${id}.json`,
    createdBy,
    createdAt,
  };
}

function likePatternToRegExp(pattern: string): RegExp {
  let regexSource = "^";
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]!;
    if (ch === "\\" && i + 1 < pattern.length) {
      const next = pattern[i + 1]!;
      regexSource += next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      i += 1;
    } else if (ch === "%") {
      regexSource += ".*";
    } else if (ch === "_") {
      regexSource += ".";
    } else {
      regexSource += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  regexSource += "$";
  return new RegExp(regexSource, "is");
}

function matchesSqlPredicate(
  track: FakeDbTrack,
  whereSql: SQL | undefined,
): boolean {
  if (!whereSql) {
    return true;
  }

  const compiled = dialect.sqlToQuery(whereSql);
  const query = compiled.sql;
  const params = compiled.params;

  const statusMatch = query.match(/"tracks"\."status"\s*=\s*\$(\d+)/i);
  if (statusMatch) {
    const statusParam = params[Number(statusMatch[1]) - 1];
    if (track.status !== statusParam) {
      return false;
    }
  }

  const titleIlikeMatch = query.match(/"tracks"\."title"\s+ilike\s+\$(\d+)/i);
  const descIlikeMatch = query.match(
    /"tracks"\."description"\s+ilike\s+\$(\d+)/i,
  );

  if (titleIlikeMatch || descIlikeMatch) {
    const titleMatches = titleIlikeMatch
      ? likePatternToRegExp(
          String(params[Number(titleIlikeMatch[1]) - 1]),
        ).test(track.title)
      : false;
    const descMatches = descIlikeMatch
      ? likePatternToRegExp(String(params[Number(descIlikeMatch[1]) - 1])).test(
          track.description,
        )
      : false;
    if (!titleMatches && !descMatches) {
      return false;
    }
  }

  return true;
}

function mockAdminTracksDb(allTracks: readonly FakeDbTrack[]) {
  const sorted = [...allTracks].sort((a, b) => {
    const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });

  mock.method(db, "select", (fields: Record<string, unknown>) => {
    const isCountQuery = "count" in fields;

    const buildChain = (
      whereSql?: SQL,
      limitCount?: number,
      offsetCount = 0,
    ) => {
      const execute = async () => {
        const filtered = sorted.filter((track) =>
          matchesSqlPredicate(track, whereSql),
        );
        if (isCountQuery) {
          return [{ count: filtered.length }];
        }
        const sliced =
          limitCount !== undefined
            ? filtered.slice(offsetCount, offsetCount + limitCount)
            : filtered.slice(offsetCount);
        return sliced;
      };

      const chain = {
        where: (nextWhere?: SQL) =>
          buildChain(nextWhere, limitCount, offsetCount),
        orderBy: () => buildChain(whereSql, limitCount, offsetCount),
        limit: (nextLimit: number) =>
          buildChain(whereSql, nextLimit, offsetCount),
        offset: (nextOffset: number) =>
          buildChain(whereSql, limitCount, nextOffset),
        // biome-ignore lint/suspicious/noThenProperty: Drizzle queries are awaitable thenables
        then: <TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            | ((value: unknown) => TResult1 | PromiseLike<TResult1>)
            | null,
          onrejected?:
            | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
            | null,
        ) => execute().then(onfulfilled, onrejected),
      };

      return chain;
    };

    return {
      from: () => buildChain(),
    };
  });
}

test("GET /api/admin/tracks returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 401);
});

test("GET /api/admin/tracks returns 403 when requester is not an Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 403);
});

test("GET /api/admin/tracks returns 400 for invalid page or status query parameters", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  for (const query of [
    "?page=0",
    "?page=-2",
    "?page=abc",
    "?page=1.5",
    "?page=",
    "?status=archived",
    "?status=",
  ]) {
    const response = await GET(
      new Request(`http://localhost/api/admin/tracks${query}`),
    );
    assert.equal(response.status, 400, `Expected 400 for ${query}`);
  }
});

test("GET /api/admin/tracks returns paginated tracks newest-first with counts and Creator info", async () => {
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

  mockAdminTracksDb(rows);

  mock.method(auth.admin as AdminUsersClient, "listUsers", async () => ({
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

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: Array<{
      id: string;
      status: string;
      createdBy: string;
      createdAt: string;
      creator: { id: string; name: string | null; email: string | null };
    }>;
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };

  assert.equal(body.page, 1);
  assert.equal(body.pageSize, 12);
  assert.equal(body.total, 2);
  assert.equal(body.overallTotal, 2);
  assert.equal(body.totalPages, 1);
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

test("GET /api/admin/tracks filters by status and case-insensitive title/description with escaped wildcards", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const t1 = new Date("2026-11-30T10:00:00.000Z");
  const t2 = new Date("2026-11-29T10:00:00.000Z");
  const t3 = new Date("2026-11-28T10:00:00.000Z");
  const t4 = new Date("2026-11-27T10:00:00.000Z");

  mockAdminTracksDb([
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "creator-1",
      t1,
      {
        title: "100% Neon_Drop",
        artist: "Laser Fox",
        description: "High energy choreography",
      },
    ),
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440002",
      "draft",
      "creator-1",
      t2,
      {
        title: "100% Draft_Beat",
        artist: "Laser Fox",
        description: "Practice mode",
      },
    ),
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440003",
      "published",
      "creator-1",
      t3,
      {
        title: "1000 NeonXDrop",
        artist: "100% Artist",
        description: "Should not match escaped % or _",
      },
    ),
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440004",
      "published",
      "creator-1",
      t4,
      {
        title: "Warmup",
        artist: "Alice Dancer",
        description: "Smooth 100% NEON_DROP groove",
      },
    ),
  ]);

  mock.method(auth.admin as AdminUsersClient, "listUsers", async () => ({
    data: {
      users: [{ id: "creator-1", name: "Alice", email: "alice@example.com" }],
      total: 1,
    },
    error: null,
  }));

  const filteredResponse = await GET(
    new Request(
      "http://localhost/api/admin/tracks?status=published&q=%20100%25%20neon_drop%20",
    ),
  );
  assert.equal(filteredResponse.status, 200);
  const filteredBody = (await filteredResponse.json()) as {
    tracks: Array<{ id: string }>;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(
    filteredBody.tracks.map((track) => track.id),
    [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440004",
    ],
  );
  assert.equal(filteredBody.total, 2);
  assert.equal(filteredBody.overallTotal, 4);
  assert.equal(filteredBody.totalPages, 1);

  const artistQueryResponse = await GET(
    new Request("http://localhost/api/admin/tracks?q=Laser%20Fox"),
  );
  assert.equal(artistQueryResponse.status, 200);
  const artistBody = (await artistQueryResponse.json()) as {
    tracks: unknown[];
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(artistBody.tracks, []);
  assert.equal(artistBody.total, 0);
  assert.equal(artistBody.overallTotal, 4);
  assert.equal(artistBody.totalPages, 0);
});

test("GET /api/admin/tracks paginates 12 tracks per page and returns 200 with empty tracks when page > totalPages", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const baseTime = new Date("2026-11-30T12:00:00.000Z").getTime();
  const tracks = Array.from({ length: 15 }, (_, index) => {
    const idNum = String(index + 1).padStart(4, "0");
    return makeDbTrack(
      `550e8400-e29b-41d4-a716-44665544${idNum}`,
      "published",
      "creator-1",
      new Date(baseTime - index * 1000),
    );
  });
  tracks.push(
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655449999",
      "draft",
      "creator-1",
      new Date(baseTime - 20_000),
    ),
  );

  mockAdminTracksDb(tracks);
  mock.method(auth.admin as AdminUsersClient, "listUsers", async () => ({
    data: {
      users: [{ id: "creator-1", name: "Alice", email: "alice@example.com" }],
      total: 1,
    },
    error: null,
  }));

  const page2Response = await GET(
    new Request("http://localhost/api/admin/tracks?status=published&page=2"),
  );
  assert.equal(page2Response.status, 200);
  const page2Body = (await page2Response.json()) as {
    tracks: Array<{ id: string }>;
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.equal(page2Body.page, 2);
  assert.equal(page2Body.pageSize, 12);
  assert.equal(page2Body.total, 15);
  assert.equal(page2Body.overallTotal, 16);
  assert.equal(page2Body.totalPages, 2);
  assert.deepEqual(
    page2Body.tracks.map((track) => track.id),
    [
      "550e8400-e29b-41d4-a716-446655440013",
      "550e8400-e29b-41d4-a716-446655440014",
      "550e8400-e29b-41d4-a716-446655440015",
    ],
  );

  const outOfRangeResponse = await GET(
    new Request("http://localhost/api/admin/tracks?status=published&page=3"),
  );
  assert.equal(outOfRangeResponse.status, 200);
  const outOfRangeBody = (await outOfRangeResponse.json()) as {
    tracks: unknown[];
    page: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(outOfRangeBody.tracks, []);
  assert.equal(outOfRangeBody.page, 3);
  assert.equal(outOfRangeBody.total, 15);
  assert.equal(outOfRangeBody.overallTotal, 16);
  assert.equal(outOfRangeBody.totalPages, 2);
});

test("GET /api/admin/tracks exits listUsers early once all Creators on the page are resolved", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const createdAt = new Date("2026-11-30T10:00:00.000Z");
  mockAdminTracksDb([
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "creator-on-page-1",
      createdAt,
    ),
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440002",
      "published",
      "creator-on-page-1",
      createdAt,
    ),
  ]);

  const listOffsets: number[] = [];
  mock.method(
    auth.admin as AdminUsersClient,
    "listUsers",
    async (args?: { query?: { limit?: number; offset?: number } }) => {
      const offset = args?.query?.offset ?? 0;
      listOffsets.push(offset);
      const users = Array.from({ length: 100 }, (_, i) => ({
        id:
          i === 0 && offset === 0 ? "creator-on-page-1" : `user-${offset + i}`,
        name: `User ${offset + i}`,
        email: `user${offset + i}@example.com`,
      }));
      return {
        data: { users, total: 350 },
        error: null,
      };
    },
  );

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 200);
  assert.deepEqual(listOffsets, [0]);

  const body = (await response.json()) as {
    tracks: Array<{ creator: { name: string | null; email: string | null } }>;
  };
  assert.equal(body.tracks[0]?.creator.name, "User 0");
});

test("GET /api/admin/tracks paginates listUsers until page Creators are found and stops before later pages", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const createdAt = new Date("2026-11-30T10:00:00.000Z");
  mockAdminTracksDb([
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "creator-on-page-2",
      createdAt,
    ),
  ]);

  const listOffsets: number[] = [];
  mock.method(
    auth.admin as AdminUsersClient,
    "listUsers",
    async (args?: { query?: { limit?: number; offset?: number } }) => {
      const offset = args?.query?.offset ?? 0;
      listOffsets.push(offset);
      const users = Array.from({ length: 100 }, (_, i) => ({
        id:
          i === 42 && offset === 100
            ? "creator-on-page-2"
            : `user-${offset + i}`,
        name: `User ${offset + i}`,
        email: `user${offset + i}@example.com`,
      }));
      return {
        data: { users, total: 400 },
        error: null,
      };
    },
  );

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 200);
  assert.deepEqual(listOffsets, [0, 100]);

  const body = (await response.json()) as {
    tracks: Array<{ creator: { name: string | null; email: string | null } }>;
  };
  assert.equal(body.tracks[0]?.creator.name, "User 142");
});

test("GET /api/admin/tracks falls back to createdBy when Creator is missing or listUsers fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const createdAt = new Date("2026-11-30T10:00:00.000Z");
  mockAdminTracksDb([
    makeDbTrack(
      "550e8400-e29b-41d4-a716-446655440001",
      "published",
      "missing-user-id",
      createdAt,
    ),
  ]);

  mock.method(auth.admin as AdminUsersClient, "listUsers", async () => ({
    data: null,
    error: {
      message: "Upstream auth error",
      status: 502,
      statusText: "Bad Gateway",
      code: "NETWORK_ERROR",
    },
  }));

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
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

  mockAdminTracksDb([]);

  let listUsersCalled = false;
  mock.method(auth.admin as AdminUsersClient, "listUsers", async () => {
    listUsersCalled = true;
    return { data: { users: [], total: 0 }, error: null };
  });

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 200);
  assert.equal(listUsersCalled, false);

  const body = (await response.json()) as {
    tracks: unknown[];
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(body.tracks, []);
  assert.equal(body.total, 0);
  assert.equal(body.overallTotal, 0);
  assert.equal(body.totalPages, 0);
});

test("GET /api/admin/tracks returns 500 when database query fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const failingOrderBy = () => ({
    limit: () => ({
      offset: async () => {
        throw new Error("DB failure");
      },
    }),
  });

  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: failingOrderBy,
      }),
      orderBy: failingOrderBy,
    }),
  }));

  const response = await GET(new Request("http://localhost/api/admin/tracks"));
  assert.equal(response.status, 500);
});
