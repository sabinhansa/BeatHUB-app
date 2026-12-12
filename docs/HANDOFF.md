# BeatHUB recovery checkpoint

Use `git log -1 --format=%H -- docs/HANDOFF.md` for the checkpoint commit. Reconcile this snapshot with live Git and Orca state before acting.

## Issue #34 frontend checkpoint

The [worker checkpoint](handoffs/task_f8a431105cc5.md) records the artist and shared screens in the TikTok density, verification, evidence, the shared-file changes for the controller and remaining work.

## Issue #41 backend checkpoint

The [worker checkpoint](handoffs/task_76d5f3691424.md) records the moderation RPCs and data boundary, two-run verification, recovery identifiers, and remaining controller work.

## Issue #40 backend checkpoint

The [worker checkpoint](handoffs/task_8663ec5b3a8b.md) records the trusted upload API, local verification, recovery identifiers and remaining controller work.

## Issue #37 playground checkpoint

The [task checkpoint](handoffs/task_f1e450d285f7.md) records the implementation, clean-run and safety evidence, and remaining controller work.

## Issue #21 backend checkpoint

The [task checkpoint](handoffs/task_8b8406a72f56.md) records the reactions implementation, local release checks, and remaining controller work.

## Issue #18 backend checkpoint

The [task checkpoint](handoffs/task_397dbc0f12b6.md) records the local implementation commit, replay and access checks, and remaining controller work.

## Issue #27 frontend checkpoint

The [task checkpoint](handoffs/task_30facc9679bc.md) records the local fixture feed, validation, device evidence and the open product decisions for the owner's review.

## Issue #16 backend checkpoint

The [task checkpoint](handoffs/task_71d9046a3eb4.md) records the sandbox identity implementation, clean local verification, handoff identifiers, and the owner dependency for hosted validation.

## Issue #4 backend checkpoint

2026-11-30. Task `task_b4624051d843`, dispatch `ctx_e0dad3faf827`, session
`orca_session_id:ab9a4ff2-6b34-4a87-a0d7-ccf26286ec7a`, run
`run_6294334242ea`. Orca reported this worker live and working at capture.
No helper workers were active.

The worker branch is `sabinhansa/control-4-backend-57c89c0037ac` in
`C:/Users/sabih/orca/workspaces/BeatHUB/control-4-backend-57c89c0037ac`.
It started from `feature/prototype-baseline` at `c07fa636329264f53990e581ad4875c8cd9e3aa1`.
Implementation commit `af2eb783a79c849aa845d889ab20b91551a7ffcb` is local.

- `corepack.cmd yarn install --frozen-lockfile` in `frontend/` and
  `bun install --frozen-lockfile` in `apps/web-dashboard/` passed. Both
  lockfiles are unchanged. The mobile preinstall invokes Node explicitly
  after the original hook stalled in Windows Script Host. The pinned
  versions, environment examples, and commands are documented in
  [Prototype environment](prototype-environment.md).
- `docker info --format '{{.ServerVersion}} {{.OSType}}'` returned
  `29.9.3 linux`. The optional FastAPI runtime installed from
  `backend/requirements-health.txt`. The Mongo ping and all three HTTP
  requests passed, including a readback matched by ID. The disposable
  Mongo and Postgres containers were stopped.
- The [dashboard fixture](../fixtures/dashboard-catalog/README.md) adds
  a local `public.beats` table and fixed data in the scratch stack.
  The pinned Supabase CLI initialized the scratch configuration. All
  waitlist migrations plus the fixture SQL passed in isolated Postgres 16
  with stubbed Supabase auth roles. Admin reads and status writes passed,
  and non-admin writes and reads had no catalog access.
- Controller QA still needs to start the full disposable Supabase stack and
  verify dashboard sign-in, approval, and approved-only export through the
  browser. Scoped local validation completed. Publication, deployment, and
  merging into `main` are outside this assignment.

## Earlier lead checkpoint

2026-11-29 checkpoint by the **Claude Code Technical Lead** (worktree `technical-lead-reserve`, role epoch 1). This session reached about 70% of its rotation scale (about 406k tokens of a 450k ceiling), so the next lead should take over soon. Start with [CLAUDE.md](../CLAUDE.md), [AGENTS.md](../AGENTS.md) and [Project state](PROJECT_STATE.md).

## Objective and acceptance criteria

1. Done. Infrastructure is consolidated on `main`, and the live controller is upgraded with the Technical Lead role claimed at epoch 1.
2. Done in code, unvalidated live. The automatic management lifecycle is in PR #5, which is open and not approved for merge.
3. Next. Failover stays disabled until a bounded live validation succeeds. Then prepare issue #4 for dispatch and propose adaptive failover as the default.

## Workers and worktrees

