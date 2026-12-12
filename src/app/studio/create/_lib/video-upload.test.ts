import assert from "node:assert/strict";
import test from "node:test";
import {
  probeLocalVideoFile,
  validateMp4File,
  validateVideoMetadata,
} from "./video-upload";

test("validateMp4File accepts .mp4 files with video/mp4 or empty MIME and rejects non-MP4 or empty files", () => {
  assert.deepEqual(
    validateMp4File({ name: "choreo.mp4", type: "video/mp4", size: 1024 }),
    { ok: true },
  );
  assert.deepEqual(
    validateMp4File({ name: "DANCE.MP4", type: "", size: 2048 }),
    { ok: true },
  );

  const emptyFile = validateMp4File({
    name: "empty.mp4",
    type: "video/mp4",
    size: 0,
  });
  assert.equal(emptyFile.ok, false);

  const wrongExt = validateMp4File({
    name: "clip.webm",
    type: "video/webm",
    size: 1024,
  });
  assert.equal(wrongExt.ok, false);

  const spoofedExt = validateMp4File({
    name: "audio.mp4",
    type: "audio/mpeg",
    size: 1024,
  });
  assert.equal(spoofedExt.ok, false);
});

test("validateVideoMetadata requires positive finite duration and video dimensions", () => {
  assert.deepEqual(
    validateVideoMetadata({
      duration: 42.5,
      videoWidth: 1080,
      videoHeight: 1920,
    }),
    { ok: true, duration: 42.5, width: 1080, height: 1920 },
  );

  assert.equal(
    validateVideoMetadata({ duration: 0, videoWidth: 1280, videoHeight: 720 })
      .ok,
    false,
  );
  assert.equal(
    validateVideoMetadata({
      duration: Number.POSITIVE_INFINITY,
      videoWidth: 1280,
      videoHeight: 720,
    }).ok,
    false,
  );
  assert.equal(
    validateVideoMetadata({ duration: 10, videoWidth: 0, videoHeight: 720 }).ok,
    false,
  );
  assert.equal(
    validateVideoMetadata({ duration: 10, videoWidth: 1280, videoHeight: 0 })
      .ok,
    false,
  );
});

test("probeLocalVideoFile extracts dimensions and duration via object URL and revokes URL on unplayable error", async () => {
  const revokedUrls: string[] = [];
  let createdCount = 0;

  const urlApi = {
    createObjectURL: () => {
      createdCount += 1;
      return `blob:local-${createdCount}`;
    },
    revokeObjectURL: (url: string) => {
      revokedUrls.push(url);
    },
  };

  const validFile = {
    name: "dance.mp4",
    type: "video/mp4",
    size: 4096,
  } as File;

  const playableResult = await probeLocalVideoFile(validFile, {
    urlApi,
    createVideoElement: () => {
      const listeners = new Map<string, () => void>();
      const el = {
        preload: "",
        muted: false,
        playsInline: false,
        duration: 18.75,
        videoWidth: 720,
        videoHeight: 1280,
        src: "",
        addEventListener: (event: string, fn: () => void) => {
          listeners.set(event, fn);
        },
        removeEventListener: (event: string, fn: () => void) => {
          if (listeners.get(event) === fn) listeners.delete(event);
        },
        removeAttribute: () => {},
        load: () => {
          queueMicrotask(() => listeners.get("loadedmetadata")?.());
        },
      };
      return el;
    },
  });

  assert.deepEqual(playableResult, {
    ok: true,
    objectUrl: "blob:local-1",
    duration: 18.75,
    width: 720,
    height: 1280,
  });
  assert.deepEqual(revokedUrls, []);

  // Unplayable file triggers error and revokes object URL
  const brokenResult = await probeLocalVideoFile(validFile, {
    urlApi,
    createVideoElement: () => {
      const listeners = new Map<string, () => void>();
      const el = {
        preload: "",
        muted: false,
        playsInline: false,
        duration: 0,
        videoWidth: 0,
        videoHeight: 0,
        src: "",
        addEventListener: (event: string, fn: () => void) => {
          listeners.set(event, fn);
        },
        removeEventListener: (event: string, fn: () => void) => {
          if (listeners.get(event) === fn) listeners.delete(event);
        },
        removeAttribute: () => {},
        load: () => {
          queueMicrotask(() => listeners.get("error")?.());
        },
      };
      return el;
    },
  });

  assert.equal(brokenResult.ok, false);
  assert.deepEqual(revokedUrls, ["blob:local-2"]);
});
