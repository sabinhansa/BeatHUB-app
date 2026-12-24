# Accounts

Sign-up, sign-in, sessions, permissions and account deletion. The database part is `20261224110000_accounts_v1.sql`, on top of the [invite sandbox](sandbox-identity.md). The app part is `frontend/src/auth`, `src/components/auth` and `src/components/account`.

## Signing in

| Method | Where | How |
| --- | --- | --- |
| Email code | Everywhere | `signInWithOtp`, then `verifyOtp`. The same code creates the account for a new address. |
| Sign in with Apple | iOS | The system sheet, then `signInWithIdToken` with a hashed one-time nonce. |

There are no passwords in the app. Password sessions are refused, except for the dashboard owner's admin login. Google is not offered. Apple's guideline 4.8 asks for a private login option next to any third-party login, and Sign in with Apple covers that if Google is added later.

A new person picks a handle and a name. Sign-up asks for no artist or producer choice: everybody has the same kind of profile. `profiles.role` is a stored field with no permissions attached.

## Who gets in

`private.sandbox_access_error_v1()` is the one rule every policy and RPC calls. It returns null for access, or `not_invited`, `revoked` or `forbidden`. It checks the live account and session on every request, so a suspension or a sign-out on all devices works at once.

`private.account_settings.signup_mode` picks who may sign up:

- `open` (default): anyone with a confirmed email or Apple account. A revoked or suspended invite still blocks its address.
- `invite`: only addresses in `beta_invites`. Use it for a closed test. People who choose Apple's Hide My Email have a relay address, so invite that address or ask them to use the email code.

```sql
update private.account_settings set signup_mode = 'invite';
```

Switching to `invite` shuts out open accounts until the mode changes back. Nothing is deleted.

## Who may do what

| Person | May |
| --- | --- |
| Signed out | Nothing. Reads and writes are refused. |
| Member | Read what is public and not blocked. Create, change and delete only their own rows. |
| Admin (`user_roles`) | Use the moderation and invite functions. Only an operator can grant this, with SQL. |
| Suspended | Nothing. They can't sign in, and open sessions stop working. |

`private.set_account_suspended_v1(profile_id, suspended, reason)` changes a suspension. It checks nobody and writes no audit entry, and no client can call it. The moderation action that calls it does both. After a suspension is lifted, the person signs in again.

## Functions for the app

| RPC | Result |
| --- | --- |
| `handle_available_v1(candidate)` | Whether a handle is well formed, not reserved and free. Your own handle counts as free. |
| `accept_terms_v1(version)` | Stores the accepted terms version and time. The app calls it before it creates the profile. The database does not require it. |
| `delete_account_v1()` | Deletes the caller's account. |

Reserved handles are in `private.reserved_handles`, plus anything that starts with `beathub`. Saving one fails like a duplicate (`23505`).

## Deleting an account

Settings, Account, Delete account. The person confirms with a fresh email code or the Apple sheet. `delete_account_v1()` refuses a session older than ten minutes with `reauth_required`. Deletion is immediate and has no undo.

- The profile and everything that references it, sessions, invites and waitlist entries for the address are deleted.
- Demos other people recorded on the person's beats are deleted too. A demo contains the beat and cannot exist without it.
- Stored files are removed by the ingest worker's sweep within minutes. `private.account_deletions` keeps the random account id for this and nothing else.
- Reports lose the account id, note and words of the deleted person. The moderation audit keeps account ids without a name or an address.
- `private.account_media_retained_v1(bucket, path)` decides which files survive, such as a beat somebody bought. The payments migration defines it.
- Sales stay on record without the account. An order keeps the names, prices, terms and the name the buyer put on the licence. A seller's bought files stay while a buyer holds them. A deleted buyer loses access to their purchases.

**For new tables:** reference `public.profiles(id)` with `on delete cascade`. `verify-accounts.mjs` fails if a deleted person's id or address is left in any `public` or `private` table it knows about. Records that must survive need their own rule, and the delete screen has to say what is kept.

Apple accounts also have to be disconnected from Apple. The Edge Function `apple-revoke` exchanges the authorization code from the confirmation and calls Apple's revoke endpoint. No Apple token is stored. If it fails, the account is still deleted and the app tells the person how to finish in their iPhone settings, as [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) describes.

## Setting up a hosted project

The current state is in [Hosted Supabase project](hosted-supabase.md).

1. Follow [sandbox identity](sandbox-identity.md#owner-provisioned-sandbox-configuration) for the email settings and both Auth hooks.
2. Enable the Apple provider and add the app's bundle identifier under Client IDs. Native sign-in needs no Apple secret.
3. Turn on the Sign in with Apple capability for the bundle identifier. `app.json` already requests it.
4. Deploy `apple-revoke` and set `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` and `APPLE_CLIENT_ID` as function secrets.
5. Connect a mail service. Supabase's built-in sender is not meant for real users.
6. Give App Review a way in. Reviewers can't read an emailed code, so agree a demo account or demo mode with Apple before submitting.

## Checks

- `playground verify` runs `verify-accounts.mjs` with the other verifiers.
- `bun run playground:test` covers `apple-revoke` with Apple stubbed.
- `BEATHUB_LIVE_INTEGRATION=1 npx jest live-accounts` runs sign-up to deletion through the app's adapter against the local stack.

Not verified: Sign in with Apple on a real iPhone, and Apple's side of the disconnect. Both need the Apple Developer account.
