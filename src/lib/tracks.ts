import type { TrackStatus } from "@/db/schema";

export interface PublishedTrack {
  id: string;
  title: string;
  artist: string;
  description: string;
  duration: number;
  keyPosesCount: number;
  audioUrl: string;
  choreographyUrl: string;
}

export interface TrackRecord extends PublishedTrack {
  status?: TrackStatus;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toPublishedTrack(record: TrackRecord): PublishedTrack {
  return {
    id: record.id,
    title: record.title,
    artist: record.artist,
    description: record.description,
    duration: record.duration,
    keyPosesCount: record.keyPosesCount,
    audioUrl: record.audioUrl,
    choreographyUrl: record.choreographyUrl,
  };
}

/**
 * Loads a single published track by ID, returning `null` for malformed IDs,
 * missing records, or non-published tracks.
 */
export async function getPublishedTrackById(
  id: string,
  loadTrack: (id: string) => Promise<TrackRecord | null>,
): Promise<PublishedTrack | null> {
  if (!UUID_RE.test(id)) {
    return null;
  }

  const record = await loadTrack(id);
  if (!record || (record.status ?? "published") !== "published") {
    return null;
  }

  return toPublishedTrack(record);
}

/**
 * Creates a GET handler for `/api/tracks` that returns only published tracks
 * with player-safe fields.
 */
export function createGetTracksHandler(
  loadTracks: () => Promise<TrackRecord[]>,
) {
  return async function GET() {
    try {
      const records = await loadTracks();
      const published = records
        .filter((record) => (record.status ?? "published") === "published")
        .map(toPublishedTrack);

      return Response.json({ tracks: published }, { status: 200 });
    } catch (error) {
      console.error("Failed to fetch published tracks:", error);
      return Response.json(
        { error: "Failed to load published tracks" },
        { status: 500 },
      );
    }
  };
}

/**
 * Formats a track duration in seconds as zero-padded `mm:ss`.
 */
export function formatTrackDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const totalSeconds = Math.floor(seconds);
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainder.toString().padStart(2, "0")}`;
}

/**
 * Filters tracks case-insensitively by `title` and `artist`.
 */
export function filterTracks(
  tracks: readonly PublishedTrack[],
  query: string,
): PublishedTrack[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...tracks];
  return tracks.filter(
    (track) =>
      track.title.toLowerCase().includes(normalized) ||
      track.artist.toLowerCase().includes(normalized),
  );
}

export interface PreviewState {
  activeTrackId: string | null;
  muted: boolean;
}

/**
 * Creates the initial audio preview state.
 */
export function createPreviewState(muted = false): PreviewState {
  return { activeTrackId: null, muted };
}

/**
 * Toggles preview playback for `trackId`, ensuring at most one track plays at a time.
 */
export function toggleTrackPreview(
  state: PreviewState,
  trackId: string,
): PreviewState {
  return {
    ...state,
    activeTrackId: state.activeTrackId === trackId ? null : trackId,
  };
}

/**
 * Updates the global mute flag on the preview state.
 */
export function setPreviewMuted(
  state: PreviewState,
  muted: boolean,
): PreviewState {
  return { ...state, muted };
}

/**
 * Stops any active preview playback.
 */
export function stopTrackPreview(state: PreviewState): PreviewState {
  return { ...state, activeTrackId: null };
}

/**
 * Returns true when a track preview is active and not globally muted.
 */
export function isPreviewAudible(state: PreviewState): boolean {
  return state.activeTrackId !== null && !state.muted;
}
