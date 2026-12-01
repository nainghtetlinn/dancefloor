"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Disc3, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { TrackStatus } from "@/db/schema";
import {
  deleteTrack,
  TRACK_QUERY_KEYS,
  updateTrackStatus,
} from "@/lib/track-api";
import type { AdminTrack } from "@/schemas/track";
import {
  ADMIN_TRACKS_QUERY_KEY,
  type AdminTrackStatusFilter,
  fetchAdminTracks,
  filterAdminTracks,
  formatCreatorLabel,
} from "../_lib/admin-tracks";
import { AdminTrackCard } from "./admin-track-card";

const SKELETON_IDS = [
  "admin-skeleton-1",
  "admin-skeleton-2",
  "admin-skeleton-3",
] as const;

const STATUS_OPTIONS: ReadonlyArray<{
  value: AdminTrackStatusFilter;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Draft" },
];

function isAdminTrackStatusFilter(
  value: string,
): value is AdminTrackStatusFilter {
  return value === "all" || value === "published" || value === "draft";
}

function AdminTrackSkeleton() {
  return (
    <Card className="justify-between">
      <CardHeader className="border-b">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-8 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-9 w-full" />
      </CardContent>
      <CardFooter className="justify-between border-t">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-8 w-20" />
      </CardFooter>
    </Card>
  );
}

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<AdminTrackStatusFilter>("all");
  const [trackPendingDelete, setTrackPendingDelete] =
    useState<AdminTrack | null>(null);
  const [updatingTrackIds, setUpdatingTrackIds] = useState<Set<string>>(
    () => new Set(),
  );

  const {
    data: tracks = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ADMIN_TRACKS_QUERY_KEY,
    queryFn: fetchAdminTracks,
  });

  const filteredTracks = useMemo(
    () =>
      filterAdminTracks(tracks, {
        query: searchQuery,
        status: statusFilter,
      }),
    [tracks, searchQuery, statusFilter],
  );

  const statusMutation = useMutation({
    mutationFn: (params: { id: string; status: TrackStatus }) =>
      updateTrackStatus(params),
    onMutate: ({ id }) => {
      setUpdatingTrackIds((current) => {
        const next = new Set(current);
        next.add(id);
        return next;
      });
    },
    onSuccess: (updatedTrack) => {
      queryClient.setQueryData<AdminTrack[]>(
        ADMIN_TRACKS_QUERY_KEY,
        (current) =>
          current?.map((track) =>
            track.id === updatedTrack.id
              ? { ...track, status: updatedTrack.status }
              : track,
          ) ?? current,
      );
      void queryClient.invalidateQueries({
        queryKey: TRACK_QUERY_KEYS.published,
      });
      void queryClient.invalidateQueries({ queryKey: TRACK_QUERY_KEYS.studio });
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
    onSettled: (_data, _error, { id }) => {
      setUpdatingTrackIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => deleteTrack(id),
    onSuccess: (_data, deletedTrack) => {
      setTrackPendingDelete(null);
      queryClient.setQueryData<AdminTrack[]>(
        ADMIN_TRACKS_QUERY_KEY,
        (current) =>
          current?.filter((track) => track.id !== deletedTrack.id) ?? current,
      );
      void queryClient.invalidateQueries({ queryKey: ADMIN_TRACKS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: TRACK_QUERY_KEYS.studio });
      void queryClient.invalidateQueries({
        queryKey: TRACK_QUERY_KEYS.published,
      });
      toast.success(`Deleted "${deletedTrack.title}"`);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete Track",
      );
    },
  });

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== "all";
  const trackWord = tracks.length === 1 ? "Track" : "Tracks";
  const countLabel = hasActiveFilters
    ? `${filteredTracks.length} / ${tracks.length} ${trackWord}`
    : `${tracks.length} ${trackWord}`;

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
  };

  return (
    <div className="mx-auto w-full px-4 py-8 2xl:container lg:px-6">
      <header className="mb-6 flex flex-col gap-4 border-border border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-bold text-2xl tracking-tight sm:text-3xl">
            Admin Moderation
          </h1>
          <p className="mt-1 text-muted-foreground text-sm">
            Review Tracks across all Creators, toggle visibility, or permanently
            remove Tracks.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isLoading ? (
            <Skeleton className="h-7 w-24" />
          ) : !isError ? (
            <Badge
              variant="secondary"
              aria-live="polite"
              className="h-7 px-3 font-mono text-xs tabular-nums"
            >
              {countLabel}
            </Badge>
          ) : null}
        </div>
      </header>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search by title or description..."
            aria-label="Search Tracks by title or description"
            className="h-8 pr-8 pl-8"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <ToggleGroup
          aria-label="Filter Tracks by status"
          variant="outline"
          spacing={0}
          value={[statusFilter]}
          onValueChange={(nextValues) => {
            const nextStatus = nextValues[0];
            if (nextStatus && isAdminTrackStatusFilter(nextStatus)) {
              setStatusFilter(nextStatus);
            }
          }}
        >
          {STATUS_OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="h-8 px-3 text-xs"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading Tracks for moderation"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {SKELETON_IDS.map((id) => (
            <AdminTrackSkeleton key={id} />
          ))}
        </div>
      ) : isError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Could not load Tracks</AlertTitle>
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
        <div className="mx-auto flex max-w-sm flex-col items-center py-16 text-center">
          <Disc3
            aria-hidden="true"
            className="mb-3 size-8 text-muted-foreground"
          />
          <h2 className="font-semibold text-base">No Tracks uploaded yet</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            Tracks created by Creators in Studio will appear here for
            moderation.
          </p>
        </div>
      ) : filteredTracks.length === 0 ? (
        <div className="mx-auto flex max-w-sm flex-col items-center py-16 text-center">
          <Search
            aria-hidden="true"
            className="mb-3 size-8 text-muted-foreground"
          />
          <h2 className="font-semibold text-base">No matching Tracks</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            No Tracks match the current title/description search and status
            filter.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resetFilters}
            className="mt-4"
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredTracks.map((track) => (
            <AdminTrackCard
              key={track.id}
              track={track}
              isUpdating={updatingTrackIds.has(track.id)}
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
              {trackPendingDelete
                ? ` by ${formatCreatorLabel(trackPendingDelete)}`
                : ""}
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
