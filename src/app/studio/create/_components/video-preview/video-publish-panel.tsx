"use client";

import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Track, TrackStatus } from "@/db/schema";
import { TRACK_QUERY_KEYS } from "@/lib/track-api";
import { type PublishTrackInput, publishTrackSchema } from "@/schemas/track";
import { useSettingsStore } from "@/stores/useSettingsStore";
import type { EditorKeyPose } from "../../_lib/useVideoTrackStore";
import {
  publishVideoTrack,
  VIDEO_UPLOAD_STAGE_LABELS,
  type VideoUploadStage,
} from "../../_lib/video-publish";

const TRACK_STATUS_ITEMS: { label: string; value: TrackStatus }[] = [
  { label: "Published", value: "published" },
  { label: "Draft", value: "draft" },
];

interface VideoPublishPanelProps {
  videoFile: File | null;
  keyPoses: readonly EditorKeyPose[];
  duration: number;
  onBeforeUpload?: () => void;
  onUploadingChange?: (isUploading: boolean) => void;
}

export function VideoPublishPanel({
  videoFile,
  keyPoses,
  duration,
  onBeforeUpload,
  onUploadingChange,
}: VideoPublishPanelProps) {
  const threshold = useSettingsStore((s) => s.threshold);
  const queryClient = useQueryClient();

  const [uploadStage, setUploadStage] = useState<VideoUploadStage>("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedTrack, setUploadedTrack] = useState<Track | null>(null);

  const isUploading = uploadStage !== "idle" && uploadStage !== "done";
  const detectedPoseCount = keyPoses.filter((p) => p.keypoints !== null).length;

  const form = useForm({
    defaultValues: {
      title: "",
      artist: "",
      description: "",
      status: "published" as TrackStatus,
    } as PublishTrackInput,
    validators: {
      onSubmit: publishTrackSchema,
    },
    onSubmit: async ({ value }) => {
      onBeforeUpload?.();
      setUploadError(null);
      onUploadingChange?.(true);

      try {
        const track = await publishVideoTrack({
          videoFile,
          keyPoses,
          duration,
          metadata: value,
          threshold,
          onStageChange: (stage) => {
            setUploadStage(stage);
          },
        });

        void queryClient.invalidateQueries({
          queryKey: TRACK_QUERY_KEYS.studio,
        });
        void queryClient.invalidateQueries({
          queryKey: TRACK_QUERY_KEYS.published,
        });

        setUploadedTrack(track);
        toast.success(
          value.status === "published"
            ? "Track published to Dancefloor!"
            : "Track saved as draft!",
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Upload failed unexpectedly";
        setUploadError(message);
        setUploadStage("idle");
        toast.error(message);
      } finally {
        onUploadingChange?.(false);
      }
    },
  });

  if (uploadStage === "done" && uploadedTrack) {
    return (
      <aside className="flex w-full flex-col gap-3 rounded-lg border border-border p-4 lg:w-96 lg:shrink-0">
        <div className="flex items-center justify-between gap-2 border-border border-b pb-2">
          <h3 className="flex items-center gap-2 font-medium text-sm">
            <CheckCircle2 className="size-4 text-emerald-500" />
            Track Saved
          </h3>
          <Badge
            variant={
              uploadedTrack.status === "published" ? "default" : "secondary"
            }
            className="capitalize"
          >
            {uploadedTrack.status}
          </Badge>
        </div>

        <div className="space-y-1 rounded-md border border-border bg-muted/30 p-3 text-xs">
          <p className="font-semibold text-sm">{uploadedTrack.title}</p>
          <p className="text-muted-foreground">{uploadedTrack.artist}</p>
          <p className="pt-1 text-foreground/80">{uploadedTrack.description}</p>
        </div>

        <Button
          nativeButton={false}
          className="w-full"
          render={<Link href="/studio" />}
        >
          <ArrowLeft data-icon="inline-start" className="size-4" />
          Back to Studio
        </Button>
      </aside>
    );
  }

  return (
    <aside className="flex w-full flex-col gap-3 rounded-lg border border-border p-4 lg:w-96 lg:shrink-0">
      <div className="border-border border-b pb-2">
        <h3 className="font-medium text-sm">Publish Track</h3>
      </div>

      <form
        id="publish-track-form"
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field
            name="title"
            children={(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>Title</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    placeholder="Eg. Neon Step"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    disabled={isUploading}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          />

          <form.Field
            name="artist"
            children={(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>Artist</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    placeholder="Eg. Dancefloor Crew"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    disabled={isUploading}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          />

          <form.Field
            name="description"
            children={(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                  <Textarea
                    id={field.name}
                    name={field.name}
                    rows={4}
                    placeholder="Describe the choreography or Key Poses..."
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    disabled={isUploading}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          />

          <form.Field
            name="status"
            children={(field) => (
              <Field>
                <FieldLabel htmlFor="track-status">Status</FieldLabel>
                <Select
                  items={TRACK_STATUS_ITEMS}
                  value={field.state.value}
                  onValueChange={(val) => {
                    if (val === "draft" || val === "published") {
                      field.handleChange(val);
                    }
                  }}
                  disabled={isUploading}
                >
                  <SelectTrigger id="track-status" className="w-full">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {TRACK_STATUS_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
          />
        </FieldGroup>
      </form>

      {isUploading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs"
        >
          <Loader2 className="size-3.5 animate-spin text-primary" />
          <span>{VIDEO_UPLOAD_STAGE_LABELS[uploadStage]}</span>
        </div>
      )}

      {uploadError && <p className="text-destructive text-xs">{uploadError}</p>}

      <Button
        type="submit"
        form="publish-track-form"
        className="w-full"
        disabled={isUploading || !videoFile || detectedPoseCount === 0}
      >
        {isUploading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <UploadCloud className="size-4" />
        )}
        Publish Track
      </Button>
    </aside>
  );
}
