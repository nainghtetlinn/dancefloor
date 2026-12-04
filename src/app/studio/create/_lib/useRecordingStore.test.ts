import assert from "node:assert/strict";
import test from "node:test";
import type { RecordedFrame } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { decodeSnapshotBlob } from "./frame-snapshot";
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

  useRecordingStore.getState().stopRecording(false);

  const { status, pendingFrames, take } = useRecordingStore.getState();
  assert.equal(status, "idle");
  assert.equal(pendingFrames.length, 0);
  assert.ok(take);
  assert.equal(take.recordedMirror, false);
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

function recordTake(snapshots: (Blob | null)[]) {
  useRecordingStore.getState().startCountdown();
  for (let i = 0; i < 5; i++) {
    useRecordingStore.getState().tickCountdown();
  }
  snapshots.forEach((snap, index) => {
    useRecordingStore.getState().pushFrame(makeFrame((index + 1) * 0.1), snap);
  });
  useRecordingStore.getState().stopRecording();
}

test("useRecordingStore preserves Frame Snapshots across deleteTake and recoverTake", () => {
  useRecordingStore.getState().reset();
  const snap0 = new Blob(["take-a-0"], { type: "image/jpeg" });
  const snap1 = new Blob(["take-a-1"], { type: "image/jpeg" });

  recordTake([snap0, snap1]);
  const originalId = useRecordingStore.getState().take?.id;

  useRecordingStore.getState().deleteTake();
  assert.equal(useRecordingStore.getState().take, null);
  assert.equal(useRecordingStore.getState().trash?.id, originalId);
  assert.deepEqual(useRecordingStore.getState().trash?.snapshots, [
    snap0,
    snap1,
  ]);

  useRecordingStore.getState().recoverTake();
  assert.equal(useRecordingStore.getState().trash, null);
  assert.equal(useRecordingStore.getState().take?.id, originalId);
  assert.deepEqual(useRecordingStore.getState().take?.snapshots, [
    snap0,
    snap1,
  ]);
});

test("useRecordingStore releases snapshots and revokes object URLs on new recording, trash replacement, and reset", () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalImage = globalThis.Image;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  let nextUrlId = 0;
  const revokedUrls: string[] = [];

  try {
    (
      globalThis as unknown as { createImageBitmap: unknown }
    ).createImageBitmap = undefined;
    (globalThis as unknown as { Image: unknown }).Image = class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = "";
    };
    URL.createObjectURL = () => `blob:store-mock-${++nextUrlId}`;
    URL.revokeObjectURL = (url: string) => {
      revokedUrls.push(url);
    };

    useRecordingStore.getState().reset();

    // 1. Discard take A -> trash preserves snapshots & URL
    const snapA = new Blob(["take-a"], { type: "image/jpeg" });
    recordTake([snapA]);
    void decodeSnapshotBlob(snapA); // blob:store-mock-1
    useRecordingStore.getState().deleteTake();
    assert.deepEqual(revokedUrls, []);

    // 2. Starting a new recording clears trash & releases take A's resources
    useRecordingStore.getState().startCountdown();
    assert.equal(useRecordingStore.getState().trash, null);
    assert.equal(useRecordingStore.getState().take, null);
    assert.deepEqual(revokedUrls, ["blob:store-mock-1"]);

    // 3. Complete take B, discard to trash, then create take C and discard -> overwrites & releases take B
    const snapB = new Blob(["take-b"], { type: "image/jpeg" });
    for (let i = 0; i < 5; i++) {
      useRecordingStore.getState().tickCountdown();
    }
    useRecordingStore.getState().pushFrame(makeFrame(0.1), snapB);
    useRecordingStore.getState().stopRecording();
    void decodeSnapshotBlob(snapB); // blob:store-mock-2
    useRecordingStore.getState().deleteTake();
    assert.deepEqual(revokedUrls, ["blob:store-mock-1"]);

    // Directly replace trash by recording take C and discarding it while take B is in trash
    const snapC = new Blob(["take-c"], { type: "image/jpeg" });
    useRecordingStore.getState().pushFrame(makeFrame(0.2), snapC);
    useRecordingStore.getState().stopRecording();
    void decodeSnapshotBlob(snapC); // blob:store-mock-3
    useRecordingStore.getState().deleteTake();
    assert.deepEqual(revokedUrls, ["blob:store-mock-1", "blob:store-mock-2"]);

    // 4. Resetting the store releases trash & pending snapshots
    const pendingSnap = new Blob(["pending"], { type: "image/jpeg" });
    useRecordingStore.getState().pushFrame(makeFrame(0.3), pendingSnap);
    void decodeSnapshotBlob(pendingSnap); // blob:store-mock-4

    useRecordingStore.getState().reset();
    assert.equal(useRecordingStore.getState().take, null);
    assert.equal(useRecordingStore.getState().trash, null);
    assert.deepEqual(useRecordingStore.getState().pendingSnapshots, []);
    assert.deepEqual(
      new Set(revokedUrls),
      new Set([
        "blob:store-mock-1",
        "blob:store-mock-2",
        "blob:store-mock-3",
        "blob:store-mock-4",
      ]),
    );
  } finally {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.Image = originalImage;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});
