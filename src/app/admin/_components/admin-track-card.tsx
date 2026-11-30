"use client";

import { format } from "date-fns";
import { Calendar, Trash2, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { TrackStatus } from "@/db/schema";
import { formatDuration } from "@/lib/utils";
import type { AdminTrack } from "@/schemas/track";
import { formatCreatorLabel } from "../_lib/admin-tracks";

interface AdminTrackCardProps {
  track: AdminTrack;
  isUpdating: boolean;
  isDeleting: boolean;
  onToggleStatus: (id: string, status: TrackStatus) => void;
  onRequestDelete: (track: AdminTrack) => void;
}

function formatCreatedDate(createdAt: string): string {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return "Unknown date";
  }
  return format(parsed, "MMM d, yyyy");
}

export function AdminTrackCard({
  track,
  isUpdating,
  isDeleting,
  onToggleStatus,
  onRequestDelete,
}: AdminTrackCardProps) {
  const isPublished = track.status === "published";
  const keyPoseLabel =
    track.keyPosesCount === 1
      ? "1 Key Pose"
      : `${track.keyPosesCount} Key Poses`;
  const createdDateLabel = formatCreatedDate(track.createdAt);

  const creatorPrimary = formatCreatorLabel(track);
  const creatorSecondary =
    track.creator.name && track.creator.email ? track.creator.email : null;
  const isFallbackCreator = !track.creator.name && !track.creator.email;

  return (
    <Card className="justify-between">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <Badge variant={isPublished ? "default" : "secondary"}>
            {isPublished ? "Published" : "Draft"}
          </Badge>
          <div className="flex items-center gap-2 font-mono text-muted-foreground text-xs tabular-nums">
            <span>{formatDuration(track.duration)}</span>
            <span aria-hidden="true">·</span>
            <span>{keyPoseLabel}</span>
          </div>
        </div>

        <CardTitle className="mt-2 text-base">{track.title}</CardTitle>
        <CardDescription>{track.artist}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <p className="line-clamp-2 text-muted-foreground text-xs leading-relaxed">
          {track.description}
        </p>

        <div className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-xs">
          <div className="flex items-start gap-2">
            <User
              aria-hidden="true"
              className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0">
              <p
                className={
                  isFallbackCreator
                    ? "truncate font-mono text-[11px] text-foreground"
                    : "truncate font-medium text-foreground"
                }
                title={creatorPrimary}
              >
                {creatorPrimary}
              </p>
              {creatorSecondary && (
                <p
                  className="truncate text-[11px] text-muted-foreground"
                  title={creatorSecondary}
                >
                  {creatorSecondary}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Calendar aria-hidden="true" className="size-3 shrink-0" />
            <time dateTime={track.createdAt}>{createdDateLabel}</time>
          </div>
        </div>
      </CardContent>

      <CardFooter className="justify-between gap-2 border-t">
        <div className="flex items-center gap-2 text-xs">
          <Switch
            id={`admin-track-status-${track.id}`}
            checked={isPublished}
            disabled={isUpdating}
            aria-label={`Toggle ${track.title} published status`}
            onCheckedChange={(checked) => {
              onToggleStatus(track.id, checked ? "published" : "draft");
            }}
          />
          <label
            htmlFor={`admin-track-status-${track.id}`}
            className="cursor-pointer font-medium text-foreground"
          >
            {isPublished ? "Published" : "Draft"}
          </label>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isDeleting}
          onClick={() => onRequestDelete(track)}
          aria-label={`Delete ${track.title}`}
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
          Delete
        </Button>
      </CardFooter>
    </Card>
  );
}
