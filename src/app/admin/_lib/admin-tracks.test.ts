import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import type { AdminTrack, AdminTracksResponse } from "@/schemas/track";
import {
  buildAdminTracksUrl,
  clampAdminTracksPage,
  fetchAdminTracks,
  formatCreatorLabel,
  getPaginationItems,
  getPostDeleteAdminTracksPage,
  parseAdminTracksSearchParams,
  serializeAdminTracksSearchParams,
  updateAdminTracksQuery,
} from "./admin-tracks";

const SAMPLE_ADMIN_TRACKS: AdminTrack[] = [
  {
    id: "550e8400-e29b-41d4-a716-446655440001",
    title: "Midnight Arcade",
    artist: "Laser Fox",
    description: "Synthwave groove with brisk footwork",
    status: "published",
    duration: 190,
    keyPosesCount: 16,
    audioUrl: "https://cdn.example.com/1.mp3",
    choreographyUrl: "https://cdn.example.com/1.json",
    createdBy: "creator-alpha",
    createdAt: "2026-11-30T10:00:00.000Z",
    creator: {
      id: "creator-alpha",
      name: "Alice Dancer",
      email: "alice@example.com",
    },
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440003",
    title: "Solar Pulse",
    artist: "Daylight Crew",
    description: "Warmup electro routine",
    status: "published",
    duration: 145,
    keyPosesCount: 10,
    audioUrl: "https://cdn.example.com/3.mp3",
    choreographyUrl: "https://cdn.example.com/3.json",
    createdBy: "creator-gamma",
    createdAt: "2026-11-28T10:00:00.000Z",
    creator: {
      id: "creator-gamma",
      name: null,
      email: null,
    },
  },
];

afterEach(() => {
  mock.restoreAll();
});

test("fetchAdminTracks builds clean query URLs and returns paginated response", async () => {
  const requestedUrls: string[] = [];
  const payload: AdminTracksResponse = {
    tracks: SAMPLE_ADMIN_TRACKS,
    page: 2,
    pageSize: 12,
    total: 14,
    overallTotal: 20,
    totalPages: 2,
  };

  mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    requestedUrls.push(String(input));
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const defaultResult = await fetchAdminTracks();
  assert.deepEqual(defaultResult, payload);

  await fetchAdminTracks({ page: 1, status: "all", q: "   " });
  await fetchAdminTracks({ page: 2, status: "published", q: "  neon  " });

  assert.deepEqual(requestedUrls, [
    "/api/admin/tracks",
    "/api/admin/tracks",
    "/api/admin/tracks?page=2&status=published&q=neon",
  ]);
});

test("fetchAdminTracks throws server error message or fallback when response is not ok", async () => {
  mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Forbidden" }, { status: 403 }),
  );

  await assert.rejects(
    () => fetchAdminTracks({ page: 1, status: "all", q: "" }),
    /Forbidden/,
  );

  mock.method(
    globalThis,
    "fetch",
    async () => new Response("not-json", { status: 500 }),
  );

  await assert.rejects(() => fetchAdminTracks(), /Failed to load Admin Tracks/);
});

