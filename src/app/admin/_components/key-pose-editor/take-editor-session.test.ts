import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import type { RecordedFrame } from "../../lib/useRecordingStore";
import { TakeEditorSession } from "./take-editor-session.ts";

function createMockFrames(): RecordedFrame[] {
  const dummyKp = (): Keypoints =>
    Array.from(
      { length: 17 },
      () => [0.5, 0.5, 0.9] as [number, number, number],
    );

  return [
    { audioTimestamp: 0.0, keypoints: dummyKp() },
    { audioTimestamp: 0.1, keypoints: dummyKp() },
    { audioTimestamp: 0.2, keypoints: dummyKp() },
  ];
}

test("TakeEditorSession initializes with clean state and deep-cloned frames", () => {
  const initial = createMockFrames();
  const session = new TakeEditorSession(initial);

  assert.strictEqual(session.frameIndex, 0);
  assert.strictEqual(session.currentFrame.audioTimestamp, 0.0);
  assert.strictEqual(session.tool, "drag");
  assert.strictEqual(session.activeIndex, null);
  assert.strictEqual(session.isDirty, false);
  assert.strictEqual(session.canUndo, false);
  assert.strictEqual(session.canRedo, false);

  // Verify deep clone: mutating initial frames does not affect session
  initial[0].keypoints[0][0] = 0.99;
  assert.strictEqual(session.currentFrame.keypoints[0][0], 0.5);
});

test("TakeEditorSession notifies subscribers on frame navigation and tool changes", () => {
  const session = new TakeEditorSession(createMockFrames());
  let notifications = 0;
  const unsubscribe = session.subscribe(() => {
    notifications++;
  });

  session.setFrameIndex(1);
  assert.strictEqual(session.frameIndex, 1);
  assert.strictEqual(session.currentFrame.audioTimestamp, 0.1);
  assert.strictEqual(notifications, 1);

  session.setTool("remove");
  assert.strictEqual(session.tool, "remove");
  assert.strictEqual(notifications, 2);

  session.selectKeypoint(5);
  assert.strictEqual(session.activeIndex, 5);
  assert.strictEqual(notifications, 3);

  unsubscribe();
  session.setFrameIndex(0);
  assert.strictEqual(notifications, 3);
});

test("moveKeypoint updates coordinate, clamps, marks dirty, and records undo snapshot", () => {
  const session = new TakeEditorSession(createMockFrames());
  session.moveKeypoint(0, 0.8, 1.5); // x is out of bounds, should clamp to 1

  const kp = session.currentFrame.keypoints[0];
  assert.strictEqual(kp[0], 0.8);
  assert.strictEqual(kp[1], 1.0);
  assert.strictEqual(kp[2], 1.0); // score elevated to 1.0
  assert.strictEqual(session.isDirty, true);
  assert.strictEqual(session.canUndo, true);

  // Undo returns to original 0.5, 0.5
  session.undo();
  const undoneKp = session.currentFrame.keypoints[0];
  assert.strictEqual(undoneKp[0], 0.5);
  assert.strictEqual(undoneKp[1], 0.5);
  assert.strictEqual(session.isDirty, false);
  assert.strictEqual(session.canRedo, true);

  // Redo re-applies
  session.redo();
  assert.strictEqual(session.currentFrame.keypoints[0][0], 0.8);
  assert.strictEqual(session.isDirty, true);
});

test("placeMissingKeypoint sets score to 1.0 and clears activeIndex", () => {
  const frames = createMockFrames();
  frames[0].keypoints[3] = [0.1, 0.1, 0.1]; // low confidence
  const session = new TakeEditorSession(frames);

  session.selectKeypoint(3);
  assert.strictEqual(session.activeIndex, 3);

  session.placeMissingKeypoint(3, 0.25, 0.35);
  const kp = session.currentFrame.keypoints[3];
  assert.strictEqual(kp[0], 0.25);
  assert.strictEqual(kp[1], 0.35);
  assert.strictEqual(kp[2], 1.0);
  assert.strictEqual(session.activeIndex, null); // cleared
  assert.strictEqual(session.isDirty, true);
});

test("removeKeypoint sets score to 0 and clears activeIndex if it matches", () => {
  const session = new TakeEditorSession(createMockFrames());
  session.selectKeypoint(2);
  session.removeKeypoint(2);

  const kp = session.currentFrame.keypoints[2];
  assert.strictEqual(kp[2], 0);
  assert.strictEqual(session.activeIndex, null);
  assert.strictEqual(session.isDirty, true);
});

test("commit returns frames and marks session clean; revert restores initial", () => {
  const initial = createMockFrames();
  const session = new TakeEditorSession(initial);

  session.moveKeypoint(0, 0.9, 0.9);
  assert.strictEqual(session.isDirty, true);

  const committed = session.commit();
  assert.strictEqual(committed[0].keypoints[0][0], 0.9);
  assert.strictEqual(session.isDirty, false);

  // Further edit then revert
  session.moveKeypoint(0, 0.1, 0.1);
  assert.strictEqual(session.isDirty, true);
  session.revert();
  assert.strictEqual(session.currentFrame.keypoints[0][0], 0.9); // back to committed
  assert.strictEqual(session.isDirty, false);
});

test("drag stroke records exactly one undo snapshot across multiple moveKeypoint calls", () => {
  const session = new TakeEditorSession(createMockFrames());

  session.beginDrag();
  session.moveKeypoint(0, 0.6, 0.6);
  session.moveKeypoint(0, 0.7, 0.7);
  session.moveKeypoint(0, 0.8, 0.8);
  session.endDrag();

  assert.strictEqual(session.currentFrame.keypoints[0][0], 0.8);
  assert.strictEqual(session.canUndo, true);

  // Single undo should revert back to original 0.5, 0.5
  session.undo();
  assert.strictEqual(session.currentFrame.keypoints[0][0], 0.5);
  assert.strictEqual(session.canUndo, false);
});
