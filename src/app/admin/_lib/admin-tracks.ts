import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import {
  type AdminTrack,
  type AdminTrackStatusFilter,
  type AdminTracksQuery,
  type AdminTracksResponse,
  adminTracksResponseSchema,
} from "@/schemas/track";

export const ADMIN_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.admin;

export type { AdminTrackStatusFilter };

export type PaginationItemValue = number | "ellipsis";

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
 * Fetches a paginated, filtered page of Tracks across Creators for `/admin`.
 */
export async function fetchAdminTracks(
  params: Partial<AdminTracksQuery> = {},
): Promise<AdminTracksResponse> {
  const page = params.page ?? 1;
  const status = params.status ?? "all";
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

  const queryString = searchParams.toString();
  const url =
    queryString.length > 0
      ? `/api/admin/tracks?${queryString}`
      : "/api/admin/tracks";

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
