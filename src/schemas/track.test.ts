import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_TRACKS_PAGE_SIZE,
  adminTracksQuerySchema,
  adminTracksResponseSchema,
  BROWSE_TRACKS_PAGE_SIZE,
  browseTrackSchema,
  browseTracksQuerySchema,
  browseTracksResponseSchema,
  createTrackSchema,
  presignTrackUploadSchema,
  publishedTrackSchema,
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

test("adminTracksQuerySchema applies defaults and parses valid query parameters", () => {
  assert.equal(ADMIN_TRACKS_PAGE_SIZE, 12);

  assert.deepEqual(adminTracksQuerySchema.parse({}), {
    page: 1,
    status: "all",
    q: "",
  });

  assert.deepEqual(
    adminTracksQuerySchema.parse({
      page: "3",
      status: "published",
      q: "  neon pulse  ",
    }),
    {
      page: 3,
      status: "published",
      q: "neon pulse",
    },
  );

  assert.deepEqual(
    adminTracksQuerySchema.parse({
      page: 2,
      status: "draft",
      q: "",
    }),
    {
      page: 2,
      status: "draft",
      q: "",
    },
  );
});

test("adminTracksQuerySchema rejects invalid page or status values", () => {
  for (const invalidPage of ["0", "-1", "1.5", "abc", "", 0, -2, 1.5]) {
    assert.equal(
      adminTracksQuerySchema.safeParse({ page: invalidPage }).success,
      false,
      `Expected page=${String(invalidPage)} to fail validation`,
    );
  }

  for (const invalidStatus of ["archived", "", "ALL"]) {
    assert.equal(
      adminTracksQuerySchema.safeParse({ status: invalidStatus }).success,
      false,
      `Expected status=${invalidStatus} to fail validation`,
    );
  }
});

test("adminTracksResponseSchema validates paginated payload metadata", () => {
  const valid = adminTracksResponseSchema.safeParse({
    tracks: [],
    page: 1,
    pageSize: 12,
    total: 0,
    overallTotal: 5,
    totalPages: 0,
  });
  assert.equal(valid.success, true);

  const missingMeta = adminTracksResponseSchema.safeParse({
    tracks: [],
  });
  assert.equal(missingMeta.success, false);
});

test("browseTrackSchema extends publishedTrackSchema with nullable creatorName and omits createdAt", () => {
  const baseTrack = {
    id: VALID_UUID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    duration: 185,
    keyPosesCount: 24,
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyUrl: "https://cdn.example.com/choreography.json",
  };

  assert.equal(publishedTrackSchema.safeParse(baseTrack).success, true);
  assert.equal("creatorName" in publishedTrackSchema.shape, false);
  assert.equal("createdAt" in browseTrackSchema.shape, false);

  const withName = browseTrackSchema.parse({
    ...baseTrack,
    creatorName: "Ada Lovelace",
    createdAt: "2026-12-01T00:00:00.000Z",
    email: "ada@example.com",
    createdBy: "user-1",
  });
  assert.equal(withName.creatorName, "Ada Lovelace");
  assert.equal("createdAt" in withName, false);
  assert.equal("email" in withName, false);
  assert.equal("createdBy" in withName, false);

  const withNull = browseTrackSchema.parse({
    ...baseTrack,
    creatorName: null,
  });
  assert.equal(withNull.creatorName, null);

  assert.equal(browseTrackSchema.safeParse(baseTrack).success, false);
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
        audioUrl: "https://cdn.example.com/audio.mp3",
        choreographyUrl: "https://cdn.example.com/choreography.json",
        creatorName: "Ada Lovelace",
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
