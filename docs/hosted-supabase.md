# Hosted Supabase project

Testers' phones use the hosted project `BEATHUB` (ref `ffbjxynsnmditjnhnzrt`, eu-west-1, Postgres 17). Its URL is `https://ffbjxynsnmditjnhnzrt.supabase.co`. The publishable key is in the dashboard under Project Settings, API Keys. The [local playground](playground.md) stays the place to develop and test.

## State on 2026-12-24

- All nineteen migrations up to `20261224210000_demo_signups_v1.sql` are applied, and the stored text of each matches its file. For the first ten, tables, functions, policies, indexes, triggers and buckets were also compared with the local playground.
- It holds no posts or listings, and its first person signed up on 2026-12-24. The demo catalog is only loaded locally.
- An access test ran in the database and was rolled back. A member could create a profile and publish a listing. Another member could see the listing but not change it, and could not become an admin. Signed-out reads were refused in the database and over HTTP.
- Later tests, also rolled back: one member messaged another and the other read and reported it, while a third could not open the chat. A cart was priced, the text filter refused a blocked term, and a signed-out visitor sent a takedown notice and read its status. Tables, moderation and worker functions refused members. No order, upload or push was tested online. A published listing linked itself to its post, and feedback from a member was readable only by an admin. A visitor sent a demo signup that only an admin could list and accept, and deleting the account removed it.
- The security advisor warns about `submit_takedown_notice_v1`, `takedown_notice_status_v1` and `submit_demo_signup_v1`, which are open to people without an account on purpose, and about leaked password protection, which matters little because the app signs in with emailed codes. Its notes about private tables without policies are intended: only database functions read those tables.
- Live chat events reach only their own inbox topic. Realtime creates its daily partitions when a client connects, so after a long quiet period the first private join can fail with `MissingPartition` and works on the next try.
- **Sign-in works.** On 2026-12-24 a person signed up from the iPhone app with an emailed code. Both Auth hooks ran, and the profile, feed, Shop and inbox requests that followed succeeded. Supabase sends at most 30 sign-in emails an hour with the current setting.
- Not running yet: the upload worker (`apps/web-dashboard/ingest`) and the `apple-revoke`, payments and `push-dispatch` functions. The every-minute `beathub-push` job runs, but sends nothing without its Vault secrets.

## Settings to finish in the dashboard

1. Done: [Auth hooks](https://supabase.com/dashboard/project/ffbjxynsnmditjnhnzrt/auth/hooks): **Before User Created** is the Postgres function `private.sandbox_before_user_created_v1`, **Custom Access Token** is `private.sandbox_access_token_v1`. Without the second one every signed-in request is refused with `forbidden`.
2. Done: a mail service under custom SMTP, a Gmail account for now. Supabase's own sender only delivers to members of the Supabase organization, and [new free projects can't edit the email templates](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier) until SMTP is connected.
3. Done: the "Confirm signup" and "Magic Link" templates show the code as in [`sign_in_code.html`](../apps/web-dashboard/supabase/templates/sign_in_code.html), with the subject "BeatHUB sign-in code". Codes have six digits and expire after 600 seconds.
4. The Apple steps in [Accounts](accounts.md#setting-up-a-hosted-project).

## Applying a later migration

Only migrations that are merged into `feature/next-level` go online, in file order, one at a time.

1. Run `playground verify` before merging.
2. Apply the file's exact text, with `supabase db push` or the Supabase connector's `apply_migration`.
3. The connector asks the owner to confirm some changes and gives up after 60 seconds, so agree a time first. It records its own timestamp. Set `version` in `supabase_migrations.schema_migrations` to the timestamp in the file name, or a later `db push` tries to run the file again.
4. Compare the md5 of the stored `statements` with the file, then run the security advisor.

**Grant access explicitly.** The hosted project does not give `anon`, `authenticated` or `service_role` read and write access to new tables. The local playground does, so a missing `grant` works locally and fails online. Write `revoke all` followed by the exact grants for every new table, as `core_catalog_v1` does.
