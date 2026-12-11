export const TRACK_VIDEO_CACHE_NAME = "dancefloor-track-videos-v1";
const TRACK_META_HEADER = "X-Dancefloor-Track-Meta";
const DEFAULT_VIDEO_MIME_TYPE = "video/mp4";

export interface CachedTrackMetadata {
  trackId: string;
  title: string;
  artist: string;
}

interface StoredTrackMeta extends CachedTrackMetadata {
  sizeBytes: number;
  cachedAt: number;
}

export interface CachedVideoEntry {
  videoUrl: string;
  trackId: string | null;
  title: string;
  artist: string;
  sizeBytes: number;
  cachedAt: number;
}

function resolveCacheStorage(
  cacheStorage?: CacheStorage | null,
): CacheStorage | null {
  if (cacheStorage !== undefined) {
    return cacheStorage;
  }
  if (typeof globalThis !== "undefined" && "caches" in globalThis) {
    return globalThis.caches ?? null;
  }
  return null;
}

export function isVideoCacheSupported(
  cacheStorage?: CacheStorage | null,
): boolean {
  return resolveCacheStorage(cacheStorage) !== null;
}

function normalizeVideoMimeType(rawType: string | null | undefined): string {
  const cleaned = rawType?.split(";")[0]?.trim().toLowerCase();
  if (!cleaned || cleaned === "application/octet-stream") {
    return DEFAULT_VIDEO_MIME_TYPE;
  }
  return cleaned;
}

function encodeTrackMetaHeader(meta: StoredTrackMeta): string {
  return encodeURIComponent(JSON.stringify(meta));
}

function decodeTrackMetaHeader(raw: string | null): StoredTrackMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.trackId !== "string" ||
      typeof record.title !== "string" ||
      typeof record.artist !== "string" ||
      typeof record.sizeBytes !== "number" ||
      !Number.isFinite(record.sizeBytes) ||
      typeof record.cachedAt !== "number" ||
      !Number.isFinite(record.cachedAt)
    ) {
      return null;
    }
    return {
      trackId: record.trackId,
      title: record.title,
      artist: record.artist,
      sizeBytes: Math.max(0, record.sizeBytes),
      cachedAt: record.cachedAt,
    };
  } catch {
    return null;
  }
}

function fallbackTitleFromUrl(videoUrl: string): string {
  try {
    const { pathname } = new URL(videoUrl);
    const segment = pathname.split("/").filter(Boolean).pop();
    return segment ? decodeURIComponent(segment) : "Cached Track";
  } catch {
    return "Cached Track";
  }
}

/**
 * Formats a byte count into a compact human-readable label (`B`, `KB`, `MB`, `GB`).
 */
export function formatCacheBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"] as const;
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formatted =
    unitIndex === 0
      ? String(Math.round(value))
      : value >= 100
        ? value.toFixed(0)
        : value.toFixed(1);
  return `${formatted} ${units[unitIndex]}`;
}

/**
 * Returns the cached Track video `Blob` from Cache Storage if available.
 */
export async function getCachedVideoBlob(
  videoUrl: string,
  cacheStorage?: CacheStorage | null,
): Promise<Blob | null> {
  const storage = resolveCacheStorage(cacheStorage);
  if (!storage) return null;

  try {
    const cache = await storage.open(TRACK_VIDEO_CACHE_NAME);
    const response = await cache.match(videoUrl);
    if (!response) return null;

    const blob = await response.blob();
    if (blob.size === 0) {
      await cache.delete(videoUrl);
      return null;
    }

    const mimeType = normalizeVideoMimeType(
      blob.type || response.headers.get("content-type"),
    );
    return blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
  } catch {
    return null;
  }
}

/**
 * Persists a downloaded Track video `Blob` and its display metadata in Cache Storage.
 */
export async function putCachedVideoBlob(
  videoUrl: string,
  blob: Blob,
  metadata: CachedTrackMetadata,
  cacheStorage?: CacheStorage | null,
): Promise<boolean> {
  const storage = resolveCacheStorage(cacheStorage);
  if (!storage || blob.size === 0) return false;

  try {
    const cache = await storage.open(TRACK_VIDEO_CACHE_NAME);
    const mimeType = normalizeVideoMimeType(blob.type);
    const headers = new Headers({
      "Content-Type": mimeType,
      "Content-Length": String(blob.size),
      [TRACK_META_HEADER]: encodeTrackMetaHeader({
        ...metadata,
        sizeBytes: blob.size,
        cachedAt: Date.now(),
      }),
    });
    await cache.put(videoUrl, new Response(blob, { status: 200, headers }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lists all cached Track videos without reading their video `Blob` bodies into memory.
 */
export async function listCachedVideos(
  cacheStorage?: CacheStorage | null,
): Promise<CachedVideoEntry[]> {
  const storage = resolveCacheStorage(cacheStorage);
  if (!storage) return [];

  const cache = await storage.open(TRACK_VIDEO_CACHE_NAME);
  const requests = await cache.keys();

  const entries = await Promise.all(
    requests.map(async (request): Promise<CachedVideoEntry | null> => {
      const response = await cache.match(request);
      if (!response) return null;

      const meta = decodeTrackMetaHeader(
        response.headers.get(TRACK_META_HEADER),
      );
      const rawLength = Number(response.headers.get("content-length"));
      const headerSize =
        Number.isFinite(rawLength) && rawLength >= 0 ? rawLength : 0;

      return {
        videoUrl: request.url,
        trackId: meta?.trackId ?? null,
        title: meta?.title || fallbackTitleFromUrl(request.url),
        artist: meta?.artist ?? "",
        sizeBytes: meta?.sizeBytes ?? headerSize,
        cachedAt: meta?.cachedAt ?? 0,
      };
    }),
  );

  return entries
    .filter((entry): entry is CachedVideoEntry => entry !== null)
    .sort((a, b) => {
      if (b.cachedAt !== a.cachedAt) {
        return b.cachedAt - a.cachedAt;
      }
      return a.title.localeCompare(b.title);
    });
}

/**
 * Deletes a single cached Track video entry by `videoUrl`.
 */
export async function deleteCachedVideo(
  videoUrl: string,
  cacheStorage?: CacheStorage | null,
): Promise<boolean> {
  const storage = resolveCacheStorage(cacheStorage);
  if (!storage) return false;

  const cache = await storage.open(TRACK_VIDEO_CACHE_NAME);
  return cache.delete(videoUrl);
}

/**
 * Deletes all cached Track videos by removing the Cache Storage bucket.
 */
export async function clearCachedVideos(
  cacheStorage?: CacheStorage | null,
): Promise<boolean> {
  const storage = resolveCacheStorage(cacheStorage);
  if (!storage) return false;

  return storage.delete(TRACK_VIDEO_CACHE_NAME);
}
