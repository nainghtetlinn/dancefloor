import assert from "node:assert/strict";
import test from "node:test";
import {
  createGetTracksHandler,
  createPreviewState,
  filterTracks,
  formatTrackDuration,
  getPublishedTrackById,
  isPreviewAudible,
  type PublishedTrack,
  setPreviewMuted,
  stopTrackPreview,
  toggleTrackPreview,
} from "./tracks";

test("createGetTracksHandler returns published tracks with player-safe fields and excludes drafts", async () => {
  const handler = createGetTracksHandler(async () => [
    {
      id: "track-2",
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "published" as const,
      duration: 185,
      keyPosesCount: 24,
      audioUrl: "https://cdn.example.com/neon-pulse.mp3",
      choreographyUrl: "https://cdn.example.com/neon-pulse.json",
      createdBy: "creator-1",
      audioKey: "audio/neon-pulse.mp3",
    },
    {
      id: "track-1",
      title: "Secret WIP",
      artist: "Hidden Creator",
      description: "Unfinished choreography",
      status: "draft" as const,
      duration: 120,
      keyPosesCount: 8,
      audioUrl: "https://cdn.example.com/secret-wip.mp3",
      choreographyUrl: "https://cdn.example.com/secret-wip.json",
      createdBy: "creator-1",
      audioKey: "audio/secret-wip.mp3",
    },
  ]);

  const response = await handler();
  assert.equal(response.status, 200);

  const body = (await response.json()) as { tracks: Record<string, unknown>[] };
  assert.equal(body.tracks.length, 1);
  assert.deepEqual(body.tracks[0], {
    id: "track-2",
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    duration: 185,
    keyPosesCount: 24,
    audioUrl: "https://cdn.example.com/neon-pulse.mp3",
    choreographyUrl: "https://cdn.example.com/neon-pulse.json",
  });
});

test("createGetTracksHandler returns empty list when no published tracks exist", async () => {
  const handler = createGetTracksHandler(async () => []);
  const response = await handler();

  assert.equal(response.status, 200);
  const body = (await response.json()) as { tracks: unknown[] };
  assert.deepEqual(body.tracks, []);
});

test("createGetTracksHandler returns 500 when loading tracks fails", async () => {
  const handler = createGetTracksHandler(async () => {
    throw new Error("DB connection failed");
  });
  const response = await handler();

  assert.equal(response.status, 500);
  const body = (await response.json()) as { error: string };
  assert.equal(typeof body.error, "string");
});

test("formatTrackDuration formats seconds as zero-padded mm:ss", () => {
  assert.equal(formatTrackDuration(0), "00:00");
  assert.equal(formatTrackDuration(5), "00:05");
  assert.equal(formatTrackDuration(65), "01:05");
  assert.equal(formatTrackDuration(204.9), "03:24");
  assert.equal(formatTrackDuration(605), "10:05");
  assert.equal(formatTrackDuration(-10), "00:00");
  assert.equal(formatTrackDuration(Number.NaN), "00:00");
  assert.equal(formatTrackDuration(Number.POSITIVE_INFINITY), "00:00");
});

const SAMPLE_TRACKS: PublishedTrack[] = [
  {
    id: "1",
    title: "Midnight Arcade",
    artist: "Laser Fox",
    description: "Synthwave groove",
    duration: 190,
    keyPosesCount: 16,
    audioUrl: "https://cdn.example.com/1.mp3",
    choreographyUrl: "https://cdn.example.com/1.json",
  },
  {
    id: "2",
    title: "Cyber Drift",
    artist: "Neon Echo",
    description: "High-tempo electro",
    duration: 210,
    keyPosesCount: 22,
    audioUrl: "https://cdn.example.com/2.mp3",
    choreographyUrl: "https://cdn.example.com/2.json",
  },
];

test("filterTracks filters case-insensitively by title and artist", () => {
  assert.equal(filterTracks(SAMPLE_TRACKS, "").length, 2);
  assert.equal(filterTracks(SAMPLE_TRACKS, "   ").length, 2);

  const byTitle = filterTracks(SAMPLE_TRACKS, "arcade");
  assert.deepEqual(
    byTitle.map((t) => t.id),
    ["1"],
  );

  const byArtist = filterTracks(SAMPLE_TRACKS, "  NEON ");
  assert.deepEqual(
    byArtist.map((t) => t.id),
    ["2"],
  );

  assert.deepEqual(filterTracks(SAMPLE_TRACKS, "nonexistent"), []);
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

const VALID_TRACK_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("getPublishedTrackById returns null for malformed IDs without querying", async () => {
  let called = false;
  const result = await getPublishedTrackById("not-a-uuid", async () => {
    called = true;
    return null;
  });

  assert.equal(result, null);
  assert.equal(called, false);
});

test("getPublishedTrackById returns player-safe fields for published tracks and null for drafts or missing tracks", async () => {
  const published = await getPublishedTrackById(
    VALID_TRACK_UUID,
    async (id) => ({
      id,
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "published" as const,
      duration: 185,
      keyPosesCount: 24,
      audioUrl: "https://cdn.example.com/neon-pulse.mp3",
      choreographyUrl: "https://cdn.example.com/neon-pulse.json",
      createdBy: "creator-1",
      audioKey: "audio/neon-pulse.mp3",
    }),
  );

  assert.deepEqual(published, {
    id: VALID_TRACK_UUID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    duration: 185,
    keyPosesCount: 24,
    audioUrl: "https://cdn.example.com/neon-pulse.mp3",
    choreographyUrl: "https://cdn.example.com/neon-pulse.json",
  });

  const draft = await getPublishedTrackById(VALID_TRACK_UUID, async (id) => ({
    id,
    title: "Secret WIP",
    artist: "Hidden Creator",
    description: "Unfinished choreography",
    status: "draft" as const,
    duration: 120,
    keyPosesCount: 8,
    audioUrl: "https://cdn.example.com/secret-wip.mp3",
    choreographyUrl: "https://cdn.example.com/secret-wip.json",
  }));
  assert.equal(draft, null);

  const missing = await getPublishedTrackById(
    VALID_TRACK_UUID,
    async () => null,
  );
  assert.equal(missing, null);
});
