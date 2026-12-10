"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowseTrack, BrowseTracksQuery } from "@/schemas/track";
import { useHydratedSetting } from "@/stores/useSettingsStore";
import {
  createPreviewState,
  reconcilePreviewWithTracks,
  resolveTrackPreviewUrl,
  setPreviewMuted,
  stopTrackPreview,
  syncPreviewWithQueryChange,
  toggleTrackPreview,
} from "../_lib/track-preview";

function normalizeVolume(musicVolume: number): number {
  return Math.max(0, Math.min(1, musicVolume / 100));
}

function stopAudioElement(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.pause();
  audio.src = "";
}

interface UseTrackPreviewParams {
  tracks: readonly BrowseTrack[];
  query: BrowseTracksQuery;
  hasSettledData: boolean;
}

/**
 * Manages single-track audio preview playback, global audio settings sync,
 * and automatic preview reset on browse query or visible track list changes.
 */
export function useTrackPreview({
  tracks,
  query,
  hasSettledData,
}: UseTrackPreviewParams) {
  const muted = useHydratedSetting((state) => state.muted, false);
  const musicVolume = useHydratedSetting((state) => state.musicVolume, 80);

  const [previewState, setPreviewState] = useState(() =>
    createPreviewState(muted),
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(muted);
  const musicVolumeRef = useRef(musicVolume);
  const prevQueryRef = useRef(query);

  // Stop active preview when browse page or search query changes
  useEffect(() => {
    const prevQuery = prevQueryRef.current;
    if (prevQuery.page === query.page && prevQuery.q === query.q) {
      return;
    }
    const nextQuery = { page: query.page, q: query.q };
    prevQueryRef.current = nextQuery;
    setPreviewState((prev) =>
      syncPreviewWithQueryChange(prev, prevQuery, nextQuery),
    );
  }, [query.page, query.q]);

  // Stop active preview if the previewed Track is absent from settled results
  useEffect(() => {
    if (!hasSettledData) {
      return;
    }
    setPreviewState((prev) => reconcilePreviewWithTracks(prev, tracks));
  }, [hasSettledData, tracks]);

  // Sync global mute state into preview state and active audio element without restarting playback
  useEffect(() => {
    mutedRef.current = muted;
    setPreviewState((prev) => setPreviewMuted(prev, muted));
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  // Sync music volume to active audio element without restarting playback
  useEffect(() => {
    musicVolumeRef.current = musicVolume;
    if (audioRef.current) {
      audioRef.current.volume = normalizeVolume(musicVolume);
    }
  }, [musicVolume]);

  // Manage single-active-track audio playback and ended listener
  useEffect(() => {
    const activeId = previewState.activeTrackId;
    if (!activeId) {
      stopAudioElement(audioRef.current);
      return;
    }

    const track = tracks.find((item) => item.id === activeId);
    const previewUrl = track ? resolveTrackPreviewUrl(track) : null;
    if (!previewUrl) return;

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.pause();
    audio.src = previewUrl;
    audio.muted = mutedRef.current;
    audio.volume = normalizeVolume(musicVolumeRef.current);

    const handleEnded = () => {
      setPreviewState((prev) => stopTrackPreview(prev));
    };
    audio.addEventListener("ended", handleEnded);

    void audio.play().catch(() => {
      // Ignore autoplay/abort errors when switching tracks rapidly
    });

    return () => {
      audio.removeEventListener("ended", handleEnded);
    };
  }, [previewState.activeTrackId, tracks]);

  // Stop playback on unmount / route navigation
  useEffect(() => {
    return () => {
      stopAudioElement(audioRef.current);
      audioRef.current = null;
    };
  }, []);

  const togglePreview = useCallback((trackId: string) => {
    setPreviewState((prev) => toggleTrackPreview(prev, trackId));
  }, []);

  const stopPreview = useCallback(() => {
    setPreviewState((prev) => stopTrackPreview(prev));
  }, []);

  return {
    activeTrackId: previewState.activeTrackId,
    muted: previewState.muted,
    togglePreview,
    stopPreview,
  };
}
