"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { readApiErrorMessage } from "@/lib/track-api";
import {
  type BrowseTracksQuery,
  browseTracksResponseSchema,
} from "@/schemas/track";
import {
  buildBrowseTracksUrl,
  normalizeBrowseTracksQuery,
} from "../_lib/track-list";

/**
 * Fetches a paginated, searchable page of published Tracks for the Player browse screen.
 */
export function useFetchPublishedTracks(
  params: Partial<BrowseTracksQuery> = {},
) {
  const { page, q } = normalizeBrowseTracksQuery(params);

  return useQuery({
    queryKey: ["published-tracks", { page, q }],
    queryFn: async ({ signal }) => {
      const url = buildBrowseTracksUrl("/api/tracks", { page, q });
      const response = await fetch(url, { signal });

      if (!response.ok) {
        throw new Error(
          await readApiErrorMessage(response, "Failed to load Tracks"),
        );
      }

      return browseTracksResponseSchema.parse(await response.json());
    },
    placeholderData: keepPreviousData,
  });
}
