# Orca engineering control service

Start from the repository root or its **Resource Control** Orca PowerShell tab. Use Python 3.12+, Rich 14, the installed Orca CLI, and the existing Claude Pro and ChatGPT Plus sign-ins.

If Rich is missing, install the dependency into your chosen Python environment with `python -m pip install -r tools/engineering_control/requirements.txt`.

```powershell
python -X utf8 -m tools.engineering_control run
```

The foreground process keeps the dashboard visible in its tab. It refreshes observations every 40 seconds by default. On Windows, `P` toggles pause, `M` changes mode, `E` shows recent events, and `Q` or `Ctrl+C` stops the monitor. Pause and mode persist. The dashboard stays in dry-run mode and has no worker transport.

## Supervised operating procedures

- **Startup.** Run `python -X utf8 -m tools.engineering_control run` in the Resource Control workspace. Confirm synchronized dry-run, both quota windows for each subscription, and the current resource plan.
- **Pause.** Press `P` or run `python -m tools.engineering_control pause`. This blocks new submissions and replacements. Use `status` to confirm. Active workers keep their existing assignment.
- **Shutdown.** Pause first, reconcile any active workers, then press `Q` or `Ctrl+C` in the dashboard. Shutdown releases the monitor lock. SQLite retains leases, approvals, measurements and checkpoint history. Start from the same checkout and profile to recover.
- **Fencing.** Resource Control runs the dashboard and never claims the Technical Lead role. After `python -m tools.engineering_control role status` shows a holder, `unpause`, `mode`, `enqueue`, `approve`, `revoke`, `checkpoint`, `record-consumption` and `supervised-launch` need `--epoch <current>`. `pause`, `status`, `plan`, `events`, `report` and `role status` do not. The epoch stops stale or unaware holders. It is not a secret, so never pass an epoch that you did not read from `role status` for your own session. All management checkouts must run this code, or the old code ignores the guard.
- **Upgrade.** Pause, press `Q`, and create an online backup with the SQLite backup API. Verify `PRAGMA integrity_check`, and restore it into a scratch profile. Fast-forward the checkout, run the tests, and start the dashboard. Compare the durable tables (`tasks`, `dependencies`, `checkpoints`, `recovery_specs`, `execution_leases`, `consumption`) with the backup. Restore the previous pause state with the holder's epoch.
- **Emergency stop.** Pause, inspect the targeted Run with `orca orchestration worker-list --run <run-id> --include-remote --json`, then issue `orca orchestration worker-stop --environment local --dispatch <dispatch-id> --full --json` for each worker explicitly in scope. Check `worker-show` for exact exit, and preserve a `stop_unknown` lease for reconciliation. Leave the monitor running to observe recovery and review approvals before unpausing.

Run the same dashboard with synthetic, isolated data and no provider calls.

```powershell
python -X utf8 -m tools.engineering_control --simulation run
python -X utf8 -m unittest discover -s tests -v
```

The service uses one exclusive monitor lock per repository and profile. Restart using the same command and config after interruption. The OS releases the lock when the process exits. SQLite and reports live under the user state directory shown by `python -m tools.engineering_control state-path`. Preserve that directory and any Git worktrees during recovery.

Use `--simulation simulate-dispatch <task-id>` after queuing and approving a synthetic task in that profile. It runs the same admission checks at reservation and submission, records a durable lease with a stable dispatch marker, and persists a fake receipt without contacting an agent. Replacement and reconciliation fixtures are exercised by the unit tests.

## Queue and recovery

Queue an open issue with a reviewed brief. Supported roles are `backend`, `frontend` and `qa`. Choose `--complexity low`, `standard`, or `complex` and repeat `--depends-on` for prerequisites that are already queued. The CLI prints the task ID and approval fingerprint.

