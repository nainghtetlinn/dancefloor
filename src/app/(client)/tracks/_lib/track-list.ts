import type { PublishedTrack } from "@/schemas/track";

/**
 * Filters tracks case-insensitively by `title` and `artist`.
 */
export function filterTracks<T extends PublishedTrack>(
  tracks: readonly T[],
  query: string,
): T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...tracks];
  return tracks.filter(
    (track) =>
      track.title.toLowerCase().includes(normalized) ||
      track.artist.toLowerCase().includes(normalized),
  );
}

/**
 * Formats a Track Creator's public display name, falling back to
 * `"Unknown Creator"` when missing or blank.
 */
export function formatCreatorName(
  creatorName: string | null | undefined,
): string {
  const trimmed = creatorName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Unknown Creator";
}

export interface PreviewState {
  activeTrackId: string | null;
  muted: boolean;
}

/**
 * Creates the initial audio preview state.
 */
export function createPreviewState(muted = false): PreviewState {
  return { activeTrackId: null, muted };
}

/**
 * Toggles preview playback for `trackId`, ensuring at most one track plays at a time.
 */
export function toggleTrackPreview(
  state: PreviewState,
  trackId: string,
): PreviewState {
  return {
    ...state,
    activeTrackId: state.activeTrackId === trackId ? null : trackId,
  };
}

/**
 * Updates the global mute flag on the preview state.
 */
export function setPreviewMuted(
  state: PreviewState,
  muted: boolean,
): PreviewState {
  return { ...state, muted };
}

/**
 * Stops any active preview playback.
 */
export function stopTrackPreview(state: PreviewState): PreviewState {
  return { ...state, activeTrackId: null };
}

/**
 * Returns true when a track preview is active and not globally muted.
 */
export function isPreviewAudible(state: PreviewState): boolean {
  return state.activeTrackId !== null && !state.muted;
}
