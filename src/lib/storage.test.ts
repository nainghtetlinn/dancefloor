import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";

let storage: typeof import("./storage")["storage"];

before(async () => {
  process.env.AWS_ENDPOINT_URL_S3 ??= "https://storage.example.com";
  process.env.AWS_ACCESS_KEY_ID ??= "test-access-key";
  process.env.AWS_SECRET_ACCESS_KEY ??= "test-secret-key";
  process.env.AWS_REGION ??= "us-east-2";
  process.env.NEON_STORAGE_BUCKET ??= "dancefloor-test";

  ({ storage } = await import("./storage"));
});

afterEach(() => {
  mock.restoreAll();
});

test("deleteTrackObjects deletes both audio and choreography keys from S3", async () => {
  const sentKeys: string[] = [];

  mock.method(S3Client.prototype, "send", async (command: unknown) => {
    assert.ok(command instanceof DeleteObjectCommand);
    assert.equal(command.input.Bucket, process.env.NEON_STORAGE_BUCKET);
    if (command.input.Key) {
      sentKeys.push(command.input.Key);
    }
    return {};
  });

  await storage.deleteTrackObjects({
    audioKey: "tracks/123/audio.mp3",
    choreographyKey: "tracks/123/choreography.json",
  });

  assert.deepEqual(sentKeys.sort(), [
    "tracks/123/audio.mp3",
    "tracks/123/choreography.json",
  ]);
});

test("deleteTrackObjects deletes both video and choreography keys from S3 and deduplicates identical keys", async () => {
  const sentKeys: string[] = [];

  mock.method(S3Client.prototype, "send", async (command: unknown) => {
    assert.ok(command instanceof DeleteObjectCommand);
    assert.equal(command.input.Bucket, process.env.NEON_STORAGE_BUCKET);
    if (command.input.Key) {
      sentKeys.push(command.input.Key);
    }
    return {};
  });

  await storage.deleteTrackObjects({
    videoKey: "tracks/123/video.mp4",
    choreographyKey: "tracks/123/choreography.json",
  });

  assert.deepEqual(sentKeys.sort(), [
    "tracks/123/choreography.json",
    "tracks/123/video.mp4",
  ]);

  sentKeys.length = 0;

  await storage.deleteTrackObjects({
    videoKey: "tracks/456/video.mp4",
    audioKey: "tracks/456/video.mp4",
    choreographyKey: "tracks/456/choreography.json",
  });

  assert.deepEqual(sentKeys.sort(), [
    "tracks/456/choreography.json",
    "tracks/456/video.mp4",
  ]);
});

test("deleteTrackObjects ignores missing objects (NoSuchKey / 404) idempotently", async () => {
  mock.method(S3Client.prototype, "send", async () => {
    const err = new Error("Not found") as Error & {
      name: string;
      $metadata?: { httpStatusCode?: number };
    };
    err.name = "NoSuchKey";
    err.$metadata = { httpStatusCode: 404 };
    throw err;
  });

  await assert.doesNotReject(() =>
    storage.deleteTrackObjects({
      audioKey: "tracks/missing/audio.mp3",
      choreographyKey: "tracks/missing/choreography.json",
    }),
  );
});

test("deleteTrackObjects rethrows non-404 storage errors", async () => {
  mock.method(S3Client.prototype, "send", async () => {
    const err = new Error("Access Denied") as Error & {
      name: string;
      $metadata?: { httpStatusCode?: number };
    };
    err.name = "AccessDenied";
    err.$metadata = { httpStatusCode: 403 };
    throw err;
  });

  await assert.rejects(
    () =>
      storage.deleteTrackObjects({
        audioKey: "tracks/123/audio.mp3",
        choreographyKey: "tracks/123/choreography.json",
      }),
    /Access Denied/,
  );
});
