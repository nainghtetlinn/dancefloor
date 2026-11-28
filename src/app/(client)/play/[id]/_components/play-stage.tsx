"use client";

import {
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
import { Skeleton } from "@/components/ui/skeleton";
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
import { formatTrackDuration, type PublishedTrack } from "@/lib/tracks";

const CANVAS_W = 800;
const CANVAS_H = 520;
const POSE_THRESHOLD = 0.5;
const STAGE_LAYOUT = computePlayStageLayout(CANVAS_W, CANVAS_H);

interface PlayStageProps {
  track: PublishedTrack;
}

export function PlayStage({ track }: PlayStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const choreographyAbortRef = useRef<AbortController | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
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

  const [isPlaying, setIsPlaying] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(track.duration);
  const [playerMirror, setPlayerMirror] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);

  const isStageReady = choreography !== null && audioReady;
  const stageError = choreographyError ?? audioError;
  const choreographyEndTime = choreography
    ? getChoreographyEndTime(choreography.frames)
    : null;
  const effectiveTrackDuration = decodedAudio
    ? resolveTrackDuration(choreographyEndTime, decodedAudio.duration)
    : null;

  const resetAudioPlaybackState = useCallback(() => {
    setAudioReady(false);
    setAudioError(null);
    setIsPlaying(false);
    setIsComplete(false);
    setCurrentTime(0);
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

  // Configure HiDPI canvas once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(CANVAS_W * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);

    const ctx = canvas.getContext("2d", { desynchronized: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctxRef.current = ctx;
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

    setWs(instance);

    const unsubReady = instance.on("ready", (decodedDuration) => {
      setDuration(decodedDuration > 0 ? decodedDuration : track.duration);
      setAudioReady(true);
    });
    const unsubPlay = instance.on("play", () => {
      setIsPlaying(true);
      setIsComplete(false);
    });
    const unsubPause = instance.on("pause", () => setIsPlaying(false));
    const unsubFinish = instance.on("finish", () => {
      setIsPlaying(false);
      setIsComplete(true);
      setCurrentTime(instance.getDuration() || track.duration);
    });
    const unsubError = instance.on("error", (err) => {
      setAudioReady(false);
      setIsPlaying(false);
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
      setWs(null);
    };
  }, [track.duration, resetAudioPlaybackState]);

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
    setDuration(effectiveTrackDuration);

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

  // Sync volume & mute to WaveSurfer
  useEffect(() => {
    if (!ws) return;
    ws.setMuted(isMuted);
    ws.setVolume(volume);
  }, [ws, volume, isMuted]);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      if (!ctx) return;

      const layout = STAGE_LAYOUT;
      const { mainStage, poseBox } = layout;

      // 1. Stage background & Main Stage arcade neon spotlight/floor lighting
      ctx.clearRect(0, 0, layout.width, layout.height);
      const bgGrad = ctx.createRadialGradient(
        layout.width * 0.5,
        mainStage.height * 0.48,
        36,
        layout.width * 0.5,
        layout.height * 0.5,
        layout.width * 0.72,
      );
      bgGrad.addColorStop(0, "#191536");
      bgGrad.addColorStop(1, "#09090d");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, layout.width, layout.height);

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

  // Render initial, paused, and scrubbed frames
  useEffect(() => {
    const initialTime = ws ? ws.getCurrentTime() : 0;
    renderAtTime(initialTime);

    if (!ws) return;

    const unsubInteraction = ws.on("interaction", (time) => {
      setIsComplete(false);
      setCurrentTime(time);
      renderAtTime(time);
    });
    const unsubTimeUpdate = ws.on("timeupdate", (time) => {
      if (!isPlaying) {
        setCurrentTime(time);
        renderAtTime(time);
      }
    });

    return () => {
      unsubInteraction();
      unsubTimeUpdate();
    };
  }, [ws, isPlaying, renderAtTime]);

  // Smooth 60fps+ playback loop
  useEffect(() => {
    if (!isPlaying || !ws || !choreography) return;

    let rafId = 0;
    let lastTimeUiUpdate = 0;

    const tick = () => {
      const { finished, time } = resolvePlaybackTick(
        ws.getCurrentTime(),
        effectiveTrackDuration,
      );

      if (finished) {
        ws.pause();
        ws.setTime(time);
        renderAtTime(time);
        setCurrentTime(time);
        setIsPlaying(false);
        setIsComplete(true);
        return;
      }

      renderAtTime(time);

      const now = performance.now();
      if (now - lastTimeUiUpdate >= 50) {
        setCurrentTime(time);
        lastTimeUiUpdate = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ws, isPlaying, choreography, effectiveTrackDuration, renderAtTime]);

  const handleRestart = useCallback(() => {
    if (!ws || !isStageReady) return;
    setIsComplete(false);
    ws.setTime(0);
    setCurrentTime(0);
    renderAtTime(0);
  }, [ws, isStageReady, renderAtTime]);

  const handlePlayPause = useCallback(() => {
    if (!ws || !isStageReady) return;
    if (ws.isPlaying()) {
      ws.pause();
    } else {
      if (
        isComplete ||
        (effectiveTrackDuration !== null &&
          ws.getCurrentTime() >= effectiveTrackDuration)
      ) {
        handleRestart();
      }
      void ws.play();
    }
  }, [ws, isStageReady, isComplete, effectiveTrackDuration, handleRestart]);

  const handleReplay = useCallback(() => {
    if (!ws || !isStageReady) return;
    handleRestart();
    void ws.play();
  }, [ws, isStageReady, handleRestart]);

  const handleRetry = useCallback(() => {
    if (choreographyError) {
      void loadChoreography();
    }
    if (audioError) {
      void loadAudio();
    }
  }, [choreographyError, audioError, loadChoreography, loadAudio]);

  // Spacebar Play/Pause shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      handlePlayPause();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePlayPause]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      {/* Compact Track Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#141633]/80 px-4 py-3 backdrop-blur-md">
        <div className="min-w-0">
          <h1
            id="play-track-title"
            className="truncate font-extrabold text-foreground text-lg uppercase tracking-[0.06em] sm:text-2xl"
          >
            {track.title}
          </h1>
          <p className="truncate text-muted-foreground text-xs sm:text-sm">
            {track.artist}
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs uppercase tabular-nums tracking-wider">
          <span className="border border-accent/30 bg-accent/10 px-2.5 py-1 text-accent">
            {formatTrackDuration(duration)}
          </span>
          <span className="border border-white/10 bg-white/[0.03] px-2.5 py-1 text-foreground">
            {track.keyPosesCount === 1
              ? "1 Key Pose"
              : `${track.keyPosesCount} Key Poses`}
          </span>
        </div>
      </header>

      {/* Stage Canvas */}
      <div className="relative overflow-hidden border border-white/10 bg-[#09090d] shadow-2xl">
        <canvas
          ref={canvasRef}
          aria-label={`${track.title} choreography stage`}
          className="block aspect-[800/520] max-h-[60vh] w-full bg-[#09090d]"
        />

        {(choreographyLoading || (!audioReady && !stageError)) && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#09090d]/85 backdrop-blur-sm"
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
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#09090d]/92 p-6 text-center backdrop-blur-sm"
          >
            <p className="font-mono text-destructive text-xs uppercase tracking-[0.2em]">
              Stage Load Failed
            </p>
            <p className="max-w-md text-muted-foreground text-sm">
              {stageError}
            </p>
            <Button
              type="button"
              onClick={handleRetry}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              Retry
            </Button>
          </div>
        )}

        {isComplete && isStageReady && !stageError && (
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

      {/* Region-Free WaveSurfer Scrubber & Arcade Transport */}
      <section
        aria-label="Playback controls"
        className="flex flex-col gap-3 border border-white/10 bg-[#141633]/80 p-3 backdrop-blur-md sm:p-4"
      >
        <div className="relative min-h-[64px] w-full">
          <div ref={waveformContainerRef} className="w-full" />
          {!audioReady && !audioError && (
            <Skeleton className="absolute inset-0 h-full w-full rounded-none bg-white/10" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-white/10 border-t pt-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!isStageReady}
              onClick={handlePlayPause}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              {isPlaying ? (
                <>
                  <Pause className="size-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="size-3.5" />
                  <span>Play</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isStageReady}
              onClick={handleRestart}
              aria-label="Restart"
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <RotateCcw className="size-3.5" />
              <span>Restart</span>
            </Button>

            <Button
              type="button"
              variant={playerMirror ? "default" : "outline"}
              size="sm"
              aria-pressed={playerMirror}
              onClick={() => setPlayerMirror((prev) => !prev)}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <FlipHorizontal2 className="size-3.5" />
              <span>Mirror</span>
            </Button>
          </div>

          <div className="flex items-center gap-4">
            <span className="font-mono text-muted-foreground text-xs tabular-nums">
              {formatTrackDuration(currentTime)} /{" "}
              {formatTrackDuration(duration)}
            </span>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsMuted((prev) => !prev)}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="rounded-none"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="size-4 text-muted-foreground" />
                ) : (
                  <Volume2 className="size-4 text-accent" />
                )}
              </Button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && isMuted) {
                    setIsMuted(false);
                  }
                }}
                className="h-1.5 w-20 cursor-pointer accent-accent sm:w-24"
              />
            </div>
          </div>
        </div>
      </section>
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
  ctx.fillStyle = "rgba(6, 7, 14, 0.55)";
  ctx.fillRect(
    0,
    mainStage.bottom,
    layout.width,
    layout.height - mainStage.bottom,
  );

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
