# BeatHub — Project Overview

_Last updated: 2026-06-28_

**Tagline:** Swipe beats. Record demos. License instantly.

BeatHub is a mobile-first beat discovery platform that connects independent artists with producers. Tinder-style discovery for beats, with an in-app recorder so artists can lay down a hook against the beat before they commit to licensing it.

## Why

- **Artists** waste hours digging through YouTube tags, BeatStars listings, and producer DMs to find one beat they actually want to write to. There's no way to "try" a beat with their own voice before paying.
- **Producers** make great beats that never reach the right artists. Marketplaces are saturated and Instagram is a slot machine. They have no signal about which leasers are serious until weeks after a sale.

BeatHub closes the loop: discovery → demo → license, all on mobile, all in minutes.

## Audience

- **Artists** — Topline writers, recording rappers/singers, indie creators (hip-hop, R&B, Afrobeats, pop).
- **Producers** — Independent beatmakers who currently sell via BeatStars, Airbit, Traktrain, YouTube, or direct.

## MVP scope

See [`beta`](../src/routes/beta.tsx) page for the user-facing version, and `current-limitations.md` for what's intentionally out of scope.

1. **Landing & waitlists** (this web app).
2. **iOS beta**: swipe feed, beat previews, in-app recorder, save/share demos.
3. **Producer web portal**: upload beat, cover, tags, BPM, key; basic analytics.

## Tech stack

- **Web app**: TanStack Start (React 19), Tailwind v4.
- **Database & auth**: Supabase (Postgres + Auth + Storage).
- **Hosting**: Cloudflare Workers (via Lovable Cloud).

## Routes in this web app

| Route        | Purpose                                          |
| ------------ | ------------------------------------------------ |
| `/`          | Landing page                                     |
| `/beta`      | Beta explainer                                   |
| `/artists`   | Artist waitlist form                             |
| `/producers` | Producer waitlist form                           |
| `/admin`     | Internal beta dashboard (auth + admin role gate) |

## Assumptions

- The web app is the marketing + signup + admin surface only. The actual mobile/producer apps live outside this repo.
- A small group of operators (the founders) will manually triage the waitlist and send invites by hand for the closed beta.
- Approved beats from the `beats` table will be exported as JSON and shipped into the iOS app as seed fixtures.
- One Supabase project for everything; no staging/production split yet.

## Open TODOs

- Decide on the public-launch surface (currently `/` is closed-beta framed).
- Pricing / licensing copy is not on the site yet — waiting on legal.
- No SEO pass beyond per-route `head()` titles/descriptions.

## Mocked / not production-ready

- The "Approved beats" JSON seed block is a manual copy-paste flow into mobile fixtures, not an API.
- No transactional email (invites/welcomes are sent manually from a personal inbox).

## Changelog

- **2026-06-28** — Added internal beta dashboard at `/admin` with metrics, top genres, pipeline, CSV/JSON export, beat submissions + approved beats tabs. Added six documentation files.
- **2026-06-28** — Security hardening: moved `has_role` into a `private` schema (no longer exposed via PostgREST), revoked execute on internal DB helpers from `anon`/`authenticated`, replaced waitlist `WITH CHECK (true)` policies with email/name validation.
- **2026-06-28** — Connected to Supabase; added `artist_waitlist`, `producer_waitlist`, `beta_invites` tables with RLS.
- **2026-06-28** — Initial scaffold: landing, beta explainer, artist + producer waitlist forms, basic admin view.
