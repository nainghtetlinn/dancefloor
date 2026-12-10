import type { Track } from "@/db/schema";
import {
  prepareChoreographyExportV2,
  type VideoKeyPose,
} from "@/lib/choreography";
import { readApiErrorMessage } from "@/lib/track-api";
import type {
  PresignTrackUploadResponse,
  PublishTrackInput,
} from "@/schemas/track";
import type { EditorKeyPose } from "./useVideoTrackStore";

export type VideoUploadStage =
  | "idle"
  | "preparing"
  | "uploading-video"
  | "uploading-choreography"
  | "saving"
  | "done";

export const VIDEO_UPLOAD_STAGE_LABELS: Record<
  Exclude<VideoUploadStage, "idle" | "done">,
  string
> = {
  preparing: "Preparing files...",
  "uploading-video": "Uploading MP4 video...",
  "uploading-choreography": "Uploading choreography...",
  saving: "Saving track...",
};

/**
 * Converts detected editor Key Poses into chronologically sorted v2 `VideoKeyPose` items.
 */
export function extractPublishableKeyPoses(
  keyPoses: readonly EditorKeyPose[],
): VideoKeyPose[] {
  return keyPoses
    .filter(
      (
        pose,
      ): pose is EditorKeyPose & {
        keypoints: NonNullable<EditorKeyPose["keypoints"]>;
      } => pose.keypoints !== null,
    )
    .map((pose) => ({
      timestamp: pose.timestamp,
      keypoints: pose.keypoints,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export interface PublishVideoTrackParams {
  videoFile: File | null;
  keyPoses: readonly EditorKeyPose[];
  duration: number;
  metadata: PublishTrackInput;
  threshold: number;
  fetchImpl?: typeof fetch;
  onStageChange?: (stage: VideoUploadStage) => void;
}

/**
 * Exports `ChoreographyExport` v2 (`keyPoses` only, full MP4 Track Duration),
 * requests presigned upload URLs, uploads `.mp4` and `choreography.json` to S3,
 * and persists the Track record via `POST /api/tracks`.
 */
export async function publishVideoTrack({
  videoFile,
  keyPoses,
  duration,
  metadata,
  threshold,
  fetchImpl = fetch,
  onStageChange,
}: PublishVideoTrackParams): Promise<Track> {
  if (!videoFile) {
    throw new Error("MP4 video file is required.");
  }
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Track duration must be greater than zero.");
  }

  const publishableKeyPoses = extractPublishableKeyPoses(keyPoses);
  if (publishableKeyPoses.length === 0) {
    throw new Error("At least one detected Key Pose is required.");
  }

  onStageChange?.("preparing");

  const exported = prepareChoreographyExportV2(publishableKeyPoses, {
    threshold,
  });
  const choreographyBlob = new Blob([JSON.stringify(exported)], {
    type: "application/json",
  });

  const videoContentType = "video/mp4";
  const presignRes = await fetchImpl("/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoFileName: videoFile.name,
      videoContentType,
    }),
  });

  if (!presignRes.ok) {
    throw new Error(
      await readApiErrorMessage(presignRes, "Failed to prepare upload URLs"),
    );
  }

  const presignData = (await presignRes.json()) as PresignTrackUploadResponse;
  if (!presignData.video) {
    throw new Error("Missing video upload URL from presign response");
  }

  onStageChange?.("uploading-video");
  const videoPutRes = await fetchImpl(presignData.video.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": videoContentType },
    body: videoFile,
  });
  if (!videoPutRes.ok) {
    throw new Error(`Video upload failed with status ${videoPutRes.status}`);
  }

  onStageChange?.("uploading-choreography");
  const choreoPutRes = await fetchImpl(presignData.choreography.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: choreographyBlob,
  });
  if (!choreoPutRes.ok) {
    throw new Error(
      `Choreography upload failed with status ${choreoPutRes.status}`,
    );
  }

  onStageChange?.("saving");
  const saveRes = await fetchImpl("/api/tracks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: presignData.trackId,
      title: metadata.title.trim(),
      artist: metadata.artist.trim(),
      description: metadata.description.trim(),
      status: metadata.status,
      duration,
      videoKey: presignData.video.key,
      videoUrl: presignData.video.publicUrl,
      choreographyKey: presignData.choreography.key,
      choreographyUrl: presignData.choreography.publicUrl,
      keyPosesCount: exported.keyPoses.length,
    }),
  });

  if (!saveRes.ok) {
    throw new Error(
      await readApiErrorMessage(saveRes, "Failed to save track metadata"),
    );
  }

  const saveData = (await saveRes.json()) as { track: Track };
  onStageChange?.("done");
  return saveData.track;
}
