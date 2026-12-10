"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getActiveKeyPoseCues,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type KeyPoseCue,
  resolvePlaybackTick,
  type TimedKeyPose,
} from "@/lib/choreography";
import {
  type ChromaKeyRenderer,
  createChromaKeyRenderer,
  fitStageDimensions,
} from "@/lib/chroma-key";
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
  transitionPlayStageSession,
} from "../_lib/play-stage-session";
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
 * Orchestrates Play Stage `.mp4` video + audio playback, WebGL chroma-key
 * Main Stage rendering at natural video aspect ratio, 3-second start/resume
 * countdown, session transitions, keyboard shortcuts, and persisted volume controls.
 */
export function usePlayStage(track: PublishedTrack) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoundsRef = useRef<HTMLDivElement | null>(null);
  const trackVideoRef = useRef<HTMLVideoElement | null>(null);
  const chromaRendererRef = useRef<ChromaKeyRenderer | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);

  const {
    videoRef,
    poseSetupSettled,
    cameraSetupSettled,
    modelSetupSettled,
    cameraMode,
    cameraReadiness,
    moveNetReadiness,
    retryAction,
    showCameraMonitor,
    isRetryingSetup,
    handleRetrySetup,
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
    reloadChoreography,
  } = useTrackAssets({
    choreographyUrl: track.choreographyUrl,
  });

  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(
    track.videoUrl ? null : "Track video is unavailable.",
  );
  const [webglError, setWebglError] = useState<string | null>(null);
  const [videoNaturalSize, setVideoNaturalSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [videoDuration, setVideoDuration] = useState<number | null>(null);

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

  const stageError = choreographyError ?? videoError ?? webglError;
  const isStageReady = choreography !== null && videoReady && poseSetupSettled;
  const choreographyRef = useRef(choreography);
  choreographyRef.current = choreography;

  const effectiveTrackDuration =
    videoDuration !== null &&
    Number.isFinite(videoDuration) &&
    videoDuration > 0
      ? videoDuration
      : track.duration;
  const effectiveTrackDurationRef = useRef<number>(effectiveTrackDuration);
  effectiveTrackDurationRef.current = effectiveTrackDuration;

  const stageSize = useMemo(
    () =>
      fitStageDimensions({
        videoWidth: videoNaturalSize.width,
        videoHeight: videoNaturalSize.height,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
      }),
    [
      videoNaturalSize.width,
      videoNaturalSize.height,
      viewportSize.width,
      viewportSize.height,
    ],
  );
  const stageSizeRef = useRef(stageSize);
  stageSizeRef.current = stageSize;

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
    (
      time: number,
      keyPoses: readonly TimedKeyPose[] | undefined,
    ): KeyPoseCue[] => {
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
    return trackVideoRef.current?.currentTime ?? 0;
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

  const resetVideoPlaybackState = useCallback(() => {
    ignoreNextPauseOnFinishRef.current = false;
    resetScoringSession();
    resetCueRun();
    syncElapsedSeconds(0);
    setVideoReady(false);
    setVideoNaturalSize({ width: 0, height: 0 });
    setVideoDuration(null);
    setVideoError(track.videoUrl ? null : "Track video is unavailable.");
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("RESET");
  }, [
    track.videoUrl,
    resetScoringSession,
    resetCueRun,
    syncElapsedSeconds,
    applySessionEvent,
  ]);

  const renderCurrentVideoFrame = useCallback(() => {
    const renderer = chromaRendererRef.current;
    const video = trackVideoRef.current;
    if (!renderer || !video || video.readyState < 2) return;
    try {
      renderer.renderFrame(video);
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : "Failed to render video frame.",
      );
    }
  }, []);

  const initWebGLRenderer = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    chromaRendererRef.current?.dispose();
    const result = createChromaKeyRenderer(canvas);
    if (!result.ok) {
      setWebglError(result.error);
      chromaRendererRef.current = null;
      return;
    }

    setWebglError(null);
    chromaRendererRef.current = result.renderer;
    const { width, height } = stageSizeRef.current;
    if (width > 0 && height > 0) {
      const dpr = window.devicePixelRatio || 1;
      result.renderer.resize(Math.round(width * dpr), Math.round(height * dpr));
    }
    renderCurrentVideoFrame();
  }, [renderCurrentVideoFrame]);

  // Initialize WebGL chroma-key renderer on Main Stage canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      chromaRendererRef.current = null;
      setWebglError("WebGL context lost.");
    };
    const handleContextRestored = () => {
      initWebGLRenderer();
    };

    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
    initWebGLRenderer();

    return () => {
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      chromaRendererRef.current?.dispose();
      chromaRendererRef.current = null;
    };
  }, [initWebGLRenderer]);

  // Observe available stage viewport bounds for natural-aspect Main Stage sizing
  useEffect(() => {
    const boundsEl = stageBoundsRef.current;
    if (!boundsEl) return;

    const updateViewport = (width: number, height: number) => {
      const safeW = Math.max(0, Math.floor(width));
      const safeH = Math.max(0, Math.floor(height));
      setViewportSize((prev) =>
        prev.width === safeW && prev.height === safeH
          ? prev
          : { width: safeW, height: safeH },
      );
    };

    const rect = boundsEl.getBoundingClientRect();
    updateViewport(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateViewport(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(boundsEl);

    return () => observer.disconnect();
  }, []);

  // Sync WebGL backing store to contained Main Stage dimensions and redraw current frame
  useEffect(() => {
    const renderer = chromaRendererRef.current;
    if (!renderer || stageSize.width <= 0 || stageSize.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    renderer.resize(
      Math.round(stageSize.width * dpr),
      Math.round(stageSize.height * dpr),
    );
    if (videoReady) {
      renderCurrentVideoFrame();
    }
  }, [stageSize.width, stageSize.height, videoReady, renderCurrentVideoFrame]);

  // Reset session & playback state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      resetVideoPlaybackState();
    };
  }, [resetVideoPlaybackState]);

  // Wire Track <video> events for metadata, readiness, playback, completion, and errors
  useEffect(() => {
    const video = trackVideoRef.current;
    if (!video) return;

    resetVideoPlaybackState();
    if (!track.videoUrl) {
      return;
    }

    const syncMetadata = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setVideoNaturalSize((prev) =>
          prev.width === video.videoWidth && prev.height === video.videoHeight
            ? prev
            : { width: video.videoWidth, height: video.videoHeight },
        );
      }
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setVideoDuration(video.duration);
      }
    };

    const handleReady = () => {
      syncMetadata();
      ignoreNextPauseOnFinishRef.current = false;
      setVideoReady(true);
      setVideoError(null);
      renderCurrentVideoFrame();
      applySessionEvent("RESET");
    };

    const handlePlay = () => {
      ignoreNextPauseOnFinishRef.current = false;
      applySessionEvent("PLAY_START");
    };

    const handlePause = () => {
      const endThreshold = effectiveTrackDurationRef.current;
      const reachedTrackEnd =
        endThreshold > 0 &&
        video.currentTime >= Math.max(0, endThreshold - 0.02);

      if (
        ignoreNextPauseOnFinishRef.current ||
        video.ended ||
        reachedTrackEnd
      ) {
        return;
      }
      resetPoseDetectionGuards();
      applySessionEvent("PAUSE_REQUEST");
    };

    const handleEnded = () => {
      ignoreNextPauseOnFinishRef.current = true;
      finalizeScoringOnComplete(video.currentTime);
      applySessionEvent("TRACK_COMPLETE");
    };

    const handleSeeked = () => {
      renderCurrentVideoFrame();
    };

    const handleError = () => {
      if (!video.getAttribute("src")) return;
      ignoreNextPauseOnFinishRef.current = false;
      setVideoReady(false);
      applySessionEvent("RESET");
      setVideoError("Failed to load Track video.");
    };

    video.addEventListener("loadedmetadata", syncMetadata);
    video.addEventListener("durationchange", syncMetadata);
    video.addEventListener("loadeddata", handleReady);
    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("error", handleError);

    video.load();

    return () => {
      video.removeEventListener("loadedmetadata", syncMetadata);
      video.removeEventListener("durationchange", syncMetadata);
      video.removeEventListener("loadeddata", handleReady);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleError);
      video.pause();
    };
  }, [
    track.videoUrl,
    resetVideoPlaybackState,
    renderCurrentVideoFrame,
    finalizeScoringOnComplete,
    resetPoseDetectionGuards,
    applySessionEvent,
  ]);

  // Sync persisted settings store volume & mute directly to Track <video>
  useEffect(() => {
    const video = trackVideoRef.current;
    if (!video) return;
    video.muted = muted;
    video.volume = musicVolumeToGain(musicVolume, muted);
  }, [musicVolume, muted]);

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
    syncActiveCues(
      trackVideoRef.current?.currentTime ?? 0,
      choreography.keyPoses,
    );
  }, [
    session.status,
    isStageReady,
    stageError,
    choreography,
    clearActiveCues,
    syncActiveCues,
  ]);

  // Smooth 60fps+ playback loop driving WebGL chroma-key frames & Evaluation Window scoring
  useEffect(() => {
    const video = trackVideoRef.current;
    if (session.status !== "playing" || !video || !choreography) return;

    let rafId = 0;

    const tick = () => {
      if (sessionRef.current.status !== "playing") {
        return;
      }

      const { finished, time } = resolvePlaybackTick(
        video.currentTime,
        effectiveTrackDuration,
      );

      if (finished) {
        ignoreNextPauseOnFinishRef.current = true;
        finalizeScoringOnComplete(time);
        clearActiveCues();
        video.pause();
        video.currentTime = time;
        syncElapsedSeconds(time);
        renderCurrentVideoFrame();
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

      renderCurrentVideoFrame();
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
    choreography,
    effectiveTrackDuration,
    renderCurrentVideoFrame,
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
    (video: HTMLVideoElement) => {
      resetScoringSession();
      resetCueRun();
      video.currentTime = 0;
      syncElapsedSeconds(0);
      syncActiveCues(0, choreographyRef.current?.keyPoses);
      renderCurrentVideoFrame();
    },
    [
      resetScoringSession,
      resetCueRun,
      syncElapsedSeconds,
      syncActiveCues,
      renderCurrentVideoFrame,
    ],
  );

  const rewindIfFinished = useCallback(
    (video: HTMLVideoElement) => {
      if (video.currentTime >= effectiveTrackDuration) {
        rewindStageToStart(video);
      }
    },
    [effectiveTrackDuration, rewindStageToStart],
  );

  const startVideoPlayback = useCallback(() => {
    const video = trackVideoRef.current;
    if (!video || !isStageReady) return;
    const previousSession = sessionRef.current;
    ignoreNextPauseOnFinishRef.current = false;

    rewindIfFinished(video);

    applySessionEvent("COUNTDOWN_COMPLETE");
    void video.play().catch((err) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      sessionRef.current = previousSession;
      setSession(previousSession);
    });
  }, [isStageReady, rewindIfFinished, applySessionEvent]);

  // 3-second countdown timer driving Play, Resume, and Restart
  useEffect(() => {
    if (session.status !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (countdownValue > 1) {
        setCountdownValue((prev) => prev - 1);
      } else {
        startVideoPlayback();
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [session.status, countdownValue, startVideoPlayback]);

  const beginCountdown = useCallback(
    (event: "PLAY_REQUEST" | "RESUME_REQUEST") => {
      const video = trackVideoRef.current;
      if (!video || !isStageReady) return;
      ignoreNextPauseOnFinishRef.current = false;

      rewindIfFinished(video);

      setCountdownValue(PLAY_COUNTDOWN_SECONDS);
      applySessionEvent(event);
    },
    [isStageReady, rewindIfFinished, applySessionEvent],
  );

  const handleStart = useCallback(() => {
    beginCountdown("PLAY_REQUEST");
  }, [beginCountdown]);

  const pauseWithSessionEvent = useCallback(
    (event: "PAUSE_REQUEST" | "MENU_OPEN") => {
      const video = trackVideoRef.current;
      if (!video || !isStageReady) return;
      resetPoseDetectionGuards();
      applySessionEvent(event);
      if (!video.paused) {
        video.pause();
      }
    },
    [isStageReady, resetPoseDetectionGuards, applySessionEvent],
  );

  const handlePause = useCallback(() => {
    pauseWithSessionEvent("PAUSE_REQUEST");
  }, [pauseWithSessionEvent]);

  const handleOpenMenu = useCallback(() => {
    pauseWithSessionEvent("MENU_OPEN");
  }, [pauseWithSessionEvent]);

  const handleCloseMenu = useCallback(() => {
    applySessionEvent("MENU_CLOSE");
  }, [applySessionEvent]);

  const handleResume = useCallback(() => {
    beginCountdown("RESUME_REQUEST");
  }, [beginCountdown]);

  const handleRestart = useCallback(() => {
    const video = trackVideoRef.current;
    if (!video || !isStageReady) return;
    ignoreNextPauseOnFinishRef.current = false;
    resetPoseDetectionGuards();
    if (!video.paused) {
      video.pause();
    }
    rewindStageToStart(video);
    applySessionEvent("RESTART_REQUEST");
  }, [
    isStageReady,
    resetPoseDetectionGuards,
    rewindStageToStart,
    applySessionEvent,
  ]);

  const handleReplay = useCallback(() => {
    const video = trackVideoRef.current;
    if (!video || !isStageReady || sessionRef.current.status !== "complete") {
      return;
    }
    ignoreNextPauseOnFinishRef.current = false;
    rewindStageToStart(video);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("REPLAY_REQUEST");
  }, [isStageReady, rewindStageToStart, applySessionEvent]);

  const handleCancelCountdown = useCallback(() => {
    applySessionEvent("COUNTDOWN_CANCEL");
  }, [applySessionEvent]);

  const handleRetry = useCallback(() => {
    if (choreographyError) {
      void reloadChoreography();
    }
    if (videoError && track.videoUrl) {
      resetVideoPlaybackState();
      trackVideoRef.current?.load();
    }
    if (webglError) {
      initWebGLRenderer();
    }
  }, [
    choreographyError,
    videoError,
    webglError,
    track.videoUrl,
    reloadChoreography,
    resetVideoPlaybackState,
    initWebGLRenderer,
  ]);

  // Spacebar Play/Pause/Resume & Escape Pause/Cancel Countdown shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (sessionRef.current.isMenuOpen) return;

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
    stageBoundsRef,
    stageSize,
    trackVideoRef,
    trackVideoUrl: track.videoUrl,
    cameraVideoRef: videoRef,
    isLoading:
      !stageError && (choreographyLoading || !videoReady || !poseSetupSettled),
    choreographyLoading,
    videoReady,
    modelSetupSettled,
    cameraSetupSettled,
    videoError,
    stageError,
    cameraMode,
    cameraReadiness,
    moveNetReadiness,
    retryAction,
    showCameraMonitor,
    mirrorCamera,
    isRetryingSetup,
    currentTime: elapsedSeconds,
    duration: effectiveTrackDuration,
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
    showMenuDialog: session.isMenuOpen && isStageReady && !stageError,
    isMenuPaused: session.status === "paused",
    isMenuDisabled:
      !isStageReady ||
      Boolean(stageError) ||
      session.status === "countdown" ||
      session.status === "complete",
    isPlaying: session.status === "playing",
    atmosphereMode: resolveStageAtmosphereMode(session.status),
    showCompleteOverlay:
      session.status === "complete" && isStageReady && !stageError,
    handleStart,
    handlePause,
    handleOpenMenu,
    handleCloseMenu,
    handleResume,
    handleRestart,
    handleReplay,
    handleCancelCountdown,
    handleRetry,
    handleRetrySetup,
  };
}
