export const FRAME_SNAPSHOT_WIDTH = 320;
export const FRAME_SNAPSHOT_HEIGHT = 240;
export const FRAME_SNAPSHOT_MIME = "image/jpeg";
export const FRAME_SNAPSHOT_QUALITY = 0.75;
export const EDITOR_CANVAS_BACKGROUND = "#0a0a0a";
export const SNAPSHOT_BACKDROP_ALPHA = 0.45;

export interface SnapshotCaptureSource {
  readyState: number;
  videoWidth: number;
  videoHeight: number;
}

export interface SnapshotScratchCanvas {
  width: number;
  height: number;
  getContext(contextId: "2d"): {
    drawImage(
      image: CanvasImageSource,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ): void;
  } | null;
  toBlob(callback: BlobCallback, type?: string, quality?: number): void;
}

/**
 * Synchronously copies the current unmirrored `<video>` source onto a 320x240 scratch
 * canvas and encodes it as a compressed JPEG Blob, returning `null` on failure.
 */
export function captureFrameSnapshot(
  video: SnapshotCaptureSource,
  scratchCanvas?: SnapshotScratchCanvas,
): Promise<Blob | null> {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return Promise.resolve(null);
  }

  const canvas =
    scratchCanvas ??
    (typeof document !== "undefined" ? document.createElement("canvas") : null);
  if (!canvas) {
    return Promise.resolve(null);
  }

  if (canvas.width !== FRAME_SNAPSHOT_WIDTH) {
    canvas.width = FRAME_SNAPSHOT_WIDTH;
  }
  if (canvas.height !== FRAME_SNAPSHOT_HEIGHT) {
    canvas.height = FRAME_SNAPSHOT_HEIGHT;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return Promise.resolve(null);
  }

  try {
    ctx.drawImage(
      video as unknown as CanvasImageSource,
      0,
      0,
      FRAME_SNAPSHOT_WIDTH,
      FRAME_SNAPSHOT_HEIGHT,
    );

    return new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob(
          (blob) => {
            resolve(blob ?? null);
          },
          FRAME_SNAPSHOT_MIME,
          FRAME_SNAPSHOT_QUALITY,
        );
      } catch {
        resolve(null);
      }
    });
  } catch {
    return Promise.resolve(null);
  }
}

export interface DrawEditorBackdropOptions {
  mirror?: boolean;
}

/**
 * Clears the Editor canvas to the dark fallback background and, when a decoded
 * Frame Snapshot image is available, draws it lightly dimmed and optionally mirrored.
 */
export function drawEditorBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshotImage: CanvasImageSource | null,
  options?: DrawEditorBackdropOptions,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = EDITOR_CANVAS_BACKGROUND;
  ctx.fillRect(0, 0, width, height);

  if (!snapshotImage) return;

  const mirror = options?.mirror ?? false;

  ctx.save();
  try {
    ctx.globalAlpha = SNAPSHOT_BACKDROP_ALPHA;
    if (mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(snapshotImage, 0, 0, width, height);
  } catch {
    // Keep the dark canvas background if drawing the snapshot fails
  } finally {
    ctx.restore();
  }
}

const activeSnapshotUrls = new Map<Blob, Set<string>>();

function registerSnapshotUrl(blob: Blob, url: string): void {
  let urls = activeSnapshotUrls.get(blob);
  if (!urls) {
    urls = new Set();
    activeSnapshotUrls.set(blob, urls);
  }
  urls.add(url);
}

function unregisterAndRevokeSnapshotUrl(blob: Blob, url: string): boolean {
  const urls = activeSnapshotUrls.get(blob);
  if (!urls || !urls.delete(url)) {
    return false;
  }
  if (urls.size === 0) {
    activeSnapshotUrls.delete(blob);
  }
  if (typeof URL !== "undefined") {
    URL.revokeObjectURL(url);
  }
  return true;
}

/**
 * Decodes a Frame Snapshot Blob into a CanvasImageSource, returning `null` on failure.
 */
export async function decodeSnapshotBlob(
  blob: Blob,
): Promise<CanvasImageSource | null> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") {
    return null;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    registerSnapshotUrl(blob, url);
    const img = new Image();
    img.onload = () => {
      const wasActive = unregisterAndRevokeSnapshotUrl(blob, url);
      resolve(wasActive ? img : null);
    };
    img.onerror = () => {
      unregisterAndRevokeSnapshotUrl(blob, url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Revokes any active object URLs associated with the given Frame Snapshots.
 */
export function revokeSnapshotUrls(
  snapshots: readonly (Blob | null)[] | null | undefined,
): void {
  if (!snapshots) return;
  for (const blob of snapshots) {
    if (!blob) continue;
    const urls = activeSnapshotUrls.get(blob);
    if (!urls) continue;
    activeSnapshotUrls.delete(blob);
    if (typeof URL !== "undefined") {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    }
  }
}

/**
 * Releases a decoded CanvasImageSource if it is an ImageBitmap.
 */
export function releaseDecodedSnapshot(image: CanvasImageSource): void {
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) {
    image.close();
  } else if ("close" in image && typeof image.close === "function") {
    image.close();
  }
}
