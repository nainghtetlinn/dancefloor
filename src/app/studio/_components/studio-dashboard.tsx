"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Disc3, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { TrackStatus } from "@/db/schema";
import { deriveTrackQuota } from "@/lib/track-quota";
import type { StudioTrack, StudioTracksResponse } from "@/schemas/track";
import { StudioTrackCard } from "./studio-track-card";

const STUDIO_TRACKS_QUERY_KEY = ["studio-tracks"] as const;
const SKELETON_IDS = ["skeleton-1", "skeleton-2", "skeleton-3"] as const;

async function readErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? fallback;
}

async function fetchStudioTracks(): Promise<StudioTracksResponse> {
  const response = await fetch("/api/studio/tracks");
  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, "Failed to load your Tracks"),
    );
  }
  return (await response.json()) as StudioTracksResponse;
}

async function updateTrackStatus(params: {
  id: string;
  status: TrackStatus;
}): Promise<StudioTrack> {
  const response = await fetch(`/api/tracks/${params.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: params.status }),
  });

  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, "Failed to update Track status"),
    );
  }

  const data = (await response.json()) as { track: StudioTrack };
  return data.track;
}

async function deleteTrack(id: string): Promise<void> {
  const response = await fetch(`/api/tracks/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Failed to delete Track"));
  }
}

function StudioTrackSkeleton() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-4 w-24" />
        </div>
        <Skeleton className="mt-2 h-5 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
      </CardHeader>
      <CardFooter className="justify-between border-t">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-8 w-20" />
      </CardFooter>
    </Card>
  );
}

export function StudioDashboard() {
  const queryClient = useQueryClient();
  const [trackPendingDelete, setTrackPendingDelete] =
    useState<StudioTrack | null>(null);
  const [updatingTrackId, setUpdatingTrackId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: STUDIO_TRACKS_QUERY_KEY,
    queryFn: fetchStudioTracks,
  });

  const tracks = data?.tracks ?? [];
  const quota = data?.quota;

  const statusMutation = useMutation({
    mutationFn: updateTrackStatus,
    onMutate: ({ id }) => {
      setUpdatingTrackId(id);
    },
    onSuccess: (updatedTrack) => {
      queryClient.setQueryData<StudioTracksResponse>(
        STUDIO_TRACKS_QUERY_KEY,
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

  const deleteMutation = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => deleteTrack(id),
    onSuccess: (_data, deletedTrack) => {
      setTrackPendingDelete(null);
      queryClient.setQueryData<StudioTracksResponse>(
        STUDIO_TRACKS_QUERY_KEY,
        (current) => {
          if (!current) return current;
          const remaining = current.tracks.filter(
            (track) => track.id !== deletedTrack.id,
          );
          return {
            tracks: remaining,
            quota: deriveTrackQuota(
              remaining.length,
              current.quota.limit === null,
            ),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: STUDIO_TRACKS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["published-tracks"] });
      toast.success(`Deleted "${deletedTrack.title}"`);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete Track",
      );
    },
  });

  const canCreate = quota?.canCreate ?? false;
  const isNonAdmin = quota !== undefined && quota.limit !== null;
  const limitReached = isNonAdmin && !quota.canCreate;

  return (
    <div className="mx-auto w-full px-4 py-8 2xl:container lg:px-6">
      <header className="mb-8 flex flex-col gap-4 border-border border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-primary text-xs uppercase tracking-[0.2em]">
            Creator Studio
          </p>
          <h1 className="mt-1 font-bold text-2xl tracking-tight sm:text-3xl">
            My Tracks
          </h1>
          <p className="mt-1 text-muted-foreground text-sm">
            Manage your choreography library, toggle visibility, or remove
            Tracks.
          </p>
        </div>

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
        <Alert className="mb-6 border-destructive/40">
          <AlertCircle className="size-4 text-destructive" />
          <AlertTitle>
            Track limit reached ({quota.count} / {quota.limit} Tracks)
          </AlertTitle>
          <AlertDescription>
            Non-admin Creators can store up to {quota.limit} Tracks (draft and
            published combined). Delete an existing Track to free a slot before
            creating a new one.
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading your Tracks"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {SKELETON_IDS.map((id) => (
            <StudioTrackSkeleton key={id} />
          ))}
        </div>
      ) : isError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Could not load your Tracks</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>Please check your connection and try again.</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : tracks.length === 0 ? (
        <Card className="mx-auto max-w-md py-10 text-center">
          <CardHeader className="items-center">
            <Disc3
              aria-hidden="true"
              className="mx-auto mb-2 size-9 text-primary"
            />
            <CardTitle className="text-base">No Tracks yet</CardTitle>
            <CardDescription>
              Upload an audio track, record your choreography, and publish it to
              the floor.
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            {canCreate && (
              <Button
                nativeButton={false}
                render={<Link href="/studio/create" />}
              >
                <Plus data-icon="inline-start" className="size-4" />
                Create Track
              </Button>
            )}
          </CardFooter>
        </Card>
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
