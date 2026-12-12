"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { resolveVideoAspectRatio } from "@/app/(client)/_lib/pose-comparison";
import { useCueLaneSync } from "@/hooks/use-cue-lane-sync";
import { resolvePlaybackTick } from "@/lib/choreography";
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
  type BodyFramingHint,
  classifyFramingProfile,
  evaluateFramingAlignment,
  type FramingLockInState,
  getInitialFramingHint,
  INITIAL_FRAMING_LOCK_IN_STATE,
  stepFramingLockIn,
} from "../_lib/body-framing";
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
  isPlayStageMenuDisabled,
  musicVolumeToGain,
  PLAY_COUNTDOWN_SECONDS,
  type PlayStageEvent,
  type PlayStageSession,
  type PlayStageTransitionContext,
  resolveStageAtmosphereMode,
  transitionPlayStageSession,
} from "../_lib/play-stage-session";
import {
  createStageAudioGraphController,
  type StageAudioGraphController,
} from "../_lib/stage-audio-graph";
import { MAX_STAGE_CANVAS_DPR } from "../_lib/stage-room-scene";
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

function observeBoundsDimensions(
  boundsEl: HTMLElement | null,
  onResize: (size: { width: number; height: number }) => void,
): (() => void) | undefined {
  if (!boundsEl) return undefined;

  const update = (width: number, height: number) => {
    onResize({
      width: Math.max(0, Math.floor(width)),
      height: Math.max(0, Math.floor(height)),
    });
  };

  const rect = boundsEl.getBoundingClientRect();
  update(rect.width, rect.height);

  if (typeof ResizeObserver !== "function") {
    return undefined;
  }

  const observer = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (!entry) return;
    update(entry.contentRect.width, entry.contentRect.height);
  });
  observer.observe(boundsEl);

  return () => observer.disconnect();
}

/**
 * Orchestrates Play Stage `.mp4` video + audio playback, WebGL chroma-key
 * Main Stage rendering at natural video aspect ratio, Body Framing, 3-second
 * resume countdown, session transitions, keyboard shortcuts, and volume controls.
 */
