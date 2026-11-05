"use client";

import * as tf from "@tensorflow/tfjs";
import { create } from "zustand";
import type { SettingsData } from "@/stores/useSettingsStore";

type ModelVariant = SettingsData["moveNetModel"];

const CONFIGS = {
  lightning: {
    dim: 192,
    uri: "/movenet-tfjs-singlepose-lightning-v4/model.json",
  },
  thunder: { dim: 256, uri: "/movenet-tfjs-singlepose-thunder-v4/model.json" },
} as const;

/**
 * @summary 17 keypoints with x, y, and confidence
 * @description [y, x, score][]
 */
export type Keypoints = [y: number, x: number, score: number][];

interface ModelRuntimeState {
  model: tf.GraphModel | null;
  loadedType: ModelVariant | null;
  loading: boolean;
  isInferring: boolean;
  error: string | null;

  // Actions
  ensureModel: (target: ModelVariant) => Promise<void>;
  detect: (video: HTMLVideoElement) => Promise<Keypoints | null>;
  cleanup: () => void;
}

let activeSession = 0;

export const useModelStore = create<ModelRuntimeState>((set, get) => ({
  model: null,
  loadedType: null,
  loading: false,
  isInferring: false,
  error: null,

  ensureModel: async (target: ModelVariant) => {
    const { model, loadedType, loading } = get();

    // Already active or currently mounting
    if (model && loadedType === target && !loading) return;

    set({ loading: true, error: null });
    const session = ++activeSession;
    const config = CONFIGS[target];

    try {
      if (tf.getBackend() !== "webgl") {
        await tf.setBackend("webgl");
      }
      await tf.ready();

      if (model) model.dispose();

      const nextModel = await tf.loadGraphModel(config.uri);

      if (session !== activeSession) {
        nextModel.dispose();
        return;
      }

      // Warm-up pass
      const dummy = tf.zeros([1, config.dim, config.dim, 3], "int32");
      const warm = nextModel.execute(dummy) as tf.Tensor;
      await warm.data();
      tf.dispose([dummy, warm]);

      set({
        model: nextModel,
        loadedType: target,
        loading: false,
      });
    } catch (err) {
      if (session === activeSession) {
        set({
          error: err instanceof Error ? err.message : "Model failed to load",
          loading: false,
        });
      }
    }
  },

  detect: async (video: HTMLVideoElement): Promise<Keypoints | null> => {
    const { model, loadedType, loading, isInferring } = get();
    if (
      !model ||
      !loadedType ||
      loading ||
      isInferring ||
      video.readyState < 2
    ) {
      return null;
    }

    set({ isInferring: true });
    const dim = CONFIGS[loadedType].dim;

    let input: tf.Tensor3D | null = null;
    let cropped: tf.Tensor4D | null = null;
    let output: tf.Tensor | null = null;

    try {
      const { videoWidth: w, videoHeight: h } = video;
      input = tf.browser.fromPixels(video);

      const box: [number, number, number, number] =
        w > h
          ? [0, (w - h) / (2 * w), 1, (w + h) / (2 * w)]
          : [(h - w) / (2 * h), 0, (h + w) / (2 * h), 1];

      // Explicitly type or cast batched as tf.Tensor4D
      const batched = tf.expandDims(input, 0) as tf.Tensor4D;

      // tf.image.cropAndResize accepts 2D boxes tensor or array of boxes
      cropped = tf.image.cropAndResize(batched, [box], [0], [dim, dim]).toInt();

      batched.dispose();

      output = model.execute(cropped) as tf.Tensor;

      // MoveNet returns [1, 1, 17, 3] -> 4-level nested number array
      const raw = (await output.array()) as number[][][][];

      // raw[0][0] is number[][] (17 elements of [y, x, score]), assignable to Keypoints
      return raw[0][0] as Keypoints;
    } catch (err) {
      console.error("Detection error:", err);
      return null;
    } finally {
      // Filter out null values before passing to tf.dispose
      const tensorsToDispose = [input, cropped, output].filter(
        (t): t is NonNullable<typeof t> => t !== null,
      );
      if (tensorsToDispose.length > 0) {
        tf.dispose(tensorsToDispose);
      }

      set({ isInferring: false });
    }
  },

  cleanup: () => {
    const { model } = get();
    if (model) model.dispose();
    set({ model: null, loadedType: null, loading: false });
  },
}));
