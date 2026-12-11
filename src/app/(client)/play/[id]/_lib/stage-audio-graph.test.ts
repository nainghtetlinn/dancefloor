import assert from "node:assert/strict";
import test from "node:test";
import {
  type AnalyserNodeLike,
  type AudioContextLike,
  type AudioMediaElementLike,
  createStageAudioGraphController,
  type GainNodeLike,
} from "./stage-audio-graph";

function createMockAudioEnvironment(
  options: {
    initialState?: "suspended" | "running";
    failCreateContext?: boolean;
    failCreateSource?: boolean;
    failResume?: boolean;
    keepSuspendedOnResume?: boolean;
    sampleBins?: number[];
  } = {},
) {
  const connections: string[] = [];
  let ctxState: "suspended" | "running" | "closed" =
    options.initialState ?? "running";
  let resumeCalls = 0;
  let suspendCalls = 0;
  let closeCalls = 0;
  let createSourceCalls = 0;

  const gainNode: GainNodeLike = {
    gain: { value: 1 },
    connect(dest) {
      connections.push(`gain->${String(dest)}`);
      return dest;
    },
  };

  const analyserNode: AnalyserNodeLike = {
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    frequencyBinCount: 512,
    connect(dest) {
      connections.push(`analyser->${dest === gainNode ? "gain" : "other"}`);
      return dest;
    },
    getByteFrequencyData(target) {
      const src = options.sampleBins ?? [10, 200, 120];
      for (let i = 0; i < target.length; i++) {
        target[i] = src[i] ?? 0;
      }
    },
  };

  const audioCtx: AudioContextLike = {
    get state() {
      return ctxState;
    },
    sampleRate: 48000,
    destination: "destination",
    createMediaElementSource() {
      createSourceCalls += 1;
      if (options.failCreateSource) {
        throw new Error("CORS or InvalidStateError");
      }
      return {
        connect(dest) {
          connections.push(
            `source->${dest === analyserNode ? "analyser" : "other"}`,
          );
          return dest;
        },
      };
    },
    createAnalyser() {
      return analyserNode;
    },
    createGain() {
      return gainNode;
    },
    async resume() {
      resumeCalls += 1;
      if (options.failResume) {
        throw new Error("Resume blocked");
      }
      if (!options.keepSuspendedOnResume) {
        ctxState = "running";
      }
    },
    async suspend() {
      suspendCalls += 1;
      if (ctxState === "running") {
        ctxState = "suspended";
      }
    },
    async close() {
      closeCalls += 1;
      ctxState = "closed";
    },
  };

  const mediaElement: AudioMediaElementLike = {
    muted: false,
    volume: 1,
  };

  return {
    mediaElement,
    gainNode,
    analyserNode,
    connections,
    get ctxState() {
      return ctxState;
    },
    get resumeCalls() {
      return resumeCalls;
    },
    get suspendCalls() {
      return suspendCalls;
    },
    get closeCalls() {
      return closeCalls;
    },
    get createSourceCalls() {
      return createSourceCalls;
    },
    createAudioContext: () => (options.failCreateContext ? null : audioCtx),
  };
}

test("StageAudioGraphController routes source -> analyser -> gain -> destination and applies mute/volume downstream", async () => {
  const env = createMockAudioEnvironment({
    initialState: "suspended",
    sampleBins: [0, 240, 110],
  });
  const controller = createStageAudioGraphController({
    mediaElement: env.mediaElement,
    createAudioContext: env.createAudioContext,
  });

  // Before activation, volume/mute applies natively to the media element
  controller.setVolume(40, false);
  assert.equal(env.mediaElement.muted, false);
  assert.equal(env.mediaElement.volume, 0.4);
  assert.equal(controller.sampleFrequencyData(), null);

  // Activating on Play gesture resumes AudioContext, wires graph, and keeps mediaElement full-scale upstream
  const activated = await controller.ensureActive();
  assert.equal(activated, true);
  assert.equal(controller.getStatus(), "active");
  assert.equal(env.resumeCalls, 1);
  assert.equal(env.ctxState, "running");
  assert.deepEqual(env.connections, [
    "source->analyser",
    "analyser->gain",
    "gain->destination",
  ]);
  assert.equal(env.mediaElement.muted, false);
  assert.equal(env.mediaElement.volume, 1);
  assert.equal(env.gainNode.gain.value, 0.4);

  // Muting applies 0 gain downstream while keeping mediaElement unmuted and AnalyserNode active
  controller.setVolume(65, true);
  assert.equal(env.gainNode.gain.value, 0);
  assert.equal(env.mediaElement.muted, false);
  assert.equal(env.mediaElement.volume, 1);

  const sample = controller.sampleFrequencyData();
  assert.ok(sample !== null);
  assert.equal(sample.sampleRate, 48000);
  assert.equal(sample.bins[1], 240);

  // Disposing suspends the context and a recreated controller on the same media element reuses the bound source cleanly
  controller.dispose();
  assert.equal(env.suspendCalls, 1);
  assert.equal(env.ctxState, "suspended");

  const remounted = createStageAudioGraphController({
    mediaElement: env.mediaElement,
    createAudioContext: env.createAudioContext,
  });
  remounted.setVolume(75, false);
  assert.equal(await remounted.ensureActive(), true);
  assert.equal(env.createSourceCalls, 1);
  assert.equal(env.gainNode.gain.value, 0.75);
});

