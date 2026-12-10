import assert from "node:assert/strict";
import test from "node:test";
import type { BrowseTrack } from "@/schemas/track";
import {
  createPreviewState,
  isPreviewAudible,
  reconcilePreviewWithTracks,
  resolveTrackPreviewUrl,
  setPreviewMuted,
  stopTrackPreview,
  syncPreviewWithQueryChange,
  toggleTrackPreview,
} from "./track-preview";

const SAMPLE_TRACKS: BrowseTrack[] = [
  {
    id: "550e8400-e29b-41d4-a716-446655440001",
    title: "Midnight Arcade",
    artist: "Laser Fox",
    description: "Synthwave groove",
    duration: 190,
    keyPosesCount: 16,
    videoUrl: null,
    audioUrl: "https://cdn.example.com/1.mp3",
    choreographyUrl: "https://cdn.example.com/1.json",
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440002",
    title: "Cyber Drift",
    artist: "Neon Echo",
    description: "High-tempo electro",
    duration: 210,
    keyPosesCount: 22,
    videoUrl: null,
    audioUrl: "https://cdn.example.com/2.mp3",
    choreographyUrl: "https://cdn.example.com/2.json",
  },
];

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

test("resolveTrackPreviewUrl prefers videoUrl and falls back to audioUrl", () => {
  assert.equal(
    resolveTrackPreviewUrl({
      videoUrl: "https://cdn.example.com/1.mp4",
      audioUrl: "https://cdn.example.com/1.mp3",
    }),
    "https://cdn.example.com/1.mp4",
  );
  assert.equal(
    resolveTrackPreviewUrl({
      videoUrl: null,
      audioUrl: "https://cdn.example.com/2.mp3",
    }),
    "https://cdn.example.com/2.mp3",
  );
  assert.equal(
    resolveTrackPreviewUrl({ videoUrl: null, audioUrl: null }),
    null,
  );
});
