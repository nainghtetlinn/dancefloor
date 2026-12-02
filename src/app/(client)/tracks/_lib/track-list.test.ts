import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import type { BrowseTrack, BrowseTracksResponse } from "@/schemas/track";
import {
  browseTracksQueryKey,
  buildBrowseTracksUrl,
  clampBrowseTracksPage,
  createPreviewState,
  fetchBrowseTracks,
  formatCreatorName,
  getPaginationItems,
  isPreviewAudible,
  parseBrowseTracksSearchParams,
  reconcilePreviewWithTracks,
  serializeBrowseTracksSearchParams,
  setPreviewMuted,
  stopTrackPreview,
  syncPreviewWithQueryChange,
  toggleTrackPreview,
  updateBrowseTracksQuery,
} from "./track-list";

const SAMPLE_TRACKS: BrowseTrack[] = [
  {
    id: "550e8400-e29b-41d4-a716-446655440001",
    title: "Midnight Arcade",
    artist: "Laser Fox",
    description: "Synthwave groove",
    duration: 190,
    keyPosesCount: 16,
    audioUrl: "https://cdn.example.com/1.mp3",
    choreographyUrl: "https://cdn.example.com/1.json",
    creatorName: "Ada Lovelace",
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440002",
    title: "Cyber Drift",
    artist: "Neon Echo",
    description: "High-tempo electro",
    duration: 210,
    keyPosesCount: 22,
    audioUrl: "https://cdn.example.com/2.mp3",
    choreographyUrl: "https://cdn.example.com/2.json",
    creatorName: null,
  },
];

afterEach(() => {
  mock.restoreAll();
});

test("parseBrowseTracksSearchParams normalizes missing and invalid page/q values", () => {
  assert.deepEqual(parseBrowseTracksSearchParams(new URLSearchParams()), {
    page: 1,
    q: "",
  });
  assert.deepEqual(
    parseBrowseTracksSearchParams("page=3&q=%20%20neon%20pulse%20%20"),
    {
      page: 3,
      q: "neon pulse",
    },
  );
  assert.deepEqual(
    parseBrowseTracksSearchParams(new URLSearchParams({ page: "0", q: "   " })),
    { page: 1, q: "" },
  );
  for (const invalidPage of ["-1", "abc", "1.5", "", "99999999999999999999"]) {
    assert.deepEqual(
      parseBrowseTracksSearchParams(
        new URLSearchParams({ page: invalidPage, q: "disco" }),
      ),
      { page: 1, q: "disco" },
    );
  }
});

test("serializeBrowseTracksSearchParams and buildBrowseTracksUrl omit defaults", () => {
  assert.equal(serializeBrowseTracksSearchParams().toString(), "");
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 1, q: "   " }).toString(),
    "",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 0, q: "" }).toString(),
    "",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 2, q: "" }).toString(),
    "page=2",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 1, q: "  neon  " }).toString(),
    "q=neon",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({
      page: 3,
      q: "  laser fox  ",
    }).toString(),
    "page=3&q=laser+fox",
  );

  assert.equal(buildBrowseTracksUrl("/tracks"), "/tracks");
  assert.equal(buildBrowseTracksUrl("/tracks", { page: 1, q: "" }), "/tracks");
  assert.equal(
    buildBrowseTracksUrl("/tracks", { page: 2, q: "  laser fox  " }),
    "/tracks?page=2&q=laser+fox",
  );
  assert.deepEqual(browseTracksQueryKey({ page: 2, q: "neon" }), [
    "published-tracks",
    { page: 2, q: "neon" },
  ]);
});

test("updateBrowseTracksQuery resets page to 1 when search changes and preserves q on page change", () => {
  const pageThree = { page: 3, q: "neon" };

  assert.deepEqual(updateBrowseTracksQuery(pageThree, { page: 5 }), {
    page: 5,
    q: "neon",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "  pulse  " }), {
    page: 1,
    q: "pulse",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "  neon  " }), {
    page: 3,
    q: "neon",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "" }), {
    page: 1,
    q: "",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { page: 0 }), {
    page: 1,
    q: "neon",
  });
});

test("clampBrowseTracksPage clamps out-of-range pages to totalPages when totalPages >= 1", () => {
  assert.equal(clampBrowseTracksPage(5, 3), 3);
  assert.equal(clampBrowseTracksPage(2, 1), 1);
  assert.equal(clampBrowseTracksPage(3, 3), 3);
  assert.equal(clampBrowseTracksPage(1, 3), 1);
  assert.equal(clampBrowseTracksPage(3, 0), 3);
  assert.equal(clampBrowseTracksPage(0, 3), 1);
  assert.equal(clampBrowseTracksPage(-2, 0), 1);
});

