"use client";

import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { STUDIO_TRACKS_QUERY_KEY } from "@/app/studio/_lib/studio-tracks";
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
import {
  type KeyPose,
  prepareChoreographyExport,
  type RecordedFrame,
  resolvePublishTrackDuration,
} from "@/lib/choreography";
import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import {
  type PresignTrackUploadResponse,
  type PublishTrackInput,
  publishTrackSchema,
} from "@/schemas/track";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../_lib/useAudioStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";

type UploadStage =
  | "idle"
  | "preparing"
  | "uploading-audio"
  | "uploading-choreography"
  | "saving"
  | "done";

const UPLOAD_STAGE_LABELS: Record<
  Exclude<UploadStage, "idle" | "done">,
  string
> = {
  preparing: "Preparing files...",
  "uploading-audio": "Uploading audio...",
  "uploading-choreography": "Uploading choreography...",
  saving: "Saving track...",
};

const TRACK_STATUS_ITEMS: { label: string; value: TrackStatus }[] = [
  { label: "Published", value: "published" },
  { label: "Draft", value: "draft" },
];

interface PublishPanelProps {
  frames: readonly RecordedFrame[];
  keyPoses: readonly KeyPose[];
  duration: number;
}

export const PublishPanel = ({
  frames,
  keyPoses,
  duration,
}: PublishPanelProps) => {
  const audio = useAudioStore((s) => s.audio);
  const title = useAudioStore((s) => s.title) ?? "";
  const artist = useAudioStore((s) => s.artist) ?? "";
  const updateMetadata = useAudioStore((s) => s.updateMetadata);
  const pause = useAudioStore((s) => s.pause);

  const threshold = useSettingsStore((s) => s.threshold);
  const storeMirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const recordedMirror = useRecordingStore((s) => s.take?.recordedMirror);
  const mirrorCamera = recordedMirror ?? storeMirrorCamera;
  const queryClient = useQueryClient();

  const [uploadStage, setUploadStage] = useState<UploadStage>("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedTrack, setUploadedTrack] = useState<Track | null>(null);

  const isUploading = uploadStage !== "idle" && uploadStage !== "done";

  const form = useForm({
    defaultValues: {
      title,
      artist,
      description: "",
      status: "published" as TrackStatus,
    } as PublishTrackInput,
    validators: {
      onSubmit: publishTrackSchema,
    },
    onSubmit: async ({ value }) => {
      if (!audio) {
        toast.error("Audio file is missing");
        return;
      }
      if (frames.length === 0) {
        toast.error("Cannot upload an empty choreography");
        return;
      }

      pause();
      setUploadError(null);

      try {
        setUploadStage("preparing");
        const exported = prepareChoreographyExport(frames, keyPoses, {
          threshold,
          mirrorCamera,
        });
        const choreographyBlob = new Blob([JSON.stringify(exported)], {
          type: "application/json",
        });

        const audioContentType = audio.type || "audio/mpeg";
        const presignRes = await fetch("/api/tracks/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioFileName: audio.name,
            audioContentType,
          }),
        });

        if (!presignRes.ok) {
          throw new Error(
            await readApiErrorMessage(
              presignRes,
              "Failed to prepare upload URLs",
            ),
          );
        }
        const presignData =
          (await presignRes.json()) as PresignTrackUploadResponse;
        if (!presignData.audio) {
          throw new Error("Missing audio upload URL from presign response");
        }

        setUploadStage("uploading-audio");
        const audioPutRes = await fetch(presignData.audio.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": audioContentType },
          body: audio,
        });
        if (!audioPutRes.ok) {
          throw new Error(
            `Audio upload failed with status ${audioPutRes.status}`,
          );
        }

        setUploadStage("uploading-choreography");
        const choreoPutRes = await fetch(presignData.choreography.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: choreographyBlob,
        });
        if (!choreoPutRes.ok) {
          throw new Error(
            `Choreography upload failed with status ${choreoPutRes.status}`,
          );
        }

        setUploadStage("saving");
        const resolvedDuration = resolvePublishTrackDuration(frames, duration);

        const saveRes = await fetch("/api/tracks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: presignData.trackId,
            title: value.title.trim(),
            artist: value.artist.trim(),
            description: value.description.trim(),
            status: value.status,
            duration: resolvedDuration,
            audioKey: presignData.audio.key,
            audioUrl: presignData.audio.publicUrl,
            choreographyKey: presignData.choreography.key,
            choreographyUrl: presignData.choreography.publicUrl,
            framesCount: exported.frames.length,
            keyPosesCount: exported.keyPoses.length,
          }),
        });

        if (!saveRes.ok) {
          throw new Error(
            await readApiErrorMessage(saveRes, "Failed to save track metadata"),
          );
        }
        const saveData = (await saveRes.json()) as { track: Track };

        updateMetadata({
          title: value.title.trim(),
          artist: value.artist.trim(),
        });
        void queryClient.invalidateQueries({
          queryKey: STUDIO_TRACKS_QUERY_KEY,
        });
        void queryClient.invalidateQueries({
          queryKey: TRACK_QUERY_KEYS.published,
        });
        setUploadedTrack(saveData.track);
        setUploadStage("done");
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
      }
    },
  });

  if (uploadStage === "done" && uploadedTrack) {
    return (
      <aside className="flex w-full max-w-[640px] flex-col gap-3 border border-border p-3 lg:min-w-0 lg:max-w-none lg:flex-1">
        <div className="flex items-center justify-between gap-2 border-border border-b pb-2">
          <h3 className="flex items-center gap-2 font-medium text-sm">
            <CheckCircle2 className="size-4 text-emerald-500" />
            Upload Complete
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
    <aside className="flex w-full max-w-[640px] flex-col gap-3 border border-border p-3 lg:min-w-0 lg:max-w-none lg:flex-1">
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
                    placeholder="Describe the vibe or Key Poses..."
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
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <Loader2 className="size-3.5 animate-spin text-primary" />
          <span>{UPLOAD_STAGE_LABELS[uploadStage]}</span>
        </div>
      )}

      {uploadError && <p className="text-destructive text-xs">{uploadError}</p>}

      <Button
        type="submit"
        form="publish-track-form"
        className="w-full"
        disabled={isUploading || frames.length === 0}
      >
        {isUploading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <UploadCloud className="size-4" />
        )}
        Upload
      </Button>
    </aside>
  );
};
