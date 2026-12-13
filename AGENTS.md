# BeatHUB agent instructions

The GitHub repository is the source of truth for project knowledge. Keep the current state, decisions, and handoff in tracked Markdown on the working branch. Use conversation history only when it supplies evidence missing from the repository or live tools. Apply the instructions for any nested directory you edit.

## Recover a technical lead session

1. Read this file, [project state](docs/PROJECT_STATE.md), and the docs relevant to the current task. Use the [README](README.md) as the index.
2. Read the latest [handoff](docs/HANDOFF.md) and compare its objective and acceptance criteria with the current request.
3. Check `git status --short --branch` and `git worktree list --porcelain`. Load the installed Orca CLI and orchestration skills when coordinating workers. Check `orca worktree ps --json` and the relevant Run with `orca orchestration run-current --json` and `orca orchestration worker-list --run <run-id> --json`. If the session has no Run binding, use the Run ID in the handoff or inspect the local inventory for BeatHUB.
4. Reconcile task status, commits, test results, approvals and worker liveness against the checkout, GitHub and Orca. Recover existing work by its Run, dispatch or session ID. Resolve uncertain worker state using the orchestration guide before restarting an assignment.
5. Continue from the first unfinished acceptance criterion using the agreed base. Reuse completed work and verification unless relevant inputs or the tested commit changed.

## Manage context and checkpoints

- Check context utilization when the host or agent exposes it. Recheck before large reads and after worker results. If unavailable, use the size and relevance of pending work to decide when to checkpoint. Use targeted reads, diffs and tests for the current task.
- Delegate specialized work to the appropriate authorized Orca worker. Send a focused brief with scope, file paths, the contract, and acceptance checks. Require a short report with the outcome, changed paths, commit, check results and blockers. Read specific excerpts when reconciliation needs evidence.
- Record architectural decisions as soon as they are made in [Decisions](docs/DECISIONS.md). After every completed task, update [Project state](docs/PROJECT_STATE.md) and [Tasks](docs/TASKS.md) with the result, commit or PR, and validation. Keep detailed contracts with the relevant component docs. Record changes once and link to them from other files.
- Refresh [Handoff](docs/HANDOFF.md) at material changes and before any foreseeable context compaction, reset, or session switch. Capture the objective and acceptance criteria, worker session and dispatch IDs with liveness, worktree paths/branches/commit hashes, completed and pending work, test results and blockers, approvals and unresolved decisions, and the next actions. If no workers are active, record that explicitly. Commit the checkpoint to the working branch so Git history retains earlier checkpoints. Publish to the GitHub feature branch when authorized. If publication is unavailable, record the local branch and checkpoint commit for recovery.

## Deliver work safely

Follow the [engineering workflow](docs/engineering-workflow.md) and [model routing policy](docs/MODEL_ROUTING.md). The lead owns architecture, coordination, review, and integration. Codex owns backend, data, authentication, infrastructure and security. Claude Code owns frontend, UX, responsive design and accessibility. Start with at most two concurrent implementation workers in separate Orca worktrees. Verify the model and effort for each launch.

Read the [resource plan](docs/management/RESOURCE_PLAN.md) before daily or milestone planning. Follow the [controller runbook](tools/engineering_control/README.md) for queue and quota checks. Each live one-shot submission requires explicit approval.

Controller-managed execution uses only the controller's admission and lease path. End the worker assignment at a committed checkpoint. Keep native Orca wakeups, direct prompt mail, automatic continuation, and scheduled prompts outside this recovery flow.

Keep credentials, API keys, tokens and secrets out of instructions, checkpoints, worker reports and commits. Preserve existing behavior and permissions. Get approval before destructive changes, merging into `main`, deploying to production or incurring additional charges.
