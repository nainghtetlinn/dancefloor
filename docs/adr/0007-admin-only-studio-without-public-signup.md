# Single-Admin Studio Without Public Sign-Up or `/admin`

Status: accepted

Previously, Dancefloor allowed public sign-ups so Creators could author up to three Tracks on `/studio` while an Admin moderated all Tracks on `/admin` and public `GET /api/tracks` resolved `creatorName` from `neon_auth.user` ([ADR-0001](./0001-query-neon-auth-users-for-public-tracks.md)). We decided to remove public sign-up and the three-Track Creator model entirely, keep Neon Auth solely for a single Admin account (`isAdminUser`), consolidate Track authoring and management onto `/studio`, retire `/admin` and `/api/admin/**`, hide the Studio link from the public `(client)` navbar, and drop `creatorName` from `GET /api/tracks` and `TrackCard` so Players remain strictly unauthenticated guests.

## Considered Options

- **Keep multi-user sign-up with zero-track quota or invite codes**: Preserves existing `/auth/sign-up`, `Creator` quota code, and `/admin` separation, but leaves unused multi-tenant auth surface and moderation UI for a single-operator app.
- **Replace Neon Auth with a custom shared password/env token**: Avoids Neon Auth dependency altogether, but discards working session/cookie infrastructure (`@neon/auth/next`) already wired into the database.
- **Single-Admin Neon Auth on `/studio` with sign-up disabled (chosen)**: Reuses existing Neon Auth session verification and `role === "admin"` checks while blocking `/api/auth/sign-up/*`, removing `SignUp` UI, retiring `/admin` and `Creator` quotas, and retaining `tracks.createdBy` only as internal audit metadata.

## Consequences

- Supersedes [ADR-0001](./0001-query-neon-auth-users-for-public-tracks.md): `GET /api/tracks` no longer queries `neon_auth.user` or exposes `creatorName`.
- `/studio`, `GET /api/studio/tracks`, `POST /api/tracks/presign`, `POST /api/tracks`, `PATCH /api/tracks/[id]`, and `DELETE /api/tracks/[id]` all require `isAdminUser(session.user)`.
- The single Admin account is provisioned out-of-band in Neon Auth rather than through public registration.
