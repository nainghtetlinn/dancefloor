import assert from "node:assert/strict";
import test from "node:test";
import type { AdminTrack } from "@/schemas/track";
import { filterAdminTracks, formatCreatorLabel } from "./admin-tracks";

const SAMPLE_ADMIN_TRACKS: AdminTrack[] = [
  {
    id: "550e8400-e29b-41d4-a716-446655440001",
    title: "Midnight Arcade",
    artist: "Laser Fox",
    description: "Synthwave groove with brisk footwork",
    status: "published",
    duration: 190,
    keyPosesCount: 16,
    audioUrl: "https://cdn.example.com/1.mp3",
    choreographyUrl: "https://cdn.example.com/1.json",
    createdBy: "creator-alpha",
    createdAt: "2026-11-30T10:00:00.000Z",
    creator: {
      id: "creator-alpha",
      name: "Alice Dancer",
      email: "alice@example.com",
    },
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440002",
    title: "Cyber Drift",
    artist: "Neon Echo",
    description: "High-tempo electro workout",
    status: "draft",
    duration: 210,
    keyPosesCount: 22,
    audioUrl: "https://cdn.example.com/2.mp3",
    choreographyUrl: "https://cdn.example.com/2.json",
    createdBy: "creator-beta",
    createdAt: "2026-11-29T10:00:00.000Z",
    creator: {
      id: "creator-beta",
      name: "Bob Choreo",
      email: "bob@example.com",
    },
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440003",
    title: "Solar Pulse",
    artist: "Daylight Crew",
    description: "Warmup electro routine",
    status: "published",
    duration: 145,
    keyPosesCount: 10,
    audioUrl: "https://cdn.example.com/3.mp3",
    choreographyUrl: "https://cdn.example.com/3.json",
    createdBy: "creator-gamma",
    createdAt: "2026-11-28T10:00:00.000Z",
    creator: {
      id: "creator-gamma",
      name: null,
      email: null,
    },
  },
];

test("filterAdminTracks returns all tracks when status is all and query is empty or whitespace", () => {
  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, { query: "", status: "all" }).map(
      (t) => t.id,
    ),
    [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002",
      "550e8400-e29b-41d4-a716-446655440003",
    ],
  );

  assert.equal(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, { query: "   ", status: "all" })
      .length,
    3,
  );
});

test("filterAdminTracks filters by status (published vs draft)", () => {
  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "",
      status: "published",
    }).map((t) => t.id),
    [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440003",
    ],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "",
      status: "draft",
    }).map((t) => t.id),
    ["550e8400-e29b-41d4-a716-446655440002"],
  );
});

test("filterAdminTracks matches title and description case-insensitively", () => {
  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "  ARCADE ",
      status: "all",
    }).map((t) => t.id),
    ["550e8400-e29b-41d4-a716-446655440001"],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "ELECTRO",
      status: "all",
    }).map((t) => t.id),
    [
      "550e8400-e29b-41d4-a716-446655440002",
      "550e8400-e29b-41d4-a716-446655440003",
    ],
  );
});

test("filterAdminTracks combines status and search query and ignores Creator name, email, and artist", () => {
  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "electro",
      status: "published",
    }).map((t) => t.id),
    ["550e8400-e29b-41d4-a716-446655440003"],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "Alice",
      status: "all",
    }),
    [],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "bob@example.com",
      status: "all",
    }),
    [],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "creator-gamma",
      status: "all",
    }),
    [],
  );

  assert.deepEqual(
    filterAdminTracks(SAMPLE_ADMIN_TRACKS, {
      query: "Laser Fox",
      status: "all",
    }),
    [],
  );
});

test("formatCreatorLabel prefers name, then email, then createdBy fallback", () => {
  assert.equal(formatCreatorLabel(SAMPLE_ADMIN_TRACKS[0]!), "Alice Dancer");
  assert.equal(
    formatCreatorLabel({
      createdBy: "creator-email-only",
      creator: {
        id: "creator-email-only",
        name: null,
        email: "only@example.com",
      },
    }),
    "only@example.com",
  );
  assert.equal(formatCreatorLabel(SAMPLE_ADMIN_TRACKS[2]!), "creator-gamma");
});
