import assert from "node:assert/strict";
import test from "node:test";
import {
  captureFrameSnapshot,
  decodeSnapshotBlob,
  drawEditorBackdrop,
  EDITOR_CANVAS_BACKGROUND,
  FRAME_SNAPSHOT_HEIGHT,
  FRAME_SNAPSHOT_WIDTH,
  revokeSnapshotUrls,
  SNAPSHOT_BACKDROP_ALPHA,
  type SnapshotScratchCanvas,
} from "./frame-snapshot";

function createMockScratchCanvas(options: {
  hasContext?: boolean;
  blobResult?: Blob | null;
  throwOnDraw?: boolean;
  throwOnToBlob?: boolean;
}) {
  const calls: {
    drawn: unknown[][];
    toBlob: { type?: string; quality?: number }[];
  } = {
    drawn: [],
    toBlob: [],
  };

  const canvas: SnapshotScratchCanvas = {
    width: 0,
    height: 0,
    getContext() {
      if (options.hasContext === false) return null;
      return {
        drawImage(...args: unknown[]) {
          if (options.throwOnDraw) {
            throw new Error("drawImage failed");
          }
          calls.drawn.push(args);
        },
      };
    },
    toBlob(callback, type, quality) {
      calls.toBlob.push({ type, quality });
      if (options.throwOnToBlob) {
        throw new Error("toBlob failed");
      }
      callback(options.blobResult === undefined ? null : options.blobResult);
    },
  };

  return { canvas, calls };
}

test("captureFrameSnapshot draws unmirrored 320x240 frame and resolves compressed Blob", async () => {
  const expectedBlob = new Blob(["jpeg-bytes"], { type: "image/jpeg" });
  const { canvas, calls } = createMockScratchCanvas({
    blobResult: expectedBlob,
  });
  const video = { readyState: 2, videoWidth: 640, videoHeight: 480 };

  const result = await captureFrameSnapshot(video, canvas);

  assert.equal(result, expectedBlob);
  assert.equal(canvas.width, FRAME_SNAPSHOT_WIDTH);
  assert.equal(canvas.height, FRAME_SNAPSHOT_HEIGHT);
  assert.equal(FRAME_SNAPSHOT_WIDTH, 320);
  assert.equal(FRAME_SNAPSHOT_HEIGHT, 240);
  assert.deepEqual(calls.drawn, [[video, 0, 0, 320, 240]]);
  assert.equal(calls.toBlob.length, 1);
  assert.equal(calls.toBlob[0].type, "image/jpeg");
});

test("captureFrameSnapshot returns null gracefully when video is not ready or capture fails", async () => {
  const readyVideo = { readyState: 2, videoWidth: 640, videoHeight: 480 };
  const { canvas: unreadyCanvas, calls: unreadyCalls } =
    createMockScratchCanvas({
      blobResult: new Blob(["should-not-happen"]),
    });
  assert.equal(
    await captureFrameSnapshot(
      { readyState: 1, videoWidth: 640, videoHeight: 480 },
      unreadyCanvas,
    ),
    null,
  );
  assert.equal(
    await captureFrameSnapshot(
      { readyState: 2, videoWidth: 0, videoHeight: 480 },
      unreadyCanvas,
    ),
    null,
  );
  assert.equal(unreadyCalls.drawn.length, 0);

  const { canvas: noCtxCanvas } = createMockScratchCanvas({
    hasContext: false,
  });
  assert.equal(await captureFrameSnapshot(readyVideo, noCtxCanvas), null);

  const { canvas: nullBlobCanvas } = createMockScratchCanvas({
    blobResult: null,
  });
  assert.equal(await captureFrameSnapshot(readyVideo, nullBlobCanvas), null);

  const { canvas: drawThrowCanvas } = createMockScratchCanvas({
    throwOnDraw: true,
  });
  assert.equal(await captureFrameSnapshot(readyVideo, drawThrowCanvas), null);

  const { canvas: toBlobThrowCanvas } = createMockScratchCanvas({
    throwOnToBlob: true,
  });
  assert.equal(await captureFrameSnapshot(readyVideo, toBlobThrowCanvas), null);
});

