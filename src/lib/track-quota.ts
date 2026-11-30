import type { TrackQuota } from "@/schemas/track";

/** Maximum number of Tracks a non-admin Creator may own (draft + published). */
export const CREATOR_TRACK_LIMIT = 3;

export const TRACK_LIMIT_REACHED_MESSAGE =
  "Track limit reached. Delete an existing Track to create a new one.";

/**
 * Returns true when the authenticated user holds the `admin` role.
 * Includes optional `id` so Better Auth's `session.user` satisfies structural
 * typing cleanly without a type assertion.
 */
export function isAdminUser(
  user: { id?: string; role?: string | null } | null | undefined,
): boolean {
  return user?.role === "admin";
}

/**
 * Computes a Creator's Track quota summary from their owned Track count and role.
 * Admins have no cap (`limit: null`, `canCreate: true`).
 */
export function deriveTrackQuota(count: number, isAdmin: boolean): TrackQuota {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;

  if (isAdmin) {
    return {
      count: safeCount,
      limit: null,
      canCreate: true,
    };
  }

  return {
    count: safeCount,
    limit: CREATOR_TRACK_LIMIT,
    canCreate: safeCount < CREATOR_TRACK_LIMIT,
  };
}
