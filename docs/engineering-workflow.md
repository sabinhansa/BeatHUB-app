# BeatHUB engineering workflow

1. The technical lead defines acceptance criteria, the feature base, and any shared contract. Assign each worker owned paths, dependencies, validation commands and expected evidence. Use existing component docs for contract details and [Decisions](DECISIONS.md) for rationale.
2. Once the contract is fixed, dispatch independent work in separate Orca child worktrees from the agreed base. Use typed fixtures so a UI task can proceed before the backend is ready. Follow [Agent instructions](../AGENTS.md) for ownership, concurrency and recovery, and use [Model routing](MODEL_ROUTING.md) to select each worker's settings.
3. Pass `--agent`, `--model` and `--effort` explicitly to `orca orchestration worker-start`. Read the full launch receipt and inspect the dispatch with `orca orchestration worker-show --dispatch <dispatch-id>`. Verify effective model and effort from the worker session or launch configuration. Coordinate shared changes through Orca and collect concise reports with commits, results and blockers.
4. Review the diffs and integrate them onto the feature branch. Run the checks for affected components and smoke-test the integrated flow. Record completion, results and blockers in [Project state](PROJECT_STATE.md) and [Tasks](TASKS.md).
5. Open a GitHub PR for human review with the contract changes, check results, and any migration or rollback notes. Update the [handoff](HANDOFF.md) so the next session can resume from the review or implementation state.

## Validation gates

| Scope | Checks |
| --- | --- |
| Mobile | In `frontend/`, run `corepack yarn run verify` for lint, type checking and Jest. Run an Expo build or export for the affected target. |
| Dashboard | In `apps/web-dashboard/`, install from the Bun lockfile and run `bun run lint`, `bunx tsc --noEmit` and `bun run build`. Smoke-test the affected route and workflow. |
| Whole app | Run the [end-to-end tests](end-to-end-tests.md). Pull requests run every check automatically. |
| Data and auth | Apply migrations to a local or approved non-production Supabase environment and verify the affected permissions and storage access. |

## Pinned client toolchain

The host keeps Node 26 as its system runtime. The prototype gates use a version-managed, per-session toolchain outside the repository. In every worker, QA and lead session, run `. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1` before `corepack`, `yarn`, `bun` or `supabase`. The script changes only that shell's `PATH` and Corepack home.

| Tool | Pinned version | Source |
| --- | --- | --- |
| Node | 22.23.5 (LTS) | `nodejs.org` zip, SHA-256 verified against `SHASUMS256.txt` |
| Corepack | 0.36.0 | npm, local to the toolchain |
| Yarn Classic | 1.22.22 | Corepack, `COREPACK_HOME` inside the toolchain |
| Bun | 1.4.5 | npm, local to the toolchain |
| Supabase CLI | 3.4.0 | npm, local to the toolchain, telemetry off |

Record the printed versions in the baseline PR. A different host reinstalls the same versions and keeps the activation script's layout. Docker 29.9.3 is installed. A local Supabase stack needs a running Docker engine, so check `docker info` first and use only disposable local services or deterministic fixtures.

See [Architecture](ARCHITECTURE.md) for source branches and component entry points.
See [Prototype environment](prototype-environment.md) for frozen installs,
environment examples, and the optional API smoke check. Use the
[disposable catalog fixture](../fixtures/dashboard-catalog/README.md) for dashboard data checks.
