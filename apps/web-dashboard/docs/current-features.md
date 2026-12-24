# Current Features

_Last updated: 2026-06-28_

What this web app actually does today. Pair this with `current-limitations.md` for what it doesn't.

## Public site

### Landing (`/`)

Built from `src/components/landing/`. Every section is a small working piece of the app, with sample posts and prices from the demo and the owner's real beats.

- A phone with four posts to swipe, play, like and save, muted until the visitor turns sound on.
- Record over a beat. The take is a sample; the page never asks for the microphone.
- Pick a license, see one post in Drops, the Shop and a profile, and answer an offer in a chat.
- Questions and both waitlists. It says that there is no download and no real selling yet.
- `landing/motion.ts` copies the app's [motion tokens](../../../docs/motion.md#tokens). Nothing animates on scroll, and Reduce Motion turns movement and autoplay off.
- Colors are the app's palette, set in `src/styles.css` for every page. Archivo is served from `public/fonts`.

### Beta explainer (`/beta`)

- Not linked from the menu or footer: its scope is from June and no longer matches the app.
- Plain-language description of what the closed beta includes, who it's for, and how invites work.

### Artist waitlist (`/artists`)

- Fields: name, email, artist name, genre, location, music links, current platforms, buys beats?, wants beta?
- Submits directly to `public.artist_waitlist` from the browser (RLS allows public INSERT with email/name validation).

### Producer waitlist (`/producers`)

- Fields: name, email, producer name, genres, links, current platforms, sells beats?, beats they can submit for beta, biggest problem.
- Submits directly to `public.producer_waitlist`.

## Internal beta dashboard (`/admin`)

Gated by: signed-in Supabase Auth user **AND** that user having the `admin` role in `public.user_roles`.

### Dashboard tab

- Metric cards: total artists, total producers, beat submissions, approved beats, producers contacted, artists/producers accepted, "want mobile beta" count.
- **Top genres** bar chart (artists + producers + beats merged, dot/slash split, lowercased).
- **Pipeline** counts for invite funnel (`pending` / `sent` / `accepted`).
- **Mobile seed data (JSON)** — curated subset of approved beats; **Copy JSON** and **Download .json** buttons.
- Metric cards link-jump to their relevant tab.

### Artists / Producers tabs

- Full table of waitlist rows with email, genre, status, etc.
- Filters: genre (free-text contains-match, datalist auto-suggested) and status.
- Row actions: ✉ contacted (stamps `contacted_at`), ✓ accept, ✕ reject, ↺ new, + invite (creates `beta_invites` row).
- Per-tab **Export CSV** and **Export JSON** (respects current filters).

### Beat submissions / Approved beats tabs

- Read `public.beats`. "Approved" filters to `status` in (`approved`, `published`, `live`).
- Row actions: ✓ approve, ✕ reject, ↺ pending — write back to `beats.status`.
- Genre filter + CSV/JSON export.

### Invites tab

- All `beta_invites`. Move between `pending → sent → accepted` or delete.

## Auth & roles

- Email/password sign-in via Supabase Auth (used by the admin dashboard only).
- `admin` role granted manually in SQL — see `admin-workflow.md`.

## Database

- Three waitlist-side tables (`artist_waitlist`, `producer_waitlist`, `beta_invites`) plus product tables read-only here (`beats`).
- `user_roles` + `app_role` enum + `private.has_role` security-definer function used by RLS.

## Assumptions

- Waitlist signups are low-volume during closed beta (hundreds, not thousands), so a single full-table read in the admin dashboard is fine.
- Operators run the admin dashboard on a desktop browser; mobile layout is not optimised for it.
- Beat submissions are still trickling in from a private producer-onboarding flow; the producer portal that writes most beats does not exist yet.

## Open TODOs

- Auto-confirmation email after waitlist submission.
- Saved filter presets in admin (e.g. "drill producers, contacted").
- Pagination/virtualisation in admin tables (won't matter until thousands of rows).
- Per-route OG images.

## Mocked / not production-ready

- **Producer portal**: not built. Beat rows currently appear only if seeded directly in Supabase.
- **Mobile seed**: copy-paste JSON, not an API the mobile app fetches.
- **Invite emails**: sent manually from a personal inbox; the dashboard only tracks status.
- **Sign-up confirmation**: no email is ever sent to waitlist submitters.

## Changelog

- **2026-06-28** — Added Dashboard / Beat submissions / Approved beats tabs, metrics, top-genres chart, JSON seed block, CSV/JSON export across all tables.
- **2026-06-28** — Added genre and status filters, row action menus, invites tab, +invite button.
- **2026-06-28** — Public submission forms wired to Supabase with validated INSERT policies.
- **2026-06-28** — Initial landing, beta explainer, and waitlist forms.
