import type { BrowseTrack, BrowseTracksQuery } from "@/schemas/track";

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
 * Stops active preview playback whenever the browse `page` or `q` query changes.
 */
export function syncPreviewWithQueryChange(
  state: PreviewState,
  prevQuery: BrowseTracksQuery,
  nextQuery: BrowseTracksQuery,
): PreviewState {
  if (prevQuery.page === nextQuery.page && prevQuery.q === nextQuery.q) {
    return state;
  }
  return stopTrackPreview(state);
}

/**
 * Stops active preview playback if the active Track is absent from `tracks`.
 */
export function reconcilePreviewWithTracks(
  state: PreviewState,
  tracks: readonly Pick<BrowseTrack, "id">[],
): PreviewState {
  if (!state.activeTrackId) {
    return state;
  }
  if (tracks.some((track) => track.id === state.activeTrackId)) {
    return state;
  }
  return stopTrackPreview(state);
}

/**
 * Returns true when a track preview is active and not globally muted.
 */
export function isPreviewAudible(state: PreviewState): boolean {
  return state.activeTrackId !== null && !state.muted;
}

/**
 * Resolves the media URL used for Track browsing hover/button audio preview,
 * preferring the Track's `.mp4` `videoUrl` and falling back to legacy `audioUrl`.
 */
export function resolveTrackPreviewUrl(
  track: Pick<BrowseTrack, "videoUrl" | "audioUrl">,
): string | null {
  return track.videoUrl ?? track.audioUrl ?? null;
}
