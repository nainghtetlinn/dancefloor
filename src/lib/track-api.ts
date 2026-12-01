import type { TrackStatus } from "@/db/schema";
import type { StudioTrack } from "@/schemas/track";

export const TRACK_QUERY_KEYS = {
  published: ["published-tracks"],
  studio: ["studio-tracks"],
  admin: ["admin-tracks"],
} as const;

/**
 * Extracts a JSON `error` message from a failed API response, or returns `fallback`.
 */
export async function readApiErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? fallback;
}

/**
 * Updates a Track's status (`draft` | `published`) via `PATCH /api/tracks/[id]`.
 */
export async function updateTrackStatus(params: {
  id: string;
  status: TrackStatus;
}): Promise<StudioTrack> {
  const response = await fetch(`/api/tracks/${params.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: params.status }),
  });

  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to update Track status"),
    );
  }

  const data = (await response.json()) as { track: StudioTrack };
  return data.track;
}

/**
 * Permanently deletes a Track and its stored assets via `DELETE /api/tracks/[id]`.
 */
export async function deleteTrack(id: string): Promise<void> {
  const response = await fetch(`/api/tracks/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    throw new Error(
      await readApiErrorMessage(response, "Failed to delete Track"),
    );
  }
}
