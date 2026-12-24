# Demo signups

The landing page at `/` has one form for everybody: a name, an email address and an optional link. The owner reads the answers at `/admin`, tab **Signups**, and accepts or denies each person. Reading needs the `admin` role and a sign-in with an email code.

- The migration is `20261224210000_demo_signups_v1.sql`. The table `private.demo_signups` has no access for any client role.
- Anyone sends with `submit_demo_signup_v1(name, email, link)`, without an account. One address signs up once. A second try gets the same answer and changes nothing, so nobody can find out who signed up. At most 500 people an hour are stored, all visitors together.
- An admin reads with `list_demo_signups_v1(status, cursor, page_limit)`, decides with `decide_demo_signup_v1(signup_id, status)` and forgets somebody with `delete_demo_signup_v1(signup_id)`.
- **Accept** adds the address to `beta_invites`. Taking it back, denying or deleting removes that invite again. An invite that was there before stays as it was.
- Invites decide who gets in only while `signup_mode` is `invite` ([accounts](accounts.md)). While it is `open`, anyone with the app can create an account, denied or not.
- Nobody is emailed, neither the visitor nor the owner. Write to the person from the address in the list.
- A signup is part of the copy of a person's data and goes away with the account that has the same address.
- The older `artist_waitlist` and `producer_waitlist` tables stay, but no client can add rows to them.

`scripts/verify-demo-signups.mjs` checks this against a local database. `playground verify` includes it.
