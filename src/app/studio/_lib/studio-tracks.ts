import { readApiErrorMessage, TRACK_QUERY_KEYS } from "@/lib/track-api";
import type { StudioTracksResponse } from "@/schemas/track";

export const STUDIO_TRACKS_QUERY_KEY = TRACK_QUERY_KEYS.studio;

export async function fetchStudioTracks(): Promise<StudioTracksResponse> {
  const response = await fetch("/api/studio/tracks");
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to load your Tracks"),
    );
  }
  return (await response.json()) as StudioTracksResponse;
}
