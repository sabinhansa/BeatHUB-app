# M1 sandbox identity v1

> Sign-up is open by default since the accounts migration. This page describes the `invite` mode and the hosted Auth settings. See [Accounts](accounts.md) for the current rules, Sign in with Apple and account deletion.

Issue #16 extends the dashboard Supabase migrations. The existing `beta_invites` table is the email allowlist. `pending`, `sent`, and `accepted` grant access. `revoked` and `suspended` deny it. Email lookup trims and ignores case, and the database permits one invite per normalized address. In `/admin`, the owner adds a tester with **+ invite** on a waitlist entry, and uses **Revoke access**, **Suspend access**, or **Restore access** in the Invites tab. Restoration requires a fresh sign-in.

The designated dashboard owner holds the existing `user_roles.admin` grant, assigned out of band by the sandbox operator. The owner signs into the dashboard using the existing password login. Owner sessions can manage invites under RLS. Product access requires an invite and a session issued through email OTP, including for the owner. A product profile role is editable by its holder and carries no administrative privileges.

## App-facing contract

1. Trim and lowercase the address and call `supabase.auth.signInWithOtp({ email })`. Use the code from the email with `supabase.auth.verifyOtp({ email, token, type: "email" })`.
2. Call `supabase.rpc("sandbox_access_v1")` with the session. A successful response returns `null` when admitted, otherwise a string code. Map hook messages `not_invited` and `revoked` verbatim. Map Auth's `otp_expired` to `code_expired` for stale, incorrect, or used codes. A session that cannot be used after restoration returns `forbidden`. Map transport failures to `network`. Only `network` is retryable. Supabase Auth can send an OTP to a known account after revocation. The token hook denies redemption and refresh, and RLS checks live membership on each request even with an already-issued token.
3. Read `public.profiles` by `id` matching the authenticated user for the signed-in profile. An admitted user with no row goes through profile creation before returning the shared signed-in `Session`. Map a missing visible profile to `not_found` where a profile is required. Create with `handle`, `display_name`, `role`, and optional `avatar`. The database defaults `id` to the authenticated user. Update the same four fields by `id`. Read rows as `Profile` by mapping `display_name` to `displayName`.
4. Set `avatar` to `null` or a `MediaRef` object with a path of `<profile-id>/<filename>`, a supported image MIME type (`image/jpeg`, `image/png`, `image/webp`), and a positive integer byte count. Use `url: null` and `durationSec: null` for the stored reference. Media upload and signed URL resolution are part of the storage work. Admitted testers can read shared profiles subject to the [mutual block rules](sandbox-moderation.md#visibility).

Use `(select private.sandbox_access_error_v1()) is null` in RLS for subsequent M1 product tables and Storage policies, with `TO authenticated`. The membership check verifies the signed invite claim against live membership and the current confirmed Auth address, and checks the session against the start of the current grant. Public clients have access to the parameterless `sandbox_access_v1` RPC for their own status. Auth hooks are private and callable only by the Auth role.

## Disposable local verification

Run [`playground verify`](playground.md#verify-reset-and-stop) from the pinned PowerShell toolchain with Docker's Linux engine active. The runner restarts Auth after the gateway serves the email templates. The verifier creates fictional accounts, retrieves OTPs through local Mailpit, exercises Auth and PostgREST, and ages the expiry fixture with local SQL. For a manual dashboard smoke test, load the [catalog fixture](../fixtures/dashboard-catalog/README.md) to supply the legacy Beats tab, and use the sandbox URL and public key as described in [Prototype environment](prototype-environment.md).

## Owner-provisioned sandbox configuration

Use a dedicated non-production Supabase project. Before applying the M1 migration to a sandbox with existing invites, review the existing `pending`, `sent`, and `accepted` rows for intended access. If `select lower(btrim(email)), count(*) from public.beta_invites group by 1 having count(*) > 1` returns rows, the operator must reconcile duplicates before migration. The clean migration replay does not require a bootstrap shim. The imported hardening migration revokes `rls_auto_enable()` privileges when that hosted helper is present.

- Apply the dashboard migration chain to the dedicated sandbox. Enable email signup with confirmation and secure email change, and keep phone, anonymous, and external Auth providers disabled. Set OTP expiry to 600 seconds, use a six-digit code and a 60-second resend interval. Set both Confirm signup and Magic Link email templates to display `{{ .Token }}` as in the [tracked template](../apps/web-dashboard/supabase/templates/sign_in_code.html). Configure sandbox SMTP with owner-provisioned settings. [Supabase email OTP setup](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- Enable the **Before User Created** PostgreSQL hook at `pg-functions://postgres/private/sandbox_before_user_created_v1` and the **Custom Access Token** PostgreSQL hook at `pg-functions://postgres/private/sandbox_access_token_v1` before making the sandbox available. Replay the Auth denial and owner authorization checks against the newly configured sandbox. [Supabase Auth hooks](https://supabase.com/docs/guides/auth/auth-hooks)
- Create and confirm the designated owner through the sandbox Auth administration UI. From the sandbox SQL editor, assign `public.user_roles(user_id, role)` using the confirmed owner's Auth UUID and the value `'admin'`. The normal dashboard invite flow uses the operator's authenticated token and RLS and requires only the public project URL and publishable key in browser configuration.

```dotenv
VITE_SUPABASE_URL=https://replace_with_sandbox_ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=replace_with_sandbox_publishable_key
```