```powershell
python -m tools.engineering_control enqueue 12 backend --spec-file C:/private/issue-12.md
python -m tools.engineering_control approve 12-backend <fingerprint>
python -m tools.engineering_control plan
python -m tools.engineering_control status
python -m tools.engineering_control events
```

Use `revoke <task-id>` to withdraw task and replacement approval. Completed prerequisites release dependent tasks. `plan` displays decisions without executable arguments. For an explicitly approved one-shot submission, create or select the supervised Orca Run and pass the exact approval fingerprint and intended action.

```powershell
orca orchestration run-create --environment local --objective "Approved scoped issue task" --json
python -X utf8 -m tools.engineering_control supervised-launch <task-id> start <task-fingerprint> --run-id <run-id>
python -X utf8 -m tools.engineering_control supervised-launch <task-id> replace <checkpoint-fingerprint> --run-id <run-id>
```

Invoke only the applicable action, once. The command verifies the current checkout's GitHub origin, resolves the configured ref to an immutable commit before it reserves a lease, refreshes both quotas, and validates the effective Orca route and Git base before adopting the receipt. BeatHUB defaults to `main`. It returns a single result and exits. The approval fingerprint records what was reviewed. Get explicit authorization for each real submission, including replacement. Keep this command out of startup, scheduled prompts and native Orca continuation mechanisms.

### Replacement recovery

1. Save the checkpoint in a clean committed worktree, record the remaining work in a local note, and end the assignment. Native questions, replies, follow-up mail, usage-limit continuation and scheduled prompts are incompatible with controller-managed recovery. Orca can delegate a pending question when the coordinator stops.
2. Reconcile the old worker with `git worktree list --porcelain`, `orca orchestration worker-show --dispatch <id> --full --json`, and the non-consuming `orca orchestration inbox --run <run-id> --limit 100 --json`. Orca must report an exact exited worker that is no longer addressable, the old session cannot be present in the worktree, and the mailbox must be quiet. Incomplete inventory or any pending or capped inbox blocks replacement. The controller also withholds admission while native automation state cannot be proved clear. It leaves existing schedules and user settings intact.
3. Use `checkpoint <task-id> interrupted --exit-confirmed --resume-note-file <local-file>` with the recorded Run, dispatch, session, path, branch and full commit. Record any missing fields with the corresponding checkpoint flags. Review the remaining work and use `approve <task-id> <replacement-fingerprint>`. Both the original task approval and the replacement approval must remain valid. A changed checkpoint invalidates the replacement approval.
4. A replacement starts from the approved commit in a distinct worktree and session. The brief carries the completed state and remaining work. Both subscriptions must pass fresh five-hour and weekly checks, the reserve, predictions, dependency checks and concurrency checks before reservation and again before submission. Same-session resume stays disabled even for idle sessions.

### Interrupted submission

Each reservation has a stable operation ID and worktree marker. Submission consumes that lease once. Expiry alone never releases an execution that reached submission. Inspect private `receipts/<lease-id>.json`, Git and exact Orca session metadata before resolving a missing or mismatched receipt. Missing inventory or a timeout leaves the task fenced. The simulation suite exercises receipt reconciliation and expiry of unsubmitted reservations. The live one-shot path validates known receipts; an ambiguous live receipt needs operator reconciliation before a retry. Never replay a start or create a second Run as a workaround.

## Adaptive failover

Failover is evaluated inside the same admission path as every launch. It ships disabled in `engineering-control.toml` (`[failover] enabled = false`). While disabled, `plan` shows the held decision plus an `advisory` explaining what failover would do.

```powershell
python -m tools.engineering_control plan
python -m tools.engineering_control approve <task-id> <failover-fingerprint>
python -X utf8 -m tools.engineering_control supervised-launch <task-id> start <task-fingerprint> --run-id <run-id> --failover-fingerprint <failover-fingerprint>
```

