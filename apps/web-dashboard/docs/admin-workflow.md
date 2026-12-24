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

Sign in at `/admin` with **Email me a code instead**. Signups, Feedback and Moderation do not open with a password. The tabs:

| Tab                  | What it shows                                                            |
| -------------------- | ------------------------------------------------------------------------ |
| **Signups**          | People who asked to join the demo on the landing page.                   |
| **Dashboard**        | Beat counts, top genres, invites by status, and copyable JSON seed data. |
| **Beat submissions** | Every `beats` row regardless of status.                                  |
| **Approved beats**   | Only beats with `status` in (`approved`, `published`, `live`).           |
| **Invites**          | Every `beta_invites` row.                                                |
| **Feedback**         | What people sent from the app ([feedback](../../../docs/feedback.md)).   |
| **Moderation**       | Reports and takedown notices ([safety](../../../docs/safety.md)).        |

## 4. Signups

- **Accept** adds the address to the invites. **Deny** adds nothing. Both can be undone.
- **Delete** forgets the person, for when somebody asks.
- No email goes out. Tap the address to write to the person.

What a decision changes in the app depends on the sign-up mode: see [demo signups](../../../docs/demo-signups.md).

## 5. Filters (Beats / Approved)

- **Genre**: free-text contains-match. The dropdown suggests genres from existing rows.

## 6. Export

Every filtered table tab shows **Export CSV** and **Export JSON** buttons in the filter bar. Exports respect the current filters, so you can filter by genre = `drill` and download just those.

For mobile seed data specifically, use the JSON block on the **Dashboard** tab — it strips internal fields and only includes approved beats.

## 7. Row actions

### Beat rows (Beat submissions / Approved beats)

- **✓ approve** — sets `beats.status = 'approved'` (moves the beat into the Approved tab and the mobile seed JSON).
- **✕ reject** — sets `beats.status = 'rejected'`.
- **↺ pending** — sets `beats.status = 'pending'`.

### Invite rows

Move between `pending → sent → accepted`, or suspend, revoke and restore access. Mark `sent` once you've actually emailed the invite, and `accepted` once they've onboarded.

## Suggested weekly flow

1. Open **Signups**, listen to the links and accept or deny the new people.
2. Write to the people you accepted, then mark their invite **sent** in **Invites**.
3. Open **Beat submissions** and approve anything that fits the bar.

## Security notes

- RLS blocks any non-admin signed-in user from reading or modifying the signups, beats, and `beta_invites` tables. The `/admin` UI is the convenience layer; the database is the source of truth.
- The admin role check lives in `private.has_role()` (not exposed via the public API) and is only referenced by RLS policies. The UI checks admin status by reading `public.user_roles` directly (RLS restricts that read to the signed-in user's own rows).
- Visitors sign up without an account through `submit_demo_signup_v1`. They cannot write to any table.

## Assumptions

- Operators run the dashboard on a desktop browser. Mobile layout overflows horizontally on table tabs.
- The full beats table fits comfortably in memory; the dashboard fetches everything on load.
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

- **2026-12-24**: The Signups tab replaces the Artists and Producers tabs.
- **2026-06-28** — Dashboard rewritten: added Dashboard / Beat submissions / Approved beats tabs, metrics, top-genres chart, mobile seed JSON, CSV/JSON export. Documented row actions for beats. Added assumptions, open TODOs, and "mocked / not production-ready" sections.
- **2026-06-28** — Admin auth check switched from `supabase.rpc('has_role', …)` to a direct read against `user_roles` (the RPC was dropped when `has_role` moved to the `private` schema).
- **2026-06-28** — Added filters (genre / status), row action menus, **+ invite** button, Invites tab.
- **2026-06-28** — Initial admin workflow doc (sign-in, grant role, basic table view).
