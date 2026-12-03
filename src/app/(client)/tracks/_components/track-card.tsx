"use client";

import { Pause, Play, User, VolumeX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";
import type { BrowseTrack } from "@/schemas/track";
import { formatCreatorName } from "../_lib/track-list";

interface TrackCardProps {
  track: BrowseTrack;
  disabled?: boolean;
  isPreviewActive: boolean;
  isMuted: boolean;
  onTogglePreview: (trackId: string) => void;
}

export function TrackCard({
  track,
  disabled = false,
  isPreviewActive,
  isMuted,
  onTogglePreview,
}: TrackCardProps) {
  const keyPoseLabel =
    track.keyPosesCount === 1
      ? "1 Key Pose"
      : `${track.keyPosesCount} Key Poses`;
  const creatorName = formatCreatorName(track.creatorName);

  return (
    <article
      className={cn(
        "group relative flex flex-col justify-between rounded-none border bg-[#141633]/80 p-5 backdrop-blur-md transition-colors",
        isPreviewActive
          ? "border-accent/60 shadow-[0_0_24px_-8px_var(--accent)]"
          : "border-white/10 hover:border-primary/60",
      )}
    >
      <div>
        {/* Metadata Telemetry Row */}
        <div className="mb-3 flex items-center justify-between gap-2 font-mono text-xs uppercase tabular-nums tracking-wider">
          <span className="border border-accent/30 bg-accent/10 px-2 py-0.5 text-accent">
            {formatDuration(track.duration)}
          </span>
          <span className="text-muted-foreground">{keyPoseLabel}</span>
        </div>

        {/* Title & Artist */}
        <h2 className="font-bold text-foreground text-lg tracking-tight">
          {track.title}
        </h2>
        <p className="mt-0.5 font-medium text-muted-foreground text-sm">
          {track.artist}
        </p>

        {/* Description */}
        <p className="mt-3 line-clamp-2 text-muted-foreground text-sm leading-relaxed">
          {track.description}
        </p>
      </div>

      {/* Creator Attribution & Actions */}
      <div className="mt-5">
        <p className="flex items-center gap-1.5 text-muted-foreground/80 text-xs">
          <User aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate" title={`Created by ${creatorName}`}>
            Created by {creatorName}
          </span>
        </p>

        <div className="mt-3 flex items-center justify-between gap-3 border-white/10 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onTogglePreview(track.id)}
            aria-pressed={isPreviewActive}
            aria-label={
              isPreviewActive
                ? `Pause audio preview for ${track.title}`
                : `Preview audio for ${track.title}`
            }
            className={cn(
              "h-9 rounded-none border-white/15 bg-white/[0.03] px-3 font-mono text-xs uppercase tracking-wider transition-colors",
              "hover:border-accent/60 hover:bg-accent/10 hover:text-foreground",
              "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              isPreviewActive && "border-accent/60 bg-accent/15 text-accent",
            )}
          >
            {isPreviewActive ? (
              isMuted ? (
                <VolumeX data-icon="inline-start" className="size-3.5" />
              ) : (
                <Pause data-icon="inline-start" className="size-3.5" />
              )
            ) : (
              <Play
                data-icon="inline-start"
                className="size-3.5 fill-current"
              />
            )}
            <span>
              {isPreviewActive ? (isMuted ? "Muted" : "Pause") : "Preview"}
            </span>
          </Button>

          <Button
            nativeButton={false}
            render={
              <Link
                href={`/play/${track.id}`}
                aria-disabled={disabled || undefined}
                tabIndex={disabled ? -1 : undefined}
              />
            }
            className={cn(
              "h-9 rounded-full border border-primary/40 bg-primary px-5 font-bold text-primary-foreground text-xs uppercase tracking-wider",
              "shadow-md shadow-primary/35 transition-all hover:bg-primary/90 hover:shadow-primary/55",
              "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            <Play className="mr-1.5 size-3.5 fill-current" />
            Play
          </Button>
        </div>
      </div>
    </article>
  );
}
