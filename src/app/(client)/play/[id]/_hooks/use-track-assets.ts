"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type ChoreographyExportV2,
  parseChoreographyExportV2,
} from "@/lib/choreography";
import { downloadVideoBlob } from "../_lib/video-preload";

interface UseTrackAssetsOptions {
  trackId: string;
  title: string;
  artist: string;
  choreographyUrl: string;
  videoUrl: string | null;
}

/**
 * Fetches and validates v2 Track choreography JSON (`keyPoses`-only) and
 * pre-downloads (or restores from Cache Storage) the full Track `.mp4` into an
 * in-memory `blob:` URL so playback never stalls mid-track.
 */
export function useTrackAssets({
  trackId,
  title,
  artist,
  choreographyUrl,
  videoUrl,
}: UseTrackAssetsOptions) {
  const choreographyAbortRef = useRef<AbortController | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const videoObjectUrlRef = useRef<string | null>(null);

  const [choreography, setChoreography] = useState<ChoreographyExportV2 | null>(
    null,
  );
  const [choreographyLoading, setChoreographyLoading] = useState(true);
  const [choreographyError, setChoreographyError] = useState<string | null>(
    null,
  );

  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(() => Boolean(videoUrl));
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoDownloadError, setVideoDownloadError] = useState<string | null>(
    () => (videoUrl ? null : "Track video is unavailable."),
  );

  const revokeVideoObjectUrl = useCallback(() => {
    if (videoObjectUrlRef.current) {
      URL.revokeObjectURL(videoObjectUrlRef.current);
      videoObjectUrlRef.current = null;
    }
  }, []);

  const loadChoreography = useCallback(async () => {
    choreographyAbortRef.current?.abort();
    const controller = new AbortController();
    choreographyAbortRef.current = controller;

    setChoreographyLoading(true);
    setChoreographyError(null);

    try {
      const response = await fetch(choreographyUrl, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load choreography (${response.status} ${response.statusText})`,
        );
      }
      const json: unknown = await response.json();
      const parsed = parseChoreographyExportV2(json);
      if (!controller.signal.aborted) {
        setChoreography(parsed);
        setChoreographyLoading(false);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setChoreography(null);
      setChoreographyLoading(false);
      setChoreographyError(
        error instanceof Error
          ? error.message
          : "Unable to load choreography data.",
      );
    }
  }, [choreographyUrl]);

  const loadVideo = useCallback(async () => {
    videoAbortRef.current?.abort();
    revokeVideoObjectUrl();
    setVideoBlobUrl(null);
    setVideoProgress(null);

    if (!videoUrl) {
      setVideoLoading(false);
      setVideoDownloadError("Track video is unavailable.");
      return;
    }

    const controller = new AbortController();
    videoAbortRef.current = controller;

    setVideoLoading(true);
    setVideoDownloadError(null);

    try {
      const blob = await downloadVideoBlob(videoUrl, {
        signal: controller.signal,
        cacheMetadata: { trackId, title, artist },
        onProgress: (percent) => {
          if (!controller.signal.aborted) {
            setVideoProgress(percent);
          }
        },
      });
      if (controller.signal.aborted) return;

      const objectUrl = URL.createObjectURL(blob);
      videoObjectUrlRef.current = objectUrl;
      setVideoBlobUrl(objectUrl);
      setVideoProgress(100);
      setVideoLoading(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      revokeVideoObjectUrl();
      setVideoBlobUrl(null);
      setVideoLoading(false);
      setVideoProgress(null);
      setVideoDownloadError(
        error instanceof Error
          ? error.message
          : "Failed to download Track video.",
      );
    }
  }, [videoUrl, trackId, title, artist, revokeVideoObjectUrl]);

  useEffect(() => {
    void loadChoreography();
    return () => {
      choreographyAbortRef.current?.abort();
    };
  }, [loadChoreography]);

  useEffect(() => {
    void loadVideo();
    return () => {
      videoAbortRef.current?.abort();
      revokeVideoObjectUrl();
    };
  }, [loadVideo, revokeVideoObjectUrl]);

  // Reset asset state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      choreographyAbortRef.current?.abort();
      videoAbortRef.current?.abort();
      revokeVideoObjectUrl();
      setChoreography(null);
      setChoreographyLoading(true);
      setChoreographyError(null);
      setVideoBlobUrl(null);
      setVideoLoading(Boolean(videoUrl));
      setVideoProgress(null);
      setVideoDownloadError(videoUrl ? null : "Track video is unavailable.");
    };
  }, [revokeVideoObjectUrl, videoUrl]);

  return {
    choreography,
    choreographyLoading,
    choreographyError,
    reloadChoreography: loadChoreography,
    videoBlobUrl,
    videoLoading,
    videoProgress,
    videoDownloadError,
    reloadVideo: loadVideo,
  };
}
