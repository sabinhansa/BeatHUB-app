# Issue #42 device entry and live feed checkpoint

## Objective and state

Let a real device sign in to the local playground with an email OTP and use the live feed, while fixture mode keeps working unchanged (issue #42). Owner direction (binding): TikTok feel, Night Volt palette and launch animation unchanged, a short quiet sign-in screen with no marketing text and no cards.

- Branch `sabinhansa/control-42-frontend-entry-f25f3ae3322f`, base `feature/prototype-baseline` (task 33's two-tab shell, feed and hub are on it). No push, no merge.
- Task `task_b2486cb1eb50`, dispatch `ctx_217e489fbae7`, session `orca_session_id:49202ac7-d261-4160-a0b0-035260f066bb`. No helper workers.
- Controller lifecycle request: the assignment ends at this committed checkpoint. No wakeups, questions or scheduled prompts. The playground stack and emulator started for evidence were stopped (see Remaining work).

## What was built

| Area | Paths |
| --- | --- |
| Entry flow (live mode only) | `frontend/app/{sign-in,code,create-profile}.tsx`, `src/components/auth/*`, `src/auth/{entryMachine,EntryContext,LiveSessionBridge}`, `src/navigation/routes.ts` (three new routes), `src/components/welcome/WelcomeScreen.tsx` (live: one **Sign in**; fixture: **Enter demo** unchanged), `app/index.tsx`, `app/_layout.tsx` |
| Session handling | `src/store/DataContext.tsx` (`restoreSession`, `profilePending`, cache clearing on sign-out, epoch guard), `src/components/profile/ProfileSettingsSheet.tsx` (sign-out wiring only), `src/feed/playback.ts` (`stopAllPlayback`) |
| Live feed | `src/repositories/{sandboxRepository,liveSandboxRepository}.ts` (`reactions`, `moderation` seams), `src/feed/{livePreview,expoAudioEngine,useLivePreview}.ts`, `src/components/feed/FeedScreen.tsx` (additive: removed-post filter, failure line with Retry, live like/report callbacks) |
| Tests | `__tests__/{entry-machine,live-entry,data-context-live-session,live-preview,live-feed,live-playground.integration}`, additions to `live-sandbox-repository.test.ts`, `__tests__/support/fakeLive.ts` |
| Docs | `docs/playground.md` (operator steps), `docs/frontend-architecture.md` (Device entry and live feed), `docs/DECISIONS.md`, this file, `docs/evidence/issue-42/` |
| Dependency | `expo-audio@~1.1.1` (`package.json`, `yarn.lock`) |

## Decisions and contract notes

See [Decisions](../DECISIONS.md#device-entry-and-live-feed-issue-42). Short version: session storage reuses the existing `expo-secure-store` chunks; `expo-audio` is the one new dependency; reactions are optimistic over the idempotent RPCs; a live report is filed as reason `other`.

- **Contract gap for the lead (no change made):** the post hub has one Report action and no reason picker, so `report_post_v1` is called with `other`. A picker, and block or mute UI, belong to the moderation-UI task. `SandboxModeration.setBlock` and `setMute` exist as typed repository methods with no caller.
- **Contract gap for the lead:** `ErrorCode` has no `rate_limited`. A 429 from Auth (resend inside 60 seconds) maps to `network`, so the user sees **Can't reach BeatHUB. Retry**. The Resend button is disabled for 60 seconds, so this only happens if the server's clock disagrees with the device.
- **Gap, not fixed:** feed covers are still the deterministic placeholder artwork. Signed cover URLs exist (`post.cover.url`), but showing them needs a bearer-header image component. The task said not to redesign the feed, so it is a follow-up.
- **Gap, not fixed:** in live mode the producer screens (Studio, Beat Editor, Responses) still read the local prototype data. Producer posting is out of scope. A signed-in producer lands on Studio with local data.
- Storage answers a refused or expired ticket with **400** on the local stack (not 401, 403 or 404), so the probe treats any 4xx except 408 and 429 as refused. This was found by the playground integration test.

## Validation

See the table below; commands run from `frontend/` with the pinned toolchain (Node v22.23.5, Corepack Yarn 1.22.22, Bun 1.4.5).

| Check | Result |
| --- | --- |
| `. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1` | Node v22.23.5, Corepack Yarn 1.22.22, Bun 1.4.5 |
| `corepack yarn install --frozen-lockfile`, then `corepack yarn add expo-audio@~1.1.1` in `frontend/` | Installed; one new dependency |
| `corepack yarn run verify` in `frontend/` | Lint, typecheck and Jest passed: 29 suites passed, 2 integration suites skipped, 361 tests passed, 12 skipped |
| `apps/web-dashboard/scripts/playground.ps1 verify` (ports 44731 and up, no shared-port conflict) | Passed on two clean stacks with a matching seed fingerprint, security advisor clean, exit 0 |
| `playground up --testers 6`, then `live-playground.integration.test.ts` with `BEATHUB_PLAYGROUND_URL` and `_KEY` | 6 of 6 passed: not-invited refusal, two clean sessions, same seeded beats, per-account idempotent like and save with server counts, signed preview with a tampered and an expired ticket renewed once, per-device sign-out |
| Android emulator `Medium_Phone_API_36.1`, Expo Go 54.0.8, live mode | Welcome, sign-in, code with `Resend in 58s`, not-invited, wrong code and revoked lines, live feed, like, Settings > Sign out, a second tester on the same device (no carry-over), cold-start restore with no sign-in. Evidence in `docs/evidence/issue-42/` |

Not run: a physical device, audible output (emulator audio off), the network and forbidden screens on a real stack, or two devices at once (see the evidence README).

## Remaining work

- No workers are active. The playground, Metro and emulator started for evidence were stopped, and the untracked `frontend/.env.local` was deleted. Nothing was pushed.
- The lead should review and integrate this branch, then decide the contract gaps above (a report reason picker, a rate-limit error code, signed cover images).
- A physical-device run: put `frontend/.env.local` on the host with the LAN origin, follow [Sign in on a device](../playground.md#sign-in-on-a-device-and-use-the-live-feed), and confirm audible playback and the two-device case.
- Producer Studio and the editor still read local prototype data in live mode.
- The first launch after a cold Metro bundle held the launch overlay for several minutes on the emulator, and later cold starts handed off normally. Logged values showed the hand-off condition was already true. If it reappears on a device, look at the overlay's animation callback, not the session gate.
- Next controller stages (moderation UI, producer posting) are not started.
