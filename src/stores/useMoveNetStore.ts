"use client";

import * as tf from "@tensorflow/tfjs";
import { create } from "zustand";

export type ModelVariant = "lightning" | "thunder";

/**
 * @summary 17 keypoints with x, y, and confidence
 * @description [y, x, score][]
 */
export type Keypoints = [y: number, x: number, score: number][];

const MODEL_CONFIGS = {
  lightning: {
    dim: 192,
    uri: "/movenet-tfjs-singlepose-lightning-v4/model.json",
  },
  thunder: {
    dim: 256,
    uri: "/movenet-tfjs-singlepose-thunder-v4/model.json",
  },
} as const;

const NUM_KEYPOINTS = 17;

export interface MoveNetData {
  modelType: ModelVariant | null;
  detector: tf.GraphModel | null;
  isLoading: boolean;
  isReady: boolean;
  error: string | null;
}

export interface MoveNetActions {
  loadModel: (targetType: ModelVariant) => Promise<void>;
  detectFrame: (video: HTMLVideoElement) => Promise<Keypoints | null>;
}

export type MoveNetStore = MoveNetData & MoveNetActions;

export const DEFAULT_VALUES: MoveNetData = {
  modelType: null,
  detector: null,
  isLoading: false,
  isReady: false,
  error: null,
};

interface CropCache {
  w: number;
  h: number;
  box: [number, number, number, number];
  boxTensor: tf.Tensor2D;
  boxIndTensor: tf.Tensor1D;
}

let cropCache: CropCache | null = null;
let pendingLoad: {
  id: number;
  type: ModelVariant;
  promise: Promise<void>;
} | null = null;
let nextLoadId = 0;

function clearPendingLoad(id: number): void {
  if (pendingLoad?.id === id) {
    pendingLoad = null;
  }
}

function getOrUpdateCropCache(w: number, h: number): CropCache {
  if (
    cropCache &&
    cropCache.w === w &&
    cropCache.h === h &&
    !cropCache.boxTensor.isDisposed &&
    !cropCache.boxIndTensor.isDisposed
  ) {
    return cropCache;
  }

  if (cropCache) {
    if (!cropCache.boxTensor.isDisposed) cropCache.boxTensor.dispose();
    if (!cropCache.boxIndTensor.isDisposed) cropCache.boxIndTensor.dispose();
  }

  // Letterbox/pillarbox normalized coordinates to preserve 1:1 aspect ratio
  const box: [number, number, number, number] =
    w > h
      ? [(h - w) / (2 * h), 0, (h + w) / (2 * h), 1]
      : [0, (w - h) / (2 * w), 1, (w + h) / (2 * w)];

  cropCache = {
    w,
    h,
    box,
    boxTensor: tf.keep(tf.tensor2d([box], [1, 4])),
    boxIndTensor: tf.keep(tf.tensor1d([0], "int32")),
  };

  return cropCache;
}

export const useMoveNetStore = create<MoveNetStore>((set, get) => ({
  ...DEFAULT_VALUES,

  loadModel: async (targetType) => {
    while (pendingLoad) {
      if (pendingLoad.type === targetType) {
        return pendingLoad.promise;
      }
      await pendingLoad.promise.catch(() => {});
    }

    const { detector: oldDetector, modelType, isReady } = get();
    if (oldDetector && modelType === targetType && isReady) return;

    const config = MODEL_CONFIGS[targetType];
    const loadId = ++nextLoadId;

    set({
      isLoading: true,
      isReady: false,
      error: null,
      modelType: targetType,
    });

    const loadPromise = (async () => {
      try {
        if (tf.getBackend() !== "webgl") {
          await tf.setBackend("webgl");
        }
        await tf.ready();

        if (oldDetector) {
          oldDetector.dispose();
        }

        const newDetector = await tf.loadGraphModel(config.uri);

        const { boxTensor, boxIndTensor } = getOrUpdateCropCache(640, 480);
        const warm = tf.tidy(() => {
          const dummyFrame = tf.zeros<tf.Rank.R4>([1, 480, 640, 3], "int32");
          const cropped = tf.image
            .cropAndResize(dummyFrame, boxTensor, boxIndTensor, [
              config.dim,
              config.dim,
            ])
            .toInt();
          return newDetector.execute(cropped) as tf.Tensor;
        });
        try {
          await warm.data();
        } finally {
          tf.dispose(warm);
        }

        set({
          detector: newDetector,
          isLoading: false,
          isReady: true,
        });

        console.log("Model loaded:", targetType);
      } catch (err) {
        console.error("Model failed to load:", err);
        set({
          detector: null,
          isLoading: false,
          isReady: false,
          error:
            err instanceof Error ? err.message : "Failed to load MoveNet model",
        });
      } finally {
        clearPendingLoad(loadId);
      }
    })();

    pendingLoad = { id: loadId, type: targetType, promise: loadPromise };
    return loadPromise;
  },

  detectFrame: async (video) => {
    const { detector, modelType, isReady } = get();

    if (!isReady || !detector || !modelType || video.readyState < 2)
      return null;

    const { videoWidth: w, videoHeight: h } = video;
    if (w === 0 || h === 0) return null;

    const { dim } = MODEL_CONFIGS[modelType];

    try {
      const { box, boxTensor, boxIndTensor } = getOrUpdateCropCache(w, h);

      const output = tf.tidy(() => {
        const input = tf.browser.fromPixels(video);
        const batched = tf.expandDims(input, 0) as tf.Tensor4D;
        const cropped = tf.image
          .cropAndResize(batched, boxTensor, boxIndTensor, [dim, dim])
          .toInt();

        return detector.execute(cropped) as tf.Tensor;
      });

      let data: Float32Array | Int32Array | Uint8Array;
      try {
        data = await output.data();
      } finally {
        tf.dispose(output);
      }

      const [y1, x1, y2, x2] = box;
      const boxH = y2 - y1;
      const boxW = x2 - x1;

      const keypoints: Keypoints = new Array(NUM_KEYPOINTS);
      for (let i = 0; i < NUM_KEYPOINTS; i++) {
        const offset = i * 3;
        keypoints[i] = [
          y1 + data[offset] * boxH,
          x1 + data[offset + 1] * boxW,
          data[offset + 2],
        ];
      }

      return keypoints;
    } catch (err) {
      console.error("Detection error:", err);
      return null;
    }
  },
}));
