# Query `neon_auth.user` for Public Track Creator Names

Status: superseded by [ADR-0007](./0007-admin-only-studio-without-public-signup.md)

`GET /api/tracks` is a public endpoint used by unauthenticated and signed-in Players, so it cannot call `auth.admin.listUsers()` (which requires an Admin session) the way `GET /api/admin/tracks` does. We decided to resolve Creator display names in `GET /api/tracks` by querying Neon Auth's `neon_auth.user` table directly in Postgres, projecting only the public display `name` (never `email` or `createdBy`) and falling back to `"Unknown Creator"` in the UI when `name` is missing.

## Considered Options

- **Add a `creatorName` snapshot column to `tracks`**: Avoids reading the `neon_auth` schema, but requires a schema migration, backfilling existing rows, and leaves stale names when a Creator updates their profile.
- **Query `neon_auth.user` directly in Postgres (chosen)**: Reflects profile name updates immediately without duplicating user state on `tracks`, assuming the `neon_auth` schema remains co-located in the application's `DATABASE_URL` Postgres database.

## Consequences

- `GET /api/tracks` has a read-only dependency on the `neon_auth.user` table managed by Neon Auth (`drizzle.config.ts` retains `schemaFilter: ["public"]` so Drizzle migrations do not manage `neon_auth`).
- If Neon Auth is ever moved out of the shared Postgres database, Creator name resolution will need to switch to a `creatorName` column on `tracks` or a server-side auth lookup.
