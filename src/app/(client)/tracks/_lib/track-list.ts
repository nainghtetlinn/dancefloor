import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import {
  type BrowseTrack,
  type BrowseTracksQuery,
  type BrowseTracksResponse,
  browseTracksResponseSchema,
} from "@/schemas/track";

export const PUBLISHED_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.published;

export type SearchParamsInput = Pick<URLSearchParams, "get"> | string;

/**
 * Parses and normalizes browser URL search parameters for published Tracks
 * into safe query defaults (`q = ""`).
 */
export function parseBrowseTracksSearchParams(
  input: SearchParamsInput,
): BrowseTracksQuery {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return {
    q: (params.get("q") ?? "").trim(),
  };
}

/**
 * Serializes published Tracks query state into `URLSearchParams`, omitting
 * empty `q`.
 */
export function serializeBrowseTracksSearchParams(
  params: Partial<BrowseTracksQuery> = {},
): URLSearchParams {
  const q = params.q?.trim() ?? "";
  const searchParams = new URLSearchParams();
  if (q.length > 0) {
    searchParams.set("q", q);
  }
  return searchParams;
}

/**
 * Builds a clean URL path with serialized published Tracks query parameters,
 * omitting the query string when all values match defaults.
 */
export function buildBrowseTracksUrl(
  basePath: string,
  params: Partial<BrowseTracksQuery> = {},
): string {
  const queryString = serializeBrowseTracksSearchParams(params).toString();
  return queryString.length > 0 ? `${basePath}?${queryString}` : basePath;
}

/**
 * Builds the TanStack Query cache key for a published Tracks browse query.
 */
export function browseTracksQueryKey(params: BrowseTracksQuery) {
  return [...PUBLISHED_TRACKS_QUERY_KEY, { q: params.q }] as const;
}

/**
 * Fetches published Tracks from `/api/tracks` for the given search query.
 */
export async function fetchBrowseTracks(
  params: Partial<BrowseTracksQuery> = {},
): Promise<BrowseTracksResponse> {
  const url = buildBrowseTracksUrl("/api/tracks", params);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to load Tracks"),
    );
  }

  return browseTracksResponseSchema.parse(await response.json());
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
