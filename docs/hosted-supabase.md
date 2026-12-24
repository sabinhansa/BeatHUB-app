# Hosted Supabase project

Testers' phones use the hosted project `BEATHUB` (ref `ffbjxynsnmditjnhnzrt`, eu-west-1, Postgres 17). Its URL is `https://ffbjxynsnmditjnhnzrt.supabase.co`. The publishable key is in the dashboard under Project Settings, API Keys. The [local playground](playground.md) stays the place to develop and test.

## State on 2026-12-24

- The ten migrations up to `20261224110000_accounts_v1.sql` are applied. The stored text of each matches its file, and tables, functions, policies, indexes, triggers and buckets match the local playground.
- It holds no people, posts or listings. The demo catalog is only loaded locally.
- An access test ran in the database and was rolled back. A member could create a profile and publish a listing. Another member could see the listing but not change it, and could not become an admin. Signed-out reads were refused in the database and over HTTP.
- The security advisor reports no warnings. Its notes about private tables without policies are intended: only database functions read those tables.
- **Nobody can sign in yet.** The Auth hooks are not confirmed as switched on, and there is no mail service.
- Not running yet: the upload worker (`apps/web-dashboard/ingest`) and the `apple-revoke` function.

## Settings to finish in the dashboard

1. [Auth hooks](https://supabase.com/dashboard/project/ffbjxynsnmditjnhnzrt/auth/hooks): **Before User Created** is the Postgres function `private.sandbox_before_user_created_v1`, **Custom Access Token** is `private.sandbox_access_token_v1`. Without the second one every signed-in request is refused with `forbidden`.
2. A mail service under custom SMTP. Supabase's own sender only delivers to members of the Supabase organization, and [new free projects can't edit the email templates](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier) until SMTP is connected.
3. The "Confirm signup" and "Magic Link" templates show the code as in [`sign_in_code.html`](../apps/web-dashboard/supabase/templates/sign_in_code.html), with the subject "BeatHUB sign-in code". Codes have six digits and expire after 600 seconds.
4. The Apple steps in [Accounts](accounts.md#setting-up-a-hosted-project).

## Applying a later migration

Only migrations that are merged into `feature/next-level` go online, in file order, one at a time.

1. Run `playground verify` before merging.
2. Apply the file's exact text, with `supabase db push` or the Supabase connector's `apply_migration`.
3. The connector records its own timestamp. Set `version` in `supabase_migrations.schema_migrations` to the timestamp in the file name, or a later `db push` tries to run the file again.
4. Compare the md5 of the stored `statements` with the file, then run the security advisor.

**Grant access explicitly.** The hosted project does not give `anon`, `authenticated` or `service_role` read and write access to new tables. The local playground does, so a missing `grant` works locally and fails online. Write `revoke all` followed by the exact grants for every new table, as `core_catalog_v1` does.
