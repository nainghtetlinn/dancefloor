"use client";

import {
  ArrowLeft,
  FlipHorizontal2,
  ListMusic,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { drawPose } from "@/hooks/use-draw";
import { trimAudioToWav } from "@/lib/audio-trim";
import {
  type ChoreographyExport,
  computeKeyPoseCueTransform,
  computePlayStageLayout,
  getActiveKeyPoseCues,
  getChoreographyEndTime,
  interpolateFrameAtTime,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type PlayStageLayout,
  parseChoreographyExport,
  resolvePlaybackTick,
  resolveTrackDuration,
} from "@/lib/choreography";
import {
  INITIAL_PLAY_STAGE_STATUS,
  musicVolumeToGain,
  type PlayStageStatus,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "@/lib/play-stage-session";
import type { PublishedTrack } from "@/lib/tracks";
import {
  DEFAULT_SETTINGS,
  useHydratedSetting,
  useSettingsStore,
} from "@/stores/useSettingsStore";

const POSE_THRESHOLD = 0.5;

interface PlayStageProps {
  track: PublishedTrack;
}

export function PlayStage({ track }: PlayStageProps) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const stageLayoutRef = useRef<PlayStageLayout>(computePlayStageLayout(0, 0));
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const choreographyAbortRef = useRef<AbortController | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const ignoreNextPauseOnFinishRef = useRef(false);
  const [ws, setWs] = useState<WaveSurfer | null>(null);

  const [choreography, setChoreography] = useState<ChoreographyExport | null>(
    null,
  );
  const [choreographyLoading, setChoreographyLoading] = useState(true);
  const [choreographyError, setChoreographyError] = useState<string | null>(
    null,
  );

  const [decodedAudio, setDecodedAudio] = useState<AudioBuffer | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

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

  const isStageReady = choreography !== null && audioReady;
  const stageError = choreographyError ?? audioError;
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
    setAudioError(null);
    setSessionStatus((prev) => transitionPlayStageSession(prev, "RESET"));
  }, []);

  const loadChoreography = useCallback(async () => {
    choreographyAbortRef.current?.abort();
    const controller = new AbortController();
    choreographyAbortRef.current = controller;

    setChoreographyLoading(true);
    setChoreographyError(null);

    try {
      const response = await fetch(track.choreographyUrl, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load choreography (${response.status} ${response.statusText})`,
        );
      }
      const json: unknown = await response.json();
      const parsed = parseChoreographyExport(json);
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
  }, [track.choreographyUrl]);

  // Fetch & validate v1 choreography JSON from choreographyUrl
  useEffect(() => {
    void loadChoreography();
    return () => {
      choreographyAbortRef.current?.abort();
    };
  }, [loadChoreography]);

  const loadAudio = useCallback(async () => {
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;

    setDecodedAudio(null);
    resetAudioPlaybackState();

    try {
      const response = await fetch(track.audioUrl, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load Track audio (${response.status} ${response.statusText})`,
        );
      }
      const arrayBuffer = await response.arrayBuffer();
      if (controller.signal.aborted) return;

      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextCtor) {
        throw new Error("Web Audio API is not supported in this browser.");
      }

      const audioCtx = new AudioContextCtor();
      try {
        const decoded = await audioCtx.decodeAudioData(arrayBuffer);
        if (!controller.signal.aborted) {
          setDecodedAudio(decoded);
        }
      } finally {
        void audioCtx.close().catch(() => {});
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setDecodedAudio(null);
      setAudioReady(false);
      setAudioError(
        error instanceof Error ? error.message : "Failed to load Track audio.",
      );
    }
  }, [track.audioUrl, resetAudioPlaybackState]);

  // Fetch & decode Track audio into Web Audio AudioBuffer for playback-time trimming
  useEffect(() => {
    void loadAudio();
    return () => {
      audioAbortRef.current?.abort();
    };
  }, [loadAudio]);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      const layout = stageLayoutRef.current;
      if (!ctx || layout.width <= 0 || layout.height <= 0) return;

      const { mainStage, poseBox } = layout;

      // 1. Transparent canvas clear + translucent arcade spotlight/floor lighting
      ctx.clearRect(0, 0, layout.width, layout.height);

      drawMainStageLighting(ctx, layout);

      // 2. Interpolated choreography centered inside Main Stage (strictly clipped)
      if (choreography && choreography.frames.length > 0) {
        const virtualKeypoints = interpolateFrameAtTime(
          choreography.frames,
          time,
          POSE_THRESHOLD,
        );
        if (virtualKeypoints) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(
            mainStage.left,
            mainStage.top,
            mainStage.width,
            mainStage.height,
          );
          ctx.clip();
          ctx.translate(poseBox.left, poseBox.top);

          drawPose(ctx, virtualKeypoints, poseBox.width, poseBox.height, {
            threshold: POSE_THRESHOLD,
            mirror: playerMirror,
            point: { size: 10, color: "#ffffff", fillColor: "#d946ef" },
            segment: { width: 3.5, color: "#f8fafc" },
          });

          ctx.restore();
        }
      }

      // 3. Dedicated bottom-right Cue Lane & Hit-Zone target
      drawCueLane(
        ctx,
        layout,
        choreography?.keyPoses ?? [],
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
      setAudioError(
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
    )
      return;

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
      setAudioError(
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
      void loadChoreography();
    }
    if (audioError) {
      void loadAudio();
    }
  }, [choreographyError, audioError, loadChoreography, loadAudio]);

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

  const isLoading = choreographyLoading || (!audioReady && !stageError);
  const showPauseButton =
    sessionStatus === "playing" && isStageReady && !stageError;
  const showPrePlayOverlay =
    sessionStatus === "pre-play" && isStageReady && !stageError;
  const showPauseDialog =
    sessionStatus === "paused" && isStageReady && !stageError;
  const showCompleteOverlay =
    sessionStatus === "complete" && isStageReady && !stageError;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      {/* Compact Borderless Top HUD */}
      <header className="flex shrink-0 items-start justify-between gap-4 px-4 pt-3 pb-1 sm:px-6 sm:pt-4">
        <div className="min-w-0">
          <h1
            id="play-track-title"
            className="truncate font-bold text-foreground text-sm uppercase tracking-[0.08em] sm:text-base"
          >
            {track.title}
          </h1>
          <p className="truncate text-muted-foreground text-xs">
            {track.artist}
          </p>
        </div>

        <div className="flex h-9 shrink-0 items-center">
          {showPauseButton && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePause}
              aria-label="Pause"
              className="rounded-none border-white/15 bg-[#141633]/60 font-mono text-xs uppercase tracking-wider backdrop-blur-sm hover:border-accent/60 hover:bg-accent/10"
            >
              <Pause className="size-3.5" />
              <span>Pause</span>
            </Button>
          )}
        </div>
      </header>

      {/* Transparent Full-Size Play Stage Canvas */}
      <div ref={stageContainerRef} className="relative min-h-0 w-full flex-1">
        <canvas
          ref={canvasRef}
          aria-label={`${track.title} choreography stage`}
          className="block h-full w-full"
        />

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#09090d]/70 backdrop-blur-sm"
          >
            <Loader2 className="size-8 animate-spin text-accent" />
            <p className="font-mono text-foreground text-xs uppercase tracking-[0.2em]">
              {choreographyLoading
                ? "Loading Choreography..."
                : "Preparing Audio Stage..."}
            </p>
          </div>
        )}

        {stageError && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#09090d]/85 p-6 text-center backdrop-blur-sm"
          >
            <p className="font-mono text-destructive text-xs uppercase tracking-[0.2em]">
              Stage Load Failed
            </p>
            <p className="max-w-md text-muted-foreground text-sm">
              {stageError}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                onClick={handleRetry}
                className="rounded-none font-mono text-xs uppercase tracking-wider"
              >
                Retry
              </Button>
              <Link
                href="/tracks"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <ArrowLeft className="size-3.5" />
                <span>Back to Tracks</span>
              </Link>
            </div>
          </div>
        )}

        {showPrePlayOverlay && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <Button
              type="button"
              size="lg"
              onClick={handleStart}
              className="pointer-events-auto h-12 rounded-none border border-accent/50 bg-[#141633]/80 px-8 font-mono text-foreground text-sm uppercase tracking-[0.18em] shadow-[0_0_24px_rgba(34,211,238,0.25)] backdrop-blur-md hover:border-accent hover:bg-accent/20"
            >
              <Play className="size-4 fill-current" />
              <span>Play</span>
            </Button>
          </div>
        )}

        {showCompleteOverlay && (
          <div
            role="dialog"
            aria-labelledby="track-complete-title"
            className="absolute inset-0 z-15 flex flex-col items-center justify-center gap-4 bg-[#09090d]/82 p-6 text-center backdrop-blur-sm"
          >
            <div className="flex items-center gap-2 border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-accent text-xs uppercase tracking-[0.22em]">
              <Sparkles aria-hidden="true" className="size-3.5" />
              <span>Track Cleared</span>
            </div>
            <h2
              id="track-complete-title"
              className="font-extrabold text-2xl text-foreground uppercase tracking-[0.14em] drop-shadow-[0_0_18px_rgba(34,211,238,0.45)] sm:text-4xl"
            >
              TRACK COMPLETE!
            </h2>
            <p className="max-w-md truncate text-muted-foreground text-sm">
              {track.title} &mdash; {track.artist}
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                onClick={handleReplay}
                className="rounded-none font-mono text-xs uppercase tracking-wider"
              >
                <RotateCcw className="size-3.5" />
                <span>Replay</span>
              </Button>
              <Link
                href="/tracks"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <ListMusic className="size-3.5" />
                <span>Browse Tracks</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Interactive Waveform Only */}
      <section
        aria-label="Track waveform"
        className="w-full shrink-0 px-4 pt-1 pb-3 sm:px-6 sm:pb-4"
      >
        <div className="relative h-16 w-full">
          <div ref={waveformContainerRef} className="w-full" />
          {!audioReady && !audioError && (
            <Skeleton className="absolute inset-0 h-full w-full rounded-none bg-white/10" />
          )}
        </div>
      </section>

      {/* Pause Dialog */}
      <Dialog
        open={showPauseDialog}
        onOpenChange={(open) => {
          if (!open) {
            handleResume();
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="rounded-none border border-white/15 bg-[#141633]/95 p-6 text-foreground backdrop-blur-md sm:max-w-sm"
        >
          <DialogHeader className="gap-1 text-center">
            <DialogTitle className="font-extrabold text-xl uppercase tracking-[0.14em]">
              Paused
            </DialogTitle>
            <DialogDescription className="truncate text-xs">
              {track.title} &mdash; {track.artist}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <Button
              type="button"
              onClick={handleResume}
              className="h-10 w-full rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <Play className="size-3.5 fill-current" />
              <span>Resume</span>
            </Button>

            <div className="flex flex-col gap-2 border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-muted-foreground text-xs uppercase tracking-wider">
                  Music Volume
                </span>
                <span className="font-mono text-foreground text-xs tabular-nums">
                  {muted ? 0 : musicVolume}%
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setSetting("muted", !muted)}
                  aria-label={muted ? "Unmute" : "Mute"}
                  className="shrink-0 rounded-none"
                >
                  {muted || musicVolume === 0 ? (
                    <VolumeX className="size-4 text-muted-foreground" />
                  ) : (
                    <Volume2 className="size-4 text-accent" />
                  )}
                </Button>
                <Slider
                  value={[muted ? 0 : musicVolume]}
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Music Volume"
                  onValueChange={(value) => {
                    const next = typeof value === "number" ? value : value[0];
                    updateSettings(resolveVolumeChange(next, muted));
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleReplay}
                className="rounded-none font-mono text-xs uppercase tracking-wider"
              >
                <RotateCcw className="size-3.5" />
                <span>Restart</span>
              </Button>
              <Button
                type="button"
                variant={playerMirror ? "default" : "outline"}
                aria-pressed={playerMirror}
                onClick={() => setPlayerMirror((prev) => !prev)}
                className="rounded-none font-mono text-xs uppercase tracking-wider"
              >
                <FlipHorizontal2 className="size-3.5" />
                <span>Mirror</span>
              </Button>
            </div>

            <Link
              href="/tracks"
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Tracks</span>
            </Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function drawMainStageLighting(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
): void {
  const { mainStage, poseBox } = layout;
  const centerX = layout.width * 0.5;
  const floorY = mainStage.bottom - 14;
  const floorRadiusX = Math.max(poseBox.width * 0.56, layout.width * 0.28);
  const floorRadiusY = 26;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mainStage.left, mainStage.top, mainStage.width, mainStage.height);
  ctx.clip();

  // Overhead arcade spotlight cone
  const spotGrad = ctx.createLinearGradient(
    centerX,
    mainStage.top,
    centerX,
    mainStage.bottom,
  );
  spotGrad.addColorStop(0, "rgba(34, 211, 238, 0.14)");
  spotGrad.addColorStop(0.55, "rgba(217, 70, 239, 0.06)");
  spotGrad.addColorStop(1, "rgba(9, 9, 13, 0)");
  ctx.fillStyle = spotGrad;
  ctx.beginPath();
  ctx.moveTo(centerX - poseBox.width * 0.24, mainStage.top);
  ctx.lineTo(centerX + poseBox.width * 0.24, mainStage.top);
  ctx.lineTo(centerX + floorRadiusX * 0.95, mainStage.bottom);
  ctx.lineTo(centerX - floorRadiusX * 0.95, mainStage.bottom);
  ctx.closePath();
  ctx.fill();

  // Neon stage floor glow under the choreography
  ctx.save();
  ctx.translate(centerX, floorY);
  ctx.scale(1, floorRadiusY / floorRadiusX);
  const floorGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, floorRadiusX);
  floorGrad.addColorStop(0, "rgba(217, 70, 239, 0.26)");
  floorGrad.addColorStop(0.55, "rgba(34, 211, 238, 0.14)");
  floorGrad.addColorStop(1, "rgba(9, 9, 13, 0)");
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, floorRadiusX, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle neon stage floor ring
  ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    floorY,
    floorRadiusX * 0.72,
    floorRadiusY * 0.56,
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  ctx.restore();
}

function drawCueLane(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
  keyPoses: ChoreographyExport["keyPoses"],
  currentTime: number,
  mirror: boolean,
): void {
  const { cueLane, mainStage } = layout;

  // Clean visual separation between Main Stage and Cue Lane
  ctx.save();
  const dividerGrad = ctx.createLinearGradient(0, 0, layout.width, 0);
  dividerGrad.addColorStop(0, "rgba(34, 211, 238, 0.04)");
  dividerGrad.addColorStop(0.5, "rgba(34, 211, 238, 0.35)");
  dividerGrad.addColorStop(1, "rgba(217, 70, 239, 0.08)");
  ctx.strokeStyle = dividerGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mainStage.bottom + 0.5);
  ctx.lineTo(layout.width, mainStage.bottom + 0.5);
  ctx.stroke();
  ctx.restore();

  const cues = getActiveKeyPoseCues(
    keyPoses,
    currentTime,
    KEY_POSE_LEAD_IN_SEC,
    KEY_POSE_EXIT_SEC,
  );
  const transforms = cues.map((cue) => computeKeyPoseCueTransform(cue, layout));
  let maxHitPulse = 0;
  for (let i = 0; i < transforms.length; i++) {
    if (transforms[i].hitPulse > maxHitPulse) {
      maxHitPulse = transforms[i].hitPulse;
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(cueLane.left, cueLane.top, cueLane.width, cueLane.height);
  ctx.clip();

  // Whisper-soft travel guide from right edge of hit-zone toward spawn edge
  const railStartX = layout.hitZoneCenterX + layout.hitZoneRadius + 8;
  const railEndX = cueLane.right - 16;
  if (railEndX > railStartX) {
    const railGrad = ctx.createLinearGradient(
      railStartX,
      layout.hitZoneCenterY,
      railEndX,
      layout.hitZoneCenterY,
    );
    railGrad.addColorStop(0, "rgba(34, 211, 238, 0.12)");
    railGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
    ctx.strokeStyle = railGrad;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(railStartX, layout.hitZoneCenterY);
    ctx.lineTo(railEndX, layout.hitZoneCenterY);
    ctx.stroke();
  }

  // Subtle glowing hit-zone target ring (pulses when a Key Pose Cue hits its timestamp)
  const targetRadius = layout.hitZoneRadius * (1 + 0.1 * maxHitPulse);
  ctx.save();
  ctx.shadowColor = "#22d3ee";
  ctx.shadowBlur = 6 + 12 * maxHitPulse;
  ctx.strokeStyle =
    maxHitPulse > 0
      ? `rgba(34, 211, 238, ${0.28 + 0.32 * maxHitPulse})`
      : "rgba(34, 211, 238, 0.2)";
  ctx.lineWidth = 1.5 + maxHitPulse;
  ctx.beginPath();
  ctx.arc(
    layout.hitZoneCenterX,
    layout.hitZoneCenterY,
    targetRadius,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  if (maxHitPulse > 0) {
    ctx.strokeStyle = `rgba(240, 171, 252, ${0.32 * maxHitPulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(
      layout.hitZoneCenterX,
      layout.hitZoneCenterY,
      layout.hitZoneRadius * (1 + 0.28 * (1 - maxHitPulse)),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();

  // Active Key Pose Cues (farthest-first so the closest/exiting cue sits on top)
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    const transform = transforms[i];

    ctx.save();
    ctx.globalAlpha = transform.alpha * 0.85;
    ctx.translate(transform.centerX, transform.centerY);
    ctx.scale(transform.scale, transform.scale);
    ctx.translate(-layout.cuePoseWidth * 0.5, -layout.cuePoseHeight * 0.5);

    drawPose(
      ctx,
      cue.pose.keypoints,
      layout.cuePoseWidth,
      layout.cuePoseHeight,
      {
        threshold: POSE_THRESHOLD,
        mirror,
        point: { size: 5, color: "#22d3ee", fillColor: "#ffffff" },
        segment: { width: 2.5, color: "#f0abfc" },
      },
    );

    ctx.restore();
  }

  ctx.restore();
}