export function usePlayStage(track: PublishedTrack) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoundsRef = useRef<HTMLDivElement | null>(null);
  const framingBoundsRef = useRef<HTMLDivElement | null>(null);
  const trackVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageAudioControllerRef = useRef<StageAudioGraphController | null>(
    null,
  );
  const chromaRendererRef = useRef<ChromaKeyRenderer | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);
  const videoFrameDirtyRef = useRef(true);
  const lastRenderedVideoTimeRef = useRef(-1);

  const {
    videoRef,
    cameraVideoSize,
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
  const cameraVideoSizeRef = useRef(cameraVideoSize);
  cameraVideoSizeRef.current = cameraVideoSize;
  const scoringStateRef = useRef<PlayStageScoringState>(
    createInitialScoringState(),
  );
  const [runningScore, setRunningScore] = useState<number | null>(null);
  const [activePopups, setActivePopups] = useState<PoseJudgmentPopup[]>([]);
  const getPlaybackTime = useCallback(() => {
    return trackVideoRef.current?.currentTime ?? 0;
  }, []);
  const {
    activeCues,
    cueRunKey,
    syncCuesAtTime,
    clearActiveCues,
    resetCueCrossing,
    resetCueRun,
    registerCueSync,
    registerHitZonePulse,
  } = useCueLaneSync(getPlaybackTime);
  const [trackSummary, setTrackSummary] = useState<TrackScoreSummary | null>(
    null,
  );

  const {
    choreography,
    choreographyLoading,
    choreographyError,
    reloadChoreography,
    videoBlobUrl,
    videoLoading,
    videoProgress,
    videoDownloadError,
    reloadVideo,
  } = useTrackAssets({
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    choreographyUrl: track.choreographyUrl,
    videoUrl: track.videoUrl,
  });

  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [videoNaturalSize, setVideoNaturalSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [framingViewportSize, setFramingViewportSize] = useState<{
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
  const [framingHint, setFramingHint] = useState<BodyFramingHint>(() =>
    getInitialFramingHint("full-body"),
  );
  const [framingLockInProgress, setFramingLockInProgress] = useState(0);
  const framingLockInRef = useRef<FramingLockInState>(
    INITIAL_FRAMING_LOCK_IN_STATE,
  );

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

  const stageError =
    choreographyError ?? videoDownloadError ?? videoError ?? webglError;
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
  const framingProfile = useMemo(
    () => classifyFramingProfile(choreography?.keyPoses ?? []),
    [choreography],
  );
  const framingFrameSize = useMemo(
    () =>
      fitStageDimensions({
        videoWidth: cameraVideoSize.width,
        videoHeight: cameraVideoSize.height,
        viewportWidth: framingViewportSize.width,
        viewportHeight: framingViewportSize.height,
      }),
    [
      cameraVideoSize.width,
      cameraVideoSize.height,
      framingViewportSize.width,
      framingViewportSize.height,
    ],
  );
  const stageSizeRef = useRef(stageSize);
  stageSizeRef.current = stageSize;

  const applySessionEvent = useCallback(
    (event: PlayStageEvent, context?: PlayStageTransitionContext) => {
      sessionRef.current = transitionPlayStageSession(
        sessionRef.current,
        event,
        context,
      );
      setSession((prev) => transitionPlayStageSession(prev, event, context));
    },
    [],
  );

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
    videoFrameDirtyRef.current = true;
    lastRenderedVideoTimeRef.current = -1;
    resetScoringSession();
    resetCueRun();
    syncElapsedSeconds(0);
    setVideoReady(false);
    setVideoNaturalSize({ width: 0, height: 0 });
    setVideoDuration(null);
    setVideoError(null);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("RESET");
  }, [resetScoringSession, resetCueRun, syncElapsedSeconds, applySessionEvent]);

  const renderCurrentVideoFrame = useCallback((force = true) => {
    const renderer = chromaRendererRef.current;
    const video = trackVideoRef.current;
    if (!renderer || !video || video.readyState < 2) return;
    if (!force) {
      const hasRvfc =
        typeof (
          video as HTMLVideoElement & { requestVideoFrameCallback?: unknown }
        ).requestVideoFrameCallback === "function";
      if (hasRvfc) {
        if (!videoFrameDirtyRef.current) return;
      } else if (video.currentTime === lastRenderedVideoTimeRef.current) {
        return;
      }
    }
    videoFrameDirtyRef.current = false;
    lastRenderedVideoTimeRef.current = video.currentTime;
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
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_STAGE_CANVAS_DPR);
      result.renderer.resize(Math.round(width * dpr), Math.round(height * dpr));
    }
    renderCurrentVideoFrame(true);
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
    return observeBoundsDimensions(stageBoundsRef.current, (next) => {
      setViewportSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    });
  }, []);

  // Observe full-screen Body Framing bounds when active to size the 1:1 uncropped camera box
  useEffect(() => {
    if (session.status !== "framing") return;
    return observeBoundsDimensions(framingBoundsRef.current, (next) => {
      setFramingViewportSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    });
  }, [session.status]);

  // Sync WebGL backing store to contained Main Stage dimensions and redraw current frame
  useEffect(() => {
    const renderer = chromaRendererRef.current;
    if (!renderer || stageSize.width <= 0 || stageSize.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_STAGE_CANVAS_DPR);
    renderer.resize(
      Math.round(stageSize.width * dpr),
      Math.round(stageSize.height * dpr),
    );
    if (videoReady) {
      renderCurrentVideoFrame(true);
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
    if (!videoBlobUrl) {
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
      renderCurrentVideoFrame(true);
      applySessionEvent("RESET");
    };

    const handlePlay = () => {
      ignoreNextPauseOnFinishRef.current = false;
      void stageAudioControllerRef.current?.ensureActive();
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
      renderCurrentVideoFrame(true);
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
    videoBlobUrl,
    resetVideoPlaybackState,
    renderCurrentVideoFrame,
    finalizeScoringOnComplete,
    resetPoseDetectionGuards,
    applySessionEvent,
  ]);

  // Manage Web Audio AnalyserNode + downstream GainNode lifecycle for Track <video>
  useEffect(() => {
    const video = trackVideoRef.current;
    if (!video) return;

    const controller = createStageAudioGraphController({
      mediaElement: video,
    });
    const { musicVolume: initialVolume, muted: initialMuted } =
      useSettingsStore.getState();
    controller.setVolume(initialVolume, initialMuted);
    stageAudioControllerRef.current = controller;

    return () => {
      controller.dispose();
      if (stageAudioControllerRef.current === controller) {
        stageAudioControllerRef.current = null;
      }
    };
  }, []);

  // Sync persisted settings store volume & mute downstream (or natively on fallback)
  useEffect(() => {
    const controller = stageAudioControllerRef.current;
    if (controller) {
      controller.setVolume(musicVolume, muted);
      return;
    }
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
    syncCuesAtTime(
      trackVideoRef.current?.currentTime ?? 0,
      choreography.keyPoses,
    );
  }, [
    session.status,
    isStageReady,
    stageError,
    choreography,
    clearActiveCues,
    syncCuesAtTime,
  ]);

  // Smooth 60fps+ playback loop driving WebGL chroma-key frames & Evaluation Window scoring
  useEffect(() => {
    const video = trackVideoRef.current;
    if (session.status !== "playing" || !video || !choreography) return;

    let rafId = 0;
    let rvfcId = 0;
    const videoWithRvfc = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (callback: () => void) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    };
    const hasRvfc =
      typeof videoWithRvfc.requestVideoFrameCallback === "function";

    videoFrameDirtyRef.current = true;
    const scheduleNextVideoFrame = () => {
      if (!hasRvfc || sessionRef.current.status !== "playing") return;
      rvfcId = videoWithRvfc.requestVideoFrameCallback!(() => {
        videoFrameDirtyRef.current = true;
        scheduleNextVideoFrame();
      });
    };
    scheduleNextVideoFrame();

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
        renderCurrentVideoFrame(true);
        applySessionEvent("TRACK_COMPLETE");
        return;
      }

      syncElapsedSeconds(time);
      syncCuesAtTime(time, choreography.keyPoses, {
        emitPlaybackSync: !video.paused,
      });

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
            const cameraSize = cameraVideoSizeRef.current;
            scoringStateRef.current = recordPoseDetectionFrame(
              scoringStateRef.current,
              choreography.keyPoses,
              sampleTime,
              keypoints,
              {
                mirrorCamera,
                threshold,
                playerAspectRatio: resolveVideoAspectRatio(
                  cameraSize.width,
                  cameraSize.height,
                ),
                targetAspectRatio: resolveVideoAspectRatio(
                  video.videoWidth,
                  video.videoHeight,
                ),
              },
            );
          });
        }
      }

      renderCurrentVideoFrame(false);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (
        hasRvfc &&
        rvfcId !== 0 &&
        typeof videoWithRvfc.cancelVideoFrameCallback === "function"
      ) {
        videoWithRvfc.cancelVideoFrameCallback(rvfcId);
      }
      resetCueCrossing();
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
    resetCueCrossing,
    syncCuesAtTime,
  ]);

  const rewindStageToStart = useCallback(
    (video: HTMLVideoElement) => {
      resetScoringSession();
      resetCueRun();
      video.currentTime = 0;
      syncElapsedSeconds(0);
      syncCuesAtTime(0, choreographyRef.current?.keyPoses);
      renderCurrentVideoFrame(true);
    },
    [
      resetScoringSession,
      resetCueRun,
      syncElapsedSeconds,
      syncCuesAtTime,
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

  const preparePlaybackStart = useCallback(
    (video: HTMLVideoElement) => {
      ignoreNextPauseOnFinishRef.current = false;
      rewindIfFinished(video);
      void stageAudioControllerRef.current?.ensureActive();
    },
    [rewindIfFinished],
  );

  const startVideoPlayback = useCallback(
    (
      event:
        | "PLAY_REQUEST"
        | "COUNTDOWN_COMPLETE"
        | "FRAMING_COMPLETE"
        | "FRAMING_SKIP",
      context?: PlayStageTransitionContext,
    ) => {
      const video = trackVideoRef.current;
      if (!video || !isStageReady) return;
      const previousSession = sessionRef.current;
      preparePlaybackStart(video);

      applySessionEvent(event, context);
      void video.play().catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        sessionRef.current = previousSession;
        setSession(previousSession);
      });
    },
    [isStageReady, preparePlaybackStart, applySessionEvent],
  );

  // Cancel Body Framing cleanly back to pre-play if webcam disconnects or Model becomes unavailable
  useEffect(() => {
    if (session.status === "framing" && cameraMode !== "ready") {
      resetPoseDetectionGuards();
      applySessionEvent("CAMERA_DISCONNECT");
    }
  }, [session.status, cameraMode, resetPoseDetectionGuards, applySessionEvent]);

  // 3-second countdown timer driving Resume from Pause Menu
  useEffect(() => {
    if (session.status !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (countdownValue > 1) {
        setCountdownValue((prev) => prev - 1);
      } else {
        startVideoPlayback("COUNTDOWN_COMPLETE");
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [session.status, countdownValue, startVideoPlayback]);

  const beginResumeCountdown = useCallback(() => {
    const video = trackVideoRef.current;
    if (!video || !isStageReady) return;
    preparePlaybackStart(video);
    setCountdownValue(PLAY_COUNTDOWN_SECONDS);
    applySessionEvent("RESUME_REQUEST");
  }, [isStageReady, preparePlaybackStart, applySessionEvent]);

  const handleStart = useCallback(() => {
    const video = trackVideoRef.current;
    if (!video || !isStageReady) return;
    const mode = cameraModeRef.current;
    if (mode === "preparing") return;

    if (mode === "ready") {
      preparePlaybackStart(video);
      applySessionEvent("PLAY_REQUEST", { cameraMode: "ready" });
      return;
    }

    startVideoPlayback("PLAY_REQUEST", { cameraMode: "practice" });
  }, [
    isStageReady,
    preparePlaybackStart,
    applySessionEvent,
    startVideoPlayback,
  ]);

  const handleCancelFraming = useCallback(() => {
    resetPoseDetectionGuards();
    applySessionEvent("FRAMING_CANCEL");
  }, [resetPoseDetectionGuards, applySessionEvent]);

  const resetFramingLockIn = useCallback(() => {
    framingLockInRef.current = INITIAL_FRAMING_LOCK_IN_STATE;
    setFramingLockInProgress(0);
  }, []);

  const finishFraming = useCallback(
    (event: "FRAMING_COMPLETE" | "FRAMING_SKIP") => {
      if (sessionRef.current.status !== "framing") return;
      resetFramingLockIn();
      resetPoseDetectionGuards();
      startVideoPlayback(event);
    },
    [resetFramingLockIn, resetPoseDetectionGuards, startVideoPlayback],
  );

  const handleSkipFraming = useCallback(() => {
    finishFraming("FRAMING_SKIP");
  }, [finishFraming]);

  // Live MoveNet pose sampling, coaching hints, and ~700ms lock-in during Body Framing
  useEffect(() => {
    if (
      session.status !== "framing" ||
      !isStageReady ||
      cameraMode !== "ready"
    ) {
      resetFramingLockIn();
      return;
    }

    resetFramingLockIn();
    setFramingHint(getInitialFramingHint(framingProfile));

    let rafId = 0;

    const tick = () => {
      if (
        sessionRef.current.status !== "framing" ||
        cameraModeRef.current !== "ready"
      ) {
        return;
      }

      const nowMs =
        typeof performance !== "undefined" ? performance.now() : Date.now();

      triggerPoseDetection(nowMs / 1000, (keypoints) => {
        if (
          sessionRef.current.status !== "framing" ||
          cameraModeRef.current !== "ready"
        ) {
          return;
        }

        const { mirrorCamera: currentMirror, threshold } =
          useSettingsStore.getState();
        const evaluation = evaluateFramingAlignment(keypoints, framingProfile, {
          mirrorCamera: currentMirror,
          threshold,
        });
        setFramingHint(evaluation.hint);

        const evalNowMs =
          typeof performance !== "undefined" ? performance.now() : Date.now();
        const nextLockIn = stepFramingLockIn(
          framingLockInRef.current,
          evaluation.isAligned,
          evalNowMs,
        );
        framingLockInRef.current = nextLockIn;
        setFramingLockInProgress(nextLockIn.progress);

        if (nextLockIn.isComplete) {
          finishFraming("FRAMING_COMPLETE");
        }
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      resetFramingLockIn();
      resetPoseDetectionGuards();
    };
  }, [
    session.status,
    isStageReady,
    cameraMode,
    framingProfile,
    triggerPoseDetection,
    resetFramingLockIn,
    resetPoseDetectionGuards,
    finishFraming,
  ]);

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
    beginResumeCountdown();
  }, [beginResumeCountdown]);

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
    void stageAudioControllerRef.current?.ensureActive();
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
    if (videoDownloadError) {
      void reloadVideo();
    } else if (videoError) {
      if (videoBlobUrl) {
        resetVideoPlaybackState();
        trackVideoRef.current?.load();
      } else {
        void reloadVideo();
      }
    }
    if (webglError) {
      initWebGLRenderer();
    }
  }, [
    choreographyError,
    videoDownloadError,
    videoError,
    videoBlobUrl,
    webglError,
    reloadChoreography,
    reloadVideo,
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
        } else if (status === "framing") {
          event.preventDefault();
          handleCancelFraming();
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
  }, [
    handleStart,
    handlePause,
    handleResume,
    handleCancelFraming,
    handleCancelCountdown,
  ]);

  const sampleAudioFrequencyData = useCallback(() => {
    return stageAudioControllerRef.current?.sampleFrequencyData() ?? null;
  }, []);

  return {
    canvasRef,
    stageBoundsRef,
    framingBoundsRef,
    stageSize,
    framingFrameSize,
    trackVideoRef,
    trackVideoUrl: videoBlobUrl,
    cameraVideoRef: videoRef,
    framing: {
      profile: framingProfile,
      hint: framingHint,
      lockInProgress: framingLockInProgress,
    },
    isLoading:
      !stageError &&
      (choreographyLoading || videoLoading || !videoReady || !poseSetupSettled),
    choreographyLoading,
    videoLoading,
    videoProgress,
    videoReady,
    modelSetupSettled,
    cameraSetupSettled,
    videoError: videoDownloadError ?? videoError,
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
    showFramingOverlay:
      session.status === "framing" &&
      isStageReady &&
      !stageError &&
      cameraMode === "ready",
    showCountdownOverlay:
      session.status === "countdown" && isStageReady && !stageError,
    showMenuDialog: session.isMenuOpen && isStageReady && !stageError,
    isMenuPaused: session.status === "paused",
    isMenuDisabled: isPlayStageMenuDisabled({
      isStageReady,
      hasStageError: Boolean(stageError),
      status: session.status,
    }),
    isPlaying: session.status === "playing",
    atmosphereMode: resolveStageAtmosphereMode(session.status),
    sampleAudioFrequencyData,
    showCompleteOverlay:
      session.status === "complete" && isStageReady && !stageError,
    handleStart,
    handlePause,
    handleOpenMenu,
    handleCloseMenu,
    handleResume,
    handleRestart,
    handleReplay,
    handleCancelFraming,
    handleSkipFraming,
    handleCancelCountdown,
    handleRetry,
    handleRetrySetup,
  };
}
