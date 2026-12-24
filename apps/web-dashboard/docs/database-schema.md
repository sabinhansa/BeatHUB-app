# BeatHub — Database Schema

_Last updated: 2026-06-28_

Postgres on Supabase. Row-level security is enabled on every public table (an event trigger `rls_auto_enable` enforces this on `CREATE TABLE`).

## `artist_waitlist`

| Column              | Type          | Notes                                                         |
| ------------------- | ------------- | ------------------------------------------------------------- |
| `id`                | uuid PK       | `gen_random_uuid()`                                           |
| `created_at`        | timestamptz   | default `now()`                                               |
| `name`              | text NOT NULL |                                                               |
| `email`             | text NOT NULL |                                                               |
| `artist_name`       | text NOT NULL |                                                               |
| `genre`             | text          |                                                               |
| `location`          | text          | city / country                                                |
| `music_links`       | text          | newline-separated URLs                                        |
| `current_platforms` | text          | BeatStars, Airbit, YouTube tags, etc.                         |
| `buys_beats`        | boolean       |                                                               |
| `wants_beta`        | boolean       | would test the mobile beta                                    |
| `notes`             | text          | internal admin notes                                          |
| `status`            | text NOT NULL | `new` / `contacted` / `accepted` / `rejected` (default `new`) |
| `contacted_at`      | timestamptz   | set when status moves to `contacted`                          |

**RLS**

- `INSERT`: nobody since `20261224210000`, when [demo signups](../../../docs/demo-signups.md) replaced both waitlists. The older policy stays, whose `WITH CHECK` requires non-empty `name` (1–200 chars) and a valid-looking `email` (5–320 chars, matches `^[^@\s]+@[^@\s]+\.[^@\s]+$`).
- `SELECT` / `UPDATE` / `DELETE` — admins only (`private.has_role(auth.uid(), 'admin')`).

## `producer_waitlist`

| Column              | Type          | Notes                                                         |
| ------------------- | ------------- | ------------------------------------------------------------- |
| `id`                | uuid PK       |                                                               |
| `created_at`        | timestamptz   |                                                               |
| `name`              | text NOT NULL |                                                               |
| `email`             | text NOT NULL |                                                               |
| `producer_name`     | text NOT NULL |                                                               |
| `genres`            | text          | comma-separated                                               |
| `links`             | text          | newline-separated URLs (store + socials)                      |
| `current_platforms` | text          | main platform used today                                      |
| `sells_beats`       | boolean       |                                                               |
| `beta_beat_count`   | integer       | beats they can commit to the beta                             |
| `biggest_problem`   | text          | free-form pain point                                          |
| `notes`             | text          | internal admin notes                                          |
| `status`            | text NOT NULL | `new` / `contacted` / `accepted` / `rejected` (default `new`) |
| `contacted_at`      | timestamptz   |                                                               |

**RLS** — same shape as `artist_waitlist` (no INSERT, admin-only reads/writes).

## `beta_invites`

| Column       | Type          | Notes                                               |
| ------------ | ------------- | --------------------------------------------------- |
| `id`         | uuid PK       |                                                     |
| `created_at` | timestamptz   |                                                     |
| `email`      | text NOT NULL |                                                     |
| `role`       | text NOT NULL | `artist` or `producer`                              |
| `status`     | text NOT NULL | `pending` / `sent` / `accepted` (default `pending`) |

**RLS** — admins only for all operations. The admin UI inserts an invite when you accept a demo signup.

## Product tables (used by mobile + producer portal, not by this web app)

These exist in Supabase. The admin dashboard reads `beats` for the "Beat submissions" and "Approved beats" tabs and the mobile seed JSON.

### `beats`

