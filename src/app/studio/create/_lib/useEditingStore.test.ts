import assert from "node:assert/strict";
import test from "node:test";
import type { RecordedFrame } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useEditingStore } from "./useEditingStore";

function makeFrame(audioTimestamp: number): RecordedFrame {
  const keypoints: Keypoints = Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.02,
    0.5,
    0.9,
  ]) as Keypoints;
  return { audioTimestamp, keypoints };
}

test("useEditingStore initializes showSnapshot to true on default, init, and reset, and toggles cleanly", () => {
  useEditingStore.getState().reset();
  assert.equal(useEditingStore.getState().showSnapshot, true);

  useEditingStore.getState().init([makeFrame(0.1), makeFrame(0.2)]);
  assert.equal(useEditingStore.getState().showSnapshot, true);

  useEditingStore.getState().toggleSnapshot();
  assert.equal(useEditingStore.getState().showSnapshot, false);
  assert.equal(useEditingStore.temporal.getState().pastStates.length, 0);

  useEditingStore.getState().toggleSnapshot();
  assert.equal(useEditingStore.getState().showSnapshot, true);

  // Toggling off then calling init restores showSnapshot to true
  useEditingStore.getState().toggleSnapshot();
  assert.equal(useEditingStore.getState().showSnapshot, false);
  useEditingStore.getState().init([makeFrame(0.3)]);
  assert.equal(useEditingStore.getState().showSnapshot, true);

  // Toggling off then calling reset restores showSnapshot to true
  useEditingStore.getState().toggleSnapshot();
  assert.equal(useEditingStore.getState().showSnapshot, false);
  useEditingStore.getState().reset();
  assert.equal(useEditingStore.getState().showSnapshot, true);
});
