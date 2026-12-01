import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import {
  type AdminTrack,
  type AdminTrackStatusFilter,
  type AdminTracksQuery,
  type AdminTracksResponse,
  adminTrackStatusFilterSchema,
  adminTracksQuerySchema,
  adminTracksResponseSchema,
} from "@/schemas/track";

export const ADMIN_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.admin;

export type { AdminTrackStatusFilter };

export type PaginationItemValue = number | "ellipsis";
export type SearchParamsInput = Pick<URLSearchParams, "get"> | string;

function normalizePageParam(value: unknown, fallback = 1): number {
  const parsed = adminTracksQuerySchema.shape.page.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

function normalizeStatusFilter(
  value: unknown,
  fallback: AdminTrackStatusFilter = "all",
): AdminTrackStatusFilter {
  const parsed = adminTrackStatusFilterSchema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/**
 * Parses and normalizes browser URL search parameters for Admin Tracks
 * into safe query defaults (`page = 1`, `status = "all"`, `q = ""`).
 */
export function parseAdminTracksSearchParams(
  input: SearchParamsInput,
): AdminTracksQuery {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;

  return {
    page: normalizePageParam(params.get("page") ?? undefined),
    status: normalizeStatusFilter(params.get("status")),
    q: (params.get("q") ?? "").trim(),
  };
}

/**
 * Builds the TanStack Query cache key for a paginated Admin Tracks query.
 */
export function adminTracksQueryKey(params: AdminTracksQuery) {
  return [
    ...ADMIN_TRACKS_QUERY_KEY,
    { page: params.page, status: params.status, q: params.q },
  ] as const;
}

/**
 * Returns the primary display label for a Track's Creator, falling back from
 * display name to email to `createdBy`.
 */
export function formatCreatorLabel(
  track: Pick<AdminTrack, "creator" | "createdBy">,
): string {
  return track.creator.name ?? track.creator.email ?? track.createdBy;
}

/**
 * Serializes Admin Tracks query state into `URLSearchParams`, omitting default
 * values (`page = 1`, `status = "all"`, empty `q`).
 */
export function serializeAdminTracksSearchParams(
  params: Partial<AdminTracksQuery> = {},
): URLSearchParams {
  const page = normalizePageParam(params.page);
  const status = normalizeStatusFilter(params.status);
  const q = params.q?.trim() ?? "";

  const searchParams = new URLSearchParams();
  if (page > 1) {
    searchParams.set("page", String(page));
  }
  if (status !== "all") {
    searchParams.set("status", status);
  }
  if (q.length > 0) {
    searchParams.set("q", q);
  }

  return searchParams;
}

/**
 * Builds a clean URL path with serialized Admin Tracks query parameters,
 * omitting the query string when all values match defaults.
 */
export function buildAdminTracksUrl(
  basePath: string,
  params: Partial<AdminTracksQuery> = {},
): string {
  const queryString = serializeAdminTracksSearchParams(params).toString();
  return queryString.length > 0 ? `${basePath}?${queryString}` : basePath;
}

/**
 * Computes the next Admin Tracks query state, resetting `page` to `1` whenever
 * `status` or trimmed `q` changes, and normalizing `page` to a positive integer.
 */
export function updateAdminTracksQuery(
  current: AdminTracksQuery,
  patch: Partial<AdminTracksQuery>,
): AdminTracksQuery {
  const nextStatus =
    patch.status !== undefined
      ? normalizeStatusFilter(patch.status, current.status)
      : current.status;
  const nextQ = patch.q !== undefined ? patch.q.trim() : current.q;

  if (nextStatus !== current.status || nextQ !== current.q) {
    return {
      page: 1,
      status: nextStatus,
      q: nextQ,
    };
  }

  return {
    page:
      patch.page !== undefined ? normalizePageParam(patch.page) : current.page,
    status: nextStatus,
    q: nextQ,
  };
}

/**
 * Clamps `page` to `totalPages` whenever `totalPages >= 1` and `page > totalPages`,
 * normalizing non-positive values to `1`.
 */
export function clampAdminTracksPage(page: number, totalPages: number): number {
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
 * Computes the clamped target page after deleting a single Track from the
 * current result set so deleting the sole Track on the final page steps back
 * to the new last page.
 */
export function getPostDeleteAdminTracksPage(params: {
  page: number;
  total: number;
  pageSize: number;
}): number {
  const safeTotal = Number.isFinite(params.total)
    ? Math.max(0, Math.trunc(params.total))
    : 0;
  const nextTotal = Math.max(0, safeTotal - 1);
  const nextTotalPages =
    Number.isFinite(params.pageSize) && params.pageSize > 0
      ? Math.ceil(nextTotal / params.pageSize)
      : 0;
  return clampAdminTracksPage(params.page, nextTotalPages);
}

/**
 * Fetches a paginated, filtered page of Tracks across Creators for `/admin`.
 */
export async function fetchAdminTracks(
  params: Partial<AdminTracksQuery> = {},
): Promise<AdminTracksResponse> {
  const url = buildAdminTracksUrl("/api/admin/tracks", params);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to load Admin Tracks"),
    );
  }

  return adminTracksResponseSchema.parse(await response.json());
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
