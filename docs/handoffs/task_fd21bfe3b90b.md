# Issue #42 sign-out and session ownership checkpoint

Replacement task `task_fd21bfe3b90b` resumed from checkpoint `ef09c58` (branch `sabinhansa/control-42-frontend-entry-e5b43d842ca8`). Device entry, the live feed, reactions and fixture mode are unchanged; earlier handoffs [task_b2486cb1eb50](task_b2486cb1eb50.md) and [task_5b44b6e75cb8](task_5b44b6e75cb8.md) still describe them. No push, no merge, no workers.

## Fixes

- Sign-out retires the persisted session. In `@supabase/auth-js` 2.108.2 a local `signOut` returns retryable errors (offline, 5xx) before it removes the stored session. `liveSandboxRepository.ts` `dropLocalSession` now treats a returned or thrown failure as a reason to call the new optional `LiveClient.retireSession()`, then confirms with `getSession()` that nothing remains. `supabaseClient.ts` implements `retireSession` by removing the same two storage keys the Auth client clears (`beathub.sandbox.auth` and its `-code-verifier`) through the real storage adapter. `auth.signOut` and `switchAccount` throw `network` only if a session is still on the device. Cache clearing and playback stop in `DataContext` stay immediate, and the scope stays `local`. Cold restore after sign-out stays signed out.
- Session ownership in the repository: a `generation` counter is bumped by every sign-in (`verifyCode`), sign-out and switch. `denyOwner(userId, generation, code)` acts only if the generation and the user both still match, so a late denial from an old session of the same account no longer retires a newer sign-in. Current-session revocation still ends the session.
- Session ownership in `DataContext.tsx`: `settleSession(session, started)` publishes only if the session epoch is unchanged. The mount restore (success and failure), `restoreSession`, `verifyCode`, `createProfile` and `updateProfile` capture the epoch before they start. A stale result is returned to its caller but never replaces newer state, and a stale restore error no longer publishes `denied: network`.

## Tests

- `live-sandbox-repository.test.ts`: logout that throws or returns a retryable error retires the session; a failed retirement reports `network`; a denial begun before a same-account sign-in leaves the new session alone; a real `createLiveClient` with the memory storage adapter and a failing `fetch` first shows the bare client keeps the session, then the repository removes it and a cold client on the same storage restores `signed_out`.
- `data-context-live-session.test.tsx`: a late restore success, a late restore failure, a manual restore that outlives sign-out, and a late old-session completion after a same-account sign-in never replace the newer state.

## Validation (pinned toolchain, from `frontend/`)

| Check | Result |
| --- | --- |
| `corepack yarn install --immutable` | Done (worktree had no `node_modules`) |
| `corepack yarn run verify` | Exit 0: lint, typecheck and Jest; 29 suites passed, 2 integration suites skipped, 375 tests passed, 12 skipped |
| `corepack yarn expo export --platform android` (live env placeholders) | Exit 0, one Hermes bundle 5.32 MB |

## Not rerun, and gaps

- The retryable-error check used the real Auth client and storage adapter in Jest with a failing `fetch`, not a Docker playground. `playground verify`, the live integration test and the emulator walkthrough from earlier checkpoints were not rerun; this change does not touch OTP sign-in, reads, reactions or media.
- Still open: a physical device, audible playback (emulator audio off), two devices at once, and the network and forbidden screens on a real stack. The expo-secure-store path (`createSecureSessionStorage`) is exercised only with its own unit tests, not on a device.

## State

No workers active. Nothing pushed. The commit is the one containing this file (`git log -1 --format=%H -- docs/handoffs/task_fd21bfe3b90b.md`).
