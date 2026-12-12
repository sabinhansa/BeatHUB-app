# Next Steps

_Last updated: 2026-06-28_

Concrete, prioritised work for the next few iterations. Each item lists why it matters and the rough shape of the work — not a sprint plan.

## Now (this week)

1. **Transactional email on waitlist submit.**
   - Why: today, submitters get no acknowledgement. Hurts trust and gives no chance to capture follow-up signal.
   - Shape: TanStack server function on the artist/producer form submit, calls Resend (or Lovable AI Gateway → SMTP). Template per role.
2. **Send invite emails from the dashboard.**
   - Why: the **+ invite** button only creates a `beta_invites` row; we still email by hand.
   - Shape: server function that takes `invite.id`, sends via Resend, then sets `status = 'sent'` and stamps a `sent_at` column (add to schema).
3. **Producer onboarding flow (minimum).**
   - Why: `beats` rows are seeded by hand. We need producers to upload directly.
   - Shape: invite-gated `/producer` route → sign-in → upload form (cover, preview MP3, original WAV, BPM, key, genre, tags, price). Writes to `beats` + storage buckets.

## Next (this month)

4. **Mobile seed API instead of copy-paste JSON.**
   - Why: copying JSON into mobile fixtures doesn't scale past a couple of waves.
   - Shape: public read-only server route under `/api/public/beats/seed.json` that returns approved beats with safe fields only. Cache via Cloudflare.
5. **Audit log table.**
   - Why: no record of who approved a beat or changed a waitlist status.
   - Shape: `admin_actions(actor_id, action, target_table, target_id, before, after, created_at)`; insert from each admin mutation.
6. **Pagination + server-side filters in admin.**
   - Why: full-table reads will hurt past ~2k rows.
   - Shape: `loaderDeps` on search params, `limit`/`offset` server functions, keep current filter UI.
7. **CAPTCHA on public forms** (Turnstile) — flip on the moment we see real spam.

## Later (this quarter)

8. **Pricing + licensing terms on the marketing site.**
9. **Per-route OG images** for `/`, `/beta`, `/artists`, `/producers`.
10. **PostHog (or Plausible) analytics** on public routes only.
11. **Admin role management UI** so we stop hand-running SQL.
12. **Staging environment** — separate Supabase project, separate Lovable preview.
13. **A11y pass** before any wider launch.

## Out of scope (intentionally)

- Building the iOS app in this repo. Lives elsewhere.
- Payments / licensing checkout. Will be a separate spike; depends on legal.
- Multi-language i18n. Not until we have signal from a non-English market.
- A producer "store" or storefront subdomain. Beat discovery happens in the mobile app, not on the web.

## Assumptions

- Volume stays in the hundreds–low-thousands during closed beta. Anything labelled "Next" or "Later" assumes we cross those thresholds.
- Resend (or equivalent) will be the transactional email provider; no SES setup planned.
- The producer portal will be added to **this** TanStack Start app under `/producer`, not as a separate codebase.

## Open TODOs (cross-cutting)

- Pick an analytics tool and stick with it (PostHog vs Plausible).
- Decide on the canonical `beats.status` vocabulary, then add a CHECK constraint and tighten the dashboard.
- Document the invite email copy (artist vs producer) so it's consistent between manual sends and the eventual automated one.

## Mocked / not production-ready (recap)

These are the items listed elsewhere that this roadmap is explicitly designed to replace, in order:

1. Manual invite emails → item 2.
2. Hand-seeded beats → item 3.
3. Copy-paste mobile JSON → item 4.
4. No audit trail → item 5.
5. Full-table admin reads → item 6.

## Changelog

- **2026-06-28** — Initial next-steps doc. Anchored "Now" against the current limitations (invite emails, producer portal, mobile seed JSON).
