# Current Features

_Last updated: 2026-06-28_

What this web app actually does today. Pair this with `current-limitations.md` for what it doesn't.

## Public site

### Landing (`/`)

One centered column: the logo, a headline, a line about the app and one form for everybody. The details land in the admin panel ([demo signups](../../../docs/demo-signups.md)).

- `src/components/landing/mascot.tsx` draws the logo as a character. It drops in, blinks, reads along while you type, shakes its head at a mistake, winds up while the form is on its way and jumps when it worked. A tap makes it hop and talk.
- Sent details turn the page cyan from the button outwards.
- The movements are CSS in `landing.css` with the app's [timings](../../../docs/motion.md#tokens). Reduce Motion turns them off.
- Colors are the app's palette, set in `src/styles.css` for every page. Archivo is served from `public/fonts`.

## Internal beta dashboard (`/admin`)

Gated by: signed-in Supabase Auth user **AND** that user having the `admin` role in `public.user_roles`.

### Signups tab

- Opens first. New, accepted and denied people with their counts, 50 at a time.
- **Accept**, **Deny**, **Undo** and **Delete**. Accepting adds the address to the invites.

### Dashboard tab

- Metric cards for beat submissions and approved beats, top genres and the invites by status.
- **Mobile seed data (JSON)**: curated subset of approved beats; **Copy JSON** and **Download .json** buttons.

### Beat submissions / Approved beats tabs

- Read `public.beats`. "Approved" filters to `status` in (`approved`, `published`, `live`).
- Row actions: ✓ approve, ✕ reject, ↺ pending — write back to `beats.status`.
- Genre filter + CSV/JSON export.

### Invites tab

- All `beta_invites`. Move between `pending → sent → accepted`, suspend, revoke or restore.

## Auth & roles

- Email/password sign-in via Supabase Auth (used by the admin dashboard only).
- `admin` role granted manually in SQL — see `admin-workflow.md`.

## Database

- `private.demo_signups` and `beta_invites`, the two older waitlist tables (no longer written to) plus product tables read-only here (`beats`).
- `user_roles` + `app_role` enum + `private.has_role` security-definer function used by RLS.

## Assumptions

- Operators run the admin dashboard on a desktop browser; mobile layout is not optimised for it.
- Beat submissions are still trickling in from a private producer-onboarding flow; the producer portal that writes most beats does not exist yet.

## Open TODOs

- Auto-confirmation email after a demo signup.
- Pagination/virtualisation in admin tables (won't matter until thousands of rows).
- Per-route OG images.

## Mocked / not production-ready

- **Producer portal**: not built. Beat rows currently appear only if seeded directly in Supabase.
- **Mobile seed**: copy-paste JSON, not an API the mobile app fetches.
- **Invite emails**: sent manually from a personal inbox; the dashboard only tracks status.
- **Sign-up confirmation**: no email is ever sent to people who sign up.

## Changelog

- **2026-12-24**: One signup for everybody replaces the two waitlists and the beta explainer. Added the Signups tab.
- **2026-06-28** — Added Dashboard / Beat submissions / Approved beats tabs, metrics, top-genres chart, JSON seed block, CSV/JSON export across all tables.
- **2026-06-28** — Added genre and status filters, row action menus, invites tab, +invite button.
- **2026-06-28** — Public submission forms wired to Supabase with validated INSERT policies.
- **2026-06-28** — Initial landing, beta explainer, and waitlist forms.
