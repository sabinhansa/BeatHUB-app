# Safety lane handoff

Status on 2026-12-24: queued. Research and design are done. No code, migration or legal text is written yet.
Branch `feature/safety`, cut from `main`. Pull requests go into `feature/next-level`.

## Rules checked

- Apple guideline 1.2 (guidelines last updated 2026-10-16) needs a filter on objectionable material before posting, reporting with timely responses, blocking abusive users, and published contact details. 5.1.1 needs a privacy policy link inside the app and in-app account deletion.
- Since September 2026 App Store Connect requires the social media answers in the age rating questionnaire. A social feed sets the rating to at least 13+, according to press coverage. <https://developer.apple.com/news?id=tlur8uvi>
- DSA: articles 11 to 18 are the hosting duties to plan for: contact points, clear terms, notice and action, a statement of reasons, and reporting threats to life. Article 19 exempts micro and small enterprises from the extra platform duties, except 24(3). Article 29 does the same for marketplaces.
- Copyright Directive article 17(6): a service under three years old, under EUR 10 million turnover and up to 5 million monthly visitors needs best efforts at licences and fast removal after a substantiated notice. 17(9) needs a complaint route with human review.
- US DMCA protection needs a registered agent: USD 6, renewed every three years.
- Romanian age of digital consent: unverified. The draft minimum age is 16. EU and Romanian social media age laws are still proposals, so a lawyer should check this.

## Design

Migration `20261224190000_safety_v1.sql`, all tables private with RLS and no client grants:

1. Reports on any content: extend `private.sandbox_reports` with target type, author and a copy of the reported text. Keep `report_post_v1` working and add `report_content_v1`.
2. Public takedown notices (copyright or other illegal content), open to people without an account, rate limited, with a reference to check status.
3. Moderation decisions with reasons shown to the affected user, one appeal, and reversal. A copyright decision adds a strike. At three strikes the queue recommends suspension and a person decides.
4. Rights declaration per upload: the uploader confirms ownership and declares samples.
5. `private.safety_check_text_v1(text)`, raising `objectionable_content` (SQLSTATE 22023), on profile and post text.
6. `list_blocked_profiles_v1` so people can unblock, and `export_my_data_v1` for GDPR copies.

Clients: moderation tab in the dashboard admin, public takedown form and legal pages, a reusable `ReportSheet`, blocked accounts, decisions and appeals, and data download in Settings. Legal text lives in `docs/legal/*.md` and is generated into both clients. Every legal page is marked as a draft for a lawyer.

## Agreements with other lanes

Content types are found by name at run time: `private.safety_target_<type>_v1(target uuid, as_viewer boolean)` returns `{authorId, text}` or null, and `private.safety_remove_<type>_v1(target uuid, removed boolean)` returns boolean.

| Lane | State |
| --- | --- |
| Messages | Agreed. Provides both `message` functions and blocks messaging between blocked people. Decisions call `private.notify_v1(recipient, kind, actor, target_type, target_id, preview)` with kind `moderation` and a null actor. Safety adds the Report or block menu to `ConversationScreen` after the Messages PR lands. |
| Accounts | Merged into `feature/next-level` (PR 28), see `docs/accounts.md` there. `private.set_account_suspended_v1(profile_id, suspended, reason)` exists, so the invite fallback is not needed. It does not check the caller or write an audit entry, so the moderator action does both. Left for Safety: link the terms line in `frontend/src/auth/terms.ts` to the `/legal` pages, use `LEGAL_VERSION` there, and show `CONTACT_EMAIL` to suspended people. |
| Feed | Agreed. Provides both `comment` functions in `20261224150000_feed_social_v1.sql` and handles blocks. Safety adds the text check trigger on `private.post_comments.body` (inserts only). |
| Database | Ready. `public.listings` has `removed_at` and `media_revision`. Set both together to take a listing down and void its media tickets. Only an admin can read a removed listing, so sellers see it through our decisions table. |

## Local setup in the cloud container

- `bun.lock` points at a package cache the network blocks. Install from a temporary copy with those URLs changed to `registry.npmjs.org`, and do not commit it.
- Supabase CLI 3.4.0 installs from npm. The database, Auth and Storage images download. The full playground did not finish starting before the pause, so nothing is tested.
