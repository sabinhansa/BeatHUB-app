# Accounts lane handoff

Paused on 2026-12-24 at the owner's request to run fewer threads at once. Branch `feature/accounts`, cut from `main`. PR target: `feature/next-level`. No PR is open.

## Done
- `20261224110000_accounts_v1.sql`: open sign-up with an invite-only switch, sessions from an email code or Apple, suspension, terms acceptance, reserved handles, handle availability, `delete_account_v1()`, and file cleanup for deleted accounts. It applied without errors on the local stack. **Its behaviour is untested**, and it has not been run on top of the Database lane's `20261224100000`.

## Decisions
- Everybody keeps the same kind of profile (existing owner direction). `role` grants no permissions and sign-up does not ask for it.
- Sign-in methods: email code and Sign in with Apple. Google can come later. App Review guideline 4.8 needs a private login option next to Google, and Apple covers that.
- Deletion is immediate and permanent, and needs a sign-in from the last 10 minutes. Demos other people made on a deleted person's beats are deleted too.

## Next
1. Safety lane contract: add `private.set_account_suspended_v1(profile_id uuid, suspended boolean, reason text)`, a definer with no caller check and no grants, for their moderator action. Make `set_user_suspended_v1` call it, or drop that function. Safety confirmed that its action checks the caller and writes the audit entry, so this function does neither.
2. Set `signup_mode = 'invite'` at the start of `verify-sandbox-identity.mjs`, which asserts the invite rules. Write `verify-accounts.mjs`: open sign-up, both modes, suspension, revoked and old sessions, password sessions refused, handles, terms, deletion (stale session refused, other people's data intact, sweep returns the files).
3. Repository and `DataContext`: Apple sign-in through `signInWithIdToken`, `handleAvailable`, `acceptTerms`, delete account (fresh code to the session's own email, or Apple), sign out everywhere. Map `reauth_required` separately, because `forbidden` ends the session.
4. Screens: Apple button on iOS (`expo-apple-authentication`, `expo-crypto`, `usesAppleSignIn`), live handle check, terms line with a 16+ confirmation, Delete account in Settings. Use `LEGAL_VERSION`, `CONTACT_EMAIL` and the `/legal/*` routes from `feature/safety`. Suspended people see the contact address.
5. A server function that exchanges Apple's authorization code and calls Apple's revoke endpoint on deletion. If it fails, deletion still goes ahead and the app points to Apple's manual steps.
6. `docs/accounts.md` with the contract and permissions, then update `sandbox-identity.md`, `PROJECT_STATE.md`, `TASKS.md` and `DECISIONS.md`.
7. Payments replaces `private.account_media_retained_v1(bucket, path)` so bought files survive the seller's deletion.

## Local stack
Supabase images only download from Docker Hub here: `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`, Supabase CLI 3.4.0, started from `apps/web-dashboard`.

## Needs from the owner
- Apple Developer Program membership, for Sign in with Apple and its revocation key.
- A mail sending service and domain for sign-in codes.
- App Review needs a way in without an inbox: a reviewer account or an Apple-approved demo mode.
