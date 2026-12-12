# Current Limitations

_Last updated: 2026-06-28_

What this web app does NOT do yet. Tracked here so we don't over-promise in conversations or in the UI.

## Marketing site / waitlist

- **No email confirmation.** A waitlist submission writes to Postgres only. We do not send a "thanks for signing up" email yet. To add: wire a TanStack server function or a Supabase trigger to send via Resend / Postmark.
- **No duplicate-protection on the form.** Someone can submit the same email twice. The DB has no unique constraint on `email` (intentional — people sometimes resubmit with corrections). Dedupe at export time.
- **No CAPTCHA / spam protection.** The `INSERT` policy is open to anon, with only a regex check on email and a non-empty name. If we see spam, add hCaptcha or Turnstile in front of the form.
- **No analytics.** No PostHog / Plausible / GA wired up.
- **No per-route OG images.** Routes have unique titles/descriptions but no images.

## Admin dashboard (`/admin`)

- **Loads all rows at once.** No pagination or virtualisation. Fine at hundreds, will get painful at tens of thousands.
- **No inline editing of waitlist fields.** Status + invite creation only; everything else is read-only from the UI.
- **No bulk actions.** Can't multi-select rows to bulk-contact or bulk-invite.
- **No saved filters or search.** Free-text genre filter + status filter only.
- **Admin role granted manually via SQL** (see `admin-workflow.md`). No UI for managing admins.
- **No audit log.** We don't record who exported a CSV, who approved a beat, or when.
- **`beats.status` vocabulary is informal.** UI assumes `pending`/`approved`/`rejected` and treats `approved`/`published`/`live` as "approved". A producer portal that writes other statuses will not show up as approved.
- **Desktop-first.** The admin tables overflow horizontally on mobile.

## Mobile / product (not built yet — waitlist only)

This web app is the marketing + signup + admin layer. The actual product (swipe feed, recorder, licensing, payments) lives in the iOS app and producer portal, which are **not in this repo**.

- The iOS app consumes approved beats as a **manual JSON seed copied from this dashboard** — there is no API yet.
- The producer portal that writes most `beats` rows does not exist. Today's beats are seeded directly in Supabase.
- Database tables for the product (`beat_saves`, `performances`, `events`, `profiles`) exist with RLS but have not been exercised end-to-end.

## Auth

- Sign-in is email/password only. No magic link, no OAuth.
- Sign-out clears the Supabase session but does not invalidate other browser tabs immediately.

## Infra

- **Single environment.** No staging vs production split for the waitlist DB. Submissions during testing land in the same table as real ones.
- **No backups beyond Supabase defaults.** Supabase's nightly PITR is the only safety net.
- **Storage buckets exist** (`beat-previews`, `beat-covers`, `beat-originals`) but are unused by this web app.
- **No CI/CD for migrations.** Migrations are applied via the Lovable migration tool against the live DB.

## Accessibility & i18n

- English only.
- Forms use native labels and keyboard-friendly inputs, but we haven't done a full a11y pass (focus states, screen-reader copy, contrast on all gradients).

## Assumptions baked in

- Volume stays in the hundreds–low-thousands during closed beta. Many limitations above are intentional tradeoffs at that volume.
- Operators are a small, trusted group of founders/admins. We don't need fine-grained permissions yet.

## Open TODOs (priority order)

1. Transactional email on waitlist submit + on invite send.
2. Pagination + server-side filter for admin once we cross ~2k rows in any table.
3. Audit log for admin status changes and exports.
4. CAPTCHA on public forms if/when spam appears.
5. A11y pass before any wider public launch.

## Mocked / not production-ready

- **Invite emails** — manual from a personal inbox.
- **Mobile seed JSON** — copy-paste, not a versioned API.
- **Beat submissions** — populated by hand in SQL until the producer portal ships.
- **Approved beats licensing flow** — there is no payment/licensing path yet.

## Changelog

- **2026-06-28** — Updated: admin is no longer "read-only + CSV export"; it now has filters, row actions, invites, beats, and JSON seed. Added mobile/product status section and assumptions block.
- **2026-06-28** — Noted `beats.status` informality and admin desktop-first layout.
- **2026-06-28** — Initial limitations doc.
