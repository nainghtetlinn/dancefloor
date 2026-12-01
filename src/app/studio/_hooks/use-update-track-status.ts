"use client";

import {
  type UseMutationOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { TrackStatus } from "@/db/schema";
import type { StudioTrack, StudioTracksResponse } from "@/schemas/track";

export const useUpdateTrackStatus = (
  options?: Omit<
    UseMutationOptions<StudioTrack, Error, { id: string; status: TrackStatus }>,
    "mutationFn"
  >,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    ...options,

    mutationFn: async (params) => {
      const response = await fetch(`/api/tracks/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: params.status }),
      });

      if (!response.ok) {
        throw new Error("Failed to update Track status");
      }

      const data = (await response.json()) as { track: StudioTrack };
      return data.track;
    },

    onSuccess: (updatedTrack, ...props) => {
      queryClient.setQueryData<StudioTracksResponse>(
        ["studio-tracks"],
        (current) => {
          if (!current) return current;
          return {
            ...current,
            tracks: current.tracks.map((track) =>
              track.id === updatedTrack.id ? updatedTrack : track,
            ),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ["published-tracks"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-tracks"] });
      options?.onSuccess?.(updatedTrack, ...props);
    },
  });
};
