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
  advanceScoringPlayback,
  computeRunningAverageScore,
  computeTrackScoreSummary,
  createInitialScoringState,
  finalizeRemainingOnComplete,
  hasActiveEvaluationWindow,
  type PlayStageScoringState,
  recordPoseDetectionFrame,
  scrubScoringState,
  type TrackScoreSummary,
} from "../_lib/play-stage-scoring";
import {
  INITIAL_PLAY_STAGE_SESSION,
  musicVolumeToGain,
  PLAY_COUNTDOWN_SECONDS,
  type PlayStageEvent,
  type PlayStageSession,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "../_lib/play-stage-session";
import { renderPlayStageFrame } from "../_lib/stage-renderer";
import { usePlayStagePose } from "./use-play-stage-pose";
import { useTrackAssets } from "./use-track-assets";

/**
 * Orchestrates Play Stage audio trimming, WaveSurfer playback, responsive HiDPI canvas
 * rendering, 3-second start/resume countdown, session transitions, keyboard shortcuts,
 * and persisted volume controls.
 */
export function usePlayStage(track: PublishedTrack) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const stageLayoutRef = useRef<PlayStageLayout>(computePlayStageLayout(0, 0));
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);
  const isDraggingWaveformRef = useRef(false);
  const pendingScrubTimeRef = useRef<number | null>(null);
  const [ws, setWs] = useState<WaveSurfer | null>(null);

  const {
    videoRef,
    poseSetupSettled,
    cameraMode,
    isRetryingCamera,
    handleRetryCamera,
    triggerPoseDetection,
    resetPoseDetectionGuards,
    getPendingDetectionSampleTime,
  } = usePlayStagePose();
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const scoringStateRef = useRef<PlayStageScoringState>(
    createInitialScoringState(),
  );
  const [runningScore, setRunningScore] = useState<number | null>(null);
  const [trackSummary, setTrackSummary] = useState<TrackScoreSummary | null>(
    null,
  );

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

  const [session, setSession] = useState<PlayStageSession>(
    INITIAL_PLAY_STAGE_SESSION,
  );
  const sessionRef = useRef<PlayStageSession>(session);
  sessionRef.current = session;

  const [countdownValue, setCountdownValue] = useState(PLAY_COUNTDOWN_SECONDS);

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
  const isStageReady = choreography !== null && audioReady && poseSetupSettled;
  const choreographyEndTime = choreography
    ? getChoreographyEndTime(choreography.frames)
    : null;
  const choreographyRef = useRef(choreography);
  choreographyRef.current = choreography;
  const effectiveTrackDuration = decodedAudio
    ? resolveTrackDuration(choreographyEndTime, decodedAudio.duration)
    : null;
  const effectiveTrackDurationRef = useRef<number | null>(
    effectiveTrackDuration,
  );
  effectiveTrackDurationRef.current = effectiveTrackDuration;

  const applySessionEvent = useCallback((event: PlayStageEvent) => {
    sessionRef.current = transitionPlayStageSession(sessionRef.current, event);
    setSession((prev) => transitionPlayStageSession(prev, event));
  }, []);

  const applyScoringState = useCallback(
    (nextScoringState: PlayStageScoringState) => {
      const prevFinalizedScores = scoringStateRef.current.finalizedScores;
      scoringStateRef.current = nextScoringState;
      if (nextScoringState.finalizedScores !== prevFinalizedScores) {
        setRunningScore(computeRunningAverageScore(nextScoringState));
      }
    },
    [],
  );

  const resetScoringSession = useCallback(() => {
    pendingScrubTimeRef.current = null;
    isDraggingWaveformRef.current = false;
    resetPoseDetectionGuards();
    applyScoringState(createInitialScoringState());
    setTrackSummary(null);
  }, [resetPoseDetectionGuards, applyScoringState]);

  const finalizeScoringOnComplete = useCallback(
    (endTime: number) => {
      resetPoseDetectionGuards();
      const currentChoreography = choreographyRef.current;
      if (cameraModeRef.current === "ready" && currentChoreography) {
        const nextScoringState = finalizeRemainingOnComplete(
          scoringStateRef.current,
          currentChoreography.keyPoses,
          endTime,
        );
        applyScoringState(nextScoringState);
        setTrackSummary(
          computeTrackScoreSummary(
            nextScoringState,
            currentChoreography.keyPoses,
          ),
        );
      }
    },
    [resetPoseDetectionGuards, applyScoringState],
  );

  const resetAudioPlaybackState = useCallback(() => {
    ignoreNextPauseOnFinishRef.current = false;
    resetScoringSession();
    setAudioReady(false);
    setWsAudioError(null);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("RESET");
  }, [resetScoringSession, applySessionEvent]);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      const popups =
        cameraModeRef.current === "ready"
          ? scoringStateRef.current.activePopups
          : [];
      renderPlayStageFrame(
        ctx,
        stageLayoutRef.current,
        choreography,
        time,
        false,
        popups,
      );
    },
    [choreography],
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
      height: 44,
      barWidth: 2,
      barHeight: 0.85,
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
      applySessionEvent("RESET");
    });
    const unsubPlay = instance.on("play", () => {
      ignoreNextPauseOnFinishRef.current = false;
      applySessionEvent("PLAY_START");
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
      resetPoseDetectionGuards();
      applySessionEvent("PAUSE_REQUEST");
    });
    const unsubFinish = instance.on("finish", () => {
      ignoreNextPauseOnFinishRef.current = true;
      finalizeScoringOnComplete(instance.getCurrentTime());
      applySessionEvent("TRACK_COMPLETE");
    });
    const unsubError = instance.on("error", (err) => {
      ignoreNextPauseOnFinishRef.current = false;
      setAudioReady(false);
      applySessionEvent("RESET");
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
  }, [
    resetAudioPlaybackState,
    finalizeScoringOnComplete,
    resetPoseDetectionGuards,
    applySessionEvent,
  ]);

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

    const clearPendingScrubIfSynced = (time: number) => {
      if (
        pendingScrubTimeRef.current !== null &&
        Math.abs(time - pendingScrubTimeRef.current) <= 0.05
      ) {
        pendingScrubTimeRef.current = null;
      }
    };

    const unsubDragStart = ws.on("dragstart", () => {
      isDraggingWaveformRef.current = true;
    });
    const unsubDragEnd = ws.on("dragend", () => {
      isDraggingWaveformRef.current = false;
    });
    const unsubInteraction = ws.on("interaction", (time) => {
      ignoreNextPauseOnFinishRef.current = false;
      resetPoseDetectionGuards();
      pendingScrubTimeRef.current =
        Math.abs(ws.getCurrentTime() - time) > 0.02 ? time : null;
      if (choreography) {
        applyScoringState(
          scrubScoringState(
            scoringStateRef.current,
            choreography.keyPoses,
            time,
          ),
        );
      }
      setTrackSummary(null);
      applySessionEvent("SCRUB");
      renderAtTime(time);
    });
    const unsubSeeking = ws.on("seeking", (time) => {
      clearPendingScrubIfSynced(time);
    });
    const unsubTimeUpdate = ws.on("timeupdate", (time) => {
      clearPendingScrubIfSynced(time);
      if (sessionRef.current.status !== "playing") {
        renderAtTime(pendingScrubTimeRef.current ?? time);
      }
    });

    return () => {
      unsubDragStart();
      unsubDragEnd();
      unsubInteraction();
      unsubSeeking();
      unsubTimeUpdate();
    };
  }, [
    ws,
    choreography,
    renderAtTime,
    resetPoseDetectionGuards,
    applyScoringState,
    applySessionEvent,
  ]);

  // Smooth 60fps+ playback loop with burst Evaluation Window MoveNet detection
  useEffect(() => {
    if (session.status !== "playing" || !ws || !choreography) return;

    let rafId = 0;

    const tick = () => {
      if (sessionRef.current.status !== "playing") {
        return;
      }

      if (
        isDraggingWaveformRef.current ||
        pendingScrubTimeRef.current !== null ||
        ws.isSeeking()
      ) {
        renderAtTime(pendingScrubTimeRef.current ?? ws.getCurrentTime());
        rafId = requestAnimationFrame(tick);
        return;
      }

      const { finished, time } = resolvePlaybackTick(
        ws.getCurrentTime(),
        effectiveTrackDuration,
      );

      if (finished) {
        ignoreNextPauseOnFinishRef.current = true;
        finalizeScoringOnComplete(time);
        ws.pause();
        ws.setTime(time);
        renderAtTime(time);
        applySessionEvent("TRACK_COMPLETE");
        return;
      }

      if (cameraModeRef.current === "ready") {
        applyScoringState(
          advanceScoringPlayback(
            scoringStateRef.current,
            choreography.keyPoses,
            time,
            getPendingDetectionSampleTime(),
          ),
        );

        if (
          hasActiveEvaluationWindow(
            scoringStateRef.current,
            choreography.keyPoses,
            time,
          )
        ) {
          const sampleTime = time;
          triggerPoseDetection(sampleTime, (keypoints) => {
            if (sessionRef.current.status !== "playing") return;
            const { mirrorCamera, threshold } = useSettingsStore.getState();
            scoringStateRef.current = recordPoseDetectionFrame(
              scoringStateRef.current,
              choreography.keyPoses,
              sampleTime,
              keypoints,
              { mirrorCamera, threshold },
            );
          });
        }
      }

      renderAtTime(time);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      resetPoseDetectionGuards();
    };
  }, [
    session.status,
    ws,
    choreography,
    effectiveTrackDuration,
    renderAtTime,
    triggerPoseDetection,
    resetPoseDetectionGuards,
    getPendingDetectionSampleTime,
    finalizeScoringOnComplete,
    applyScoringState,
    applySessionEvent,
  ]);

  const startAudioPlayback = useCallback(() => {
    if (!ws || !isStageReady) return;
    const previousSession = sessionRef.current;
    ignoreNextPauseOnFinishRef.current = false;

    if (
      effectiveTrackDuration !== null &&
      ws.getCurrentTime() >= effectiveTrackDuration
    ) {
      resetScoringSession();
      ws.setTime(0);
      renderAtTime(0);
    }

    applySessionEvent("COUNTDOWN_COMPLETE");
    void ws.play().catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      sessionRef.current = previousSession;
      setSession(previousSession);
    });
  }, [
    ws,
    isStageReady,
    effectiveTrackDuration,
    renderAtTime,
    resetScoringSession,
    applySessionEvent,
  ]);

  // 3-second countdown timer driving Play, Resume, Restart, and Replay
  useEffect(() => {
    if (session.status !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (countdownValue > 1) {
        setCountdownValue((prev) => prev - 1);
      } else {
        startAudioPlayback();
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [session.status, countdownValue, startAudioPlayback]);

  const beginCountdown = useCallback(
    (
      event: "PLAY_REQUEST" | "RESUME_REQUEST" | "RESTART_REQUEST",
      options?: { forceRestart?: boolean },
    ) => {
      if (!ws || !isStageReady) return;
      ignoreNextPauseOnFinishRef.current = false;

      if (!options?.forceRestart && pendingScrubTimeRef.current !== null) {
        const pendingTime = pendingScrubTimeRef.current;
        pendingScrubTimeRef.current = null;
        ws.setTime(pendingTime);
      }

      if (
        options?.forceRestart ||
        (effectiveTrackDuration !== null &&
          ws.getCurrentTime() >= effectiveTrackDuration)
      ) {
        resetScoringSession();
        ws.setTime(0);
        renderAtTime(0);
      }

      setCountdownValue(PLAY_COUNTDOWN_SECONDS);
      applySessionEvent(event);
    },
    [
      ws,
      isStageReady,
      effectiveTrackDuration,
      renderAtTime,
      resetScoringSession,
      applySessionEvent,
    ],
  );

  const handleStart = useCallback(() => {
    beginCountdown("PLAY_REQUEST");
  }, [beginCountdown]);

  const handlePause = useCallback(() => {
    if (!ws || !isStageReady) return;
    resetPoseDetectionGuards();
    applySessionEvent("PAUSE_REQUEST");
    if (ws.isPlaying()) {
      ws.pause();
    }
  }, [ws, isStageReady, resetPoseDetectionGuards, applySessionEvent]);

  const handleResume = useCallback(() => {
    beginCountdown("RESUME_REQUEST");
  }, [beginCountdown]);

  const handleReplay = useCallback(() => {
    beginCountdown("RESTART_REQUEST", { forceRestart: true });
  }, [beginCountdown]);

  const handleCancelCountdown = useCallback(() => {
    applySessionEvent("COUNTDOWN_CANCEL");
  }, [applySessionEvent]);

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

  // Spacebar Play/Pause/Resume & Escape Pause/Cancel Countdown shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;

      if (event.code === "Escape") {
        const status = sessionRef.current.status;
        if (status === "playing") {
          event.preventDefault();
          handlePause();
        } else if (status === "countdown") {
          event.preventDefault();
          handleCancelCountdown();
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
      const status = sessionRef.current.status;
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
  }, [handleStart, handlePause, handleResume, handleCancelCountdown]);

  return {
    stageContainerRef,
    canvasRef,
    videoRef,
    waveformContainerRef,
    isLoading:
      choreographyLoading ||
      ((!audioReady || !poseSetupSettled) && !stageError),
    choreographyLoading,
    audioReady,
    audioError,
    stageError,
    cameraMode,
    isRetryingCamera,
    runningScore,
    trackSummary,
    countdownValue,
    showPauseButton:
      session.status === "playing" && isStageReady && !stageError,
    showPrePlayOverlay:
      session.status === "pre-play" && isStageReady && !stageError,
    showCountdownOverlay:
      session.status === "countdown" && isStageReady && !stageError,
    showPauseDialog: session.status === "paused" && isStageReady && !stageError,
    showCompleteOverlay:
      session.status === "complete" && isStageReady && !stageError,
    musicVolume,
    muted,
    handleStart,
    handlePause,
    handleResume,
    handleReplay,
    handleCancelCountdown,
    handleRetry,
    handleRetryCamera,
    handleToggleMuted,
    handleVolumeChange,
  };
}
