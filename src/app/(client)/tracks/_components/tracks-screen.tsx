"use client";

import { Disc3, Search, X } from "lucide-react";
import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useFetchPublishedTracks } from "../_hooks/use-fetch-published-tracks";
import { useTrackPreview } from "../_hooks/use-track-preview";
import { useTracksQueryParams } from "../_hooks/use-tracks-query-params";
import { clampBrowseTracksPage } from "../_lib/track-list";
import { TrackCard } from "./track-card";
import { TracksPagination } from "./tracks-pagination";
import { TrackSkeletonGrid, TracksPageShell } from "./tracks-shell";
import { TracksStatusPanel } from "./tracks-status-panel";

export function TracksScreen() {
  const {
    urlQuery,
    page,
    committedQuery,
    searchInput,
    navigateToPage,
    replacePage,
    handleSearchChange,
    clearSearch,
    buildPageHref,
  } = useTracksQueryParams();

  const { data, isLoading, isError, isPlaceholderData, refetch } =
    useFetchPublishedTracks(urlQuery);

  const tracks = data?.tracks ?? [];
  const total = data?.total ?? 0;
  const overallTotal = data?.overallTotal ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const hasSettledData = Boolean(data && !isPlaceholderData);

  const { activeTrackId, muted, togglePreview, stopPreview } = useTrackPreview({
    tracks,
    query: urlQuery,
    hasSettledData,
  });

  const clampedPage = hasSettledData
    ? clampBrowseTracksPage(page, totalPages)
    : page;
  const isRecoveringPage = clampedPage !== page;

  // Auto-clamp out-of-range ?page= values back to the last valid page
  useEffect(() => {
    if (!isRecoveringPage) {
      return;
    }
    replacePage(clampedPage);
  }, [clampedPage, isRecoveringPage, replacePage]);

  const handlePageChange = (targetPage: number) => {
    stopPreview();
    navigateToPage(targetPage);
  };

  const handleClearSearch = () => {
    stopPreview();
    clearSearch();
  };

  const hasSearchInput = searchInput.trim().length > 0;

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
      {isLoading ||
      isRecoveringPage ||
      (isPlaceholderData && tracks.length === 0) ? (
        <TrackSkeletonGrid />
      ) : isError ? (
        <TracksStatusPanel
          eyebrow="Signal Interrupted"
          eyebrowClassName="text-destructive"
          borderClassName="border-destructive/40"
          title="Could not load Tracks"
          description="Please check your connection and try again."
          actionLabel="Retry"
          onAction={() => void refetch()}
        />
      ) : overallTotal === 0 ? (
        <TracksStatusPanel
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
        <TracksStatusPanel
          icon={
            <Search
              aria-hidden="true"
              className="mx-auto mb-3 size-8 text-muted-foreground"
            />
          }
          eyebrow="No Matches"
          title="No Tracks found"
          description={`No published Tracks match "${committedQuery}".`}
          actionLabel="Clear search"
          onAction={handleClearSearch}
        />
      ) : tracks.length === 0 ? (
        <TracksStatusPanel
          icon={
            <Disc3
              aria-hidden="true"
              className="mx-auto mb-3 size-9 text-accent/80"
            />
          }
          eyebrow="End of Catalog"
          title="No Tracks on this page"
          description="This page is beyond the available published Tracks."
          actionLabel="Go to page 1"
          onAction={() => handlePageChange(1)}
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
                isPreviewActive={activeTrackId === track.id}
                isMuted={muted}
                onTogglePreview={togglePreview}
              />
            ))}
          </div>

          <TracksPagination
            page={page}
            totalPages={totalPages}
            isPlaceholderData={isPlaceholderData}
            buildPageHref={buildPageHref}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </TracksPageShell>
  );
}
