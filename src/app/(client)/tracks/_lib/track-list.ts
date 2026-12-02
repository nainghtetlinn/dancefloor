import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import {
  type BrowseTrack,
  type BrowseTracksQuery,
  type BrowseTracksResponse,
  browseTracksQuerySchema,
  browseTracksResponseSchema,
} from "@/schemas/track";

export const PUBLISHED_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.published;

export type PaginationItemValue = number | "ellipsis";
export type SearchParamsInput = Pick<URLSearchParams, "get"> | string;

function normalizePageParam(value: unknown, fallback = 1): number {
  const parsed = browseTracksQuerySchema.shape.page.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/**
 * Parses and normalizes browser URL search parameters for published Tracks
 * into safe query defaults (`page = 1`, `q = ""`).
 */
export function parseBrowseTracksSearchParams(
  input: SearchParamsInput,
): BrowseTracksQuery {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return {
    page: normalizePageParam(params.get("page") ?? undefined),
    q: (params.get("q") ?? "").trim(),
  };
}

/**
 * Serializes published Tracks query state into `URLSearchParams`, omitting
 * default values (`page = 1`, empty `q`).
 */
export function serializeBrowseTracksSearchParams(
  params: Partial<BrowseTracksQuery> = {},
): URLSearchParams {
  const page = normalizePageParam(params.page);
  const q = params.q?.trim() ?? "";

  const searchParams = new URLSearchParams();
  if (page > 1) {
    searchParams.set("page", String(page));
  }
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
 * Builds the TanStack Query cache key for a paginated published Tracks query.
 */
export function browseTracksQueryKey(params: BrowseTracksQuery) {
  return [
    ...PUBLISHED_TRACKS_QUERY_KEY,
    { page: params.page, q: params.q },
  ] as const;
}

/**
 * Computes the next published Tracks query state, resetting `page` to `1`
 * whenever trimmed `q` changes, and normalizing `page` to a positive integer.
 */
export function updateBrowseTracksQuery(
  current: BrowseTracksQuery,
  patch: Partial<BrowseTracksQuery>,
): BrowseTracksQuery {
  const nextQ = patch.q !== undefined ? patch.q.trim() : current.q;

  if (nextQ !== current.q) {
    return {
      page: 1,
      q: nextQ,
    };
  }

  return {
    page:
      patch.page !== undefined ? normalizePageParam(patch.page) : current.page,
    q: nextQ,
  };
}

/**
 * Clamps `page` to `totalPages` whenever `totalPages >= 1` and `page > totalPages`,
 * normalizing non-positive values to `1`.
 */
export function clampBrowseTracksPage(
  page: number,
  totalPages: number,
): number {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1;
  const safeTotalPages = Number.isFinite(totalPages)
    ? Math.max(0, Math.trunc(totalPages))
    : 0;
  if (safeTotalPages >= 1 && safePage > safeTotalPages) {
    return safeTotalPages;
  }
  return safePage;
}

/**
 * Computes numbered pagination items (`1`, siblings, `totalPages`, and
 * `"ellipsis"` markers) without replacing a single hidden page with an ellipsis.
 */
export function getPaginationItems(
  currentPage: number,
  totalPages: number,
): PaginationItemValue[] {
  if (totalPages <= 0) {
    return [];
  }
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const safePage = Math.min(Math.max(Math.trunc(currentPage), 1), totalPages);
  const candidatePages = [
    1,
    safePage - 1,
    safePage,
    safePage + 1,
    totalPages,
  ].filter((page) => page >= 1 && page <= totalPages);

  const uniqueSortedPages = Array.from(new Set(candidatePages)).sort(
    (a, b) => a - b,
  );

  const items: PaginationItemValue[] = [];
  for (let i = 0; i < uniqueSortedPages.length; i += 1) {
    const page = uniqueSortedPages[i]!;
    const prev = uniqueSortedPages[i - 1];
    if (prev !== undefined) {
      const gap = page - prev;
      if (gap === 2) {
        items.push(prev + 1);
      } else if (gap > 2) {
        items.push("ellipsis");
      }
    }
    items.push(page);
  }

  return items;
}

/**
 * Fetches a paginated, filtered page of published Tracks from `/api/tracks`.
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
