import {
  type BrowseTracksQuery,
  browseTracksQuerySchema,
} from "@/schemas/track";

export type PaginationItemValue = number | "ellipsis";
export type SearchParamsInput = Pick<URLSearchParams, "get"> | string;

function normalizePageParam(value: unknown, fallback = 1): number {
  const parsed = browseTracksQuerySchema.shape.page.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/**
 * Normalizes partial published Tracks query input into safe defaults (`page = 1`, `q = ""`).
 */
export function normalizeBrowseTracksQuery(
  params: Partial<BrowseTracksQuery> = {},
): BrowseTracksQuery {
  return {
    page: normalizePageParam(params.page),
    q: params.q?.trim() ?? "",
  };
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
  const { page, q } = normalizeBrowseTracksQuery(params);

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
 * Formats a Track Creator's public display name, falling back to
 * `"Unknown Creator"` when missing or blank.
 */
export function formatCreatorName(
  creatorName: string | null | undefined,
): string {
  const trimmed = creatorName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Unknown Creator";
}
