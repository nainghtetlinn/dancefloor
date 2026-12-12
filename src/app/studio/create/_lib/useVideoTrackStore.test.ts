import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useVideoTrackStore } from "./useVideoTrackStore";

function makeKeypoints(offset = 0): Keypoints {
  return Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.02 + offset,
    0.5,
    0.9,
  ]) as Keypoints;
}

test("useVideoTrackStore manages local MP4 video metadata and chronological Key Pose addition/deletion", () => {
  const store = useVideoTrackStore.getState();
  store.reset();

  store.setVideo({
    file: { name: "green.mp4", type: "video/mp4", size: 2048 } as File,
    objectUrl: "blob:green-1",
    duration: 24,
    width: 1080,
    height: 1920,
  });

  let state = useVideoTrackStore.getState();
  assert.equal(state.videoUrl, "blob:green-1");
  assert.equal(state.duration, 24);
  assert.equal(state.videoWidth, 1080);
  assert.equal(state.videoHeight, 1920);
  assert.equal(state.keyPoses.length, 0);

  // Add timestamps out of order and verify chronological sort + clamping
  const idLate = state.addKeyPose(30); // clamps to 24
  const idEarly = state.addKeyPose(1.5);
  const idMid = state.addKeyPose(6.25);

  state = useVideoTrackStore.getState();
  assert.deepEqual(
    state.keyPoses.map((p) => p.timestamp),
    [1.5, 6.25, 24],
  );
  assert.equal(state.selectedKeyPoseId, idMid);

  // Near-duplicate timestamp selects existing Key Pose instead of inserting another
  const dupId = state.addKeyPose(6.255);
  assert.equal(dupId, idMid);
  assert.equal(useVideoTrackStore.getState().keyPoses.length, 3);

  // Deleting selected Key Pose removes it and selects neighbor
  useVideoTrackStore.getState().removeKeyPose(idMid);
  state = useVideoTrackStore.getState();
  assert.deepEqual(
    state.keyPoses.map((p) => p.id),
    [idEarly, idLate],
  );
  assert.ok(
    state.selectedKeyPoseId === idEarly || state.selectedKeyPoseId === idLate,
  );

  // Reset clears video and poses
  useVideoTrackStore.getState().reset();
  state = useVideoTrackStore.getState();
  assert.equal(state.videoUrl, null);
  assert.equal(state.duration, 0);
  assert.equal(state.keyPoses.length, 0);
  assert.equal(state.selectedKeyPoseId, null);
});

test("useVideoTrackStore attaches and re-detects keypoints, edits keypoints as single undo gestures, and isolates UI toggles from undo history", () => {
  const store = useVideoTrackStore.getState();
  store.reset();
  store.setVideo({
    file: { name: "dance.mp4", type: "video/mp4", size: 4096 } as File,
    objectUrl: "blob:dance-1",
    duration: 12,
    width: 1280,
    height: 720,
  });

  // Verify legacy snapshot/mirror fields are absent
  const initialState = useVideoTrackStore.getState() as unknown as Record<
    string,
    unknown
  >;
  assert.equal("showSnapshot" in initialState, false);
  assert.equal("snapshots" in initialState, false);
  assert.equal("recordedMirror" in initialState, false);

  const poseId = useVideoTrackStore.getState().addKeyPose(2.5);
  assert.equal(useVideoTrackStore.temporal.getState().pastStates.length, 1);

  // Attach initial detected keypoints (unmirrored normalized coordinates)
  const initialKps = makeKeypoints(0);
  useVideoTrackStore.getState().attachKeypoints(poseId, initialKps);
  assert.equal(useVideoTrackStore.temporal.getState().pastStates.length, 2);
  assert.deepEqual(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0],
    [0.1, 0.5, 0.9],
  );

  // Re-detect attaches updated keypoints cleanly and can be undone
  const redetectedKps = makeKeypoints(0.15);
  useVideoTrackStore.getState().attachKeypoints(poseId, redetectedKps);
  assert.equal(useVideoTrackStore.temporal.getState().pastStates.length, 3);
  assert.equal(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0]?.[0],
    0.25,
  );

  useVideoTrackStore.temporal.getState().undo();
  assert.equal(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0]?.[0],
    0.1,
  );
  useVideoTrackStore.temporal.getState().redo();
  assert.equal(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0]?.[0],
    0.25,
  );

  // UI toggles do not push onto zundo history
  const historyBeforeUi =
    useVideoTrackStore.temporal.getState().pastStates.length;
  useVideoTrackStore.getState().toggleGhost();
  useVideoTrackStore.getState().setTool("remove");
  useVideoTrackStore.getState().setTool("drag");
  assert.equal(
    useVideoTrackStore.temporal.getState().pastStates.length,
    historyBeforeUi,
  );

  // Single-gesture drag: startDrag -> multiple live moves -> commitDrag => exactly 1 undo step
  const startPoint: [number, number, number] = [0.25, 0.5, 0.9];
  useVideoTrackStore.getState().startDrag(0);
  useVideoTrackStore.getState().moveKeypointLive(0, 0.3, 0.55);
  useVideoTrackStore.getState().moveKeypointLive(0, 0.4, 0.6);
  useVideoTrackStore.getState().commitDrag(0, startPoint, 0.42, 0.65);

  assert.equal(
    useVideoTrackStore.temporal.getState().pastStates.length,
    historyBeforeUi + 1,
  );
  assert.deepEqual(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0],
    [0.42, 0.65, 0.9],
  );

  // Remove keypoint -> zeroes confidence score; undo restores it
  useVideoTrackStore.getState().removeKeypoint(0, 0.3);
  assert.equal(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0]?.[2],
    0,
  );

  // Place missing keypoint -> sets coordinates and confidence = 1
  useVideoTrackStore.getState().placeKeypoint(0, 0.33, 0.77);
  assert.deepEqual(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0],
    [0.33, 0.77, 1],
  );

  // Undo place -> back to removed (score 0); undo remove -> back to dragged [0.42, 0.65, 0.9]
  useVideoTrackStore.temporal.getState().undo();
  assert.equal(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0]?.[2],
    0,
  );
  useVideoTrackStore.temporal.getState().undo();
  assert.deepEqual(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0],
    [0.42, 0.65, 0.9],
  );
  useVideoTrackStore.temporal.getState().undo();
  assert.deepEqual(
    useVideoTrackStore.getState().keyPoses[0]?.keypoints?.[0],
    [0.25, 0.5, 0.9],
  );
});
