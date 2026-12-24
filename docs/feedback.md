# Feedback

**Profile > Settings > Give feedback** in the app sends one message to the BeatHUB team. The owner reads them at `/admin`, tab **Feedback**, and marks them as handled. Reading needs the `admin` role and a sign-in with an email code.

- The migration is `20261224200000_feedback_v1.sql`. The table `private.feedback` has no access for any client role.
- A member sends with `submit_feedback_v1(feedback_id, message, platform, app_version)`: 1 to 2,000 characters, at most 20 an hour. The app picks the id and keeps it for a retry, so a lost answer never stores a message twice.
- An admin reads with `list_feedback_v1(open_only, cursor, page_limit)` and changes `handled` with `set_feedback_handled_v1(feedback_id, handled)`.
- The words are stored with the sender's profile, the platform and the app version. They are part of the copy of a person's data and go away with the account.
- Nobody is notified when feedback arrives. There is no reply from the dashboard: write to the person in BeatHUB.
- The offline demo keeps the message on the device, and says so.

`scripts/verify-feedback.mjs` checks this against a local database. `playground verify` includes it.
