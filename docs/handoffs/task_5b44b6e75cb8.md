# Issue #42 account isolation checkpoint

Replacement task `task_5b44b6e75cb8` resumed from clean checkpoint `d74e625` (branch `sabinhansa/control-42-frontend-entry-e6742f35126c`). The device entry, seeded live feed, reactions and fixture mode are unchanged; the earlier [checkpoint](task_b2486cb1eb50.md) still describes them. No push, no merge, no workers.

## Fixes

- `frontend/src/store/DataContext.tsx`: every delayed effect is fenced to the session that started it. `withRetry` attempts for feed reads, reactions, the saved-beats load and reports run through `inSession(started, ...)`, which rejects with a non-retryable error once the session epoch changed, so a retry of account A's request never runs under account B. `guarded` and `endIfDenied` now ignore a denial from an earlier epoch, so a pending feed denial for A leaves B signed in. The reaction writer key includes the epoch, so a leftover A writer cannot block B's like on the same post. Current-session revocation still ends the session.
- `frontend/src/repositories/liveSandboxRepository.ts`: a denial (from a read RPC or the `sandbox_access_v1` verdict) records `denied` and calls local sign-out only if the account that owned the request is still the active session (`denyOwner`). A late denial for A leaves B's underlying session untouched and sets no cached denial. If another account took over during `getSession`, it resolves the active account instead. Normal revocation of the current session still clears it.

## Regressions (deterministic, deferred promises and mocked accounts)

- `frontend/__tests__/data-context-live-session.test.tsx`, "delayed work from a previous account": pending feed denial for A leaves B signed in; A's failing like retry never writes under B; a leftover A writer does not swallow B's like; a current-session revocation still ends the session.
- `frontend/__tests__/live-sandbox-repository.test.ts`: a delayed RPC denial for A leaves B's session active with no cached denial; a delayed access verdict for A does not sign out B.
- Run against the checkpoint's source, 5 of these 6 new tests fail; with the fix all pass.

## Validation (pinned toolchain, Node v22.23.5, Yarn 1.22.22, from `frontend/`)

| Check | Result |
| --- | --- |
| `corepack yarn install --frozen-lockfile` | Done (worktree had no `node_modules`) |
| `corepack yarn run verify` | Lint, typecheck and Jest passed: 29 suites passed, 2 integration suites skipped, 367 tests passed (361 before plus 6 new), 12 skipped |
| `corepack yarn expo export --platform android` | Exported, one Hermes bundle (5.32 MB), exit 0 |

## Evidence reused, not rerun

Playground `verify`, the six-check `live-playground.integration.test.ts` run and the single-emulator OTP, sign-out and restore walkthrough from the earlier checkpoint still apply: this change touches only fencing of delayed work and denial handling, not sign-in, reads or media. They were not rerun. Remaining gaps: audible playback (emulator audio off), a physical device, two devices at once, and the network and forbidden screens on a real stack.

## State

No workers active. Nothing pushed. The commit is the one containing this file (`git log -1 --format=%H -- docs/handoffs/task_5b44b6e75cb8.md`).
