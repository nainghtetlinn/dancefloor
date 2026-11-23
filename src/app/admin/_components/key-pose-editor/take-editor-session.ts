import type { Keypoints } from "@/stores/useMoveNetStore";
import type { RecordedFrame } from "../../lib/useRecordingStore";
import type { EditorTool } from "./constants";

function cloneFrames(frames: readonly RecordedFrame[]): RecordedFrame[] {
  return frames.map((frame) => ({
    audioTimestamp: frame.audioTimestamp,
    keypoints: frame.keypoints.map(
      (kp) => [kp[0], kp[1], kp[2]] as [number, number, number],
    ) as Keypoints,
  }));
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function framesEqual(
  a: readonly RecordedFrame[],
  b: readonly RecordedFrame[],
): boolean {
  if (a.length !== b.length) return false;
  for (let f = 0; f < a.length; f++) {
    const fA = a[f];
    const fB = b[f];
    if (fA.audioTimestamp !== fB.audioTimestamp) return false;
    for (let k = 0; k < fA.keypoints.length; k++) {
      const kpA = fA.keypoints[k];
      const kpB = fB.keypoints[k];
      if (kpA[0] !== kpB[0] || kpA[1] !== kpB[1] || kpA[2] !== kpB[2]) {
        return false;
      }
    }
  }
  return true;
}

export class TakeEditorSession {
  #committedFrames: RecordedFrame[];
  #frames: RecordedFrame[];
  #frameIndex = 0;
  #activeIndex: number | null = null;
  #tool: EditorTool = "drag";
  #isDragging = false;
  #undoStack: RecordedFrame[][] = [];
  #redoStack: RecordedFrame[][] = [];
  #listeners = new Set<() => void>();
  #version = 0;

  constructor(initialFrames: readonly RecordedFrame[]) {
    this.#committedFrames = cloneFrames(initialFrames);
    this.#frames = cloneFrames(initialFrames);
  }

  // ── Public Accessors ──────────────────────────────────────────

  get frames(): readonly RecordedFrame[] {
    return this.#frames;
  }

  get frameCount(): number {
    return this.#frames.length;
  }

  get frameIndex(): number {
    return this.#frameIndex;
  }

  get currentFrame(): RecordedFrame {
    return (
      this.#frames[this.#frameIndex] ?? {
        audioTimestamp: 0,
        keypoints: [] as unknown as Keypoints,
      }
    );
  }

  get activeIndex(): number | null {
    return this.#activeIndex;
  }

  get tool(): EditorTool {
    return this.#tool;
  }

  get isDirty(): boolean {
    return !framesEqual(this.#frames, this.#committedFrames);
  }

  get canUndo(): boolean {
    return this.#undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.#redoStack.length > 0;
  }

  get version(): number {
    return this.#version;
  }

  // ── Navigation & Selection Commands ───────────────────────────

  setFrameIndex(index: number): void {
    const clamped = Math.max(0, Math.min(this.frameCount - 1, index));
    if (this.#frameIndex !== clamped) {
      this.#frameIndex = clamped;
      this.#notify();
    }
  }

  selectKeypoint(index: number | null): void {
    if (this.#activeIndex !== index) {
      this.#activeIndex = index;
      this.#notify();
    }
  }

  setTool(tool: EditorTool): void {
    if (this.#tool !== tool) {
      this.#tool = tool;
      this.#notify();
    }
  }

  // ── Skeletal Mutation Commands ─────────────────────────────────

  beginDrag(): void {
    if (!this.#isDragging) {
      this.#saveSnapshot();
      this.#isDragging = true;
    }
  }

  endDrag(): void {
    this.#isDragging = false;
  }

  moveKeypoint(keypointIndex: number, y: number, x: number): void {
    const frame = this.#frames[this.#frameIndex];
    if (!frame || !frame.keypoints[keypointIndex]) return;

    if (!this.#isDragging) {
      this.#saveSnapshot();
    }

    const clampedY = clamp(y);
    const clampedX = clamp(x);
    const currentScore = frame.keypoints[keypointIndex][2];

    frame.keypoints[keypointIndex] = [
      clampedY,
      clampedX,
      Math.max(currentScore, 1.0),
    ];

    this.#notify();
  }

  placeMissingKeypoint(keypointIndex: number, y: number, x: number): void {
    const frame = this.#frames[this.#frameIndex];
    if (!frame || !frame.keypoints[keypointIndex]) return;

    this.#saveSnapshot();

    const clampedY = clamp(y);
    const clampedX = clamp(x);

    frame.keypoints[keypointIndex] = [clampedY, clampedX, 1.0];
    this.#activeIndex = null;

    this.#notify();
  }

  removeKeypoint(keypointIndex: number): void {
    const frame = this.#frames[this.#frameIndex];
    if (!frame || !frame.keypoints[keypointIndex]) return;

    this.#saveSnapshot();

    const [y, x] = frame.keypoints[keypointIndex];
    frame.keypoints[keypointIndex] = [y, x, 0];

    if (this.#activeIndex === keypointIndex) {
      this.#activeIndex = null;
    }

    this.#notify();
  }

  // ── History & Lifecycle Commands ──────────────────────────────

  undo(): void {
    if (!this.canUndo) return;
    const previous = this.#undoStack.pop();
    if (!previous) return;

    this.#redoStack.push(cloneFrames(this.#frames));
    this.#frames = previous;
    this.#notify();
  }

  redo(): void {
    if (!this.canRedo) return;
    const next = this.#redoStack.pop();
    if (!next) return;

    this.#undoStack.push(cloneFrames(this.#frames));
    this.#frames = next;
    this.#notify();
  }

  commit(): RecordedFrame[] {
    this.#committedFrames = cloneFrames(this.#frames);
    this.#notify();
    return cloneFrames(this.#frames);
  }

  revert(): void {
    this.#frames = cloneFrames(this.#committedFrames);
    this.#undoStack = [];
    this.#redoStack = [];
    this.#notify();
  }

  // ── Pub/Sub Subscription ──────────────────────────────────────

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #saveSnapshot(): void {
    this.#undoStack.push(cloneFrames(this.#frames));
    this.#redoStack = [];
  }

  #notify(): void {
    this.#version++;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
