import assert from "node:assert/strict";
import test from "node:test";
import type { RecordedFrame } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useRecordingStore } from "./useRecordingStore";

function makeFrame(audioTimestamp: number): RecordedFrame {
  const keypoints: Keypoints = Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.02,
    0.5,
    0.9,
  ]) as Keypoints;
  return { audioTimestamp, keypoints };
}

test("useRecordingStore pairs Frame Snapshots 1:1 with recorded frames and preserves them on frame edits", () => {
  useRecordingStore.getState().reset();

  const snap0 = new Blob(["frame-0"], { type: "image/jpeg" });
  const snap2 = new Blob(["frame-2"], { type: "image/jpeg" });

  useRecordingStore.getState().startCountdown();
  for (let i = 0; i < 5; i++) {
    useRecordingStore.getState().tickCountdown();
  }
  assert.equal(useRecordingStore.getState().status, "recording");

  useRecordingStore.getState().pushFrame(makeFrame(0.1), snap0);
  useRecordingStore.getState().pushFrame(makeFrame(0.2), null);
  useRecordingStore.getState().pushFrame(makeFrame(0.3));
  useRecordingStore.getState().pushFrame(makeFrame(0.4), snap2);

  useRecordingStore.getState().stopRecording();

  const { status, pendingFrames, take } = useRecordingStore.getState();
  assert.equal(status, "idle");
  assert.equal(pendingFrames.length, 0);
  assert.ok(take);
  assert.equal(take.frames.length, 4);
  assert.deepEqual(take.snapshots, [snap0, null, null, snap2]);

  // Updating edited frames keeps snapshots aligned and intact
  const editedFrames = take.frames.map((frame) => ({
    ...frame,
    audioTimestamp: frame.audioTimestamp + 0.05,
  }));
  useRecordingStore.getState().updateTakeFrames(editedFrames);
  assert.deepEqual(useRecordingStore.getState().take?.snapshots, [
    snap0,
    null,
    null,
    snap2,
  ]);

  useRecordingStore.getState().reset();
  assert.equal(useRecordingStore.getState().take, null);
});

test("useRecordingStore clears pending snapshots on cancelRecording and empty stopRecording", () => {
  useRecordingStore.getState().reset();
  const snap = new Blob(["temp"], { type: "image/jpeg" });

  useRecordingStore.getState().startCountdown();
  useRecordingStore.getState().pushFrame(makeFrame(0.1), snap);
  useRecordingStore.getState().cancelRecording();

  assert.equal(useRecordingStore.getState().pendingFrames.length, 0);
  assert.equal(useRecordingStore.getState().pendingSnapshots.length, 0);

  // Empty stopRecording does not create a take and clears pending snapshots
  useRecordingStore.getState().startCountdown();
  useRecordingStore.getState().stopRecording();
  assert.equal(useRecordingStore.getState().take, null);
  assert.equal(useRecordingStore.getState().pendingSnapshots.length, 0);
});
