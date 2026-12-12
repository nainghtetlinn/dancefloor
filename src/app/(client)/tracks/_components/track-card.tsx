"use client";

import { Play } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";
import type { BrowseTrack } from "@/schemas/track";

interface TrackCardProps {
  track: BrowseTrack;
  disabled?: boolean;
}

export function TrackCard({ track, disabled = false }: TrackCardProps) {
  const keyPoseLabel =
    track.keyPosesCount === 1
      ? "1 Key Pose"
      : `${track.keyPosesCount} Key Poses`;

  return (
    <article className="group relative flex flex-col justify-between rounded-none border border-white/10 bg-[#141633]/80 p-5 backdrop-blur-md transition-colors hover:border-primary/60">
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

      {/* Actions */}
      <div className="mt-5">
        <div className="flex items-center justify-end gap-3 border-white/10 border-t pt-4">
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
