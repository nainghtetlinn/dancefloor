import assert from "node:assert/strict";
import test from "node:test";
import type { ChoreographyExport } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { renderPlayStageFrame } from "./stage-renderer";

interface StubContextCall {
  method: string;
  args: unknown[];
}

function createStubCanvasContext() {
  const calls: StubContextCall[] = [];
  let _shadowBlur = 0;
  let shadowBlurSet = false;

  const ctx = {
    lineWidth: 1,
    lineCap: "butt" as CanvasLineCap,
    lineJoin: "miter" as CanvasLineJoin,
    strokeStyle: "#000000" as string | CanvasGradient | CanvasPattern,
    fillStyle: "#000000" as string | CanvasGradient | CanvasPattern,
    shadowColor: "rgba(0, 0, 0, 0)",
    get shadowBlur() {
      return _shadowBlur;
    },
    set shadowBlur(value: number) {
      _shadowBlur = value;
      if (value > 0) shadowBlurSet = true;
    },
    save() {
      calls.push({ method: "save", args: [] });
    },
    restore() {
      calls.push({ method: "restore", args: [] });
    },
    clearRect(x: number, y: number, w: number, h: number) {
      calls.push({ method: "clearRect", args: [x, y, w, h] });
    },
    beginPath() {
      calls.push({ method: "beginPath", args: [] });
    },
    moveTo(x: number, y: number) {
      calls.push({ method: "moveTo", args: [x, y] });
    },
    lineTo(x: number, y: number) {
      calls.push({ method: "lineTo", args: [x, y] });
    },
    arc(x: number, y: number, r: number, start: number, end: number) {
      calls.push({ method: "arc", args: [x, y, r, start, end] });
    },
    stroke() {
      calls.push({ method: "stroke", args: [] });
    },
    fill() {
      calls.push({ method: "fill", args: [] });
    },
    createLinearGradient() {
      calls.push({ method: "createLinearGradient", args: [] });
      return { addColorStop() {} };
    },
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ method: "fillRect", args: [x, y, w, h] });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      calls.push({ method: "strokeRect", args: [x, y, w, h] });
    },
    fillText(text: string, x: number, y: number) {
      calls.push({ method: "fillText", args: [text, x, y] });
    },
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls,
    wasShadowBlurUsed: () => shadowBlurSet,
  };
}

function makeKeypoints(xOffset = 0): Keypoints {
  return Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.04,
    0.3 + xOffset,
    1,
  ]) as Keypoints;
}

test("renderPlayStageFrame clears 4:3 bounds and draws only the interpolated choreographed skeleton", () => {
  const { ctx, calls, wasShadowBlurUsed } = createStubCanvasContext();
  const choreography: ChoreographyExport = {
    version: 1,
    frames: [
      { audioTimestamp: 0, keypoints: makeKeypoints(0) },
      { audioTimestamp: 1, keypoints: makeKeypoints(0.4) },
    ],
    keyPoses: [
      { frameIndex: 1, audioTimestamp: 1, keypoints: makeKeypoints(0.4) },
    ],
  };

  renderPlayStageFrame(ctx, 800, 600, choreography, 0.5, false);

  const clearCalls = calls.filter((c) => c.method === "clearRect");
  assert.deepEqual(clearCalls, [
    { method: "clearRect", args: [0, 0, 800, 600] },
  ]);

  // Skeleton rendering calls stroke once (segments) and fill twice (outer + inner keypoint dots)
  assert.equal(calls.filter((c) => c.method === "stroke").length, 1);
  assert.equal(calls.filter((c) => c.method === "fill").length, 2);

  // Interpolated midpoint at t=0.5 has x = 0.5 -> 0.5 * 800 = 400
  const firstMove = calls.find((c) => c.method === "moveTo");
  assert.ok(firstMove);
  assert.equal(firstMove.args[0], 400);

  // No stage lighting gradients, shadow blurs, Cue Lane, or judgment pop-up primitives
  assert.equal(
    calls.filter((c) => c.method === "createLinearGradient").length,
    0,
  );
  assert.equal(calls.filter((c) => c.method === "fillRect").length, 0);
  assert.equal(calls.filter((c) => c.method === "strokeRect").length, 0);
  assert.equal(calls.filter((c) => c.method === "fillText").length, 0);
  assert.equal(wasShadowBlurUsed(), false);
});

test("renderPlayStageFrame clears on empty choreography, skips zero bounds, and supports horizontal mirroring", () => {
  const emptyRun = createStubCanvasContext();
  renderPlayStageFrame(emptyRun.ctx, 400, 300, null, 0, false);
  assert.deepEqual(emptyRun.calls, [
    { method: "clearRect", args: [0, 0, 400, 300] },
  ]);

  const zeroRun = createStubCanvasContext();
  renderPlayStageFrame(zeroRun.ctx, 0, 300, null, 0, false);
  renderPlayStageFrame(zeroRun.ctx, 400, 0, null, 0, false);
  assert.deepEqual(zeroRun.calls, []);

  const mirrorRun = createStubCanvasContext();
  const choreography: ChoreographyExport = {
    version: 1,
    frames: [{ audioTimestamp: 0, keypoints: makeKeypoints(0) }],
    keyPoses: [],
  };
  renderPlayStageFrame(mirrorRun.ctx, 800, 600, choreography, 0, true);
  // Unmirrored x=0.3 -> mirrored 1-0.3 = 0.7 -> 0.7 * 800 = 560
  const firstMove = mirrorRun.calls.find((c) => c.method === "moveTo");
  assert.ok(firstMove);
  assert.ok(Math.abs((firstMove.args[0] as number) - 560) < 1e-6);
});
