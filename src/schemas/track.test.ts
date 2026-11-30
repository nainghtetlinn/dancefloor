import assert from "node:assert/strict";
import test from "node:test";
import {
  createTrackSchema,
  presignTrackUploadSchema,
  publishTrackSchema,
  trackIdSchema,
  updateTrackStatusSchema,
} from "./track";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("trackIdSchema accepts valid UUIDs and rejects malformed IDs", () => {
  assert.equal(trackIdSchema.safeParse(VALID_UUID).success, true);
  assert.equal(trackIdSchema.safeParse("not-a-uuid").success, false);
});

test("createTrackSchema validates trimmed metadata and non-negative counts", () => {
  const valid = createTrackSchema.safeParse({
    id: VALID_UUID,
    title: "  Neon Pulse  ",
    artist: "  Synth Runner ",
    description: "  Fast cyber beat ",
    status: "published",
    duration: 185,
    audioKey: "tracks/1/audio.mp3",
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyKey: "tracks/1/choreography.json",
    choreographyUrl: "https://cdn.example.com/choreography.json",
    framesCount: 300,
    keyPosesCount: 24,
  });

  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.title, "Neon Pulse");
    assert.equal(valid.data.artist, "Synth Runner");
    assert.equal(valid.data.description, "Fast cyber beat");
  }

  const invalidDuration = createTrackSchema.safeParse({
    id: VALID_UUID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    status: "draft",
    duration: 0,
    audioKey: "tracks/1/audio.mp3",
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyKey: "tracks/1/choreography.json",
    choreographyUrl: "https://cdn.example.com/choreography.json",
    framesCount: 0,
    keyPosesCount: 0,
  });
  assert.equal(invalidDuration.success, false);
});

test("publishTrackSchema shares metadata constraints with createTrackSchema", () => {
  assert.equal(
    publishTrackSchema.safeParse({
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "draft",
    }).success,
    true,
  );
  assert.equal(
    publishTrackSchema.safeParse({
      title: "   ",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "archived",
    }).success,
    false,
  );
});

test("presignTrackUploadSchema trims and requires audioFileName and audioContentType", () => {
  const valid = presignTrackUploadSchema.safeParse({
    audioFileName: "  song.mp3 ",
    audioContentType: " audio/mpeg ",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.audioFileName, "song.mp3");
    assert.equal(valid.data.audioContentType, "audio/mpeg");
  }

  assert.equal(
    presignTrackUploadSchema.safeParse({
      audioFileName: "",
      audioContentType: "audio/mpeg",
    }).success,
    false,
  );
});

test("updateTrackStatusSchema accepts draft and published and rejects invalid statuses", () => {
  assert.equal(
    updateTrackStatusSchema.safeParse({ status: "draft" }).success,
    true,
  );
  assert.equal(
    updateTrackStatusSchema.safeParse({ status: "published" }).success,
    true,
  );
  assert.equal(
    updateTrackStatusSchema.safeParse({ status: "archived" }).success,
    false,
  );
  assert.equal(updateTrackStatusSchema.safeParse({}).success, false);
});