test("getPaginationItems handles small counts and inserts ellipses without hiding a single page", () => {
  assert.deepEqual(getPaginationItems(1, 0), []);
  assert.deepEqual(getPaginationItems(1, 1), [1]);
  assert.deepEqual(getPaginationItems(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(getPaginationItems(1, 10), [1, 2, "ellipsis", 10]);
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
  assert.deepEqual(getPaginationItems(10, 10), [1, "ellipsis", 9, 10]);
  assert.deepEqual(getPaginationItems(99, 10), [1, "ellipsis", 9, 10]);
});

test("fetchBrowseTracks builds clean API URLs and parses paginated response", async () => {
  const requestedUrls: string[] = [];
  const payload: BrowseTracksResponse = {
    tracks: SAMPLE_TRACKS,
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

  const defaultResult = await fetchBrowseTracks();
  assert.deepEqual(defaultResult, payload);

  await fetchBrowseTracks({ page: 1, q: "   " });
  await fetchBrowseTracks({ page: 2, q: "  neon  " });

  assert.deepEqual(requestedUrls, [
    "/api/tracks",
    "/api/tracks",
    "/api/tracks?page=2&q=neon",
  ]);
});

test("fetchBrowseTracks throws server error message or fallback on failure", async () => {
  mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Database offline" }, { status: 500 }),
  );

  await assert.rejects(
    () => fetchBrowseTracks({ q: "neon" }),
    /Database offline/,
  );

  mock.method(
    globalThis,
    "fetch",
    async () => new Response("bad-gateway", { status: 502 }),
  );

  await assert.rejects(() => fetchBrowseTracks(), /Failed to load Tracks/);
});

test("preview state transitions enforce single active preview and respect mute", () => {
  let state = createPreviewState(false);
  assert.equal(state.activeTrackId, null);
  assert.equal(isPreviewAudible(state), false);

  // Start track 1
  state = toggleTrackPreview(state, "track-1");
  assert.equal(state.activeTrackId, "track-1");
  assert.equal(isPreviewAudible(state), true);

  // Starting track 2 stops track 1 and activates track 2
  state = toggleTrackPreview(state, "track-2");
  assert.equal(state.activeTrackId, "track-2");
  assert.equal(isPreviewAudible(state), true);

  // Muting silences audio immediately while preserving activeTrackId
  state = setPreviewMuted(state, true);
  assert.equal(state.activeTrackId, "track-2");
  assert.equal(state.muted, true);
  assert.equal(isPreviewAudible(state), false);

  // Unmuting restores audibility
  state = setPreviewMuted(state, false);
  assert.equal(isPreviewAudible(state), true);

  // Toggling the active track pauses/stops it
  state = toggleTrackPreview(state, "track-2");
  assert.equal(state.activeTrackId, null);
  assert.equal(isPreviewAudible(state), false);

  // stopTrackPreview clears active track on unmount/navigation
  state = toggleTrackPreview(state, "track-1");
  state = stopTrackPreview(state);
  assert.equal(state.activeTrackId, null);
});

test("formatCreatorName returns trimmed display name or Unknown Creator fallback", () => {
  assert.equal(formatCreatorName("  Ada Lovelace  "), "Ada Lovelace");
  assert.equal(formatCreatorName(null), "Unknown Creator");
  assert.equal(formatCreatorName(undefined), "Unknown Creator");
  assert.equal(formatCreatorName(""), "Unknown Creator");
  assert.equal(formatCreatorName("   \t\n  "), "Unknown Creator");
});

test("reconcilePreviewWithTracks stops active preview when track leaves visible results", () => {
  const active = toggleTrackPreview(
    setPreviewMuted(createPreviewState(false), true),
    SAMPLE_TRACKS[0]!.id,
  );

  const retained = reconcilePreviewWithTracks(active, SAMPLE_TRACKS);
  assert.equal(retained.activeTrackId, SAMPLE_TRACKS[0]!.id);
  assert.equal(retained.muted, true);

  const stoppedWhenMissing = reconcilePreviewWithTracks(active, [
    SAMPLE_TRACKS[1]!,
  ]);
  assert.equal(stoppedWhenMissing.activeTrackId, null);
  assert.equal(stoppedWhenMissing.muted, true);

  const stoppedWhenEmpty = reconcilePreviewWithTracks(active, []);
  assert.equal(stoppedWhenEmpty.activeTrackId, null);

  const idle = createPreviewState(false);
  assert.equal(reconcilePreviewWithTracks(idle, []), idle);
});

test("syncPreviewWithQueryChange stops active preview on page or search changes", () => {
  const active = toggleTrackPreview(
    setPreviewMuted(createPreviewState(false), true),
    SAMPLE_TRACKS[0]!.id,
  );
  const baseQuery = { page: 1, q: "neon" };

  assert.equal(
    syncPreviewWithQueryChange(active, baseQuery, { page: 1, q: "neon" }),
    active,
  );

  const onPageChange = syncPreviewWithQueryChange(active, baseQuery, {
    page: 2,
    q: "neon",
  });
  assert.equal(onPageChange.activeTrackId, null);
  assert.equal(onPageChange.muted, true);

  const onSearchChange = syncPreviewWithQueryChange(active, baseQuery, {
    page: 1,
    q: "",
  });
  assert.equal(onSearchChange.activeTrackId, null);
  assert.equal(onSearchChange.muted, true);
});
