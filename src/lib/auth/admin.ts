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
