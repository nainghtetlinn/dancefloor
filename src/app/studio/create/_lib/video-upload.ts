export type Mp4FileValidationResult =
  | { ok: true }
  | { ok: false; error: string };

export type VideoMetadataValidationResult =
  | { ok: true; duration: number; width: number; height: number }
  | { ok: false; error: string };

export type LocalVideoProbeResult =
  | {
      ok: true;
      objectUrl: string;
      duration: number;
      width: number;
      height: number;
    }
  | { ok: false; error: string };

export interface ProbeVideoElement {
  preload: string;
  muted: boolean;
  playsInline: boolean;
  src: string;
  duration: number;
  videoWidth: number;
  videoHeight: number;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
  removeAttribute: (name: string) => void;
  load: () => void;
}

export interface ProbeUrlApi {
  createObjectURL: (obj: Blob) => string;
  revokeObjectURL: (url: string) => void;
}

export interface ProbeLocalVideoOptions {
  createVideoElement?: () => ProbeVideoElement | null;
  urlApi?: ProbeUrlApi;
  timeoutMs?: number;
}

const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

/**
 * Validates that a locally selected file is a non-empty `.mp4` video.
 */
export function validateMp4File(
  file: Pick<File, "name" | "type" | "size">,
): Mp4FileValidationResult {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "Selected video file is empty." };
  }

  if (!/\.mp4$/i.test(file.name.trim())) {
    return { ok: false, error: "Only .mp4 video files are supported." };
  }

  const normalizedType = file.type.trim().toLowerCase();
  if (normalizedType !== "" && normalizedType !== "video/mp4") {
    return {
      ok: false,
      error: "Selected file must have video/mp4 media type.",
    };
  }

  return { ok: true };
}

/**
 * Validates extracted `<video>` metadata so audio-only or unreadable files fail fast.
 */
export function validateVideoMetadata(meta: {
  duration: number;
  videoWidth: number;
  videoHeight: number;
}): VideoMetadataValidationResult {
  if (!Number.isFinite(meta.duration) || meta.duration <= 0) {
    return {
      ok: false,
      error: "Video duration is unavailable or zero.",
    };
  }

  if (
    !Number.isFinite(meta.videoWidth) ||
    meta.videoWidth <= 0 ||
    !Number.isFinite(meta.videoHeight) ||
    meta.videoHeight <= 0
  ) {
    return {
      ok: false,
      error: "Video dimensions are unavailable. File may be audio-only.",
    };
  }

  return {
    ok: true,
    duration: meta.duration,
    width: meta.videoWidth,
    height: meta.videoHeight,
  };
}

/**
 * Creates a local `URL.createObjectURL` for an `.mp4` file and probes its natural
 * dimensions and full Track Duration via a temporary `<video preload="metadata">`,
 * revoking the object URL automatically if validation or playback probing fails.
 */
export async function probeLocalVideoFile(
  file: File,
  options?: ProbeLocalVideoOptions,
): Promise<LocalVideoProbeResult> {
  const fileValidation = validateMp4File(file);
  if (!fileValidation.ok) {
    return fileValidation;
  }

  const urlApi =
    options?.urlApi ?? (typeof URL !== "undefined" ? URL : undefined);
  const createVideoElement =
    options?.createVideoElement ??
    (() =>
      typeof document !== "undefined" ? document.createElement("video") : null);

  if (!urlApi) {
    return { ok: false, error: "Object URL API is unavailable." };
  }

  const video = createVideoElement();
  if (!video) {
    return { ok: false, error: "Video element playback is unavailable." };
  }

  const objectUrl = urlApi.createObjectURL(file);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;

  return new Promise<LocalVideoProbeResult>((resolve) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const cleanupVideo = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("error", handleError);
      video.removeAttribute("src");
      video.load();
    };

    const fail = (error: string) => {
      if (settled) return;
      settled = true;
      cleanupVideo();
      urlApi.revokeObjectURL(objectUrl);
      resolve({ ok: false, error });
    };

    const handleLoadedMetadata = () => {
      if (settled) return;
      const metaValidation = validateVideoMetadata({
        duration: video.duration,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      });
      if (!metaValidation.ok) {
        fail(metaValidation.error);
        return;
      }
      settled = true;
      cleanupVideo();
      resolve({
        ok: true,
        objectUrl,
        duration: metaValidation.duration,
        width: metaValidation.width,
        height: metaValidation.height,
      });
    };

    const handleError = () => {
      fail("Unable to decode or play this MP4 video file.");
    };

    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        fail("Timed out while reading MP4 video metadata.");
      }, timeoutMs);
    }

    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("error", handleError);
    video.src = objectUrl;
    video.load();
  });
}