test("StageAudioGraphController falls back to native mediaElement volume/mute when Web Audio, resume, or running state fails", async () => {
  // Case 1: createMediaElementSource throws (CORS/unsupported)
  const sourceFailEnv = createMockAudioEnvironment({
    failCreateSource: true,
  });
  const sourceFailCtrl = createStageAudioGraphController({
    mediaElement: sourceFailEnv.mediaElement,
    createAudioContext: sourceFailEnv.createAudioContext,
  });
  sourceFailCtrl.setVolume(75, true);
  assert.equal(await sourceFailCtrl.ensureActive(), false);
  assert.equal(sourceFailCtrl.getStatus(), "fallback");
  assert.equal(sourceFailEnv.mediaElement.muted, true);
  assert.equal(sourceFailEnv.mediaElement.volume, 0);
  assert.equal(sourceFailEnv.closeCalls, 1);
  assert.equal(sourceFailCtrl.sampleFrequencyData(), null);

  sourceFailCtrl.setVolume(55, false);
  assert.equal(sourceFailEnv.mediaElement.muted, false);
  assert.equal(sourceFailEnv.mediaElement.volume, 0.55);

  // Case 2: AudioContext unavailable
  const noCtxEnv = createMockAudioEnvironment({ failCreateContext: true });
  const noCtxCtrl = createStageAudioGraphController({
    mediaElement: noCtxEnv.mediaElement,
    createAudioContext: noCtxEnv.createAudioContext,
  });
  noCtxCtrl.setVolume(30, false);
  assert.equal(await noCtxCtrl.ensureActive(), false);
  assert.equal(noCtxCtrl.getStatus(), "fallback");
  assert.equal(noCtxEnv.mediaElement.volume, 0.3);

  // Case 3: AudioContext.resume rejects or stays suspended before source binds (avoids silent audio)
  const resumeFailEnv = createMockAudioEnvironment({
    initialState: "suspended",
    failResume: true,
  });
  const resumeFailCtrl = createStageAudioGraphController({
    mediaElement: resumeFailEnv.mediaElement,
    createAudioContext: resumeFailEnv.createAudioContext,
  });
  resumeFailCtrl.setVolume(80, false);
  assert.equal(await resumeFailCtrl.ensureActive(), false);
  assert.equal(resumeFailCtrl.getStatus(), "fallback");
  assert.deepEqual(resumeFailEnv.connections, []);
  assert.equal(resumeFailEnv.mediaElement.muted, false);
  assert.equal(resumeFailEnv.mediaElement.volume, 0.8);

  const stuckSuspendedEnv = createMockAudioEnvironment({
    initialState: "suspended",
    keepSuspendedOnResume: true,
  });
  const stuckSuspendedCtrl = createStageAudioGraphController({
    mediaElement: stuckSuspendedEnv.mediaElement,
    createAudioContext: stuckSuspendedEnv.createAudioContext,
  });
  stuckSuspendedCtrl.setVolume(60, false);
  assert.equal(await stuckSuspendedCtrl.ensureActive(), false);
  assert.equal(stuckSuspendedCtrl.getStatus(), "fallback");
  assert.equal(stuckSuspendedEnv.createSourceCalls, 0);
  assert.equal(stuckSuspendedEnv.mediaElement.volume, 0.6);
});