- **When it applies.** A configured route fails over only when its provider is blocked for longer than waiting is worth. That means a window reset beyond `min_wait_seconds`, or telemetry missing or stale for at least `outage_grace_seconds`. A shorter block holds with `waiting: ... resets in Nm`.
- **What it may use.** Only an alternate declared under `[failover.routes.<role>.<complexity>]`. Routes without one, including complex backend and QA, wait for the primary provider. The alternate provider must be fresh with headroom above `failover.reserve_percent` (default 25%), and concurrency is capped at `failover.max_workers` (default 1).
- **Degraded peer.** In synchronized mode a degraded peer stops being required, under the same stricter reserve and cap. A short outage or a reset inside the wait threshold keeps the normal synchronized hold.
- **Approvals.** The task approval still applies. The alternate also needs `approve <task-id> <failover-fingerprint>`, which the CLI accepts only when the live plan derives that exact value. `revoke` clears it. The one-shot launch must repeat the fingerprint, and a recovered primary rejects the stale confirmation.
- **Leases and recovery.** The lease records the alternate route, and submission re-derives admission and fails closed if it changed. The alternate provider is charged from reservation until the checkpoint settles. A released lease or an interrupted worker returns to the configured route. A replacement is planned from there, so failback is the default. Completed failover work keeps its effective route for consumption records.

## Management roles and rotation

Roles are `technical-lead`, `project-manager` and `resource-control`. One holder per role, tracked by epoch in local SQLite. Global options such as `--epoch` precede the subcommand.

```powershell
python -m tools.engineering_control role status
python -m tools.engineering_control role claim technical-lead --session <orca-session> --provider claude --model <model> --effort high --path <worktree> --branch <branch> --expect-epoch 0
python -m tools.engineering_control --epoch <n> role context technical-lead --session <orca-session> --percent <used>
python -m tools.engineering_control role plan
python -m tools.engineering_control role tick
python -m tools.engineering_control role approve technical-lead <successor-fingerprint>
python -X utf8 -m tools.engineering_control role launch technical-lead <successor-fingerprint>
python -X utf8 -m tools.engineering_control role reconcile technical-lead --accept-unverified-settings
python -m tools.engineering_control --epoch <n> role vacate technical-lead [--commit <sha>]
python -m tools.engineering_control --simulation role simulate technical-lead
```

- **Exclusivity.** `claim` is a compare-and-swap on the epoch. It rejects a second holder, a session that already holds another role, unknown roles, and a session Orca cannot place in the claimed worktree. After a hand-over, a claim must name the recorded handoff commit.
- **Fencing.** After a Technical Lead is claimed, `enqueue`, `approve`, `revoke`, `supervised-launch`, `checkpoint`, `mode`, `unpause` and `record-consumption` require `--epoch <current>`. Use `--operator` for a recorded human override. Never use it from an agent session. With no holder the commands behave as before.
- **Context feed.** The `claude-status-line` adapter records `context_window.used_percentage` (or derives it from token counts) for the session that holds a role. Agents without an exposed reading report it with `role context`. Without a fresh reading nothing rotates automatically.
- **Rotation.** The monitor evaluates each held role on every refresh. It starts `rotating` at `rotate_percent` context, or when the holder's provider has less than `handoff_cost_percent` above the floor. It then verifies a clean committed handoff written after rotation began, then waits for the holder to be quiescent. It never launches. A successor is chosen from `[management]` preference and admitted above `floor_percent`, which lets it use the coordination reserve.
- **Telemetry.** The monitor reads each holder's context from its own session record: Claude's project transcript and Codex's rollout file. Percentages are combined with `rotate_tokens` and `warn_tokens`, so a 1M window rotates at about 450k tokens. If no fresh reading exists, `milestone_checkpoints` handoff commits or `max_session_seconds` trigger rotation instead. Run `role plan` to see the decision.
- **Recovery and duplicates.** A rotating holder that is quiescent and past `handoff_timeout_seconds` is recovered from its last clean commit and marked unclean, and uncommitted work holds it for an operator. Any other working session in a role's workspaces is reported as a duplicate and blocks the launch.
- **Successor.** `approve` binds the successor to the role, epoch, handoff commit, route and reason. `role launch <role> <fingerprint>` is the one-shot, supervised step. It re-proves admission and the holder's exit, reuses a clean quiet workspace, creates a marker branch at the handoff commit, calls `orca agent launch`, finds the new session in Orca's inventory by the marker, and adopts it at epoch + 1. If the reply cannot confirm the effective model and effort or the session cannot be found, the lease stays fenced. After checking Orca, `role reconcile <role> --accept-unverified-settings` adopts only exactly one marked session. `--simulation role simulate` exercises the same lifecycle without Orca.
- **Unclean exit.** An expired lease only warns. Vacating without a handoff needs an expired lease, a quiescent holder and an operator-supplied commit. The successor must acknowledge it.
- **Schema.** The first run of this code against a profile adds tables only (`CREATE TABLE IF NOT EXISTS`). Back up the SQLite state directory first. Older checkouts ignore the new tables, and a registry with no holder changes no existing command.

