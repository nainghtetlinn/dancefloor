"use client";

import { format } from "date-fns";
import { Calendar, Trash2, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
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
  disabled?: boolean;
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

function getCreatorInitials(
  name: string | null,
  email: string | null,
): string | null {
  const trimmedName = name?.trim();
  if (trimmedName) {
    const parts = trimmedName.split(/\s+/);
    const first = parts[0]?.charAt(0) ?? "";
    const second = parts[1]?.charAt(0) ?? "";
    if (first && second) {
      return `${first}${second}`.toUpperCase();
    }
    return trimmedName.slice(0, 2).toUpperCase();
  }

  const trimmedEmail = email?.trim();
  if (trimmedEmail) {
    return trimmedEmail.slice(0, 2).toUpperCase();
  }

  return null;
}

export function AdminTrackCard({
  track,
  disabled = false,
  isUpdating,
  isDeleting,
  onToggleStatus,
  onRequestDelete,
}: AdminTrackCardProps) {
  const isToggleDisabled = disabled || isUpdating;
  const isDeleteDisabled = disabled || isDeleting;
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
  const creatorInitials = getCreatorInitials(
    track.creator.name,
    track.creator.email,
  );

  return (
    <Card className="justify-between">
      <CardHeader className="border-b">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar aria-hidden="true">
            <AvatarFallback className="font-medium text-xs">
              {creatorInitials ?? <User className="size-4" />}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p
              className={
                isFallbackCreator
                  ? "truncate font-mono text-foreground text-xs"
                  : "truncate font-medium text-foreground text-sm"
              }
              title={creatorPrimary}
            >
              {creatorPrimary}
            </p>
            {creatorSecondary && (
              <p
                className="truncate text-muted-foreground text-xs"
                title={creatorSecondary}
              >
                {creatorSecondary}
              </p>
            )}
          </div>
        </div>

        <CardAction>
          <Badge variant={isPublished ? "default" : "secondary"}>
            {isPublished ? "Published" : "Draft"}
          </Badge>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-3">
        <div className="space-y-2">
          <div className="space-y-0.5">
            <CardTitle className="text-base">{track.title}</CardTitle>
            <CardDescription>{track.artist}</CardDescription>
          </div>
          <p className="line-clamp-2 text-muted-foreground text-xs leading-relaxed">
            {track.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-muted-foreground text-xs">
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span>{formatDuration(track.duration)}</span>
            <span aria-hidden="true">·</span>
            <span>{keyPoseLabel}</span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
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
            disabled={isToggleDisabled}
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
          disabled={isDeleteDisabled}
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
