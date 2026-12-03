"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { trimAudioToWav } from "@/lib/audio-trim";
import {
  getActiveKeyPoseCues,
  getChoreographyEndTime,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type KeyPose,
  type KeyPoseCue,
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
  hasCueArrivalCrossing,
  haveSameActiveCueIndices,
} from "../_lib/cue-lane";
import {
  advanceScoringPlayback,
  computeRunningAverageScore,
  computeTrackScoreSummary,
  createInitialScoringState,
  finalizeRemainingOnComplete,
  hasActiveEvaluationWindow,
  type PlayStageScoringState,
  type PoseJudgmentPopup,
  recordPoseDetectionFrame,
  type TrackScoreSummary,
} from "../_lib/play-stage-scoring";
import {
  INITIAL_PLAY_STAGE_SESSION,
  isCueLaneVisible,
  musicVolumeToGain,
  PLAY_COUNTDOWN_SECONDS,
  type PlayStageEvent,
  type PlayStageSession,
  resolveStageAtmosphereMode,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "../_lib/play-stage-session";
import { renderPlayStageFrame } from "../_lib/stage-renderer";
import { usePlayStagePose } from "./use-play-stage-pose";
import { useTrackAssets } from "./use-track-assets";

function haveSameActivePopups(
  a: readonly PoseJudgmentPopup[],
  b: readonly PoseJudgmentPopup[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].keyPoseIndex !== b[i].keyPoseIndex ||
      a[i].emittedAtTime !== b[i].emittedAtTime
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Orchestrates Play Stage audio trimming, HTMLAudio playback, responsive HiDPI canvas
 * rendering, 3-second start/resume countdown, session transitions, keyboard shortcuts,
 * and persisted volume controls.
 */
export function usePlayStage(track: PublishedTrack) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const canvasSizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(
    null,
  );

  const {
    videoRef,
    poseSetupSettled,
    cameraSetupSettled,
    modelSetupSettled,
    cameraMode,
    showCameraMonitor,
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
  const [activePopups, setActivePopups] = useState<PoseJudgmentPopup[]>([]);
  const activeCuesRef = useRef<KeyPoseCue[]>([]);
  const prevPlayingCuesRef = useRef<KeyPoseCue[]>([]);
  const [activeCues, setActiveCues] = useState<KeyPoseCue[]>([]);
  const [cueRunKey, setCueRunKey] = useState(0);
  const cueSyncListenersRef = useRef(
    new Set<(playbackTimeSec: number) => void>(),
  );
  const hitZonePulseListenersRef = useRef(new Set<() => void>());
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
  const [audioPlaybackError, setAudioPlaybackError] = useState<string | null>(
    null,
  );
  const lastElapsedSecondRef = useRef(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [session, setSession] = useState<PlayStageSession>(
    INITIAL_PLAY_STAGE_SESSION,
  );
  const sessionRef = useRef<PlayStageSession>(session);
  sessionRef.current = session;

  const [countdownValue, setCountdownValue] = useState(PLAY_COUNTDOWN_SECONDS);

  const mirrorCamera = useHydratedSetting(
    (state) => state.mirrorCamera,
    DEFAULT_SETTINGS.mirrorCamera,
  );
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

  const audioError = audioFetchError ?? audioPlaybackError;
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
      const prevScoringState = scoringStateRef.current;
      scoringStateRef.current = nextScoringState;
      if (
        nextScoringState.finalizedScores !== prevScoringState.finalizedScores
      ) {
        setRunningScore(computeRunningAverageScore(nextScoringState));
      }
      if (
        !haveSameActivePopups(
          prevScoringState.activePopups,
          nextScoringState.activePopups,
        )
      ) {
        setActivePopups(nextScoringState.activePopups);
      }
    },
    [],
  );

  const syncElapsedSeconds = useCallback((time: number) => {
    const wholeSecond = Math.max(0, Math.floor(time));
    if (wholeSecond !== lastElapsedSecondRef.current) {
      lastElapsedSecondRef.current = wholeSecond;
      setElapsedSeconds(wholeSecond);
    }
  }, []);

  const syncActiveCues = useCallback(
    (time: number, keyPoses: readonly KeyPose[] | undefined): KeyPoseCue[] => {
      const nextCues =
        keyPoses && keyPoses.length > 0
          ? getActiveKeyPoseCues(
              keyPoses,
              time,
              KEY_POSE_LEAD_IN_SEC,
              KEY_POSE_EXIT_SEC,
            )
          : [];
      if (!haveSameActiveCueIndices(activeCuesRef.current, nextCues)) {
        activeCuesRef.current = nextCues;
        setActiveCues(nextCues);
      }
      return nextCues;
    },
    [],
  );

  const clearActiveCues = useCallback(() => {
    prevPlayingCuesRef.current = [];
    if (activeCuesRef.current.length > 0) {
      activeCuesRef.current = [];
      setActiveCues([]);
    }
  }, []);

  const getPlaybackTime = useCallback(() => {
    return audioRef.current?.currentTime ?? 0;
  }, []);

  const registerCueSync = useCallback(
    (listener: (playbackTimeSec: number) => void) => {
      cueSyncListenersRef.current.add(listener);
      return () => {
        cueSyncListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const registerHitZonePulse = useCallback((listener: () => void) => {
    hitZonePulseListenersRef.current.add(listener);
    return () => {
      hitZonePulseListenersRef.current.delete(listener);
    };
  }, []);

  const resetCueRun = useCallback(() => {
    clearActiveCues();
    setCueRunKey((prev) => prev + 1);
  }, [clearActiveCues]);

  const resetScoringSession = useCallback(() => {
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
    resetCueRun();
    syncElapsedSeconds(0);
    setAudioReady(false);
    setAudioPlaybackError(null);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("RESET");
  }, [resetScoringSession, resetCueRun, syncElapsedSeconds, applySessionEvent]);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      const { width, height } = canvasSizeRef.current;
      if (!ctx || width <= 0 || height <= 0) return;
      renderPlayStageFrame(ctx, width, height, choreography, time, false);
    },
    [choreography],
  );

  const renderAtTimeRef = useRef(renderAtTime);
  renderAtTimeRef.current = renderAtTime;

  // Dynamically size HiDPI backing store to the centered 4:3 Main Stage canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncCanvasSize = (width: number, height: number) => {
      const safeW = Math.max(0, Math.floor(width));
      const safeH = Math.max(0, Math.floor(height));
      if (safeW === 0 || safeH === 0) return;

      const dpr = window.devicePixelRatio || 1;
      const targetWidth = Math.round(safeW * dpr);
      const targetHeight = Math.round(safeH * dpr);

      if (
        ctxRef.current &&
        canvasSizeRef.current.width === safeW &&
        canvasSizeRef.current.height === safeH &&
        canvas.width === targetWidth &&
        canvas.height === targetHeight
      ) {
        return;
      }

      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d", { desynchronized: true });
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxRef.current = ctx;
      canvasSizeRef.current = { width: safeW, height: safeH };

      renderAtTimeRef.current(audioRef.current?.currentTime ?? 0);
    };

    const initialRect = canvas.getBoundingClientRect();
    syncCanvasSize(initialRect.width, initialRect.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      syncCanvasSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(canvas);

    return () => observer.disconnect();
  }, []);

  // Reset session & playback state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      resetAudioPlaybackState();
    };
  }, [resetAudioPlaybackState]);

  // Initialize HTMLAudioElement for trimmed Track playback
  useEffect(() => {
    resetAudioPlaybackState();

    const audio = new Audio();
    audio.preload = "auto";
    audioRef.current = audio;
    setAudioElement(audio);

    const handleReady = () => {
      ignoreNextPauseOnFinishRef.current = false;
      setAudioReady(true);
      applySessionEvent("RESET");
    };
    const handlePlay = () => {
      ignoreNextPauseOnFinishRef.current = false;
      applySessionEvent("PLAY_START");
    };
    const handlePause = () => {
      const trackDuration = effectiveTrackDurationRef.current;
      const audioDuration = Number.isFinite(audio.duration)
        ? audio.duration
        : 0;
      const endThreshold =
        trackDuration !== null
          ? trackDuration
          : audioDuration > 0
            ? audioDuration
            : null;
      const reachedTrackEnd =
        endThreshold !== null &&
        audio.currentTime >= Math.max(0, endThreshold - 0.02);

      if (
        ignoreNextPauseOnFinishRef.current ||
        audio.ended ||
        reachedTrackEnd
      ) {
        return;
      }
      resetPoseDetectionGuards();
      applySessionEvent("PAUSE_REQUEST");
    };
    const handleEnded = () => {
      ignoreNextPauseOnFinishRef.current = true;
      finalizeScoringOnComplete(audio.currentTime);
      applySessionEvent("TRACK_COMPLETE");
    };
    const handleError = () => {
      if (!audio.getAttribute("src")) return;
      ignoreNextPauseOnFinishRef.current = false;
      setAudioReady(false);
      applySessionEvent("RESET");
      setAudioPlaybackError("Failed to load Track audio.");
    };

    audio.addEventListener("loadeddata", handleReady);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("loadeddata", handleReady);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audioRef.current = null;
      setAudioElement(null);
    };
  }, [
    resetAudioPlaybackState,
    finalizeScoringOnComplete,
    resetPoseDetectionGuards,
    applySessionEvent,
  ]);

  // Trim decoded audio to Track Duration and load into HTMLAudioElement
  useEffect(() => {
    if (
      !audioElement ||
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

    audioElement.src = blobUrl;
    audioElement.load();

    return () => {
      audioElement.pause();
      audioElement.removeAttribute("src");
      audioElement.load();
      URL.revokeObjectURL(blobUrl);
    };
  }, [
    audioElement,
    choreography,
    decodedAudio,
    effectiveTrackDuration,
    resetAudioPlaybackState,
  ]);

  // Sync persisted settings store volume & mute to HTMLAudioElement
  useEffect(() => {
    if (!audioElement) return;
    audioElement.muted = muted;
    audioElement.volume = musicVolumeToGain(musicVolume, muted);
  }, [audioElement, musicVolume, muted]);

  // Render initial frame once audio or choreography updates
  useEffect(() => {
    renderAtTime(audioElement ? audioElement.currentTime : 0);
  }, [audioElement, renderAtTime]);

  // Sync active Key Pose Cues whenever Cue Lane visibility or session state changes
  useEffect(() => {
    if (
      !isStageReady ||
      stageError ||
      !choreography ||
      !isCueLaneVisible(session.status)
    ) {
      clearActiveCues();
      return;
    }
    syncActiveCues(audioElement?.currentTime ?? 0, choreography.keyPoses);
  }, [
    session.status,
    isStageReady,
    stageError,
    choreography,
    audioElement,
    clearActiveCues,
    syncActiveCues,
  ]);

  // Smooth 60fps+ playback loop with burst Evaluation Window MoveNet detection
  useEffect(() => {
    if (session.status !== "playing" || !audioElement || !choreography) return;

    let rafId = 0;

    const tick = () => {
      if (sessionRef.current.status !== "playing") {
        return;
      }

      const { finished, time } = resolvePlaybackTick(
        audioElement.currentTime,
        effectiveTrackDuration,
      );

      if (finished) {
        ignoreNextPauseOnFinishRef.current = true;
        finalizeScoringOnComplete(time);
        clearActiveCues();
        audioElement.pause();
        audioElement.currentTime = time;
        syncElapsedSeconds(time);
        renderAtTime(time);
        applySessionEvent("TRACK_COMPLETE");
        return;
      }

      syncElapsedSeconds(time);
      const nextCues = syncActiveCues(time, choreography.keyPoses);
      if (hasCueArrivalCrossing(prevPlayingCuesRef.current, nextCues)) {
        for (const triggerPulse of hitZonePulseListenersRef.current) {
          triggerPulse();
        }
      }
      prevPlayingCuesRef.current = nextCues;
      for (const syncCue of cueSyncListenersRef.current) {
        syncCue(time);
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
      prevPlayingCuesRef.current = [];
      resetPoseDetectionGuards();
    };
  }, [
    session.status,
    audioElement,
    choreography,
    effectiveTrackDuration,
    renderAtTime,
    syncElapsedSeconds,
    triggerPoseDetection,
    resetPoseDetectionGuards,
    getPendingDetectionSampleTime,
    finalizeScoringOnComplete,
    applyScoringState,
    applySessionEvent,
    clearActiveCues,
    syncActiveCues,
  ]);

  const rewindStageToStart = useCallback(
    (audio: HTMLAudioElement) => {
      resetScoringSession();
      resetCueRun();
      audio.currentTime = 0;
      syncElapsedSeconds(0);
      syncActiveCues(0, choreographyRef.current?.keyPoses);
      renderAtTime(0);
    },
    [
      resetScoringSession,
      resetCueRun,
      syncElapsedSeconds,
      syncActiveCues,
      renderAtTime,
    ],
  );

  const startAudioPlayback = useCallback(() => {
    if (!audioElement || !isStageReady) return;
    const previousSession = sessionRef.current;
    ignoreNextPauseOnFinishRef.current = false;

    if (
      effectiveTrackDuration !== null &&
      audioElement.currentTime >= effectiveTrackDuration
    ) {
      rewindStageToStart(audioElement);
    }

    applySessionEvent("COUNTDOWN_COMPLETE");
    void audioElement.play().catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      sessionRef.current = previousSession;
      setSession(previousSession);
    });
  }, [
    audioElement,
    isStageReady,
    effectiveTrackDuration,
    rewindStageToStart,
    applySessionEvent,
  ]);

  // 3-second countdown timer driving Play, Resume, and Restart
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
      if (!audioElement || !isStageReady) return;
      ignoreNextPauseOnFinishRef.current = false;

      if (
        options?.forceRestart ||
        (effectiveTrackDuration !== null &&
          audioElement.currentTime >= effectiveTrackDuration)
      ) {
        rewindStageToStart(audioElement);
      }

      setCountdownValue(PLAY_COUNTDOWN_SECONDS);
      applySessionEvent(event);
    },
    [
      audioElement,
      isStageReady,
      effectiveTrackDuration,
      rewindStageToStart,
      applySessionEvent,
    ],
  );

  const handleStart = useCallback(() => {
    beginCountdown("PLAY_REQUEST");
  }, [beginCountdown]);

  const handlePause = useCallback(() => {
    if (!audioElement || !isStageReady) return;
    resetPoseDetectionGuards();
    applySessionEvent("PAUSE_REQUEST");
    if (!audioElement.paused) {
      audioElement.pause();
    }
  }, [audioElement, isStageReady, resetPoseDetectionGuards, applySessionEvent]);

  const handleOpenMenu = useCallback(() => {
    if (!audioElement || !isStageReady) return;
    resetPoseDetectionGuards();
    applySessionEvent("MENU_OPEN");
    if (!audioElement.paused) {
      audioElement.pause();
    }
  }, [audioElement, isStageReady, resetPoseDetectionGuards, applySessionEvent]);

  const handleCloseMenu = useCallback(() => {
    applySessionEvent("MENU_CLOSE");
  }, [applySessionEvent]);

  const handleResume = useCallback(() => {
    beginCountdown("RESUME_REQUEST");
  }, [beginCountdown]);

  const handleRestart = useCallback(() => {
    beginCountdown("RESTART_REQUEST", { forceRestart: true });
  }, [beginCountdown]);

  const handleReplay = useCallback(() => {
    if (
      !audioElement ||
      !isStageReady ||
      sessionRef.current.status !== "complete"
    ) {
      return;
    }
    ignoreNextPauseOnFinishRef.current = false;
    rewindStageToStart(audioElement);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("REPLAY_REQUEST");
  }, [audioElement, isStageReady, rewindStageToStart, applySessionEvent]);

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
    canvasRef,
    videoRef,
    isLoading:
      !stageError && (choreographyLoading || !audioReady || !poseSetupSettled),
    choreographyLoading,
    audioReady,
    modelSetupSettled,
    cameraSetupSettled,
    audioError,
    stageError,
    cameraMode,
    showCameraMonitor,
    mirrorCamera,
    isRetryingCamera,
    currentTime: elapsedSeconds,
    duration: effectiveTrackDuration ?? track.duration,
    runningScore,
    activePopups,
    activeCues,
    cueRunKey,
    showCueLane:
      isCueLaneVisible(session.status) && isStageReady && !stageError,
    isCuePlaying: session.status === "playing",
    getPlaybackTime,
    registerCueSync,
    registerHitZonePulse,
    trackSummary,
    countdownValue,
    showPrePlayOverlay:
      session.status === "pre-play" && isStageReady && !stageError,
    showCountdownOverlay:
      session.status === "countdown" && isStageReady && !stageError,
    showMenuDialog:
      (session.status === "pre-play-menu" || session.status === "paused") &&
      isStageReady &&
      !stageError,
    isGamePaused: session.status === "paused",
    isGameStarted: session.status === "playing" || session.status === "paused",
    atmosphereMode: resolveStageAtmosphereMode(session.status),
    showCompleteOverlay:
      session.status === "complete" && isStageReady && !stageError,
    musicVolume,
    muted,
    handleStart,
    handlePause,
    handleOpenMenu,
    handleCloseMenu,
    handleResume,
    handleRestart,
    handleReplay,
    handleCancelCountdown,
    handleRetry,
    handleRetryCamera,
    handleToggleMuted,
    handleVolumeChange,
  };
}
