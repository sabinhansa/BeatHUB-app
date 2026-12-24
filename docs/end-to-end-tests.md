# End-to-end tests

Two brand-new people use the real app side by side in a browser: sign up, post, sell, follow, message, like, comment, buy and receive the files. A third account and a signed-out visitor then try the same records with the right ids and must be refused. The test is `e2e/flows.test.mjs`.

## Run them

Docker must be running, with the [pinned toolchain](engineering-workflow.md#pinned-client-toolchain) and dependencies installed in `apps/web-dashboard`, `frontend` and `e2e` (`npm ci && npx playwright install chromium`).

```sh
(cd apps/web-dashboard && node scripts/playground.mjs up)
(cd e2e && node run.mjs)
```

`run.mjs` runs the app's own live adapter tests, exports the web app and then runs the flow. Set `E2E_SCREENSHOTS=<folder>` to keep a picture of each step. To run the flow again without exporting, set `E2E_WEB_DIR` and the two keys named in `e2e/server.mjs`, and use `npm test`.

`e2e/server.mjs` puts Supabase, the payments function and the app behind local addresses. Stripe is the stand-in from `scripts/payments-local.mjs`, and its pages are replaced by the test. It listens on ports 54800 and 54801, and stops at once with the port's number if one is taken. GitHub's checks reserve these ports and the stack's, because Linux may otherwise lend them to a download.

## Checks on pull requests

`.github/workflows/checks.yml` runs on every pull request:

| Check                    | Covers                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| Mobile app               | Lint, types, unit tests                                                                             |
| Web dashboard            | Lint, types, build, function tests                                                                  |
| Database and permissions | `playground verify`: every migration from an empty database, twice, and who can read or change what |
| Two people in the app    | The live adapter tests and the flow above. Screenshots are kept for a week.                         |

`scripts/verify-access.mjs` checks the whole database rather than one feature. It fails when a table has no row security, a signed-out visitor can run a function that is not on its list, or clients can write to a table that is not on its list. Add a table to that list only when the app must write to it directly.

## What is real and what is not (2026-12-24)

On a live session, against a local Supabase:

| Works between real accounts                    | Tested with a stand-in               | Only on the device             |
| ---------------------------------------------- | ------------------------------------ | ------------------------------ |
| Email code sign-up, sessions, account deletion | Stripe payments, refunds and payouts | Beat drafts and unposted takes |
| Profiles, photos, follows, search              | Push delivery                        | The cart                       |
| Posting beats, demos, videos and covers        | Sign-in email (a local mailbox)      | Usage analytics                |
| Drops, Following, likes, saves, comments       | Disconnecting Sign in with Apple     |                                |
| Shop listings, private files, licence PDF      |                                      |                                |
| Chats, offers, notifications                   |                                      |                                |
| Reporting, blocking, removing posts            |                                      |                                |
| Feedback from testers                          |                                      |                                |

The offline demo simulates all of it on the device.

Not tested by anything here: a real iPhone, recording with a microphone, sound that can be heard, the hosted project, real Stripe, and many people at once. The web version cannot play previews in the Shop, and reloading it signs the person out.
