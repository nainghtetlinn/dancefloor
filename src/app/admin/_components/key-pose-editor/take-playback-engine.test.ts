import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { FakeClockTransport } from "../../lib/timeline-transport.ts";
import type { RecordedFrame } from "../../lib/useRecordingStore";
import {
  interpolateKeypoints,
  TakePlaybackEngine,
} from "./take-playback-engine.ts";

function createMockFrames(): RecordedFrame[] {
  const kpA: Keypoints = Array.from({ length: 17 }, () => [0.0, 0.0, 0.9]);
  const kpB: Keypoints = Array.from({ length: 17 }, () => [1.0, 1.0, 0.9]);

  return [
    { audioTimestamp: 0.0, keypoints: kpA },
    { audioTimestamp: 1.0, keypoints: kpB },
  ];
}

test("interpolateKeypoints linearly interpolates when both scores >= threshold", () => {
  const kpA: Keypoints = [[0.2, 0.25, 0.9]];
  const kpB: Keypoints = [[0.8, 0.75, 0.9]];

  const mid = interpolateKeypoints(kpA, kpB, 0.5, 0.3);
  assert.strictEqual(mid[0][0], 0.5); // (0.2 + 0.8)/2
  assert.strictEqual(mid[0][1], 0.5); // (0.25 + 0.75)/2
  assert.strictEqual(mid[0][2], 0.9);
});

test("interpolateKeypoints falls back to nearest point when one score < threshold", () => {
  const kpA: Keypoints = [[0.2, 0.2, 0.1]]; // low score
  const kpB: Keypoints = [[0.8, 0.8, 0.9]];

  const tEarly = interpolateKeypoints(kpA, kpB, 0.2, 0.5);
  assert.strictEqual(tEarly[0][0], 0.2); // clamped < 0.5 uses A

  const tLate = interpolateKeypoints(kpA, kpB, 0.8, 0.5);
  assert.strictEqual(tLate[0][0], 0.8); // clamped >= 0.5 uses B
});

test("TakePlaybackEngine calculates frame index and interpolated keypoints as clock advances", () => {
  const transport = new FakeClockTransport(2.0);
  const frames = createMockFrames();
  const engine = new TakePlaybackEngine({ transport, frames, threshold: 0.5 });

  let latestFrameIndex = -1;
  let latestInterpolated: Keypoints | null = null;

  engine.subscribe((state) => {
    latestFrameIndex = state.frameIndex;
    latestInterpolated = state.interpolatedKeypoints;
  });

  // Start playback at 0.0
  engine.startPlayback(0);
  assert.strictEqual(transport.isPlaying, true);

  // Advance clock to 0.5s (halfway between frame 0 at 0.0s and frame 1 at 1.0s)
  transport.advance(0.5);
  assert.strictEqual(latestFrameIndex, 0);
  assert.ok(latestInterpolated);
  assert.strictEqual(latestInterpolated[0][0], 0.5);
  assert.strictEqual(latestInterpolated[0][1], 0.5);

  // Advance to end of take (1.0s)
  transport.advance(0.6); // reaches 1.0+
  assert.strictEqual(latestFrameIndex, 1);
});

test("TakePlaybackEngine stops cleanly when transport finishes or stopPlayback is called", () => {
  const transport = new FakeClockTransport(1.0);
  const frames = createMockFrames();
  const engine = new TakePlaybackEngine({ transport, frames, threshold: 0.5 });

  engine.startPlayback(0);
  assert.strictEqual(transport.isPlaying, true);

  engine.stopPlayback();
  assert.strictEqual(transport.isPlaying, false);
  assert.strictEqual(engine.interpolatedKeypoints, null);
});
