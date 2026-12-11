"use client";

import { HardDrive, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import {
  type CachedVideoEntry,
  clearCachedVideos,
  deleteCachedVideo,
  formatCacheBytes,
  isVideoCacheSupported,
  listCachedVideos,
} from "../../_lib/video-cache";

interface CacheTabProps {
  open: boolean;
}

function formatCachedDate(timestamp: number): string | null {
  if (!timestamp || !Number.isFinite(timestamp)) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(timestamp));
  } catch {
    return null;
  }
}

export function CacheTab({ open }: CacheTabProps) {
  const [supported, setSupported] = useState(true);
  const [entries, setEntries] = useState<CachedVideoEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const refreshCacheList = useCallback(async () => {
    const cacheAvailable = isVideoCacheSupported();
    setSupported(cacheAvailable);

    if (!cacheAvailable) {
      setEntries([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const items = await listCachedVideos();
      setEntries(items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to read cached Track videos.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshCacheList();
  }, [open, refreshCacheList]);

  const handleDeleteEntry = useCallback(async (videoUrl: string) => {
    setDeletingUrl(videoUrl);
    setError(null);
    try {
      await deleteCachedVideo(videoUrl);
      setEntries((prev) => prev.filter((item) => item.videoUrl !== videoUrl));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete cached Track video.",
      );
    } finally {
      setDeletingUrl(null);
    }
  }, []);

  const handleClearAll = useCallback(async () => {
    setClearing(true);
    setError(null);
    try {
      await clearCachedVideos();
      setEntries([]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to clear cached Track videos.",
      );
    } finally {
      setClearing(false);
    }
  }, []);

  const totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0);

  return (
    <FieldGroup className="gap-4">
      <Field>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <FieldTitle>
              <HardDrive data-icon="inline-start" />
              Downloaded Track Videos
            </FieldTitle>
            <FieldDescription>
              {supported
                ? `${entries.length} ${entries.length === 1 ? "track" : "tracks"} · ${formatCacheBytes(totalBytes)}`
                : "Offline video caching requires HTTPS or localhost."}
            </FieldDescription>
          </div>

          {supported && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || clearing || entries.length === 0}
              onClick={handleClearAll}
            >
              {clearing ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Clearing...</span>
                </>
              ) : (
                <>
                  <Trash2 className="size-3.5" />
                  <span>Clear All</span>
                </>
              )}
            </Button>
          )}
        </div>
      </Field>

      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}

      {!supported ? null : loading ? (
        <div className="flex items-center justify-center gap-2 rounded-md border border-border py-8 text-muted-foreground text-xs">
          <Loader2 className="size-4 animate-spin" />
          <span>Loading cached tracks...</span>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-md border border-border border-dashed px-4 py-8 text-center text-muted-foreground text-xs">
          No downloaded tracks cached yet. Play a track to cache its video
          locally for instant replays.
        </div>
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {entries.map((entry) => {
            const isDeleting = deletingUrl === entry.videoUrl;
            const cachedDate = formatCachedDate(entry.cachedAt);

            return (
              <li
                key={entry.videoUrl}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground text-xs">
                    {entry.title}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                    {[
                      entry.artist || null,
                      formatCacheBytes(entry.sizeBytes),
                      cachedDate ? `Cached ${cachedDate}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={isDeleting || clearing}
                  aria-label={`Delete cached video for ${entry.title}`}
                  onClick={() => handleDeleteEntry(entry.videoUrl)}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  {isDeleting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </FieldGroup>
  );
}
