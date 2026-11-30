"use client";

import { Trash2 } from "lucide-react";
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
import type { StudioTrack } from "@/schemas/track";

interface StudioTrackCardProps {
  track: StudioTrack;
  isUpdating: boolean;
  isDeleting: boolean;
  onToggleStatus: (id: string, status: TrackStatus) => void;
  onRequestDelete: (track: StudioTrack) => void;
}

export function StudioTrackCard({
  track,
  isUpdating,
  isDeleting,
  onToggleStatus,
  onRequestDelete,
}: StudioTrackCardProps) {
  const isPublished = track.status === "published";
  const keyPoseLabel =
    track.keyPosesCount === 1
      ? "1 Key Pose"
      : `${track.keyPosesCount} Key Poses`;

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

      <CardContent>
        <p className="line-clamp-2 text-muted-foreground text-xs leading-relaxed">
          {track.description}
        </p>
      </CardContent>

      <CardFooter className="justify-between gap-2 border-t">
        <div className="flex items-center gap-2 text-xs">
          <Switch
            id={`track-status-${track.id}`}
            checked={isPublished}
            disabled={isUpdating}
            aria-label={`Toggle ${track.title} published status`}
            onCheckedChange={(checked) => {
              onToggleStatus(track.id, checked ? "published" : "draft");
            }}
          />
          <label
            htmlFor={`track-status-${track.id}`}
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
