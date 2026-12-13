# Issue #40 backend checkpoint

Implemented trusted ingest and account upload budgets from issue #40, covering backlog item 01 and the upload slice of item 02. The [ingest contract](../sandbox-ingest.md) defines the upload API, limits, errors, publish boundary and probe scope.

## Recovery identifiers

- Run `run_9eb130b4a9a5`, task `task_8663ec5b3a8b`, dispatch `ctx_20c5786142a6`, session `orca_session_id:0f60a216-0d69-4aba-be00-a90d1bbade24`. Orca reported the worker live at capture. No helper workers were started.
- Worktree `C:/Users/sabih/orca/workspaces/BeatHUB/control-40-backend-ingest-1f52d491e212`, branch `sabinhansa/control-40-backend-ingest-1f52d491e212`.
- Base `feature/prototype-baseline` at `268a1d89a495831b1be8bdbe29c2ce864696f2ef`. Implementation commit `827fec12020fd5f7d4fc75c22b9fdf3c1861404c`. Locate the documentation checkpoint with `git log -1 --format=%H -- docs/handoffs/task_8663ec5b3a8b.md`.

## Changed paths

- Migration `apps/web-dashboard/supabase/migrations/20261130110000_sandbox_ingest_v1.sql`.
- Worker `apps/web-dashboard/ingest/Dockerfile`, `probe.mjs`, and `server.mjs`.
- Under `apps/web-dashboard/scripts/`: `playground-stack.mjs`, `playground-targets.mjs`, `playground.mjs`, `sandbox-local.mjs`, `sandbox-upload-local.mjs`, `seed-sandbox-media.mjs`, `verify-playground.mjs`, `verify-sandbox-ingest.mjs`, and `verify-sandbox-media.mjs`.
- Repo and contract docs `README.md`, `docs/DECISIONS.md`, `docs/playground.md`, `docs/sandbox-identity.md`, `docs/sandbox-ingest.md`, `docs/sandbox-media.md`, and `docs/sandbox-reactions.md`. The checkpoint also updates `docs/HANDOFF.md`, `docs/PROJECT_STATE.md`, and `docs/TASKS.md`.

## Local validation

Activated with `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force` and `. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1`. Versions observed were Node 22.23.5, npm 10.9.9, Corepack 0.36.0, Yarn 1.22.22, Bun 1.4.5, Supabase CLI 3.4.0 and Docker 29.9.3 Linux. The disposable probe used Node 22.23.5 and FFmpeg 8.1.3.

- `bun install --frozen-lockfile` passed in `apps/web-dashboard`.
- `bun run playground:test` passed all three runner and fixture checks. `node --check` passed for all eleven changed JavaScript modules. Targeted Prettier checks and `git diff --check` passed.
- `& apps/web-dashboard/scripts/playground.ps1 verify` ran the OTP, RLS, signed playback, reactions, ingest, budget, retry and sweep checks. Two clean replays produced the same seed fingerprint `451d59a02da308e518ac0ba54fb017ef84a3b4a32ade865d1088d1b0e38fd89d`. The security advisor reported zero errors in both stacks.
- The host already had active outbound TCP connections on the previous verification ports 54732 and 54735. Verification now uses 44730–44735, below the default Windows dynamic range. The regular playground retains its existing ports and adds 54725 for ingest.

## Remaining work

Controller review and integration of the local branch remain. The posting UI, native demo recording, moderation, media retention, and release-environment checks remain separate backlog work. No local blocker remains. Publication, deployment, and merging into `main` are outside this dispatch.
