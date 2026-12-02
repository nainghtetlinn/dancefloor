import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";
import type { BrowseTrack, BrowseTracksResponse } from "@/schemas/track";
import {
  browseTracksQueryKey,
  buildBrowseTracksUrl,
  createPreviewState,
  fetchBrowseTracks,
  formatCreatorName,
  isPreviewAudible,
  parseBrowseTracksSearchParams,
  reconcilePreviewWithTracks,
  serializeBrowseTracksSearchParams,
  setPreviewMuted,
  stopTrackPreview,
  toggleTrackPreview,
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

test("parseBrowseTracksSearchParams trims q and defaults missing or blank values", () => {
  assert.deepEqual(parseBrowseTracksSearchParams(new URLSearchParams()), {
    q: "",
  });
  assert.deepEqual(
    parseBrowseTracksSearchParams("q=%20%20neon%20pulse%20%20"),
    {
      q: "neon pulse",
    },
  );
  assert.deepEqual(
    parseBrowseTracksSearchParams(new URLSearchParams({ q: "   " })),
    { q: "" },
  );
});

test("serializeBrowseTracksSearchParams and buildBrowseTracksUrl omit empty q", () => {
  assert.equal(serializeBrowseTracksSearchParams().toString(), "");
  assert.equal(serializeBrowseTracksSearchParams({ q: "   " }).toString(), "");
  assert.equal(
    serializeBrowseTracksSearchParams({ q: "  neon  " }).toString(),
    "q=neon",
  );

  assert.equal(buildBrowseTracksUrl("/tracks"), "/tracks");
  assert.equal(buildBrowseTracksUrl("/tracks", { q: "" }), "/tracks");
  assert.equal(
    buildBrowseTracksUrl("/tracks", { q: "  laser fox  " }),
    "/tracks?q=laser+fox",
  );
  assert.deepEqual(browseTracksQueryKey({ q: "neon" }), [
    "published-tracks",
    { q: "neon" },
  ]);
});

test("fetchBrowseTracks builds clean API URLs and parses response", async () => {
  const requestedUrls: string[] = [];
  const payload: BrowseTracksResponse = {
    tracks: SAMPLE_TRACKS,
    overallTotal: 5,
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

  await fetchBrowseTracks({ q: "   " });
  await fetchBrowseTracks({ q: "  neon  " });

  assert.deepEqual(requestedUrls, [
    "/api/tracks",
    "/api/tracks",
    "/api/tracks?q=neon",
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
