import assert from "node:assert/strict";
import test from "node:test";
import type { PublishedTrack } from "@/schemas/track";
import {
  createPreviewState,
  filterTracks,
  formatCreatorName,
  isPreviewAudible,
  setPreviewMuted,
  stopTrackPreview,
  toggleTrackPreview,
} from "./track-list";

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

test("formatCreatorName returns trimmed display name or Unknown Creator fallback", () => {
  assert.equal(formatCreatorName("  Ada Lovelace  "), "Ada Lovelace");
  assert.equal(formatCreatorName(null), "Unknown Creator");
  assert.equal(formatCreatorName(undefined), "Unknown Creator");
  assert.equal(formatCreatorName(""), "Unknown Creator");
  assert.equal(formatCreatorName("   \t\n  "), "Unknown Creator");
});
