"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowseTracksQuery } from "@/schemas/track";
import {
  buildBrowseTracksUrl,
  parseBrowseTracksSearchParams,
  updateBrowseTracksQuery,
} from "../_lib/track-list";

const SEARCH_DEBOUNCE_MS = 300;

function clearDebounceTimer(
  timerRef: React.RefObject<ReturnType<typeof setTimeout> | null>,
) {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

/**
 * Synchronizes published Tracks search/pagination URL query parameters with
 * debounced search input and Next.js router navigation.
 */
export function useTracksQueryParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQuery = parseBrowseTracksSearchParams(searchParams);
  const { page, q: committedQuery } = urlQuery;

  const [searchInput, setSearchInput] = useState(committedQuery);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCommittedQueryRef = useRef(committedQuery);
  const skipSyncQueryRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      clearDebounceTimer(searchDebounceRef);
    };
  }, []);

  // Keep search input synchronized with browser history changes
  useEffect(() => {
    if (prevCommittedQueryRef.current === committedQuery) {
      return;
    }
    prevCommittedQueryRef.current = committedQuery;

    const shouldSkipSync = skipSyncQueryRef.current === committedQuery;
    skipSyncQueryRef.current = null;
    if (shouldSkipSync) {
      return;
    }

    clearDebounceTimer(searchDebounceRef);
    setSearchInput(committedQuery);
  }, [committedQuery]);

  const currentHref = buildBrowseTracksUrl(pathname, {
    page,
    q: committedQuery,
  });

  const navigateQuery = useCallback(
    (
      mode: "push" | "replace",
      nextQuery: BrowseTracksQuery,
      options?: { scroll?: boolean },
    ) => {
      const nextHref = buildBrowseTracksUrl(pathname, nextQuery);
      if (nextHref === currentHref) {
        return;
      }
      if (mode === "replace") {
        skipSyncQueryRef.current =
          nextQuery.q !== committedQuery ? nextQuery.q : null;
        router.replace(nextHref, options);
      } else {
        skipSyncQueryRef.current = null;
        router.push(nextHref, options);
      }
    },
    [committedQuery, currentHref, pathname, router],
  );

  const navigateToPage = useCallback(
    (targetPage: number) => {
      clearDebounceTimer(searchDebounceRef);
      if (searchInput.trim() !== committedQuery) {
        setSearchInput(committedQuery);
      }
      navigateQuery(
        "push",
        updateBrowseTracksQuery(
          { page, q: committedQuery },
          { page: targetPage },
        ),
      );
    },
    [committedQuery, navigateQuery, page, searchInput],
  );

  const replacePage = useCallback(
    (targetPage: number) => {
      navigateQuery(
        "replace",
        updateBrowseTracksQuery(
          { page, q: committedQuery },
          { page: targetPage },
        ),
        { scroll: false },
      );
    },
    [committedQuery, navigateQuery, page],
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      clearDebounceTimer(searchDebounceRef);
      searchDebounceRef.current = setTimeout(() => {
        searchDebounceRef.current = null;
        navigateQuery(
          "replace",
          updateBrowseTracksQuery({ page, q: committedQuery }, { q: value }),
          { scroll: false },
        );
      }, SEARCH_DEBOUNCE_MS);
    },
    [committedQuery, navigateQuery, page],
  );

  const clearSearch = useCallback(() => {
    clearDebounceTimer(searchDebounceRef);
    setSearchInput("");
    navigateQuery(
      "replace",
      updateBrowseTracksQuery({ page, q: committedQuery }, { q: "" }),
      { scroll: false },
    );
  }, [committedQuery, navigateQuery, page]);

  const buildPageHref = useCallback(
    (targetPage: number) =>
      buildBrowseTracksUrl(
        pathname,
        updateBrowseTracksQuery(
          { page, q: committedQuery },
          { page: targetPage },
        ),
      ),
    [committedQuery, page, pathname],
  );

  return {
    urlQuery: { page, q: committedQuery },
    page,
    committedQuery,
    searchInput,
    navigateToPage,
    replacePage,
    handleSearchChange,
    clearSearch,
    buildPageHref,
  };
}
