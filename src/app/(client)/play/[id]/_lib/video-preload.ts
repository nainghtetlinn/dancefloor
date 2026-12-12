import {
  type CachedTrackMetadata,
  getCachedVideoBlob,
  putCachedVideoBlob,
} from "../../../_lib/video-cache";

export interface DownloadVideoBlobOptions {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  fetchFn?: typeof fetch;
  cacheMetadata?: CachedTrackMetadata;
  cacheStorage?: CacheStorage | null;
}

const DEFAULT_VIDEO_MIME_TYPE = "video/mp4";

function resolveVideoMimeType(headers: Headers): string {
  const rawType = headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!rawType || rawType === "application/octet-stream") {
    return DEFAULT_VIDEO_MIME_TYPE;
  }
  return rawType;
}

function parseContentLength(headers: Headers): number | null {
  const rawLength = headers.get("content-length");
  if (rawLength === null) return null;
  const parsed = Number(rawLength);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function computeProgressPercent(
  loadedBytes: number,
  totalBytes: number,
): number {
  return Math.min(
    100,
    Math.max(0, Math.round((loadedBytes / totalBytes) * 100)),
  );
}

/**
 * Downloads the full Track `.mp4` into an in-memory `Blob`, reporting integer
 * percentage progress when `Content-Length` is provided by the server.
 */
export async function downloadVideoBlob(
  videoUrl: string,
  {
    signal,
    onProgress,
    fetchFn = fetch,
    cacheMetadata,
    cacheStorage,
  }: DownloadVideoBlobOptions = {},
): Promise<Blob> {
  if (cacheMetadata) {
    const cachedBlob = await getCachedVideoBlob(videoUrl, cacheStorage);
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (cachedBlob) {
      onProgress?.(100);
      return cachedBlob;
    }
  }

  const response = await fetchFn(videoUrl, { signal, mode: "cors" });
  if (!response.ok) {
    throw new Error(
      `Failed to download Track video (${response.status} ${response.statusText})`,
    );
  }

  const mimeType = resolveVideoMimeType(response.headers);
  const totalBytes = parseContentLength(response.headers);

  if (!response.body) {
    const blob = await response.blob();
    if (totalBytes !== null) {
      onProgress?.(100);
    }
    const normalizedBlob =
      blob.type && blob.type !== "application/octet-stream"
        ? blob
        : new Blob([blob], { type: mimeType });
    if (cacheMetadata && !signal?.aborted) {
      await putCachedVideoBlob(
        videoUrl,
        normalizedBlob,
        cacheMetadata,
        cacheStorage,
      );
    }
    return normalizedBlob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loadedBytes = 0;
  let lastPercent = -1;

  if (totalBytes !== null && onProgress) {
    lastPercent = 0;
    onProgress(0);
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      const copy = new Uint8Array(value.byteLength);
      copy.set(value);
      chunks.push(copy);
      loadedBytes += copy.byteLength;

      if (totalBytes !== null && onProgress) {
        const nextPercent = computeProgressPercent(loadedBytes, totalBytes);
        if (nextPercent !== lastPercent) {
          lastPercent = nextPercent;
          onProgress(nextPercent);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes !== null && onProgress && lastPercent < 100) {
    onProgress(100);
  }

  const blob = new Blob(chunks, { type: mimeType });
  if (cacheMetadata && !signal?.aborted) {
    await putCachedVideoBlob(videoUrl, blob, cacheMetadata, cacheStorage);
  }
  return blob;
}