function createStubEditorCanvasContext(options?: {
  throwOnDrawImage?: boolean;
}) {
  const calls: { method: string; args: unknown[] }[] = [];

  const ctx = {
    fillStyle: "" as string | CanvasGradient | CanvasPattern,
    globalAlpha: 1,
    clearRect(x: number, y: number, w: number, h: number) {
      calls.push({ method: "clearRect", args: [x, y, w, h] });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ method: "fillRect", args: [x, y, w, h, ctx.fillStyle] });
    },
    save() {
      calls.push({ method: "save", args: [] });
    },
    restore() {
      calls.push({ method: "restore", args: [] });
    },
    translate(x: number, y: number) {
      calls.push({ method: "translate", args: [x, y] });
    },
    scale(x: number, y: number) {
      calls.push({ method: "scale", args: [x, y] });
    },
    drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number) {
      if (options?.throwOnDrawImage) {
        throw new Error("drawImage failed");
      }
      calls.push({
        method: "drawImage",
        args: [image, dx, dy, dw, dh, ctx.globalAlpha],
      });
    },
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls,
  };
}

test("drawEditorBackdrop falls back to solid dark background when snapshot is missing", () => {
  const { ctx, calls } = createStubEditorCanvasContext();

  drawEditorBackdrop(ctx, 640, 480, null, { mirror: true });

  assert.deepEqual(calls, [
    { method: "clearRect", args: [0, 0, 640, 480] },
    {
      method: "fillRect",
      args: [0, 0, 640, 480, EDITOR_CANVAS_BACKGROUND],
    },
  ]);
});

test("drawEditorBackdrop renders lightly dimmed snapshot and mirrors when mirrorCamera is enabled", () => {
  const fakeImage = { width: 320, height: 240 } as unknown as CanvasImageSource;

  const unmirrored = createStubEditorCanvasContext();
  drawEditorBackdrop(unmirrored.ctx, 640, 480, fakeImage, { mirror: false });

  assert.deepEqual(unmirrored.calls, [
    { method: "clearRect", args: [0, 0, 640, 480] },
    {
      method: "fillRect",
      args: [0, 0, 640, 480, EDITOR_CANVAS_BACKGROUND],
    },
    { method: "save", args: [] },
    {
      method: "drawImage",
      args: [fakeImage, 0, 0, 640, 480, SNAPSHOT_BACKDROP_ALPHA],
    },
    { method: "restore", args: [] },
  ]);
  assert.ok(SNAPSHOT_BACKDROP_ALPHA > 0 && SNAPSHOT_BACKDROP_ALPHA < 1);

  const mirrored = createStubEditorCanvasContext();
  drawEditorBackdrop(mirrored.ctx, 640, 480, fakeImage, { mirror: true });

  assert.deepEqual(mirrored.calls, [
    { method: "clearRect", args: [0, 0, 640, 480] },
    {
      method: "fillRect",
      args: [0, 0, 640, 480, EDITOR_CANVAS_BACKGROUND],
    },
    { method: "save", args: [] },
    { method: "translate", args: [640, 0] },
    { method: "scale", args: [-1, 1] },
    {
      method: "drawImage",
      args: [fakeImage, 0, 0, 640, 480, SNAPSHOT_BACKDROP_ALPHA],
    },
    { method: "restore", args: [] },
  ]);
});

test("drawEditorBackdrop restores context and keeps dark background if drawImage throws", () => {
  const fakeImage = { width: 320, height: 240 } as unknown as CanvasImageSource;
  const { ctx, calls } = createStubEditorCanvasContext({
    throwOnDrawImage: true,
  });

  assert.doesNotThrow(() => {
    drawEditorBackdrop(ctx, 640, 480, fakeImage, { mirror: true });
  });

  assert.deepEqual(calls, [
    { method: "clearRect", args: [0, 0, 640, 480] },
    {
      method: "fillRect",
      args: [0, 0, 640, 480, EDITOR_CANVAS_BACKGROUND],
    },
    { method: "save", args: [] },
    { method: "translate", args: [640, 0] },
    { method: "scale", args: [-1, 1] },
    { method: "restore", args: [] },
  ]);
});

test("revokeSnapshotUrls revokes any pending fallback object URLs created for decoded snapshots", async () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalImage = globalThis.Image;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  const createdUrls: string[] = [];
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
    URL.createObjectURL = () => {
      const url = `blob:mock-${createdUrls.length + 1}`;
      createdUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      revokedUrls.push(url);
    };

    const blob = new Blob(["snap"], { type: "image/jpeg" });
    void decodeSnapshotBlob(blob);

    assert.deepEqual(createdUrls, ["blob:mock-1"]);
    assert.deepEqual(revokedUrls, []);

    revokeSnapshotUrls([blob, null]);
    assert.deepEqual(revokedUrls, ["blob:mock-1"]);

    // Subsequent release or empty/null inputs are no-ops
    revokeSnapshotUrls([blob]);
    revokeSnapshotUrls(null);
    revokeSnapshotUrls(undefined);
    assert.deepEqual(revokedUrls, ["blob:mock-1"]);
  } finally {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.Image = originalImage;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});
