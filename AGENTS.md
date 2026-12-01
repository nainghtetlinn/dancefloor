<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the default five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` + `docs/adr/` at the repo root). See `docs/agents/domain.md`.

## Project structure

Follow these rules for all new code and when refactoring existing code:

### API route handlers (`src/app/api/**/route.ts`)

- **Self-contained request flow**: Each exported HTTP method (`GET`, `POST`, `PATCH`, `DELETE`, etc.) must own its entire request lifecycle inline in that single function: session/auth check → input parsing → Zod validation → DB/storage calls → business checks → `Response.json(...)` and `try/catch` error handling.
- **No handler factories or service layers**: Import only Zod schemas (`@/schemas/*`) and low-level infrastructure clients (`@/db`, `@/lib/auth/server`, `@/lib/storage`). Do not delegate request flow or DB queries to shared handler factories (`create*Handler`) or service wrappers in `src/lib/`.
- Small pure file-local helpers inside `route.ts` are allowed when they improve readability.

### Server Actions vs. API routes

- **Default to dedicated API routes** (`src/app/api/**/route.ts`) for client-initiated mutations, TanStack Query calls, presigned uploads, or flows needing explicit HTTP status codes and JSON responses.
- **Use Server Actions (`"use server"`) sparingly**, only when React `<form action={...}>` progressive enhancement or tight RSC `revalidatePath`/`redirect` ergonomics genuinely call for them.
- Group Server Actions by singular domain resource in `src/actions/<domain>.ts` (matching `src/schemas/<domain>.ts`), or in `_actions/` beside a page when strictly scoped to one route. Each exported action must follow the same start-to-finish inline rule as API route handlers.

### Zod schemas and shared types (`src/schemas/<domain>.ts`)

- Group all Zod schemas (API payloads, search/filter params, presign payloads, and form schemas) by singular domain resource in `src/schemas/<domain>.ts` (e.g., `src/schemas/track.ts`), sharing base field definitions across forms and API routes.
- Derive shared DTO/payload types via `z.infer` in `src/schemas/<domain>.ts` and DB row/enum types from `src/db/schema.ts`. Do not maintain a separate `src/types/` folder or type-only `src/lib/` files.

### Route colocation vs. global `src/*`

- **Underscore prefix inside `src/app/`**: Every non-routing folder under `src/app/**` must use a Next.js private-folder prefix: `_components/`, `_hooks/`, `_lib/`, `_stores/` (and `_actions/` when page-scoped). Never create unprefixed `hooks/`, `lib/`, or `stores/` folders inside `src/app/`.
- **Lowest common route ancestor**: Colocate route-scoped components, hooks, libs, and stores beside the `page.tsx` (or route-group `layout.tsx`) that owns them (e.g., `src/app/(client)/_components/` for the `(client)` home page and shell; `src/app/(client)/tracks/_lib/`; `src/app/(client)/play/[id]/_hooks/`; `src/app/admin/_stores/`). Route-group shared UI (such as a backdrop shared across `(client)` routes) belongs in that route group's `_components/`, not `src/components/`.
- **Global `src/components/`**: Reserved for `src/components/ui/` (shadcn primitives), `src/components/auth/` (auth UI kit), generic app-wide UI widgets/chrome (such as `mode-toggle.tsx`), and domain components shared across **2+ distinct top-level areas** (e.g., `(client)` and `admin`).
- **Global `src/lib/`, `src/hooks/`, `src/stores/`**: Reserved for infrastructure (`db`, `auth`, `storage`, `sound`, `utils`) or code shared across **2+ distinct top-level areas** (`(client)`, `admin`, `api`). Single-route helpers (such as track list formatting/preview helpers or route-only stores) belong in that route's `_lib/` or `_stores/`.

### Naming, domain language, and tests

- Use `kebab-case.ts(x)` for components, hooks, libs, schemas, and actions; `use<Name>Store.ts` for Zustand stores; and singular domain filenames in `src/schemas/<domain>.ts` and `src/actions/<domain>.ts`.
- Use canonical domain terms from `GLOSSARY.md` (`Track`, `Player`, `Creator`, `Play Stage`, `Cue Lane`) when naming domain files, schemas, and actions.
- Keep unit tests colocated (`<name>.test.ts` beside the module under test; `route.test.ts` beside `route.ts`).
