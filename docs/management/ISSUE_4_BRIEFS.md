# Issue #4 dispatch briefs

Prepared for issue #4. Nothing here is queued, approved or dispatched. The issue stays the source of truth for scope and acceptance, and these briefs add ownership and order. Read the [controller runbook](../../tools/engineering_control/README.md) and the [pinned toolchain](../engineering-workflow.md#pinned-client-toolchain) first.

## Before any worker starts (Technical Lead)

1. **Integration base.** Create `feature/prototype-baseline` from `origin/main`. Import `frontend/` and `backend/` from `origin/frontend` (`8286677`) and `apps/web-dashboard/` from `origin/web-dashboard-lovable` (`15cedf8`) with merge commits that keep both source histories. Both prototypes share `b2ea39b` and have no history in common with `main`. Their other root paths are `.emergent`, `.gitconfig`, `design_guidelines.json`, `memory`, `test_reports`, `test_result.md`, `docs` and `tests`. Four paths collide with `main`: `.gitignore`, `README.md`, `docs/` and `tests/`. Keep `main`'s versions of the first two and add the prototypes' entries. Keep both `docs/` sets, whose file names do not overlap. Keep both `tests/` sets and verify there is no `__init__.py` clash with the controller tests.
2. **Controller base.** The controller starts workers from `base_ref` in `engineering-control.toml`, which is `main`. Workers need the imported trees, so decide with the human whether to set `base_ref = "feature/prototype-baseline"` for the issue #4 profile, or to land the import on `main` first. A task digest includes its base, so queue the tasks only after that choice.
3. **Toolchain.** Each brief tells its worker to run `. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1` and to record the printed versions.
4. **Admission.** Check fresh five-hour and weekly telemetry on both providers. Do not infer availability from a reset time. Codex was at 97% five-hour usage at the last check.

## Task 1. `4-backend` (Codex, `gpt-6.2-sol`, `medium`, standard)

Own reproducible tooling, environment contracts and isolated data fixtures. Paths: `backend/`, root tooling and lockfile documentation, `docs/` entries for the toolchain and environment contract, and any new fixtures directory. Do not edit `frontend/src` or `apps/web-dashboard/src`.

- Install both apps from their checked-in lockfiles with frozen installs (`corepack yarn install --frozen-lockfile` in `frontend/`, `bun install --frozen-lockfile` in `apps/web-dashboard/`) and record exact versions, commands and Windows constraints.
- Document environment examples with placeholders. Keep publishable client settings apart from server-only secrets. Never commit real values.
- Document the optional FastAPI/Mongo health check and its local runtime.
- Provide a reproducible, disposable way to exercise catalog-dependent dashboard paths, including `public.beats`, which the checked-in waitlist migrations do not define. Use deterministic fixtures. If Docker is needed for a local Supabase stack, check `docker info` first and report if the engine is down.
- Do not change product schema, publish or deploy. Do not touch credentials.
- Report the outcome, changed paths, branch, commit, commands, results and blockers. End at a committed checkpoint.

## Task 2. `4-frontend` (Claude, `claude-sonnet-5-5`, `medium`, standard)

Own source and UI integration and application flow checks. Paths: `frontend/` and `apps/web-dashboard/` source. Coordinate edits to `package.json`, lockfiles and config with `4-backend` and leave them to it by default.

- In `frontend/`, run `corepack yarn run verify` and an Expo web export or the existing build target. Check the mock artist and producer flows, including the feed, saved beats and demo or producer submission.
- In `apps/web-dashboard/`, run `bun run lint`, `bunx tsc --noEmit` and `bun run build`. Check the public routes, both waitlists, allowed admin behavior and rejection of an unauthorized admin.
- Make only scoped compatibility fixes. Preserve the `DataContext` repository boundary. Report anything that cannot be reproduced with exact failing evidence rather than changing behavior.
- Check loading, empty and error states and accessible labels on touched screens.
- Report as in Task 1 and end at a committed checkpoint.

## Task 3. `4-qa` (Codex, `gpt-6-luna`, `low`, depends on both)

Verify independently from a clean checkout of the integrated branch. Do not edit application code. Re-run the install and build gates, confirm the recorded versions and commands reproduce, and check that representative behavior survived the import. Report pass or fail per acceptance criterion in the issue with the exact evidence.

## Queue commands (after the integration base is settled and approved)

```powershell
python -m tools.engineering_control --epoch <holder-epoch> enqueue 4 backend --spec-file <brief-1> --complexity standard
python -m tools.engineering_control --epoch <holder-epoch> enqueue 4 frontend --spec-file <brief-2> --complexity standard
python -m tools.engineering_control --epoch <holder-epoch> enqueue 4 qa --spec-file <brief-3> --complexity low --depends-on 4-backend --depends-on 4-frontend
```

Each task still needs its fingerprint approved, fresh admission and an explicit one-shot `supervised-launch`. If a provider is exhausted, `plan` reports the failover advisory. Failover stays disabled until a bounded live validation succeeds.
