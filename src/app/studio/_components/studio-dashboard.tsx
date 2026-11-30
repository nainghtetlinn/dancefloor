"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { StudioTrack } from "@/schemas/track";
import { useDeleteTrack } from "../_hooks/use-delete-track";
import { useFetchStudioTracks } from "../_hooks/use-fetch-studio-tracks";
import { useUpdateTrackStatus } from "../_hooks/use-update-track-status";
import { EmptyTracks } from "./empty-tracks";
import { LimitReachedAlert } from "./limit-reached-alert";
import { LoadTracksFailedAlert } from "./load-tracks-failed-alert";
import { StudioTrackCard } from "./studio-track-card";
import { TrackCardSkeleton } from "./track-card-skeleton";

export function StudioDashboard() {
  const [trackPendingDelete, setTrackPendingDelete] =
    useState<StudioTrack | null>(null);
  const [updatingTrackId, setUpdatingTrackId] = useState<string | null>(null);

  const statusMutation = useUpdateTrackStatus({
    onMutate: ({ id }) => {
      setUpdatingTrackId(id);
    },
    onSuccess: (updatedTrack) => {
      toast.success(
        updatedTrack.status === "published"
          ? `"${updatedTrack.title}" published`
          : `"${updatedTrack.title}" moved to draft`,
      );
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Failed to update Track",
      );
    },
    onSettled: () => {
      setUpdatingTrackId(null);
    },
  });

  const deleteMutation = useDeleteTrack({
    onSuccess: (_, deletedTrack) => {
      setTrackPendingDelete(null);
      toast.success(`Deleted "${deletedTrack.title}"`);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete Track",
      );
    },
  });

  const { data, isLoading, isError, refetch } = useFetchStudioTracks();

  const tracks = data?.tracks ?? [];
  const quota = data?.quota;

  const canCreate = quota?.canCreate ?? false;
  const isNonAdmin = quota !== undefined && quota.limit !== null;
  const limitReached = isNonAdmin && !quota.canCreate;

  return (
    <div className="mx-auto w-full px-4 pt-20 pb-8 2xl:container lg:px-6">
      <header className="mb-8 flex flex-col gap-4 border-border border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <h2>My Tracks</h2>

        <div className="flex flex-wrap items-center gap-3">
          {isLoading ? (
            <Skeleton className="h-7 w-28" />
          ) : quota && quota.limit !== null ? (
            <Badge
              variant={limitReached ? "destructive" : "secondary"}
              className="h-7 px-3 font-mono text-xs tabular-nums"
            >
              {quota.count} / {quota.limit} Tracks
            </Badge>
          ) : null}

          {!isLoading && canCreate ? (
            <Button
              nativeButton={false}
              render={<Link href="/studio/create" />}
            >
              <Plus data-icon="inline-start" className="size-4" />
              Create Track
            </Button>
          ) : (
            <Button type="button" disabled>
              <Plus data-icon="inline-start" className="size-4" />
              Create Track
            </Button>
          )}
        </div>
      </header>

      {limitReached && quota && quota.limit !== null && (
        <LimitReachedAlert limit={quota.limit} count={quota.count} />
      )}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading your Tracks"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 3 }, (_, index) => (
            <TrackCardSkeleton key={index} />
          ))}
        </div>
      ) : isError ? (
        <LoadTracksFailedAlert refetch={refetch} />
      ) : tracks.length === 0 ? (
        <EmptyTracks canCreate={canCreate} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => (
            <StudioTrackCard
              key={track.id}
              track={track}
              isUpdating={updatingTrackId === track.id}
              isDeleting={deleteMutation.isPending}
              onToggleStatus={(id, status) => {
                statusMutation.mutate({ id, status });
              }}
              onRequestDelete={setTrackPendingDelete}
            />
          ))}
        </div>
      )}

      <Dialog
        open={trackPendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setTrackPendingDelete(null);
          }
        }}
      >
        <DialogContent showCloseButton={!deleteMutation.isPending}>
          <DialogHeader>
            <DialogTitle>Delete Track</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete{" "}
              <span className="font-medium text-foreground">
                {trackPendingDelete?.title}
              </span>
              ? This will remove the Track, its audio file, and its choreography
              data, and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setTrackPendingDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (trackPendingDelete) {
                  deleteMutation.mutate({
                    id: trackPendingDelete.id,
                    title: trackPendingDelete.title,
                  });
                }
              }}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Track"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
