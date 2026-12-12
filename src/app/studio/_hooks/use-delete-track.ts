"use client";

import {
  type UseMutationOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { StudioTracksResponse } from "@/schemas/track";

export const useDeleteTrack = (
  options?: Omit<
    UseMutationOptions<void, Error, { id: string; title: string }>,
    "mutationFn"
  >,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    ...options,

    mutationFn: async (params) => {
      const response = await fetch(`/api/tracks/${params.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete Track");
      }
    },

    onSuccess: (_data, deletedTrack, ...props) => {
      queryClient.setQueryData<StudioTracksResponse>(
        ["studio-tracks"],
        (current) => {
          if (!current) return current;
          const remaining = current.tracks.filter(
            (track) => track.id !== deletedTrack.id,
          );
          return {
            tracks: remaining,
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ["studio-tracks"] });
      void queryClient.invalidateQueries({ queryKey: ["published-tracks"] });
      options?.onSuccess?.(_data, deletedTrack, ...props);
    },
  });
};
