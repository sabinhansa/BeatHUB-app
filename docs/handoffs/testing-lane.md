# Testing lane checkpoint (2026-12-24)

Paused by request after the baseline. Shared branch `feature/next-level` was created from `main` at `8ad4367`.

## Baseline on `main`

| Check | Result |
| --- | --- |
| Mobile lint and type check | Passed |
| Mobile Jest | 743 passed, 12 skipped (two live integration suites need a local backend) |
| Expo web export | Passed |
| Dashboard type check, build, `playground:test` | Passed after the lockfile fix below |
| Dashboard lint | One formatting error on `main`, fixed on this branch. Two warnings remain |
| Controller tests | 69 ran, 1 module did not load because `rich` was not installed in this container |
| Local backend | Migrations replayed and Auth, Storage and Postgres became healthy. Seeding, live tests and `playground verify` have not run |

## Changes on this branch

- `apps/web-dashboard/bun.lock`: 12 packages pointed at a private registry mirror. They now use the default npm registry, with the same versions and integrity hashes.
- `apps/web-dashboard/src/routes/__root.tsx`: formatting only.

## Blockers and next steps

1. The ingest image runs `apk add ffmpeg`, and this container cannot reach `dl-cdn.alpinelinux.org`. Use an allowed source for ffmpeg or run this step in GitHub Actions.
2. Run `playground up`, then both live integration suites and `playground verify`.
3. Record what is live and what is simulated. Only OTP identity, feed reads, media, likes, saves and moderation have a backend so far according to the docs; confirm it by running them.
4. Add the pull request workflow (mobile, dashboard, database).
5. Write the two-account flow: sign up, post, follow, comment, message, buy, receive files. Then the access, webhook and private-file checks.
6. The dashboard build rewrites `src/routeTree.gen.ts` with different formatting. Do not commit that change.
