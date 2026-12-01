"use client";

import { useQuery } from "@tanstack/react-query";
import type { StudioTracksResponse } from "@/schemas/track";

export const useFetchStudioTracks = () =>
  useQuery({
    queryKey: ["studio-tracks"],
    queryFn: async () => {
      const response = await fetch("/api/studio/tracks");

      if (!response.ok) {
        throw new Error("Failed to load your Tracks");
      }

      return (await response.json()) as StudioTracksResponse;
    },
  });