| Column         | Type        | Notes                                                                 |
| -------------- | ----------- | --------------------------------------------------------------------- |
| `id`           | uuid PK     |                                                                       |
| `producer_id`  | uuid        | → `auth.users(id)` (producer who uploaded)                            |
| `title`        | text        |                                                                       |
| `description`  | text        |                                                                       |
| `bpm`          | integer     |                                                                       |
| `musical_key`  | text        | e.g. `Am`, `F#m`                                                      |
| `genre`        | text        |                                                                       |
| `mood`         | text        |                                                                       |
| `tags`         | text[]      |                                                                       |
| `cover_url`    | text        | public URL in `beat-covers` bucket                                    |
| `preview_url`  | text        | public URL in `beat-previews` bucket                                  |
| `original_url` | text        | private URL in `beat-originals` bucket                                |
| `price_cents`  | integer     | license price in cents                                                |
| `license_type` | text        | e.g. `non-exclusive`, `exclusive`                                     |
| `status`       | text        | freeform; admin UI treats `approved`/`published`/`live` as "approved" |
| `created_at`   | timestamptz |                                                                       |

### Other product tables

`profiles`, `beat_saves`, `performances`, `events` — present for the iOS/producer apps; not surfaced in this web app.

## Storage buckets

- `beat-previews` (public) — 30–60s MP3 previews shown to artists.
- `beat-covers` (public) — square cover art.
- `beat-originals` (private) — full WAV/MP3 the licensee receives after purchase.

## Roles

### `app_role` enum

`admin | moderator | user`

### `user_roles`

| Column       | Type        | Notes                        |
| ------------ | ----------- | ---------------------------- |
| `id`         | uuid PK     |                              |
| `user_id`    | uuid FK     | → `auth.users(id)` (cascade) |
| `role`       | `app_role`  |                              |
| `created_at` | timestamptz |                              |

`SELECT` is allowed only for `auth.uid() = user_id`. Writes go through the service role (SQL editor).

### `private.has_role(_user_id, _role)`

`SECURITY DEFINER` function used by RLS policies to check the `admin` role without recursing on `user_roles`. Lives in the `private` schema so it is **not** exposed via the PostgREST/Data API. Execute is revoked from `anon` and `authenticated`; only RLS policy evaluation (which runs as the table owner) can call it.

> Historical note: `public.has_role` was dropped on 2026-06-28 in favour of `private.has_role`. The admin UI now reads `user_roles` directly (constrained by the per-user RLS policy).

## Assumptions

- A waitlist row's `email` is not unique on purpose — people resubmit with corrections. Dedupe at export/import time.
- `beats.status` is freeform text. The admin UI assumes `pending`/`approved`/`rejected` as the active vocabulary, and treats `approved`/`published`/`live` as "show in Approved tab and ship in mobile seed JSON".
- Producers upload beats through the (not-yet-built) producer portal, which writes to `beats` and the storage buckets.

## Open TODOs

- Add a `CHECK` constraint or domain on `beats.status` once the producer portal settles on a fixed vocabulary.
- Decide whether `beta_invites.email` should be unique per (`email`, `role`).
- Add `updated_at` triggers on `artist_waitlist` / `producer_waitlist` / `beats` for audit clarity.
- Add foreign key from `beats.producer_id` to `profiles.id` once the producer portal writes profiles consistently.

## Mocked / not production-ready

- The `beats`, `beat_saves`, `performances`, `events` tables have RLS but no real client traffic yet — policies are defensive but unverified end-to-end.
- No row-level audit log of admin actions on waitlist / invites / beats.

## Changelog

- **2026-06-28** — Moved `has_role` to `private` schema; dropped `public.has_role`; updated all admin policies to call `private.has_role`. Replaced `WITH CHECK (true)` on waitlist INSERT policies with email/name validation. Revoked execute on `rls_auto_enable` from `anon`/`authenticated`.
- **2026-06-28** — Documented `beats` and storage buckets in this schema doc (previously only mentioned in passing).
- **2026-06-28** — Added `beta_invites` table; added `status` + `contacted_at` to both waitlist tables; renamed legacy columns to the final names (`music_links`, `current_platforms`, `buys_beats`, `wants_beta`, `sells_beats`, `beta_beat_count`).
- **2026-06-28** — Initial waitlist tables and `user_roles` / `app_role` / `has_role` (then in `public`).