test("getPaginationItems handles small page counts without ellipsis", () => {
  assert.deepEqual(getPaginationItems(1, 0), []);
  assert.deepEqual(getPaginationItems(1, 1), [1]);
  assert.deepEqual(getPaginationItems(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getPaginationItems(4, 7), [1, 2, 3, 4, 5, 6, 7]);
});

test("getPaginationItems inserts ellipsis for large page counts without hiding a single page", () => {
  assert.deepEqual(getPaginationItems(1, 10), [1, 2, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(3, 10), [1, 2, 3, 4, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(4, 10), [1, 2, 3, 4, 5, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(5, 10), [
    1,
    "ellipsis",
    4,
    5,
    6,
    "ellipsis",
    10,
  ]);
  assert.deepEqual(getPaginationItems(7, 10), [1, "ellipsis", 6, 7, 8, 9, 10]);
  assert.deepEqual(getPaginationItems(10, 10), [1, "ellipsis", 9, 10]);
});

test("getPaginationItems clamps out-of-range currentPage values", () => {
  assert.deepEqual(getPaginationItems(0, 10), [1, 2, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(99, 10), [1, "ellipsis", 9, 10]);
});

test("formatCreatorLabel prefers name, then email, then createdBy fallback", () => {
  assert.equal(formatCreatorLabel(SAMPLE_ADMIN_TRACKS[0]!), "Alice Dancer");
  assert.equal(
    formatCreatorLabel({
      createdBy: "creator-email-only",
      creator: {
        id: "creator-email-only",
        name: null,
        email: "only@example.com",
      },
    }),
    "only@example.com",
  );
  assert.equal(formatCreatorLabel(SAMPLE_ADMIN_TRACKS[1]!), "creator-gamma");
});

test("parseAdminTracksSearchParams normalizes missing and malformed values to safe defaults", () => {
  assert.deepEqual(parseAdminTracksSearchParams(new URLSearchParams()), {
    page: 1,
    status: "all",
    q: "",
  });

  assert.deepEqual(
    parseAdminTracksSearchParams("page=3&status=published&q=%20%20neon%20%20"),
    {
      page: 3,
      status: "published",
      q: "neon",
    },
  );

  assert.deepEqual(
    parseAdminTracksSearchParams(
      new URLSearchParams({
        page: "0",
        status: "archived",
        q: "   ",
      }),
    ),
    {
      page: 1,
      status: "all",
      q: "",
    },
  );

  assert.deepEqual(
    parseAdminTracksSearchParams(
      new URLSearchParams({
        page: "-2",
        status: "draft",
        q: "disco",
      }),
    ),
    {
      page: 1,
      status: "draft",
      q: "disco",
    },
  );

  assert.deepEqual(
    parseAdminTracksSearchParams(
      new URLSearchParams({
        page: "abc",
        status: "PUBLISHED",
        q: "pulse",
      }),
    ),
    {
      page: 1,
      status: "all",
      q: "pulse",
    },
  );

  assert.deepEqual(
    parseAdminTracksSearchParams(
      new URLSearchParams({
        page: "1.5",
        status: "",
      }),
    ),
    {
      page: 1,
      status: "all",
      q: "",
    },
  );

  assert.deepEqual(
    parseAdminTracksSearchParams(
      new URLSearchParams({
        page: "99999999999999999999",
      }),
    ),
    {
      page: 1,
      status: "all",
      q: "",
    },
  );
});

test("serializeAdminTracksSearchParams and buildAdminTracksUrl omit defaults", () => {
  assert.equal(serializeAdminTracksSearchParams().toString(), "");
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 1,
      status: "all",
      q: "   ",
    }).toString(),
    "",
  );
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 0,
      status: "all",
      q: "",
    }).toString(),
    "",
  );
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 2,
      status: "all",
      q: "",
    }).toString(),
    "page=2",
  );
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 1,
      status: "published",
      q: "",
    }).toString(),
    "status=published",
  );
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 1,
      status: "all",
      q: "  neon  ",
    }).toString(),
    "q=neon",
  );
  assert.equal(
    serializeAdminTracksSearchParams({
      page: 3,
      status: "draft",
      q: "  disco lights  ",
    }).toString(),
    "page=3&status=draft&q=disco+lights",
  );

  assert.equal(
    buildAdminTracksUrl("/admin", { page: 1, status: "all", q: "" }),
    "/admin",
  );
  assert.equal(
    buildAdminTracksUrl("/admin", { page: 2, status: "draft", q: "neon" }),
    "/admin?page=2&status=draft&q=neon",
  );
});

test("updateAdminTracksQuery resets page to 1 when status or search changes and preserves filters on page change", () => {
  const pageThree = { page: 3, status: "draft", q: "neon" } as const;

  assert.deepEqual(updateAdminTracksQuery(pageThree, { page: 5 }), {
    page: 5,
    status: "draft",
    q: "neon",
  });

  assert.deepEqual(updateAdminTracksQuery(pageThree, { status: "published" }), {
    page: 1,
    status: "published",
    q: "neon",
  });

  assert.deepEqual(updateAdminTracksQuery(pageThree, { q: "  pulse  " }), {
    page: 1,
    status: "draft",
    q: "pulse",
  });

  assert.deepEqual(updateAdminTracksQuery(pageThree, { q: "  neon  " }), {
    page: 3,
    status: "draft",
    q: "neon",
  });

  assert.deepEqual(
    updateAdminTracksQuery(pageThree, { status: "all", q: "" }),
    {
      page: 1,
      status: "all",
      q: "",
    },
  );

  assert.deepEqual(updateAdminTracksQuery(pageThree, { page: 0 }), {
    page: 1,
    status: "draft",
    q: "neon",
  });
});

test("clampAdminTracksPage clamps out-of-range pages to totalPages when totalPages >= 1", () => {
  assert.equal(clampAdminTracksPage(5, 3), 3);
  assert.equal(clampAdminTracksPage(2, 1), 1);
  assert.equal(clampAdminTracksPage(3, 3), 3);
  assert.equal(clampAdminTracksPage(1, 3), 1);
  assert.equal(clampAdminTracksPage(3, 0), 3);
  assert.equal(clampAdminTracksPage(0, 3), 1);
  assert.equal(clampAdminTracksPage(-2, 0), 1);
});

test("getPostDeleteAdminTracksPage steps back when deleting the sole Track on the final page", () => {
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 3, total: 25, pageSize: 12 }),
    2,
  );
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 2, total: 13, pageSize: 12 }),
    1,
  );
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 2, total: 14, pageSize: 12 }),
    2,
  );
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 1, total: 1, pageSize: 12 }),
    1,
  );
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 2, total: 25, pageSize: 12 }),
    2,
  );
  assert.equal(
    getPostDeleteAdminTracksPage({ page: 5, total: 25, pageSize: 12 }),
    2,
  );
});
