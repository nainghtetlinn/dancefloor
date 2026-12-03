import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";
import type { SQL } from "drizzle-orm";
import {
  getTableConfig,
  PgDialect,
  type PgTable,
  QueryBuilder,
} from "drizzle-orm/pg-core";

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

function makeDbTrackRow(
  overrides: Partial<{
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
  }> = {},
) {
  return {
    id: overrides.id ?? VALID_TRACK_PAYLOAD.id,
    title: overrides.title ?? VALID_TRACK_PAYLOAD.title,
    artist: overrides.artist ?? VALID_TRACK_PAYLOAD.artist,
    description: overrides.description ?? VALID_TRACK_PAYLOAD.description,
    status: overrides.status ?? ("published" as const),
    duration: overrides.duration ?? VALID_TRACK_PAYLOAD.duration,
    keyPosesCount: overrides.keyPosesCount ?? VALID_TRACK_PAYLOAD.keyPosesCount,
    audioUrl: overrides.audioUrl ?? VALID_TRACK_PAYLOAD.audioUrl,
    choreographyUrl:
      overrides.choreographyUrl ?? VALID_TRACK_PAYLOAD.choreographyUrl,
    createdBy: overrides.createdBy ?? "creator-1",
    createdAt: overrides.createdAt ?? new Date("2026-12-01T00:00:00.000Z"),
  };
}

const sqlDialect = new PgDialect();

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

function matchesPublicTracksPredicate(
  track: ReturnType<typeof makeDbTrackRow>,
  whereSql: SQL | undefined,
): boolean {
  if (!whereSql) {
    return true;
  }

  const compiled = sqlDialect.sqlToQuery(whereSql);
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
  const artistIlikeMatch = query.match(/"tracks"\."artist"\s+ilike\s+\$(\d+)/i);

  if (titleIlikeMatch || artistIlikeMatch) {
    const titleMatches = titleIlikeMatch
      ? likePatternToRegExp(
          String(params[Number(titleIlikeMatch[1]) - 1]),
        ).test(track.title)
      : false;
    const artistMatches = artistIlikeMatch
      ? likePatternToRegExp(
          String(params[Number(artistIlikeMatch[1]) - 1]),
        ).test(track.artist)
      : false;
    if (!titleMatches && !artistMatches) {
      return false;
    }
  }

  return true;
}

