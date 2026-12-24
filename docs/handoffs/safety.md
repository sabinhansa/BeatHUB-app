# Safety lane handoff

Status on 2026-12-24: built on `feature/safety`, pull request into `feature/next-level`. The contract, checked rules and open points are in [Safety](../safety.md).

## Left

- The Database lane applies `20261224190000_safety_v1.sql` online after the merge. No other lane changes the hosted project.
- After the Messages migration lands: add the Report and Block menu to `ConversationScreen`. Reporting a `message` then works through the two functions that lane provides.
- When `contactEmail` is set in `docs/legal/details.json`: show it to suspended people, in the `revoked` message of `frontend/src/auth/entryMachine.ts`.

## Local setup in the cloud container

- `public.ecr.aws` images could not be pulled. The same images from another registry were tagged with the expected names.
- The ingest image was replaced with an Ubuntu one using ffmpeg 6.1.1, because Alpine's package host is blocked. The real image was not part of these checks.
