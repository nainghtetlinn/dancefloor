import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  detectPoseAtTimestamp,
  detectPosesBatch,
  type SeekableVideoElement,
  seekVideoToTimestamp,
} from "./video-pose-detection";

function makeMockVideo(initial: {
  currentTime?: number;
  duration?: number;
  paused?: boolean;
  readyState?: number;
}) {
  const listeners = new Map<string, Set<() => void>>();
  let currentTimeValue = initial.currentTime ?? 0;
  let pausedValue = initial.paused ?? true;
  const seekHistory: number[] = [];
  let pauseCalls = 0;

  const video: SeekableVideoElement & {
    seekHistory: number[];
    pauseCalls: () => number;
  } = {
    get currentTime() {
      return currentTimeValue;
    },
    set currentTime(next: number) {
      currentTimeValue = next;
      seekHistory.push(next);
      queueMicrotask(() => {
        for (const fn of listeners.get("seeked") ?? []) {
          fn();
        }
      });
    },
    duration: initial.duration ?? 20,
    get paused() {
      return pausedValue;
    },
    readyState: initial.readyState ?? 4,
    pause: () => {
      pauseCalls += 1;
      pausedValue = true;
    },
    addEventListener: (event: string, listener: () => void) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
    },
    removeEventListener: (event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    },
    seekHistory,
    pauseCalls: () => pauseCalls,
  };

  return video;
}

function makeKeypoints(seed: number): Keypoints {
  return Array.from({ length: 17 }, (_, i) => [
    seed + i * 0.01,
    0.5,
    0.9,
  ]) as Keypoints;
}

test("seekVideoToTimestamp pauses playback, clamps time, and skips seeking when already on frame", async () => {
  const video = makeMockVideo({
    currentTime: 2,
    duration: 10,
    paused: false,
    readyState: 4,
  });

  // Already on frame (within 5ms) -> pauses if playing, does not trigger seek
  await seekVideoToTimestamp(video, 2.002);
  assert.equal(video.pauseCalls(), 1);
  assert.deepEqual(video.seekHistory, []);

  // Clamped seek above duration
  await seekVideoToTimestamp(video, 25);
  assert.deepEqual(video.seekHistory, [10]);
  assert.equal(video.currentTime, 10);
});

test("detectPoseAtTimestamp ensures model readiness, seeks video frame, and returns MoveNet keypoints", async () => {
  const video = makeMockVideo({ currentTime: 0, duration: 15, readyState: 4 });
  let ensured = false;
  let detectedAtTime = -1;

  const keypoints = await detectPoseAtTimestamp({
    video,
    timestamp: 4.5,
    ensureModelReady: async () => {
      ensured = true;
      return true;
    },
    detectFrame: async (v) => {
      detectedAtTime = v.currentTime;
      return makeKeypoints(0.2);
    },
  });

  assert.equal(ensured, true);
  assert.equal(detectedAtTime, 4.5);
  assert.equal(keypoints?.length, 17);
});

test("detectPosesBatch seeks each target timestamp sequentially and reports detected vs failed counts", async () => {
  const video = makeMockVideo({ currentTime: 0, duration: 30, readyState: 4 });
  const observedOrder: Array<{ id: string; time: number }> = [];
  const attached: Array<{ id: string; ok: boolean }> = [];

  const summary = await detectPosesBatch({
    video,
    targets: [
      { id: "pose-b", timestamp: 8.2 },
      { id: "pose-a", timestamp: 2.1 },
      { id: "pose-c", timestamp: 12.4 },
    ],
    ensureModelReady: async () => true,
    detectFrame: async (v) => {
      if (Math.abs(v.currentTime - 8.2) < 0.01) {
        return null;
      }
      return makeKeypoints(v.currentTime / 100);
    },
    onPoseDetected: (id, keypoints) => {
      observedOrder.push({ id, time: video.currentTime });
      attached.push({ id, ok: keypoints !== null });
    },
  });

  assert.deepEqual(observedOrder, [
    { id: "pose-a", time: 2.1 },
    { id: "pose-b", time: 8.2 },
    { id: "pose-c", time: 12.4 },
  ]);
  assert.deepEqual(attached, [
    { id: "pose-a", ok: true },
    { id: "pose-b", ok: false },
    { id: "pose-c", ok: true },
  ]);
  assert.deepEqual(summary, {
    total: 3,
    detectedCount: 2,
    failedCount: 1,
    aborted: false,
  });
});
