import type { TrackStatus } from "@/db/schema";
import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import type { AdminTrack, AdminTracksResponse } from "@/schemas/track";

export const ADMIN_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.admin;

export type AdminTrackStatusFilter = "all" | TrackStatus;

export interface AdminTrackFilters {
  query: string;
  status: AdminTrackStatusFilter;
}

/**
 * Returns the primary display label for a Track's Creator, falling back from
 * display name to email to `createdBy`.
 */
export function formatCreatorLabel(
  track: Pick<AdminTrack, "creator" | "createdBy">,
): string {
  return track.creator.name ?? track.creator.email ?? track.createdBy;
}

/**
 * Fetches all Tracks across Creators for the `/admin` moderation workspace.
 */
export async function fetchAdminTracks(): Promise<AdminTrack[]> {
  const response = await fetch("/api/admin/tracks");
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to load Admin Tracks"),
    );
  }
  const data = (await response.json()) as AdminTracksResponse;
  return Array.isArray(data.tracks) ? data.tracks : [];
}

/**
 * Filters Admin Tracks by status (`all`, `published`, `draft`) and a
 * case-insensitive search against `title` and `description` only.
 */
export function filterAdminTracks(
  tracks: readonly AdminTrack[],
  filters: AdminTrackFilters,
): AdminTrack[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return tracks.filter((track) => {
    if (filters.status !== "all" && track.status !== filters.status) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return (
      track.title.toLowerCase().includes(normalizedQuery) ||
      track.description.toLowerCase().includes(normalizedQuery)
    );
  });
}
