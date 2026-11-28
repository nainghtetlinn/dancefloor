"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { trimAudioToWav } from "@/lib/audio-trim";
import {
  computePlayStageLayout,
  getChoreographyEndTime,
  type PlayStageLayout,
  resolvePlaybackTick,
  resolveTrackDuration,
} from "@/lib/choreography";
import type { PublishedTrack } from "@/schemas/track";
import {
  DEFAULT_SETTINGS,
  useHydratedSetting,
  useSettingsStore,
} from "@/stores/useSettingsStore";
import {
  INITIAL_PLAY_STAGE_STATUS,
  musicVolumeToGain,
  type PlayStageStatus,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "../_lib/play-stage-session";
import { renderPlayStageFrame } from "../_lib/stage-renderer";
import { useTrackAssets } from "./use-track-assets";

/**
 * Orchestrates Play Stage audio trimming, WaveSurfer playback, responsive HiDPI canvas
 * rendering, session transitions, keyboard shortcuts, and persisted volume controls.
 */
export function usePlayStage(track: PublishedTrack) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const stageLayoutRef = useRef<PlayStageLayout>(computePlayStageLayout(0, 0));
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);
  const [ws, setWs] = useState<WaveSurfer | null>(null);

  const {
    choreography,
    choreographyLoading,
    choreographyError,
    decodedAudio,
    audioFetchError,
    reloadChoreography,
    reloadAudio,
  } = useTrackAssets({
    choreographyUrl: track.choreographyUrl,
    audioUrl: track.audioUrl,
  });

  const [audioReady, setAudioReady] = useState(false);
  const [wsAudioError, setWsAudioError] = useState<string | null>(null);

  const [sessionStatus, setSessionStatus] = useState<PlayStageStatus>(
    INITIAL_PLAY_STAGE_STATUS,
  );
  const sessionStatusRef = useRef<PlayStageStatus>(sessionStatus);
  sessionStatusRef.current = sessionStatus;

  const [playerMirror, setPlayerMirror] = useState(false);
  const musicVolume = useHydratedSetting(
    (state) => state.musicVolume,
    DEFAULT_SETTINGS.musicVolume,
  );
  const muted = useHydratedSetting(
    (state) => state.muted,
    DEFAULT_SETTINGS.muted,
  );
  const setSetting = useSettingsStore((state) => state.setSetting);
  const updateSettings = useSettingsStore((state) => state.updateSettings);

  const audioError = audioFetchError ?? wsAudioError;
  const stageError = choreographyError ?? audioError;
  const isStageReady = choreography !== null && audioReady;
  const choreographyEndTime = choreography
    ? getChoreographyEndTime(choreography.frames)
    : null;
  const effectiveTrackDuration = decodedAudio
    ? resolveTrackDuration(choreographyEndTime, decodedAudio.duration)
    : null;
  const effectiveTrackDurationRef = useRef<number | null>(
    effectiveTrackDuration,
  );
  effectiveTrackDurationRef.current = effectiveTrackDuration;

  const resetAudioPlaybackState = useCallback(() => {
    ignoreNextPauseOnFinishRef.current = false;
    setAudioReady(false);
    setWsAudioError(null);
    setSessionStatus((prev) => transitionPlayStageSession(prev, "RESET"));
  }, []);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      renderPlayStageFrame(
        ctx,
        stageLayoutRef.current,
        choreography,
        time,
        playerMirror,
      );
    },
    [choreography, playerMirror],
  );

  const renderAtTimeRef = useRef(renderAtTime);
  renderAtTimeRef.current = renderAtTime;

  // Dynamically size HiDPI canvas & PlayStageLayout to fill available stage space
  useEffect(() => {
    const container = stageContainerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncCanvasSize = (width: number, height: number) => {
      const safeW = Math.max(0, Math.floor(width));
      const safeH = Math.max(0, Math.floor(height));
      if (safeW === 0 || safeH === 0) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(safeW * dpr);
      canvas.height = Math.round(safeH * dpr);

      const ctx = canvas.getContext("2d", { desynchronized: true });
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxRef.current = ctx;
      stageLayoutRef.current = computePlayStageLayout(safeW, safeH);

      renderAtTimeRef.current(wsRef.current?.getCurrentTime() ?? 0);
    };

    const initialRect = container.getBoundingClientRect();
    syncCanvasSize(initialRect.width, initialRect.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      syncCanvasSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // Initialize region-free WaveSurfer waveform (loaded once trimmed audio is ready)
  useEffect(() => {
    const container = waveformContainerRef.current;
    if (!container) return;

    resetAudioPlaybackState();

    const instance = WaveSurfer.create({
      container,
      height: 64,
      barWidth: 2,
      barHeight: 0.8,
      barRadius: 12,
      cursorWidth: 1,
      waveColor: "oklch(0.711 0.019 323.02)",
      progressColor: "oklch(0.452 0.211 324.591)",
      cursorColor: "oklch(0.858 0.135 199)",
      normalize: true,
      dragToSeek: true,
      hideScrollbar: true,
      autoScroll: true,
      autoCenter: true,
    });

    wsRef.current = instance;
    setWs(instance);

    const unsubReady = instance.on("ready", () => {
      ignoreNextPauseOnFinishRef.current = false;
      setAudioReady(true);
      setSessionStatus((prev) => transitionPlayStageSession(prev, "RESET"));
    });
    const unsubPlay = instance.on("play", () => {
      ignoreNextPauseOnFinishRef.current = false;
      setSessionStatus((prev) =>
        transitionPlayStageSession(prev, "PLAY_START"),
      );
    });
    const unsubPause = instance.on("pause", () => {
      const mediaEnded = instance.getMediaElement()?.ended === true;
      const trackDuration = effectiveTrackDurationRef.current;
      const audioDuration = instance.getDuration();
      const endThreshold =
        trackDuration !== null
          ? trackDuration
          : audioDuration > 0
            ? audioDuration
            : null;
      const reachedTrackEnd =
        endThreshold !== null &&
        instance.getCurrentTime() >= Math.max(0, endThreshold - 0.02);

      if (ignoreNextPauseOnFinishRef.current || mediaEnded || reachedTrackEnd) {
        return;
      }
      setSessionStatus((prev) =>
        transitionPlayStageSession(prev, "PAUSE_REQUEST"),
      );
    });
    const unsubFinish = instance.on("finish", () => {
      ignoreNextPauseOnFinishRef.current = true;
      setSessionStatus((prev) =>
        transitionPlayStageSession(prev, "TRACK_COMPLETE"),
      );
    });
    const unsubError = instance.on("error", (err) => {
      ignoreNextPauseOnFinishRef.current = false;
      setAudioReady(false);
      setSessionStatus((prev) => transitionPlayStageSession(prev, "RESET"));
      setWsAudioError(
        err instanceof Error ? err.message : "Failed to load Track audio.",
      );
    });

    return () => {
      unsubReady();
      unsubPlay();
      unsubPause();
      unsubFinish();
      unsubError();
      instance.destroy();
      wsRef.current = null;
      setWs(null);
    };
  }, [resetAudioPlaybackState]);

  // Trim decoded audio to Track Duration and load into WaveSurfer once both
  // choreography and decoded audio are available
  useEffect(() => {
    if (
      !ws ||
      !choreography ||
      !decodedAudio ||
      effectiveTrackDuration === null
    ) {
      return;
    }

    resetAudioPlaybackState();

    const channels: Float32Array[] = [];
    for (let ch = 0; ch < decodedAudio.numberOfChannels; ch++) {
      channels.push(decodedAudio.getChannelData(ch));
    }

    const wavBuffer = trimAudioToWav(
      channels,
      decodedAudio.sampleRate,
      effectiveTrackDuration,
    );
    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const blobUrl = URL.createObjectURL(blob);

    let cancelled = false;
    void ws.load(blobUrl).catch((err) => {
      if (cancelled) return;
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAudioReady(false);
      setWsAudioError(
        err instanceof Error ? err.message : "Failed to load Track audio.",
      );
    });

    return () => {
      cancelled = true;
      URL.revokeObjectURL(blobUrl);
    };
  }, [
    ws,
    choreography,
    decodedAudio,
    effectiveTrackDuration,
    resetAudioPlaybackState,
  ]);

  // Sync persisted settings store volume & mute to WaveSurfer
  useEffect(() => {
    if (!ws) return;
    ws.setMuted(muted);
    ws.setVolume(musicVolumeToGain(musicVolume, muted));
  }, [ws, musicVolume, muted]);

  // Render initial, paused, and scrubbed frames
  useEffect(() => {
    const initialTime = ws ? ws.getCurrentTime() : 0;
    renderAtTime(initialTime);

    if (!ws) return;

    const unsubInteraction = ws.on("interaction", (time) => {
      ignoreNextPauseOnFinishRef.current = false;
      setSessionStatus((prev) => transitionPlayStageSession(prev, "SCRUB"));
      renderAtTime(time);
    });
    const unsubTimeUpdate = ws.on("timeupdate", (time) => {
      if (sessionStatusRef.current !== "playing") {
        renderAtTime(time);
      }
    });

    return () => {
      unsubInteraction();
      unsubTimeUpdate();
    };
  }, [ws, renderAtTime]);

  // Smooth 60fps+ playback loop
  useEffect(() => {
    if (sessionStatus !== "playing" || !ws || !choreography) return;

    let rafId = 0;

    const tick = () => {
      const { finished, time } = resolvePlaybackTick(
        ws.getCurrentTime(),
        effectiveTrackDuration,
      );

      if (finished) {
        ignoreNextPauseOnFinishRef.current = true;
        ws.pause();
        ws.setTime(time);
        renderAtTime(time);
        setSessionStatus((prev) =>
          transitionPlayStageSession(prev, "TRACK_COMPLETE"),
        );
        return;
      }

      renderAtTime(time);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [sessionStatus, ws, choreography, effectiveTrackDuration, renderAtTime]);

  const startPlayback = useCallback(
    (
      event: "PLAY_START" | "RESUME_REQUEST" | "RESTART_REQUEST",
      options?: { forceRestart?: boolean },
    ) => {
      if (!ws || !isStageReady) return;
      const previousStatus = sessionStatusRef.current;
      ignoreNextPauseOnFinishRef.current = false;

      if (
        options?.forceRestart ||
        (effectiveTrackDuration !== null &&
          ws.getCurrentTime() >= effectiveTrackDuration)
      ) {
        ws.setTime(0);
        renderAtTime(0);
      }

      setSessionStatus((prev) => transitionPlayStageSession(prev, event));
      void ws.play().catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSessionStatus(previousStatus);
      });
    },
    [ws, isStageReady, effectiveTrackDuration, renderAtTime],
  );

  const handleStart = useCallback(() => {
    startPlayback("PLAY_START");
  }, [startPlayback]);

  const handlePause = useCallback(() => {
    if (!ws || !isStageReady) return;
    if (ws.isPlaying()) {
      ws.pause();
    } else {
      setSessionStatus((prev) =>
        transitionPlayStageSession(prev, "PAUSE_REQUEST"),
      );
    }
  }, [ws, isStageReady]);

  const handleResume = useCallback(() => {
    startPlayback("RESUME_REQUEST");
  }, [startPlayback]);

  const handleReplay = useCallback(() => {
    startPlayback("RESTART_REQUEST", { forceRestart: true });
  }, [startPlayback]);

  const handleRetry = useCallback(() => {
    if (choreographyError) {
      void reloadChoreography();
    }
    if (audioError) {
      resetAudioPlaybackState();
      void reloadAudio();
    }
  }, [
    choreographyError,
    audioError,
    reloadChoreography,
    reloadAudio,
    resetAudioPlaybackState,
  ]);

  const handleToggleMuted = useCallback(() => {
    setSetting("muted", !muted);
  }, [setSetting, muted]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      updateSettings(resolveVolumeChange(nextVolume, muted));
    },
    [updateSettings, muted],
  );

  const handleToggleMirror = useCallback(() => {
    setPlayerMirror((prev) => !prev);
  }, []);

  // Spacebar Play/Pause/Resume & Escape Pause shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Escape") {
        if (sessionStatusRef.current === "playing") {
          event.preventDefault();
          handlePause();
        }
        return;
      }

      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.getAttribute("role") === "slider" ||
          target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      const status = sessionStatusRef.current;
      if (status === "pre-play") {
        handleStart();
      } else if (status === "playing") {
        handlePause();
      } else if (status === "paused") {
        handleResume();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleStart, handlePause, handleResume]);

  return {
    stageContainerRef,
    canvasRef,
    waveformContainerRef,
    isLoading: choreographyLoading || (!audioReady && !stageError),
    choreographyLoading,
    audioReady,
    audioError,
    stageError,
    showPauseButton: sessionStatus === "playing" && isStageReady && !stageError,
    showPrePlayOverlay:
      sessionStatus === "pre-play" && isStageReady && !stageError,
    showPauseDialog: sessionStatus === "paused" && isStageReady && !stageError,
    showCompleteOverlay:
      sessionStatus === "complete" && isStageReady && !stageError,
    playerMirror,
    musicVolume,
    muted,
    handleStart,
    handlePause,
    handleResume,
    handleReplay,
    handleRetry,
    handleToggleMuted,
    handleVolumeChange,
    handleToggleMirror,
  };
}
