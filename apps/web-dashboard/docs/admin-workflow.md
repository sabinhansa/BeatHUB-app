# Admin Workflow

_Last updated: 2026-06-28_

The `/admin` route is the **internal beta dashboard** for BeatHub. It is gated by:

1. A signed-in Supabase Auth user, and
2. That user having the `admin` role in `public.user_roles`.

Anyone else sees a sign-in form or a "no access" message.

## 1. Create your admin account

Supabase dashboard → **Authentication → Users → Add user → Create new user**. Tick **Auto Confirm User** so you can sign in immediately.

## 2. Grant yourself the `admin` role

In the Supabase **SQL editor**:

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM auth.users WHERE email = 'you@example.com';
```

Repeat with another email for additional admins. To revoke:

```sql
DELETE FROM public.user_roles
WHERE role = 'admin'
  AND user_id = (SELECT id FROM auth.users WHERE email = 'you@example.com');
```

## 3. Dashboard tabs

Sign in at `/admin`. Six tabs across the top:

| Tab                  | What it shows                                                                       |
| -------------------- | ----------------------------------------------------------------------------------- |
| **Dashboard**        | Waitlist summary metrics, top genres, pipeline counts, and copyable JSON seed data. |
| **Artists**          | Every `artist_waitlist` row, with filters and row actions.                          |
| **Producers**        | Every `producer_waitlist` row, with filters and row actions.                        |
| **Beat submissions** | Every `beats` row regardless of status.                                             |
| **Approved beats**   | Only beats with `status` in (`approved`, `published`, `live`).                      |
| **Invites**          | Every `beta_invites` row.                                                           |

## 4. Dashboard tab

The Dashboard is your at-a-glance view. It surfaces:

- **Total artists** — count of `artist_waitlist`
- **Total producers** — count of `producer_waitlist`
- **Beat submissions** — count of `beats`
- **Approved beats** — count of `beats` with `status` in (`approved`, `published`, `live`)
- **Producers contacted** — producers with `status = 'contacted'` or `contacted_at` set
- **Artists accepted / Producers accepted** — `status = 'accepted'`
- **Want mobile beta** — artists who ticked `wants_beta`
- **Top genres** — bar chart of the most-mentioned genres across artists, producers, and beats
- **Pipeline** — invite funnel counts (`pending` / `sent` / `accepted`)
- **Mobile seed data (JSON)** — a curated subset of approved beats safe to ship into the mobile app's fixtures folder. Use **Copy JSON** or **Download .json**.

Clicking a metric card jumps you to the relevant tab.

## 5. Filters (Artists / Producers / Beats / Approved)

- **Genre** — free-text contains-match. The dropdown auto-suggests genres pulled from existing rows.
- **Status** (Artists & Producers only) — `all` / `new` / `contacted` / `accepted` / `rejected`.
- **Clear filters** — resets both.

## 6. Export

Every filtered table tab shows **Export CSV** and **Export JSON** buttons in the filter bar. Exports respect the current filters, so you can e.g. filter producers by genre = `drill` and download just that wave.

For mobile seed data specifically, use the JSON block on the **Dashboard** tab — it strips internal fields and only includes approved beats.

## 7. Row actions

### Waitlist rows (Artists / Producers)

- **✉ contacted** — sets `status = 'contacted'` and stamps `contacted_at = now()`.
- **✓ accept** — sets `status = 'accepted'`.
- **✕ reject** — sets `status = 'rejected'`.
- **↺ new** — reverts to `status = 'new'`.
- **+ invite** — creates a `beta_invites` row for this email + role (`pending`).

### Beat rows (Beat submissions / Approved beats)

- **✓ approve** — sets `beats.status = 'approved'` (moves the beat into the Approved tab and the mobile seed JSON).
- **✕ reject** — sets `beats.status = 'rejected'`.
- **↺ pending** — sets `beats.status = 'pending'`.

### Invite rows

Move between `pending → sent → accepted`, or **delete**. Mark `sent` once you've actually emailed the invite, and `accepted` once they've onboarded.

## Suggested weekly flow

1. Open **Dashboard**. Check the top-line metrics and top genres to decide which wave to seed next.
2. Jump to **Producers** (filter by the target genre). Spot-check links → click **+ invite** to queue an invite, then **✉ contacted**.
3. Jump to **Beat submissions**, filter by the same genre, and **✓ approve** anything that fits the bar.
4. Back on **Dashboard**, copy the **Mobile seed data (JSON)** block and ship it to the mobile fixtures.
5. Switch to **Invites**, send the actual emails outside the app (we don't auto-send yet — see `current-limitations.md`), and mark each invite **sent**.
6. When a producer or artist signs in to the beta, mark their invite **accepted**.

## Security notes

- RLS blocks any non-admin signed-in user from reading or modifying the waitlist, beats, and `beta_invites` tables. The `/admin` UI is the convenience layer; the database is the source of truth.
- The admin role check lives in `private.has_role()` (not exposed via the public API) and is only referenced by RLS policies. The UI checks admin status by reading `public.user_roles` directly (RLS restricts that read to the signed-in user's own rows).
- Anonymous form submissions are allowed (`INSERT` only on the two waitlist tables) with light validation on `email` and `name`, so visitors can sign up without an account.

## Assumptions

- Operators run the dashboard on a desktop browser. Mobile layout overflows horizontally on table tabs.
- The full waitlist / beats tables fit comfortably in memory; the dashboard fetches everything on load.
- Invite emails are still sent manually — the dashboard only tracks status.
- `beats.status` is freeform text written by the (eventual) producer portal. The dashboard treats `approved`/`published`/`live` as "approved" for seed purposes.

## Open TODOs

- Send invite emails from the dashboard itself (see `next-steps.md`).
- Add pagination / server-side filtering once any table goes above ~2k rows.
- Add an audit log of admin actions (status changes, beat approvals, exports).
- Provide a UI for granting/revoking the `admin` role so we stop hand-running SQL.

## Mocked / not production-ready

- **Invite delivery** — still a manual email step.
- **Mobile seed JSON** — copy-paste; the mobile app does not pull from an API.
- **Beat submissions** — most rows are hand-seeded in SQL until the producer portal exists.

## Changelog

- **2026-06-28** — Dashboard rewritten: added Dashboard / Beat submissions / Approved beats tabs, metrics, top-genres chart, mobile seed JSON, CSV/JSON export. Documented row actions for beats. Added assumptions, open TODOs, and "mocked / not production-ready" sections.
- **2026-06-28** — Admin auth check switched from `supabase.rpc('has_role', …)` to a direct read against `user_roles` (the RPC was dropped when `has_role` moved to the `private` schema).
- **2026-06-28** — Added filters (genre / status), row action menus, **+ invite** button, Invites tab.
- **2026-06-28** — Initial admin workflow doc (sign-in, grant role, basic table view).
