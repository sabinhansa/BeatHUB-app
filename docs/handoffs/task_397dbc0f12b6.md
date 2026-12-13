# Issue #18 sandbox posts and media checkpoint

## Objective and state

Issue #18 requested a replayable backend for seeded beat and demo reads matching the pinned M1 contract, owner-scoped private media, signed playback, and an isolated access and replay matrix. The local implementation and checks are complete.

- Branch `sabinhansa/control-18-backend-f3276748eb4e` in `C:/Users/sabih/orca/workspaces/BeatHUB/control-18-backend-f3276748eb4e`.
- Base `feature/prototype-baseline` at `f65b1daa768ce4d4d2bba1673c64190c2c44476a`.
- Implementation commit `b2ea64234c19700c2d49ef224ecd155d526a223b`. Use `git log -1 --format=%H -- docs/handoffs/task_397dbc0f12b6.md` for the local checkpoint commit.
- Run `run_99c7822770a2`, task `task_397dbc0f12b6`, dispatch `ctx_0c2407181528`, session `orca_session_id:60c17437-8eaf-4983-94ba-e1c462741618`.
- Orca showed this worker live on recovery and no other workers in the run. This worker had no helpers and settles with `worker_done` after committing.
- The requested roadmap is absent from the worker base. The available tracked revision was read with `git show 6cc0561:docs/management/MVP_ROADMAP.md`, along with its M1/M2 delivery plan.

## Changed paths

- `apps/web-dashboard/supabase/migrations/20261130090000_sandbox_media_v1.sql` adds private buckets and the verified media manifest, post storage and owner views, versioned read RPCs, counts and caller flags, and Storage RLS for session-bound signed URLs.
- `apps/web-dashboard/scripts/seed-sandbox-media.mjs` and `sandbox-local.mjs` seed deterministic fictional posts, reactions, WAVs and a PNG through the disposable stack.
- `apps/web-dashboard/scripts/verify-sandbox-identity.mjs` and `verify-sandbox-media.mjs` verify identity, post and Storage access together.
- [Sandbox media](../sandbox-media.md), [Decisions](../DECISIONS.md), [Project state](../PROJECT_STATE.md), [Tasks](../TASKS.md), [Handoff](../HANDOFF.md) and this checkpoint record the contract and validation.

## Verification

| Command | Result |
| --- | --- |
| `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force`, activation via `C:/Users/sabih/orca/toolchains/issue-4/activate.ps1`, version checks | Node v22.23.5, Corepack 0.36.0, Yarn 1.22.22, Bun 1.4.5, Supabase CLI 3.4.0, Docker 29.9.3 Linux. Local PostgreSQL 17.12.0.002 and Storage API v1.98.8. |
| `bun install --frozen-lockfile` in `apps/web-dashboard` | Passed. |
| `supabase --workdir apps/web-dashboard start`, `db reset`, `migration list --local` and `docker restart supabase_auth_beathub-m1-local` | Passed. The clean reset applied all five migrations in order. Auth restarted for local OTP template loading. |
| `node apps/web-dashboard/scripts/seed-sandbox-media.mjs` and `node apps/web-dashboard/scripts/verify-sandbox-identity.mjs` | Passed. The combined verifier applied the media migration again against seeded data, repeated the seed, and checked the post contract, chronological tie-breaks, cursor stability, counts, caller flags, duration and upload limits, owner-only writes, signed range reads, and stranger or revoked denial. It also passed the #16 identity matrix. |
| `supabase --workdir apps/web-dashboard db advisors --type security --fail-on error` | No issues found before or after replay. |
| `node --check`, Prettier `--check` on the sandbox scripts and `git diff --check` | Passed. |
| `supabase --workdir apps/web-dashboard stop --no-backup` and container listing | Passed. The disposable containers were removed. |

## Remaining work

- The controller owns review, integration and later stages. Hosted verification awaits the owner-provisioned sandbox and authorization. The worker made local commits only.
- The live adapter needs to resolve the relative signed URL against its API origin and supply the same session's access token for playback. Hosted validation should confirm Storage provides the same request path and operation context verified locally.
- Trusted ingest for new tester media belongs to the later posting flow. The M1 seed is the trusted writer and generates its audio duration deterministically. Tester uploads without verified manifest entries cannot be published. No blocker remains for the seeded M1 contract.