function mockPublicTracksDb(
  allTracks: readonly ReturnType<typeof makeDbTrackRow>[],
  options: {
    users?: Array<{ id: string; name: string | null }>;
    onUserQuery?: (params: {
      tableConfig: { name: string; schema: string | undefined };
      fields: Record<string, unknown>;
      whereParams: unknown[];
    }) => void;
    onTracksQuery?: (fields: Record<string, unknown>) => void;
    failUserLookup?: boolean;
  } = {},
) {
  const sorted = [...allTracks].sort((a, b) => {
    const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });

  mock.method(db, "select", (fields: Record<string, unknown>) => {
    const isCountQuery = "count" in fields;

    return {
      from: (table: PgTable) => {
        const config = getTableConfig(table);
        if (config.schema === "neon_auth" && config.name === "user") {
          return {
            where: async (whereSql: SQL) => {
              options.onUserQuery?.({
                tableConfig: { name: config.name, schema: config.schema },
                fields,
                whereParams: sqlDialect.sqlToQuery(whereSql).params,
              });
              if (options.failUserLookup) {
                throw new Error("neon_auth schema unavailable");
              }
              return options.users ?? [];
            },
          };
        }

        if (!isCountQuery) {
          options.onTracksQuery?.(fields);
        }

        const buildChain = (
          whereSql?: SQL,
          limitCount?: number,
          offsetCount = 0,
        ) => {
          const execute = async () => {
            const matched = sorted.filter((track) =>
              matchesPublicTracksPredicate(track, whereSql),
            );
            if (isCountQuery) {
              return [{ count: matched.length }];
            }
            return limitCount !== undefined
              ? matched.slice(offsetCount, offsetCount + limitCount)
              : matched.slice(offsetCount);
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

        return buildChain();
      },
    };
  });
}

test("GET /api/tracks returns 400 for invalid page query parameters", async () => {
  for (const query of [
    "?page=0",
    "?page=-2",
    "?page=abc",
    "?page=1.5",
    "?page=",
  ]) {
    const response = await GET(
      new Request(`http://localhost/api/tracks${query}`),
    );
    assert.equal(response.status, 400, `Expected 400 for ${query}`);
  }
});

test("GET /api/tracks returns published tracks with resolved creatorName and omits email, createdBy, and createdAt", async () => {
  const trackRows = [
    makeDbTrackRow({
      createdBy: "creator-1",
      createdAt: new Date("2026-12-04T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440001",
      title: "Solar Pulse",
      artist: "Byte Beat",
      description: "Upbeat synth",
      duration: 160,
      keyPosesCount: 16,
      audioUrl: "https://cdn.example.com/solar-pulse.mp3",
      choreographyUrl: "https://cdn.example.com/solar-pulse.json",
      createdBy: "creator-2",
      createdAt: new Date("2026-12-03T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440002",
      title: "Ghost Step",
      artist: "Shadow",
      description: "Mystery groove",
      duration: 145,
      keyPosesCount: 12,
      audioUrl: "https://cdn.example.com/ghost-step.mp3",
      choreographyUrl: "https://cdn.example.com/ghost-step.json",
      createdBy: "creator-missing",
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440003",
      title: "Echo Wave",
      artist: "Synth Runner",
      description: "Second track by creator-1",
      duration: 200,
      keyPosesCount: 20,
      audioUrl: "https://cdn.example.com/echo-wave.mp3",
      choreographyUrl: "https://cdn.example.com/echo-wave.json",
      createdBy: "creator-1",
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    }),
  ];

  let userQueryTableConfig: {
    name: string;
    schema: string | undefined;
  } | null = null;
  let userSelectFields: Record<string, unknown> | null = null;
  let userWhereParams: unknown[] | null = null;
  let tracksSelectFields: Record<string, unknown> | null = null;

  mockPublicTracksDb(trackRows, {
    users: [
      { id: "creator-1", name: "  Ada Lovelace  " },
      { id: "creator-2", name: "   " },
    ],
    onTracksQuery: (fields) => {
      tracksSelectFields = fields;
    },
    onUserQuery: ({ tableConfig, fields, whereParams }) => {
      userQueryTableConfig = tableConfig;
      userSelectFields = fields;
      userWhereParams = whereParams;
    },
  });

  const response = await GET(new Request("http://localhost/api/tracks"));
  assert.equal(response.status, 200);

  assert.ok(tracksSelectFields);
  assert.equal("createdAt" in tracksSelectFields, false);
  assert.deepEqual(userQueryTableConfig, {
    schema: "neon_auth",
    name: "user",
  });
  assert.ok(userSelectFields);
  assert.equal("email" in userSelectFields, false);
  assert.equal("name" in userSelectFields, true);
  assert.deepEqual(userWhereParams, [
    "creator-1",
    "creator-2",
    "creator-missing",
  ]);

  const body = (await response.json()) as {
    tracks: Array<Record<string, unknown>>;
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.equal(body.page, 1);
  assert.equal(body.pageSize, 12);
  assert.equal(body.total, 4);
  assert.equal(body.overallTotal, 4);
  assert.equal(body.totalPages, 1);
  assert.equal(body.tracks.length, 4);
  assert.deepEqual(body.tracks[0], {
    id: VALID_TRACK_PAYLOAD.id,
    title: VALID_TRACK_PAYLOAD.title,
    artist: VALID_TRACK_PAYLOAD.artist,
    description: VALID_TRACK_PAYLOAD.description,
    duration: VALID_TRACK_PAYLOAD.duration,
    keyPosesCount: VALID_TRACK_PAYLOAD.keyPosesCount,
    audioUrl: VALID_TRACK_PAYLOAD.audioUrl,
    choreographyUrl: VALID_TRACK_PAYLOAD.choreographyUrl,
    creatorName: "Ada Lovelace",
  });
  assert.equal(body.tracks[1]?.creatorName, null);
  assert.equal(body.tracks[2]?.creatorName, null);
  assert.equal(body.tracks[3]?.creatorName, "Ada Lovelace");

  for (const track of body.tracks) {
    assert.equal("email" in track, false);
    assert.equal("createdBy" in track, false);
    assert.equal("createdAt" in track, false);
  }
});

test("GET /api/tracks skips neon_auth.user lookup when zero tracks are returned", async () => {
  let userLookupCount = 0;

  mockPublicTracksDb([], {
    onUserQuery: () => {
      userLookupCount += 1;
    },
  });

  const response = await GET(new Request("http://localhost/api/tracks"));
  assert.equal(response.status, 200);
  assert.equal(userLookupCount, 0);

  const body = (await response.json()) as {
    tracks: unknown[];
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(body.tracks, []);
  assert.equal(body.page, 1);
  assert.equal(body.pageSize, 12);
  assert.equal(body.total, 0);
  assert.equal(body.overallTotal, 0);
  assert.equal(body.totalPages, 0);
});

test("GET /api/tracks paginates 12 tracks per page newest-first and returns empty tracks when page > totalPages", async () => {
  const baseTime = new Date("2026-12-01T12:00:00.000Z").getTime();
  const trackRows = Array.from({ length: 15 }, (_, index) => {
    const idNum = String(index + 1).padStart(4, "0");
    return makeDbTrackRow({
      id: `550e8400-e29b-41d4-a716-44665544${idNum}`,
      title: `Track ${index + 1}`,
      createdBy: "creator-1",
      createdAt: new Date(baseTime + index * 60_000),
    });
  });

  let userLookupCount = 0;
  mockPublicTracksDb(trackRows, {
    users: [{ id: "creator-1", name: "Ada" }],
    onUserQuery: () => {
      userLookupCount += 1;
    },
  });

  const page1Response = await GET(new Request("http://localhost/api/tracks"));
  assert.equal(page1Response.status, 200);
  const page1Body = (await page1Response.json()) as {
    tracks: Array<{ id: string }>;
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.equal(page1Body.page, 1);
  assert.equal(page1Body.pageSize, 12);
  assert.equal(page1Body.total, 15);
  assert.equal(page1Body.overallTotal, 15);
  assert.equal(page1Body.totalPages, 2);
  assert.equal(page1Body.tracks.length, 12);
  assert.equal(page1Body.tracks[0]?.id, "550e8400-e29b-41d4-a716-446655440015");
  assert.equal(
    page1Body.tracks[11]?.id,
    "550e8400-e29b-41d4-a716-446655440004",
  );
  assert.equal(userLookupCount, 1);

  const page2Response = await GET(
    new Request("http://localhost/api/tracks?page=2"),
  );
  assert.equal(page2Response.status, 200);
  const page2Body = (await page2Response.json()) as typeof page1Body;
  assert.equal(page2Body.page, 2);
  assert.equal(page2Body.total, 15);
  assert.equal(page2Body.totalPages, 2);
  assert.deepEqual(
    page2Body.tracks.map((track) => track.id),
    [
      "550e8400-e29b-41d4-a716-446655440003",
      "550e8400-e29b-41d4-a716-446655440002",
      "550e8400-e29b-41d4-a716-446655440001",
    ],
  );
  assert.equal(userLookupCount, 2);

  const outOfRangeResponse = await GET(
    new Request("http://localhost/api/tracks?page=5"),
  );
  assert.equal(outOfRangeResponse.status, 200);
  const outOfRangeBody = (await outOfRangeResponse.json()) as typeof page1Body;
  assert.equal(outOfRangeBody.page, 5);
  assert.equal(outOfRangeBody.pageSize, 12);
  assert.equal(outOfRangeBody.total, 15);
  assert.equal(outOfRangeBody.overallTotal, 15);
  assert.equal(outOfRangeBody.totalPages, 2);
  assert.deepEqual(outOfRangeBody.tracks, []);
  assert.equal(userLookupCount, 2);
});

test("GET /api/tracks filters published tracks case-insensitively by title and artist with escaped wildcards and returns overallTotal", async () => {
  const allTracks = [
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440001",
      title: "100% Neon_Drop\\v1",
      artist: "Laser Fox",
      description: "Published title match",
      status: "published",
      createdBy: "creator-1",
      createdAt: new Date("2026-12-04T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440002",
      title: "100% Draft_Beat",
      artist: "100% Neon_Drop\\v1",
      description: "Draft should stay hidden",
      status: "draft",
      createdBy: "creator-1",
      createdAt: new Date("2026-12-03T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440003",
      title: "1000 NeonXDrop/v1",
      artist: "Wildcard Trap",
      description: "100% Neon_Drop\\v1 in description must not match",
      status: "published",
      createdBy: "creator-1",
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
    }),
    makeDbTrackRow({
      id: "550e8400-e29b-41d4-a716-446655440004",
      title: "Warmup Step",
      artist: "DJ 100% NEON_DROP\\v1",
      description: "Published artist match",
      status: "published",
      createdBy: "creator-2",
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    }),
  ];

  let userLookupCount = 0;

  mockPublicTracksDb(allTracks, {
    users: [
      { id: "creator-1", name: "Ada" },
      { id: "creator-2", name: "Grace" },
    ],
    onUserQuery: () => {
      userLookupCount += 1;
    },
  });

  const searchResponse = await GET(
    new Request("http://localhost/api/tracks?q=%20100%25%20neon_drop%5Cv1%20"),
  );
  assert.equal(searchResponse.status, 200);

  const searchBody = (await searchResponse.json()) as {
    tracks: Array<{ id: string; creatorName: string | null }>;
    page: number;
    pageSize: number;
    total: number;
    overallTotal: number;
    totalPages: number;
  };
  assert.deepEqual(
    searchBody.tracks.map((track) => track.id),
    [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440004",
    ],
  );
  assert.equal(searchBody.page, 1);
  assert.equal(searchBody.pageSize, 12);
  assert.equal(searchBody.total, 2);
  assert.equal(searchBody.overallTotal, 3);
  assert.equal(searchBody.totalPages, 1);
  assert.equal(userLookupCount, 1);

  const noMatchResponse = await GET(
    new Request("http://localhost/api/tracks?q=nonexistent-choreo"),
  );
  assert.equal(noMatchResponse.status, 200);
  const noMatchBody = (await noMatchResponse.json()) as typeof searchBody;
  assert.deepEqual(noMatchBody.tracks, []);
  assert.equal(noMatchBody.total, 0);
  assert.equal(noMatchBody.overallTotal, 3);
  assert.equal(noMatchBody.totalPages, 0);
  assert.equal(userLookupCount, 1);
});

test("GET /api/tracks degrades to creatorName null when neon_auth.user lookup fails", async () => {
  const trackRow = makeDbTrackRow({ createdBy: "creator-1" });

  mockPublicTracksDb([trackRow], { failUserLookup: true });

  const response = await GET(new Request("http://localhost/api/tracks"));
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    tracks: Array<Record<string, unknown>>;
    overallTotal: number;
  };
  assert.equal(body.overallTotal, 1);
  assert.deepEqual(body.tracks, [
    {
      id: VALID_TRACK_PAYLOAD.id,
      title: VALID_TRACK_PAYLOAD.title,
      artist: VALID_TRACK_PAYLOAD.artist,
      description: VALID_TRACK_PAYLOAD.description,
      duration: VALID_TRACK_PAYLOAD.duration,
      keyPosesCount: VALID_TRACK_PAYLOAD.keyPosesCount,
      audioUrl: VALID_TRACK_PAYLOAD.audioUrl,
      choreographyUrl: VALID_TRACK_PAYLOAD.choreographyUrl,
      creatorName: null,
    },
  ]);
});

test("GET /api/tracks returns 500 when query fails", async () => {
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        orderBy: () => ({
          limit: () => ({
            offset: async () => {
              throw new Error("DB connection failed");
            },
          }),
        }),
      }),
    }),
  }));

  const response = await GET(new Request("http://localhost/api/tracks"));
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