No active implementation workers, no queued controller tasks and no bound Orca Run. The settled Runs `run_5512854eed4e` and `run_4bafba90709f` remain as evidence. The live dashboard (PID 14388 at capture) runs in the `Resource Dashboard` terminal of `Resource-Control`, synchronized dry-run, unpaused, with failover disabled. The retired Codex lead's session in `technical-lead` is `done` and fenced.

| Worktree path on the local Orca host | Branch | Commit at capture |
| --- | --- | --- |
| `C:/Users/sabih/orca/workspaces/BeatHUB/technical-lead-reserve` (this lead) | `feature/technical-lead-claude` (PR #5) | see `git log -1`, published |
| `C:/Users/sabih/orca/workspaces/BeatHUB/Resource-Control` | `management/resource-control` | `c0bf5f7` (deployed controller) |
| `C:/Users/sabih/orca/workspaces/BeatHUB/Project-Manager` | `management/project-manager` | `c0bf5f7` |
| `C:/Users/sabih/orca/workspaces/BeatHUB/technical-lead` (retired lead) | detached | `c0bf5f7`. Branch `feature/engineering-control` keeps `7c3de88` |
| `C:/Users/sabih/orca/BeatHUB` | `main` | `1247ce1` |
| `control-3-*` and `control-3-qa-recovery-*` | fixture and evidence branches | preserved, untouched |

The deployed controller predates the telemetry, recovery and launch code in PR #5. Until PR #5 is approved and deployed, `role plan` has no native context reading and nothing rotates automatically. Rotation is therefore manual: write the handoff, commit it, and have a human start the successor.

## Progress and verification

- **Merged.** PR #1 (`1d85bd7`) and PR #2 (`1247ce1`) with merge commits after a secrets, telemetry and unrelated-change scan and a 27-test run at the PR head. Topic refs `feature/technical-lead` and `feature/engineering-control` are preserved.
- **Live upgrade.** Dispatch paused, online SQLite backup under `backups/pre-lifecycle-upgrade-20261129-221039` (integrity ok, durable tables identical, restore tested in a scratch profile), dashboard stopped with its own `Q` key, workspaces fast-forwarded, five additive tables migrated with history unchanged, dashboard restarted, role claimed at epoch 1, dispatch restored. The retired lead's checkout was verified fenced: no epoch, `--epoch 0` and `--epoch 7` are refused, and only the current epoch passes the guard. The epoch is not a secret. It stops stale or unaware holders, not a deliberate bypass.
- **Telemetry.** Verified natively against real sessions. Claude: the project transcript gives tokens per call (this session, about 406k). Codex: the rollout file gives tokens and the window (the previous lead ended at 424k of 475k, 89%). The Claude, Opus, Sonnet and Haiku 5.5 windows are 1M, so absolute token ceilings apply. This session is an Orca chat, so the status-line adapter never fires for it.
- **Tests.** 95 pass. Two mutation passes injected 27 faults, and one equivalent mutant survives. No real `orca agent launch` has run. The reply shape is unverified, so the transport fails closed until the first approved launch.
- **Toolchain.** Installed in isolation under `C:\Users\sabih\orca\toolchains\issue-4` and verified (Node 22.23.5 SHA-256 checked, Corepack 0.36.0, Yarn 1.22.22, Bun 1.4.5, Supabase CLI 3.4.0). Node 26 and the system PATH are unchanged. Docker 29.9.3 is installed, with its engine state unchecked.
- **Providers.** At the last check Codex was at 97% (five-hour, reset in about 139 minutes) and 15% weekly. Claude was at 23% and 3%. Do not assume Codex is available at its reset. Verify fresh telemetry.
- **Issue #4.** Briefs are prepared in [Issue #4 briefs](management/ISSUE_4_BRIEFS.md). Nothing is queued or approved.
- **Local side effect.** `simulation/` under the live state directory holds an empty simulation store from an early probe.

## Approvals pending

1. Merge PR #5, then deploy it to `Resource-Control` (pause, backup, fast-forward, restart as in the runbook).
2. A bounded live launch to validate the successor transport. It starts one real management session, so it needs approval. After it, record the real reply shape and adjust `settings_stated` if needed.
3. A bounded live failover validation before `failover.enabled` changes. Then decide on making it the default.
4. The issue #4 integration base: choose between a `feature/prototype-baseline` worker base and landing the import on `main`, then approve the task fingerprints and each one-shot launch.

## Next actions

1. Write down any new decisions in [Decisions](DECISIONS.md), then continue with the issue #4 integration base as described in the [briefs](management/ISSUE_4_BRIEFS.md). That creates a feature branch only and merges nothing to `main`.
2. Keep unattended scheduling disabled. Use `orca account list --json` and the controller plan before any dispatch.
3. Use `role status` for the current epoch and pass it on guarded commands. A successor must claim or be adopted before running them.
