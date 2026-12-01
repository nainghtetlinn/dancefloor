# Dancefloor Player UI — Design System (`DESIGN.md`)

**Scope:** Player-facing routes (`/`, `/tracks`, `/play/[id]`). Leaves `/admin` untouched.  
**Aesthetic:** Cyberpunk / Arcade Neon — dark-first midnight stage, restrained magenta & cyan neon accents, sharp arcade geometry paired with pill primary CTAs.

---

## 1. Color & Surface Tokens

All semantic tokens map to `src/style/globals.css` (`:root` / `.dark`). Player surfaces are **dark-first** regardless of system light-mode defaults.

| Role | Token / Value | Usage |
| --- | --- | --- |
| **Stage Canvas** | `--background` + radial stage gradient (`#301044` → `#10122c` → `var(--background)`) | Full-viewport backdrop on `/` and `/tracks` |
| **Card / Panel Surface** | `bg-[#141633]/80 backdrop-blur-md` | Track cards, search bar, HUD containers |
| **Primary Neon (Magenta)** | `--primary` (`oklch(0.518 0.253 323.949)` / `#f52da4` glow) | Primary `Play` / `Dance` CTAs, active track border, hero spotlight |
| **Secondary Neon (Cyan)** | `--accent` (`oklch(0.858 0.135 199)` / `#30eaf0` glow) | Eyebrow labels, metadata badges (`duration`, `keyPosesCount`), focus rings, secondary spotlight |
| **Primary Text** | `--foreground` (`oklch(0.985 0 0)`) | Headings, track titles |
| **Muted Text** | `--muted-foreground` | Artist names, descriptions, empty-state copy |
| **Borders** | `border-white/10` default; `border-primary/60` or `border-accent/60` on hover/active | 1px crisp arcade framing |

---

## 2. Typography

- **Display & UI Sans:** `Oxanium` (`--font-sans`, configured in `src/config/font.ts`).
  - Hero Title: `font-black tracking-[-0.07em] leading-[0.95] text-[clamp(52px,11vw,160px)]`
  - Page Headings (`/tracks`): `font-extrabold uppercase tracking-[0.06em]`
  - Card Titles: `font-bold tracking-tight text-lg`
- **Arcade Labels / Telemetry / Mono:** `font-mono` (`--font-mono`)
  - Eyebrows & Section Tags: `text-[11px] md:text-[13px] tracking-[0.24em] uppercase text-accent`
  - Numeric Metadata (`03:24`, `16 KEY POSES`): `font-mono tabular-nums text-xs uppercase tracking-wider`

---

## 3. Geometry & Radius

- **Base Radius (`--radius: 0`):** Cards, inputs, badges, and panels use **sharp arcade corners** (`rounded-none` or `rounded-xs`).
- **Primary Action Pills (`rounded-full`):** Primary `Play` and `Dance` CTA buttons use `rounded-full` to stand out unmistakably from the sharp grid and cards.
- **Icon / Utility Buttons:** Ghost icon buttons in `Nav` (mute, settings, back) use `size="icon-lg"` with subtle `hover:bg-white/10` and `focus-visible:ring-2 focus-visible:ring-accent`.

---

## 4. Neon Glow & Motion Rules

- **Restrained Glow:** Reserve `text-shadow` and colored `box-shadow` (`shadow-primary/35`, `drop-shadow-[0_0_8px_var(--accent)]`) for:
  1. The main `DANCEFLOOR` hero title
  2. Primary `Play` / `Dance` CTAs
  3. Active/hovered track cards and focus-visible rings
- **Perspective Grid:** The animated cyberpunk grid plane (`gridPan`) is an atmospheric background layer (`pointer-events-none`, `z-0`). Keep content at `z-10` with sufficient contrast against the grid.
- **Reduced Motion:** Respect `prefers-reduced-motion` — pause continuous `gridPan` and pulse animations when reduced motion is enabled.

---

## 5. Do's and Don'ts

### Do
- **Do** keep `/` a single-screen, zero-scroll arcade attract screen with one unmistakable primary `Play` CTA and a subtle secondary `Camera & Settings` trigger.
- **Do** use `tabular-nums` and `font-mono` for track durations and key-pose counts so cards align cleanly in a grid.
- **Do** ensure every interactive element has a visible `focus-visible:ring-2 focus-visible:ring-accent` state for keyboard navigation.
- **Do** keep card copy scannable (title, artist, duration, key-pose count, 1–2 line clamped description).

### Don't
- **Don't** apply neon `text-shadow` or heavy glow to body copy, descriptions, or secondary buttons.
- **Don't** introduce light-mode white cards on player routes — player routes are dark-first.
- **Don't** invent new track metadata fields (like BPM or difficulty) in the UI until they exist in `src/db/schema.ts`.
- **Don't** mix rounded card corners with sharp inputs — keep containers sharp (`--radius: 0`) and reserve `rounded-full` for primary `Play` / `Dance` CTAs and status dots.

---

## 6. Known Gaps

- `GET /api/tracks` does not exist yet (only `POST /api/tracks` exists).
- `/tracks` and `/play/[id]` routes do not exist yet.
- `prefers-reduced-motion` handling is not yet wired on the hero grid animation.
