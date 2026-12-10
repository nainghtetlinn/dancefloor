import assert from "node:assert/strict";
import test from "node:test";
import {
  BROWSE_TRACKS_PAGE_SIZE,
  browseTrackSchema,
  browseTracksQuerySchema,
  browseTracksResponseSchema,
  createTrackSchema,
  presignTrackUploadResponseSchema,
  presignTrackUploadSchema,
  publishedTrackSchema,
  publishTrackSchema,
  studioTracksResponseSchema,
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

  const validVideoWithNullAudio = createTrackSchema.safeParse({
    id: VALID_UUID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    status: "published",
    duration: 185,
    videoKey: "tracks/1/video.mp4",
    videoUrl: "https://cdn.example.com/video.mp4",
    audioKey: null,
    audioUrl: null,
    framesCount: null,
    choreographyKey: "tracks/1/choreography.json",
    choreographyUrl: "https://cdn.example.com/choreography.json",
    keyPosesCount: 24,
  });
  assert.equal(validVideoWithNullAudio.success, true);

  assert.equal(
    createTrackSchema.safeParse({
      id: VALID_UUID,
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "published",
      duration: 185,
      videoKey: null,
      videoUrl: null,
      audioKey: "tracks/1/audio.mp3",
      audioUrl: "https://cdn.example.com/audio.mp3",
      choreographyKey: "tracks/1/choreography.json",
      choreographyUrl: "https://cdn.example.com/choreography.json",
      keyPosesCount: 24,
    }).success,
    true,
  );

  assert.equal(
    createTrackSchema.safeParse({
      id: VALID_UUID,
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "published",
      duration: 185,
      choreographyKey: "tracks/1/choreography.json",
      choreographyUrl: "https://cdn.example.com/choreography.json",
      keyPosesCount: 24,
    }).success,
    false,
  );

  assert.equal(
    createTrackSchema.safeParse({
      id: VALID_UUID,
      title: "Neon Pulse",
      artist: "Synth Runner",
      description: "Fast cyber beat",
      status: "published",
      duration: 185,
      videoKey: "tracks/1/video.mp4",
      choreographyKey: "tracks/1/choreography.json",
      choreographyUrl: "https://cdn.example.com/choreography.json",
      keyPosesCount: 24,
    }).success,
    false,
  );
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
  if (valid.success && "audioFileName" in valid.data) {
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

test("presignTrackUploadSchema accepts MP4 video uploads and rejects non-mp4 videoContentType", () => {
  const validVideo = presignTrackUploadSchema.safeParse({
    videoFileName: "  routine.mp4 ",
    videoContentType: " video/mp4 ",
  });
  assert.equal(validVideo.success, true);
  if (validVideo.success && "videoFileName" in validVideo.data) {
    assert.equal(validVideo.data.videoFileName, "routine.mp4");
    assert.equal(validVideo.data.videoContentType, "video/mp4");
  }

  assert.equal(
    presignTrackUploadSchema.safeParse({
      videoFileName: "routine.webm",
      videoContentType: "video/webm",
    }).success,
    false,
  );

  assert.equal(
    presignTrackUploadSchema.safeParse({
      videoFileName: "routine.mov",
      videoContentType: "video/mp4",
    }).success,
    false,
  );

  assert.equal(
    presignTrackUploadSchema.safeParse({
      videoFileName: "",
      videoContentType: "video/mp4",
    }).success,
    false,
  );

  assert.equal(
    presignTrackUploadResponseSchema.safeParse({
      trackId: VALID_UUID,
      video: {
        key: `tracks/${VALID_UUID}/video.mp4`,
        uploadUrl: "https://storage.example.com/video.mp4",
        publicUrl: "https://cdn.example.com/video.mp4",
      },
      choreography: {
        key: `tracks/${VALID_UUID}/choreography.json`,
        uploadUrl: "https://storage.example.com/choreography.json",
        publicUrl: "https://cdn.example.com/choreography.json",
      },
    }).success,
    true,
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

test("browseTrackSchema matches publishedTrackSchema with nullable videoUrl and without creatorName or createdAt", () => {
  const baseTrack = {
    id: VALID_UUID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    duration: 185,
    keyPosesCount: 24,
    videoUrl: "https://cdn.example.com/video.mp4",
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyUrl: "https://cdn.example.com/choreography.json",
  };

  assert.equal(publishedTrackSchema.safeParse(baseTrack).success, true);
  assert.equal(
    publishedTrackSchema.safeParse({ ...baseTrack, videoUrl: null }).success,
    true,
  );
  assert.equal(
    publishedTrackSchema.safeParse({ ...baseTrack, audioUrl: null }).success,
    true,
  );
  assert.equal("creatorName" in publishedTrackSchema.shape, false);
  assert.equal("creatorName" in browseTrackSchema.shape, false);
  assert.equal("createdAt" in browseTrackSchema.shape, false);

  const parsed = browseTrackSchema.parse({
    ...baseTrack,
    creatorName: "Ada Lovelace",
    createdAt: "2026-12-01T00:00:00.000Z",
    email: "ada@example.com",
    createdBy: "user-1",
  });
  assert.equal(parsed.videoUrl, "https://cdn.example.com/video.mp4");
  assert.equal("creatorName" in parsed, false);
  assert.equal("createdAt" in parsed, false);
  assert.equal("email" in parsed, false);
  assert.equal("createdBy" in parsed, false);
});

test("studioTracksResponseSchema validates tracks array with videoUrl and without quota", () => {
  const valid = studioTracksResponseSchema.safeParse({
    tracks: [
      {
        id: VALID_UUID,
        title: "Neon Pulse",
        artist: "Synth Runner",
        description: "Fast cyber beat",
        status: "draft",
        duration: 185,
        keyPosesCount: 24,
        videoUrl: null,
        audioUrl: "https://cdn.example.com/audio.mp3",
        choreographyUrl: "https://cdn.example.com/choreography.json",
      },
    ],
  });
  assert.equal(valid.success, true);
  assert.equal("quota" in studioTracksResponseSchema.shape, false);
});

test("browseTracksQuerySchema applies defaults, trims q, and validates page", () => {
  assert.equal(BROWSE_TRACKS_PAGE_SIZE, 12);

  assert.deepEqual(browseTracksQuerySchema.parse({}), { page: 1, q: "" });
  assert.deepEqual(
    browseTracksQuerySchema.parse({ page: undefined, q: undefined }),
    { page: 1, q: "" },
  );
  assert.deepEqual(
    browseTracksQuerySchema.parse({ page: "3", q: "  neon pulse  " }),
    {
      page: 3,
      q: "neon pulse",
    },
  );
  assert.deepEqual(browseTracksQuerySchema.parse({ page: 2, q: "   " }), {
    page: 2,
    q: "",
  });

  for (const invalidPage of ["0", "-1", "1.5", "abc", "", 0, -2, 1.5]) {
    assert.equal(
      browseTracksQuerySchema.safeParse({ page: invalidPage }).success,
      false,
      `Expected page=${String(invalidPage)} to fail validation`,
    );
  }
});

test("browseTracksResponseSchema validates paginated payload metadata and overallTotal", () => {
  const valid = browseTracksResponseSchema.safeParse({
    tracks: [
      {
        id: VALID_UUID,
        title: "Neon Pulse",
        artist: "Synth Runner",
        description: "Fast cyber beat",
        duration: 185,
        keyPosesCount: 24,
        videoUrl: "https://cdn.example.com/video.mp4",
        audioUrl: "https://cdn.example.com/audio.mp3",
        choreographyUrl: "https://cdn.example.com/choreography.json",
      },
    ],
    page: 1,
    pageSize: 12,
    total: 1,
    overallTotal: 12,
    totalPages: 1,
  });
  assert.equal(valid.success, true);

  assert.equal(
    browseTracksResponseSchema.safeParse({
      tracks: [],
      overallTotal: 0,
    }).success,
    false,
  );
  assert.equal(
    browseTracksResponseSchema.safeParse({
      tracks: [],
      page: 0,
      pageSize: 12,
      total: 0,
      overallTotal: 0,
      totalPages: 0,
    }).success,
    false,
  );
});
