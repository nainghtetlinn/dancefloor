"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Disc3, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Nav } from "@/app/(client)/_components/nav";
import { StageBackdrop } from "@/components/stage-backdrop";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import type { BrowseTracksQuery } from "@/schemas/track";
import { useHydratedSetting } from "@/stores/useSettingsStore";
import {
  browseTracksQueryKey,
  buildBrowseTracksUrl,
  clampBrowseTracksPage,
  createPreviewState,
  fetchBrowseTracks,
  getPaginationItems,
  parseBrowseTracksSearchParams,
  reconcilePreviewWithTracks,
  setPreviewMuted,
  stopTrackPreview,
  syncPreviewWithQueryChange,
  toggleTrackPreview,
  updateBrowseTracksQuery,
} from "../_lib/track-list";
import { TrackCard } from "./track-card";

const SEARCH_DEBOUNCE_MS = 300;

const SKELETON_IDS = [
  "track-skeleton-1",
  "track-skeleton-2",
  "track-skeleton-3",
  "track-skeleton-4",
  "track-skeleton-5",
  "track-skeleton-6",
] as const;

function clearDebounceTimer(
  timerRef: React.RefObject<ReturnType<typeof setTimeout> | null>,
) {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

function TrackCardSkeleton() {
  return (
    <div className="flex flex-col justify-between rounded-none border border-white/10 bg-[#141633]/80 p-5 backdrop-blur-md">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-14 rounded-none bg-white/10" />
          <Skeleton className="h-4 w-24 rounded-none bg-white/10" />
        </div>
        <Skeleton className="h-6 w-3/4 rounded-none bg-white/15" />
        <Skeleton className="mt-2 h-4 w-1/2 rounded-none bg-white/10" />
        <Skeleton className="mt-4 h-4 w-full rounded-none bg-white/10" />
        <Skeleton className="mt-1.5 h-4 w-5/6 rounded-none bg-white/10" />
      </div>
      <div className="mt-5">
        <Skeleton className="h-4 w-36 rounded-none bg-white/10" />
        <div className="mt-3 flex items-center justify-between gap-3 border-white/10 border-t pt-4">
          <Skeleton className="h-9 w-24 rounded-none bg-white/10" />
          <Skeleton className="h-9 w-24 rounded-full bg-primary/30" />
        </div>
      </div>
    </div>
  );
}

function TrackSkeletonGrid() {
  return (
    <div
      role="status"
      aria-label="Loading tracks"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {SKELETON_IDS.map((id) => (
        <TrackCardSkeleton key={id} />
      ))}
    </div>
  );
}

function TracksPageShell({
  searchSlot,
  children,
}: {
  searchSlot: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <StageBackdrop>
      <Nav />

      <main className="container mx-auto px-4 pt-24 pb-16 sm:px-6 lg:px-8 lg:pt-28">
        <header className="mb-8 border-white/10 border-b pb-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <h2>Select Track</h2>
            {searchSlot}
          </div>
        </header>

        {children}
      </main>
    </StageBackdrop>
  );
}

export function TracksScreenFallback() {
  return (
    <TracksPageShell
      searchSlot={
        <Skeleton className="h-10 w-full rounded-none bg-white/10 md:max-w-sm" />
      }
    >
      <TrackSkeletonGrid />
    </TracksPageShell>
  );
}

function normalizeVolume(musicVolume: number) {
  return Math.max(0, Math.min(1, musicVolume / 100));
}

function stopAudioElement(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.pause();
  audio.src = "";
}

interface StatusPanelProps {
  eyebrow: string;
  title: string;
  description: string;
  icon?: React.ReactNode;
  eyebrowClassName?: string;
  borderClassName?: string;
  action?: React.ReactNode;
}

function StatusPanel({
  eyebrow,
  title,
  description,
  icon,
  eyebrowClassName = "text-accent",
  borderClassName = "border-white/10",
  action,
}: StatusPanelProps) {
  return (
    <div
      className={`mx-auto max-w-md rounded-none border ${borderClassName} bg-[#141633]/80 p-10 text-center backdrop-blur-md`}
    >
      {icon}
      <p
        className={`font-mono text-xs uppercase tracking-[0.2em] ${eyebrowClassName}`}
      >
        {eyebrow}
      </p>
      <h2 className="mt-2 font-bold text-foreground text-xl">{title}</h2>
      <p className="mt-2 text-muted-foreground text-sm">{description}</p>
      {action}
    </div>
  );
}

export function TracksScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQuery = parseBrowseTracksSearchParams(searchParams);
  const { page, q: committedQuery } = urlQuery;

  const [searchInput, setSearchInput] = useState(committedQuery);
  const muted = useHydratedSetting((state) => state.muted, false);
  const musicVolume = useHydratedSetting((state) => state.musicVolume, 80);
  const [previewState, setPreviewState] = useState(() =>
    createPreviewState(muted),
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(muted);
  const musicVolumeRef = useRef(musicVolume);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevUrlQueryRef = useRef(urlQuery);
  const skipSyncQueryRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      clearDebounceTimer(searchDebounceRef);
    };
  }, []);

  // Stop active preview on page or search changes and keep search input synced with history
  useEffect(() => {
    const prevQuery = prevUrlQueryRef.current;
    if (prevQuery.page === page && prevQuery.q === committedQuery) {
      return;
    }
    const nextQuery = { page, q: committedQuery };
    const didQueryChange = prevQuery.q !== committedQuery;
    prevUrlQueryRef.current = nextQuery;
    setPreviewState((prev) =>
      syncPreviewWithQueryChange(prev, prevQuery, nextQuery),
    );

    if (!didQueryChange) {
      return;
    }

    const shouldSkipSync = skipSyncQueryRef.current === committedQuery;
    skipSyncQueryRef.current = null;
    if (shouldSkipSync) {
      return;
    }

    clearDebounceTimer(searchDebounceRef);
    setSearchInput(committedQuery);
  }, [page, committedQuery]);

  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: browseTracksQueryKey(urlQuery),
    queryFn: () => fetchBrowseTracks(urlQuery),
    placeholderData: keepPreviousData,
  });

  const tracks = data?.tracks ?? [];
  const total = data?.total ?? 0;
  const overallTotal = data?.overallTotal ?? 0;
  const totalPages = data?.totalPages ?? 0;

  const clampedPage =
    data && !isPlaceholderData ? clampBrowseTracksPage(page, totalPages) : page;
  const isRecoveringPage = clampedPage !== page;
  const currentHref = buildBrowseTracksUrl(pathname, urlQuery);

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

  // Auto-clamp out-of-range ?page= values back to the last valid page
  useEffect(() => {
    if (!isRecoveringPage) {
      return;
    }
    navigateQuery(
      "replace",
      updateBrowseTracksQuery(urlQuery, { page: clampedPage }),
      { scroll: false },
    );
  }, [clampedPage, isRecoveringPage, navigateQuery, urlQuery]);

  // Stop active audio preview if the previewed Track is absent from the returned Tracks
  useEffect(() => {
    if (!data || isPlaceholderData) {
      return;
    }
    setPreviewState((prev) => reconcilePreviewWithTracks(prev, data.tracks));
  }, [data, isPlaceholderData]);

  // Sync global mute state into preview state and active audio element without restarting playback
  useEffect(() => {
    mutedRef.current = muted;
    setPreviewState((prev) => setPreviewMuted(prev, muted));
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  // Sync music volume to active audio element without restarting playback
  useEffect(() => {
    musicVolumeRef.current = musicVolume;
    if (audioRef.current) {
      audioRef.current.volume = normalizeVolume(musicVolume);
    }
  }, [musicVolume]);

  // Manage single-active-track audio playback and cleanup
  useEffect(() => {
    const activeId = previewState.activeTrackId;
    if (!activeId) {
      stopAudioElement(audioRef.current);
      return;
    }

    const track = tracks.find((t) => t.id === activeId);
    if (!track) return;

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.pause();
    audio.src = track.audioUrl;
    audio.muted = mutedRef.current;
    audio.volume = normalizeVolume(musicVolumeRef.current);

    const handleEnded = () => {
      setPreviewState((prev) => stopTrackPreview(prev));
    };
    audio.addEventListener("ended", handleEnded);

    void audio.play().catch(() => {
      // Ignore autoplay/abort errors when switching tracks rapidly
    });

    return () => {
      audio.removeEventListener("ended", handleEnded);
    };
  }, [previewState.activeTrackId, tracks]);

  // Stop playback on unmount / route navigation
  useEffect(() => {
    return () => {
      stopAudioElement(audioRef.current);
      audioRef.current = null;
    };
  }, []);

  const handleTogglePreview = (trackId: string) => {
    setPreviewState((prev) => toggleTrackPreview(prev, trackId));
  };

  const navigateToPage = (targetPage: number) => {
    clearDebounceTimer(searchDebounceRef);
    if (searchInput.trim() !== committedQuery) {
      setSearchInput(committedQuery);
    }
    setPreviewState((prev) => stopTrackPreview(prev));
    navigateQuery(
      "push",
      updateBrowseTracksQuery(urlQuery, { page: targetPage }),
    );
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    clearDebounceTimer(searchDebounceRef);
    searchDebounceRef.current = setTimeout(() => {
      searchDebounceRef.current = null;
      navigateQuery(
        "replace",
        updateBrowseTracksQuery(urlQuery, { q: value }),
        {
          scroll: false,
        },
      );
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleClearSearch = () => {
    clearDebounceTimer(searchDebounceRef);
    setSearchInput("");
    setPreviewState((prev) => stopTrackPreview(prev));
    navigateQuery("replace", updateBrowseTracksQuery(urlQuery, { q: "" }), {
      scroll: false,
    });
  };

  const hasSearchInput = searchInput.trim().length > 0;
  const paginationItems = getPaginationItems(page, totalPages);
  const isPreviousDisabled = isPlaceholderData || page <= 1;
  const isNextDisabled = isPlaceholderData || page >= totalPages;

  const pageLinkProps = (targetPage: number, isDisabled = false) => ({
    href: isDisabled
      ? undefined
      : buildBrowseTracksUrl(
          pathname,
          updateBrowseTracksQuery(urlQuery, { page: targetPage }),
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

  return (
    <TracksPageShell
      searchSlot={
        <div className="relative w-full md:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 z-50 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search by title or artist..."
            aria-label="Search tracks by title or artist"
            className="h-10 rounded-none border-white/15 bg-[#141633]/80 pr-9 pl-9 text-foreground text-sm backdrop-blur-md placeholder:text-muted-foreground focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent"
          />
          {hasSearchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      }
    >
      {/* Content States */}
      {isLoading ||
      isRecoveringPage ||
      (isPlaceholderData && tracks.length === 0) ? (
        <TrackSkeletonGrid />
      ) : isError ? (
        <StatusPanel
          eyebrow="Signal Interrupted"
          eyebrowClassName="text-destructive"
          borderClassName="border-destructive/40"
          title="Could not load Tracks"
          description="Please check your connection and try again."
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => void refetch()}
              className="mt-5 h-9 rounded-none border-white/20 bg-white/[0.04] px-5 font-mono text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent"
            >
              Retry
            </Button>
          }
        />
      ) : overallTotal === 0 ? (
        <StatusPanel
          icon={
            <Disc3
              aria-hidden="true"
              className="mx-auto mb-3 size-9 text-accent/80"
            />
          }
          eyebrow="Stage Empty"
          title="No published Tracks yet"
          description="Check back soon once Creators publish new choreography to the floor."
        />
      ) : total === 0 ? (
        <StatusPanel
          icon={
            <Search
              aria-hidden="true"
              className="mx-auto mb-3 size-8 text-muted-foreground"
            />
          }
          eyebrow="No Matches"
          title="No Tracks found"
          description={`No published Tracks match "${committedQuery}".`}
          action={
            <Button
              type="button"
              variant="outline"
              onClick={handleClearSearch}
              className="mt-5 h-9 rounded-none border-white/20 bg-white/[0.04] px-5 font-mono text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent"
            >
              Clear search
            </Button>
          }
        />
      ) : tracks.length === 0 ? (
        <StatusPanel
          icon={
            <Disc3
              aria-hidden="true"
              className="mx-auto mb-3 size-9 text-accent/80"
            />
          }
          eyebrow="End of Catalog"
          title="No Tracks on this page"
          description="This page is beyond the available published Tracks."
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => navigateToPage(1)}
              className="mt-5 h-9 rounded-none border-white/20 bg-white/[0.04] px-5 font-mono text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent"
            >
              Go to page 1
            </Button>
          }
        />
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
              <TrackCard
                key={track.id}
                track={track}
                disabled={isPlaceholderData}
                isPreviewActive={previewState.activeTrackId === track.id}
                isMuted={previewState.muted}
                onTogglePreview={handleTogglePreview}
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
    </TracksPageShell>
  );
}
