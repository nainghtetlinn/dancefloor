"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AlertCircle, Disc3, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { TrackStatus } from "@/db/schema";
import {
  deleteTrack,
  TRACK_QUERY_KEYS,
  updateTrackStatus,
} from "@/lib/track-api";
import { cn } from "@/lib/utils";
import type {
  AdminTrack,
  AdminTracksQuery,
  AdminTracksResponse,
} from "@/schemas/track";
import {
  ADMIN_TRACKS_QUERY_KEY,
  type AdminTrackStatusFilter,
  adminTracksQueryKey,
  buildAdminTracksUrl,
  clampAdminTracksPage,
  fetchAdminTracks,
  formatCreatorLabel,
  getPaginationItems,
  getPostDeleteAdminTracksPage,
  parseAdminTracksSearchParams,
  updateAdminTracksQuery,
} from "../_lib/admin-tracks";
import { AdminTrackCard } from "./admin-track-card";

const SEARCH_DEBOUNCE_MS = 300;

const SKELETON_IDS = [
  "admin-skeleton-1",
  "admin-skeleton-2",
  "admin-skeleton-3",
  "admin-skeleton-4",
  "admin-skeleton-5",
  "admin-skeleton-6",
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

function clearDebounceTimer(
  timerRef: React.RefObject<ReturnType<typeof setTimeout> | null>,
) {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

function AdminDashboardHeader({ badge }: { badge?: React.ReactNode }) {
  return (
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
      <div className="flex items-center gap-2">{badge}</div>
    </header>
  );
}

function AdminTrackSkeletonGrid() {
  return (
    <div
      role="status"
      aria-label="Loading Tracks for moderation"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {SKELETON_IDS.map((id) => (
        <AdminTrackSkeleton key={id} />
      ))}
    </div>
  );
}

export function AdminDashboardFallback() {
  return (
    <div className="mx-auto w-full px-4 py-8 2xl:container lg:px-6">
      <AdminDashboardHeader badge={<Skeleton className="h-7 w-24" />} />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-8 w-full sm:max-w-sm" />
        <Skeleton className="h-8 w-48" />
      </div>

      <AdminTrackSkeletonGrid />
    </div>
  );
}

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQuery = parseAdminTracksSearchParams(searchParams);
  const { page, status: statusFilter, q: committedQuery } = urlQuery;

  const [searchInput, setSearchInput] = useState(committedQuery);
  const [trackPendingDelete, setTrackPendingDelete] =
    useState<AdminTrack | null>(null);
  const [updatingTrackIds, setUpdatingTrackIds] = useState<Set<string>>(
    () => new Set(),
  );

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCommittedQueryRef = useRef(committedQuery);
  const skipSyncQueryRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      clearDebounceTimer(searchDebounceRef);
    };
  }, []);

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

  const activeQueryKey = adminTracksQueryKey(urlQuery);

  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: activeQueryKey,
    queryFn: () => fetchAdminTracks(urlQuery),
    placeholderData: keepPreviousData,
  });

  const tracks = data?.tracks ?? [];
  const total = data?.total ?? 0;
  const overallTotal = data?.overallTotal ?? 0;
  const totalPages = data?.totalPages ?? 0;

  const clampedPage =
    data && !isPlaceholderData ? clampAdminTracksPage(page, totalPages) : page;
  const isRecoveringPage = clampedPage !== page;
  const currentHref = buildAdminTracksUrl(pathname, urlQuery);

  const navigateQuery = useCallback(
    (
      mode: "push" | "replace",
      nextQuery: AdminTracksQuery,
      options?: { scroll?: boolean },
    ) => {
      const nextHref = buildAdminTracksUrl(pathname, nextQuery);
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

  useEffect(() => {
    if (!isRecoveringPage) {
      return;
    }
    navigateQuery(
      "replace",
      updateAdminTracksQuery(
        { page, status: statusFilter, q: committedQuery },
        { page: clampedPage },
      ),
      { scroll: false },
    );
  }, [
    clampedPage,
    committedQuery,
    isRecoveringPage,
    navigateQuery,
    page,
    statusFilter,
  ]);

  const statusMutation = useMutation({
    mutationFn: (params: { id: string; status: TrackStatus }) =>
      updateTrackStatus(params),
    onMutate: ({ id }) => {
      const queryKey = activeQueryKey;
      setUpdatingTrackIds((current) => {
        const next = new Set(current);
        next.add(id);
        return next;
      });
      return { queryKey };
    },
    onSuccess: (updatedTrack, _variables, context) => {
      queryClient.setQueryData<AdminTracksResponse>(
        context?.queryKey ?? activeQueryKey,
        (current) =>
          current
            ? {
                ...current,
                tracks: current.tracks.map((track) =>
                  track.id === updatedTrack.id
                    ? { ...track, status: updatedTrack.status }
                    : track,
                ),
              }
            : current,
      );
      void queryClient.invalidateQueries({
        queryKey: ADMIN_TRACKS_QUERY_KEY,
        refetchType: "none",
      });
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
    onMutate: () => ({
      query: urlQuery,
      response: !isPlaceholderData ? data : undefined,
    }),
    onSuccess: (_data, deletedTrack, context) => {
      setTrackPendingDelete(null);
      void queryClient.invalidateQueries({ queryKey: ADMIN_TRACKS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: TRACK_QUERY_KEYS.studio });
      void queryClient.invalidateQueries({
        queryKey: TRACK_QUERY_KEYS.published,
      });
      toast.success(`Deleted "${deletedTrack.title}"`);

      if (context?.response) {
        const nextPage = getPostDeleteAdminTracksPage({
          page: context.query.page,
          total: context.response.total,
          pageSize: context.response.pageSize,
        });
        if (nextPage !== context.query.page) {
          navigateQuery(
            "replace",
            updateAdminTracksQuery(context.query, { page: nextPage }),
            { scroll: false },
          );
        }
      }
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete Track",
      );
    },
  });

  const hasActiveFilters = committedQuery.length > 0 || statusFilter !== "all";
  const trackWord = overallTotal === 1 ? "Track" : "Tracks";
  const countLabel = hasActiveFilters
    ? `${total} / ${overallTotal} ${trackWord}`
    : `${overallTotal} ${trackWord}`;
  const paginationItems = getPaginationItems(page, totalPages);
  const isPreviousDisabled = isPlaceholderData || page <= 1;
  const isNextDisabled = isPlaceholderData || page >= totalPages;

  const navigateToPage = (targetPage: number) => {
    clearDebounceTimer(searchDebounceRef);
    if (searchInput.trim() !== committedQuery) {
      setSearchInput(committedQuery);
    }
    navigateQuery(
      "push",
      updateAdminTracksQuery(urlQuery, { page: targetPage }),
    );
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    clearDebounceTimer(searchDebounceRef);
    searchDebounceRef.current = setTimeout(() => {
      searchDebounceRef.current = null;
      navigateQuery("replace", updateAdminTracksQuery(urlQuery, { q: value }), {
        scroll: false,
      });
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleClearSearch = () => {
    clearDebounceTimer(searchDebounceRef);
    setSearchInput("");
    navigateQuery("replace", updateAdminTracksQuery(urlQuery, { q: "" }), {
      scroll: false,
    });
  };

  const handleStatusChange = (nextStatus: AdminTrackStatusFilter) => {
    clearDebounceTimer(searchDebounceRef);
    navigateQuery(
      "push",
      updateAdminTracksQuery(urlQuery, {
        status: nextStatus,
        q: searchInput,
      }),
      { scroll: false },
    );
  };

  const pageLinkProps = (targetPage: number, isDisabled = false) => ({
    href: isDisabled
      ? undefined
      : buildAdminTracksUrl(
          pathname,
          updateAdminTracksQuery(urlQuery, { page: targetPage }),
        ),
    "aria-disabled": isDisabled || undefined,
    tabIndex: isDisabled ? -1 : undefined,
    className: cn(isDisabled && "pointer-events-none opacity-50"),
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      if (!isDisabled && targetPage !== page) {
        navigateToPage(targetPage);
      }
    },
  });

  const resetFilters = () => {
    clearDebounceTimer(searchDebounceRef);
    setSearchInput("");
    navigateQuery(
      "push",
      updateAdminTracksQuery(urlQuery, { status: "all", q: "" }),
      { scroll: false },
    );
  };

  return (
    <div className="mx-auto w-full px-4 py-8 2xl:container lg:px-6">
      <AdminDashboardHeader
        badge={
          isLoading ? (
            <Skeleton className="h-7 w-24" />
          ) : !isError ? (
            <Badge
              variant="secondary"
              aria-live="polite"
              className="h-7 px-3 font-mono text-xs tabular-nums"
            >
              {countLabel}
            </Badge>
          ) : null
        }
      />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Search by title or description..."
            aria-label="Search Tracks by title or description"
            className="h-8 pr-8 pl-8"
          />
          {searchInput.length > 0 && (
            <button
              type="button"
              onClick={handleClearSearch}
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
              handleStatusChange(nextStatus);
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

      {isLoading ||
      isRecoveringPage ||
      (isPlaceholderData && tracks.length === 0) ? (
        <AdminTrackSkeletonGrid />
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
      ) : overallTotal === 0 ? (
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
      ) : total === 0 ? (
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
      ) : tracks.length === 0 ? (
        <div className="mx-auto flex max-w-sm flex-col items-center py-16 text-center">
          <Disc3
            aria-hidden="true"
            className="mb-3 size-8 text-muted-foreground"
          />
          <h2 className="font-semibold text-base">No Tracks on this page</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            This page is beyond the available moderation results.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigateToPage(1)}
            className="mt-4"
          >
            Go to page 1
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          <div
            aria-busy={isPlaceholderData || undefined}
            className={cn(
              "grid grid-cols-1 gap-4 transition-opacity md:grid-cols-2 lg:grid-cols-3",
              isPlaceholderData && "pointer-events-none opacity-60",
            )}
          >
            {tracks.map((track) => (
              <AdminTrackCard
                key={track.id}
                track={track}
                disabled={isPlaceholderData}
                isUpdating={updatingTrackIds.has(track.id)}
                isDeleting={deleteMutation.isPending}
                onToggleStatus={(id, status) => {
                  statusMutation.mutate({ id, status });
                }}
                onRequestDelete={setTrackPendingDelete}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <Pagination aria-busy={isPlaceholderData || undefined}>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    {...pageLinkProps(page - 1, isPreviousDisabled)}
                  />
                </PaginationItem>

                {paginationItems.map((item, index) =>
                  item === "ellipsis" ? (
                    <PaginationItem key={`ellipsis-${index}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={item}>
                      <PaginationLink
                        {...pageLinkProps(item, isPlaceholderData)}
                        isActive={item === page}
                      >
                        {item}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}

                <PaginationItem>
                  <PaginationNext
                    {...pageLinkProps(page + 1, isNextDisabled)}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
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
