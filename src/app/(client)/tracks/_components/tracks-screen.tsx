"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Disc3, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Nav } from "@/app/(client)/_components/nav";
import { StageBackdrop } from "@/components/stage-backdrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublishedTrack } from "@/schemas/track";
import { useHydratedSetting } from "@/stores/useSettingsStore";
import {
  createPreviewState,
  filterTracks,
  setPreviewMuted,
  stopTrackPreview,
  toggleTrackPreview,
} from "../_lib/track-list";
import { TrackCard } from "./track-card";

async function fetchPublishedTracks(): Promise<PublishedTrack[]> {
  const response = await fetch("/api/tracks");
  if (!response.ok) {
    throw new Error("Failed to load tracks");
  }
  const data = (await response.json()) as { tracks?: PublishedTrack[] };
  return Array.isArray(data.tracks) ? data.tracks : [];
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
      <div className="mt-5 flex items-center justify-between gap-3 border-white/10 border-t pt-4">
        <Skeleton className="h-9 w-24 rounded-none bg-white/10" />
        <Skeleton className="h-9 w-24 rounded-full bg-primary/30" />
      </div>
    </div>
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
  const [searchQuery, setSearchQuery] = useState("");
  const muted = useHydratedSetting((state) => state.muted, false);
  const musicVolume = useHydratedSetting((state) => state.musicVolume, 80);
  const [previewState, setPreviewState] = useState(() =>
    createPreviewState(muted),
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(muted);
  const musicVolumeRef = useRef(musicVolume);

  const {
    data: tracks = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["published-tracks"],
    queryFn: fetchPublishedTracks,
  });

  const filteredTracks = useMemo(
    () => filterTracks(tracks, searchQuery),
    [tracks, searchQuery],
  );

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

  const hasSearch = searchQuery.trim().length > 0;
  const countLabel = hasSearch
    ? `${filteredTracks.length} / ${tracks.length} ${tracks.length === 1 ? "Track" : "Tracks"}`
    : `${tracks.length} ${tracks.length === 1 ? "Track" : "Tracks"}`;

  return (
    <StageBackdrop>
      <Nav />

      <main className="container mx-auto px-4 pt-24 pb-16 sm:px-6 lg:px-8 lg:pt-28">
        {/* Header */}
        <header className="mb-8 border-white/10 border-b pb-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-none border border-white/10 bg-[#141633]/80 px-3 py-1.5 font-mono text-muted-foreground text-xs uppercase tracking-wider backdrop-blur-md transition-colors hover:border-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ArrowLeft className="size-3.5" />
              <span>Home</span>
            </Link>

            {!isLoading && !isError && (
              <p
                aria-live="polite"
                className="font-mono text-accent text-xs uppercase tabular-nums tracking-wider"
              >
                {countLabel}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="mb-1.5 font-mono text-[11px] text-accent uppercase tracking-[0.24em] md:text-[13px]">
                Arcade Catalog
              </p>
              <h1 className="font-extrabold text-3xl text-foreground uppercase tracking-[0.06em] sm:text-4xl">
                Select Track
              </h1>
            </div>

            {/* Search Input */}
            <div className="relative w-full md:max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title or artist..."
                aria-label="Search tracks by title or artist"
                className="h-10 rounded-none border-white/15 bg-[#141633]/80 pr-9 pl-9 text-foreground text-sm backdrop-blur-md placeholder:text-muted-foreground focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent"
              />
              {hasSearch && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Content States */}
        {isLoading ? (
          <div
            role="status"
            aria-label="Loading tracks"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <TrackCardSkeleton key={index} />
            ))}
          </div>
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
        ) : tracks.length === 0 ? (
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
        ) : filteredTracks.length === 0 ? (
          <StatusPanel
            icon={
              <Search
                aria-hidden="true"
                className="mx-auto mb-3 size-8 text-muted-foreground"
              />
            }
            eyebrow="No Matches"
            title="No Tracks found"
            description={`No published Tracks match "${searchQuery.trim()}".`}
            action={
              <Button
                type="button"
                variant="outline"
                onClick={() => setSearchQuery("")}
                className="mt-5 h-9 rounded-none border-white/20 bg-white/[0.04] px-5 font-mono text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent"
              >
                Clear search
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                isPreviewActive={previewState.activeTrackId === track.id}
                isMuted={previewState.muted}
                onTogglePreview={handleTogglePreview}
              />
            ))}
          </div>
        )}
      </main>
    </StageBackdrop>
  );
}
