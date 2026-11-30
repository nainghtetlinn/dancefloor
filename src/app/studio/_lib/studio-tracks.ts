import type { StudioTracksResponse } from "@/schemas/track";

export const STUDIO_TRACKS_QUERY_KEY = ["studio-tracks"] as const;

export async function readApiErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? fallback;
}

export async function fetchStudioTracks(): Promise<StudioTracksResponse> {
  const response = await fetch("/api/studio/tracks");
  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to load your Tracks"),
    );
  }
  return (await response.json()) as StudioTracksResponse;
}
