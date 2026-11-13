"use client";

import { Circle, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAudioStore } from "../lib/useAudioStore";
import { useRecordingStore } from "../lib/useRecordingStore";

interface Props {
  onRecordingStart?: () => void;
  onRecordingStop?: () => void;
  onEnsureCamera?: () => Promise<boolean>;
}

export function RecordButton({
  onRecordingStart,
  onRecordingStop,
  onEnsureCamera,
}: Props) {
  const [isPreparing, setIsPreparing] = useState(false);
  const ws = useAudioStore((s) => s.ws);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const pause = useAudioStore((s) => s.pause);

  const status = useRecordingStore((s) => s.status);
  const countdown = useRecordingStore((s) => s.countdown);
  const startCountdown = useRecordingStore((s) => s.startCountdown);
  const tickCountdown = useRecordingStore((s) => s.tickCountdown);
  const stopRecording = useRecordingStore((s) => s.stopRecording);
  const cancelRecording = useRecordingStore((s) => s.cancelRecording);

  // Tick interval ref
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Guard against double-fire in React strict mode
  const recordingStartedRef = useRef(false);

  // Tracks whether WaveSurfer's 'play' event has actually fired during
  // this recording session. Without this, the "audio finish" effect would
  // fire immediately because isPlaying is still false when ws.play() is
  // called (the event is async).
  const hasPlaybackStartedRef = useRef(false);

  const clearTick = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // ── Countdown phase ──────────────────────────────────────────────
  useEffect(() => {
    if (status !== "countdown") {
      clearTick();
      return;
    }

    intervalRef.current = setInterval(() => {
      tickCountdown();
    }, 1000);

    return clearTick;
  }, [status, clearTick, tickCountdown]);

  // ── Transition countdown → recording ────────────────────────────
  useEffect(() => {
    if (status === "recording" && !recordingStartedRef.current) {
      recordingStartedRef.current = true;
      hasPlaybackStartedRef.current = false;
      ws?.setTime(0);
      ws?.play();
      onRecordingStart?.();
    }
    if (status !== "recording") {
      recordingStartedRef.current = false;
      hasPlaybackStartedRef.current = false;
    }
  }, [status, ws, onRecordingStart]);

  // ── Track when playback actually begins ─────────────────────────
  useEffect(() => {
    if (status === "recording" && isPlaying) {
      hasPlaybackStartedRef.current = true;
    }
  }, [status, isPlaying]);

  // ── Audio finish → stop recording ───────────────────────────────
  useEffect(() => {
    if (status !== "recording") return;
    // Only treat !isPlaying as "finished" after playback has actually
    // started at least once — otherwise we'd fire immediately on the
    // render where status just flipped to "recording".
    if (hasPlaybackStartedRef.current && !isPlaying) {
      stopRecording();
      onRecordingStop?.();
    }
  }, [isPlaying, status, stopRecording, onRecordingStop]);

  const handleRecordClick = async () => {
    if (isPreparing) return;
    setIsPreparing(true);

    try {
      const ready = onEnsureCamera ? await onEnsureCamera() : true;
      if (!ready) return; // Abort countdown if camera/model failed

      startCountdown();
    } finally {
      setIsPreparing(false);
    }
  };

  // ── Manual stop ──────────────────────────────────────────────────
  const handleStop = useCallback(() => {
    pause();
    stopRecording();
    onRecordingStop?.();
  }, [pause, stopRecording, onRecordingStop]);

  // ── Cancel countdown ─────────────────────────────────────────────
  const handleCancel = useCallback(() => {
    clearTick();
    cancelRecording();
  }, [clearTick, cancelRecording]);

  if (status === "countdown") {
    return (
      <div className="flex items-center gap-2">
        <span className="font-mono text-muted-foreground text-sm tabular-nums">
          Starting in {countdown}…
        </span>
        <Button size="sm" variant="outline" onClick={handleCancel}>
          Cancel
        </Button>
      </div>
    );
  }

  if (status === "recording") {
    return (
      <Button size="sm" variant="destructive" onClick={handleStop}>
        <Square data-icon="inline-start" />
        Stop Recording
      </Button>
    );
  }

  return (
    <Button
      size="lg"
      variant="outline"
      disabled={!ws || isPreparing}
      onClick={handleRecordClick}
    >
      <Circle
        data-icon="inline-start"
        className="fill-destructive text-destructive"
      />
      Record
    </Button>
  );
}