`tests/test_failover_rotation.py` simulates every path above, including the alternate-route lease, stale epochs, handoff evidence, lost receipts and concurrent claims.

## Telemetry and troubleshooting

- **Unavailable or stale quota.** Check `orca account list --json` privately for the signed-in host subscriptions and timestamps. The service expects system ChatGPT Plus and Claude Pro. Managed alternate account bindings, paid credentials, and Claude extra-usage settings outside the verified policy leave admission blocked. A countdown reaching zero alone does not refresh quota.
- **Codex.** The isolated app-server polls `account/rateLimits/read` and uses `account/rateLimits/updated` as a bounded refresh hint. It records token updates delivered to its connection. Orca-owned thread events on other connections may be unavailable. Metadata reads use the existing sign-in and no model turns.
- **Claude.** Orca snapshots drive admission. The optional `claude-status-line --original-file <private-command-file>` adapter enriches local token and session data using supported stdin JSON. Test with a session-scoped override and verify the saved settings before and after. The native visual test rendered live status-line JSON and forwarded the existing command. Orca reapplied its terminal theme at startup, so the test restored the saved settings byte-for-byte from the verified pre-test backup. Normal monitoring never edits Claude settings.
- **Optional local analysis.** `python -m tools.engineering_control report --ollama` reads the local plan and requests advisory analysis from an already-running loopback Ollama instance with `qwen3.5:9b` installed. A missing runtime or model falls back to the deterministic report. Start Ollama manually for this optional command. It does not install, pull, or use a cloud model.
- **Reporting and privacy.** Daily and significant-change reports are refreshed in local state. Use `report --publishable` to review a sanitized plan for [RESOURCE_PLAN.md](../../docs/management/RESOURCE_PLAN.md). Keep the SQLite files, briefs, status-line input, and private reports outside Git. Retain the original files for interrupted resume workflows.
- **Prediction.** Apply a 30% margin to predicted usage and retain a separate 15% quota reserve. `record-consumption <task-id> <cohort> --before <snapshot> --after <snapshot>` imports local, provider-keyed account snapshots with `observed`, `used`, `minutes`, and `resets` per window. Set `--single-route` only when one controller route was active on that provider during the interval. Unchanged readings are below resolution. Comparable positive samples may raise the per-window estimate after at least three distinct intervals for the same role, model, and effort.
- **Reuse.** Copy the `tools/engineering_control` package and `engineering-control.toml`. Set the repository slug, profile alias, worker base ref, routes and policy in the target checkout. The optional `--config <file>` is accepted before the command. Verify model and effort availability on the target host. Use a separate profile for independently scoped local state.

Only the controller's own dry-run queue is covered by these checks. Use the [Project Manager brief](../../docs/management/PROJECT_MANAGER.md) and the lead's policy when allocating resources or planning the first approved smoke test.
