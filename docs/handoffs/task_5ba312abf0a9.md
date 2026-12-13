# Issue 32: Night Volt theme, app shell, launch and route recovery (redesign task 1)

## Objective and state

This is task 1 of the [Night Volt redesign](../management/FRONTEND_REDESIGN.md) (issue #32). It delivers one Night Volt token source with shared primitives, the Play B icon and splash, the cold-start launch animation, the Welcome demo entry, simplified role shells and route recovery. It publishes the route and primitive contract that tasks 2, 3A and 3B build on.

**Status: complete and checkpointed. Nothing was pushed, published, deployed or merged.**

| Item | Value |
| --- | --- |
| Branch | `sabinhansa/control-32-frontend-shell-08b0ef500b01`, based on `feature/prototype-baseline` at `9ff4350` |
| Task | `task_5ba312abf0a9` |
| Dispatch | `ctx_e065c69dcb9d` |
| Session | `orca_session_id:a045c927-d5b7-42af-bcff-8e1c5382c50a` |
| Helper workers | None. No workers are active. |

`docs/management/DESIGN_PALETTE.md` does not exist on this base. The palette comes from the owner's direction and the PM plan.

## Toolchain

`. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1` printed Node `v22.23.5`, Corepack `0.36.0` and Yarn `1.22.22`. Dependencies were installed with `corepack yarn install --frozen-lockfile`, and the lockfile is unchanged.

## What changed (`frontend/`)

| Area | Paths |
| --- | --- |
| Tokens | `src/theme/{tokens,typography,contrast,index}.ts` hold the Night Volt `color` roles, `textStyles`, `fitTitle` (title clamp), `layout`, `motion` and the contrast helpers. The legacy `colors` object is a deprecated alias whose every key maps onto Night Volt. The light palette, the #27 `palette.*` constants and the green glow shadow are removed. |
| Primitives | `src/components/ui/`: `Screen`, `AppText`, `ClampedTitle`, `Button`, `Chip`, `Sheet`, `EmptyState`, `ErrorState`, `LoadingState`, `BrandMark`. `ActionButton`, `EmptyState`, `RepositoryError` and `Logo` now delegate to them. |
| Feed | `src/components/feed/*` uses `color.*` in place of the #27 dark violet constants. The lavender selected state becomes volt. The layout is unchanged; task 2 owns it. |
| Icons | `scripts/generate-app-icons.js` is a dependency-free rasterizer for the approved SVG, run with `yarn icons` or `yarn icons:check`. It produces `assets/images/{icon,adaptive-icon,splash-image,favicon,play-b-mark}.png`. The unused template and old brand images are removed. |
| `app.json` | Dark UI, root background `#0F0A1A`, adaptive icon and splash backgrounds `#0F0A1A`, light status bar, `expo-system-ui` plugin, web theme colour |
| Launch | `src/launch/launchDecision.ts` (pure decision logic), `src/components/launch/LaunchOverlay.tsx`, and `LaunchGate` in `app/_layout.tsx`. `SystemUI` sets the root background, and `setOptions` is skipped in Expo Go. |
| Entry | `app/index.tsx` and `src/components/welcome/WelcomeScreen.tsx`. Login, Role Select, Onboarding and `RoleSelectCard` are deleted. |
| Shell | `app/artist/_layout.tsx` (Feed, Saved, Create, Profile tabs). `app/producer/_layout.tsx` is a Stack, and `app/producer/(tabs)/_layout.tsx` holds the Studio and Profile tabs. Both use `src/components/navigation/TabBar.tsx`. `dashboard.tsx` moved to `(tabs)/studio.tsx`, `profile.tsx` moved to `(tabs)/profile.tsx` and `submit.tsx` moved to `beat-editor.tsx`. Hard-coded routes now use `src/navigation/routes.ts`. |
| Recovery | `app/+not-found.tsx` resolves `LEGACY_ROUTES` or shows `src/components/navigation/RouteRecovery.tsx`. The beat, record and demo screens show it for missing items. |
| Data | `DataContext` adds the read-only `loadedUserId` field so the launch hand-off waits for the restored user's data. No repository or contract change. |
| Small consistency fixes | Decorative legacy-green and purple gradients removed from Studio and both Profiles. Hard-coded `#050807` literals replaced. Inputs and choice buttons in the editor, feedback, demo, record and saved screens use the 3:1 outline for their borders. |
| Tests | Added `theme-contrast`, `launch-and-routes`, `shell` (Welcome, route recovery, tab bar) and `app-icons`. Rewrote `routing`. Removed `feed-palette`, which covered the retired palette. |

The contract is in `docs/frontend-architecture.md`, sections [Route map](../frontend-architecture.md#route-map), [Launch and entry](../frontend-architecture.md#launch-and-entry), [Night Volt theme and primitives](../frontend-architecture.md#night-volt-theme-and-primitives) and [App icon and splash assets](../frontend-architecture.md#app-icon-and-splash-assets). The rationale is in [Decisions](../DECISIONS.md#night-volt-shell-contract-for-the-mobile-redesign-issue-32).

## Commands and results

| Command (in `frontend/`) | Result |
| --- | --- |
| `corepack yarn run verify` | Passed. Lint and typecheck are clean. Jest: 14 suites passed and 1 skipped; 145 tests passed and 6 live-integration tests skipped. The baseline before this task was 102 passing tests. |
| `node scripts/generate-app-icons.js --check` | All 5 assets are byte-identical to a fresh render. |
| `expo export --platform android` (offline) | Succeeded (Hermes bundle, 5.3 MB) |
| `expo export --platform web` (offline) | Succeeded |
| Android emulator walkthrough (Expo Go) | The launch spin and lockup, restored artist session to Feed, sign-out to Welcome, Enter demo as producer to Studio, route recovery, legacy dashboard and submit redirects (edit id kept) and the Reduce Motion fade all passed. See evidence. |

The emulator run found and fixed two problems:

- `DataContext.ready` still described the signed-out snapshot for one render after the session restored, so the overlay briefly revealed "Loading your studio…". The `loadedUserId` hand-off check fixes this.
- Reanimated skips `withTiming` under Reduce Motion, so the Reduce Motion fade was instant. That fade now uses `ReduceMotion.Never`.

## Notes for tasks 2, 3A and 3B

- Build screens from `@/src/components/ui` and `color.*`. Do not add new uses of `colors`; migrate a screen off it when you rebuild that screen.
- Navigate with `ROUTES` and the route helpers. Task 3B must add `/producer/responses` to `LEGACY_ROUTES` when Responses folds into Studio. Task 3A merges the two Profile screens behind the existing routes.
- The Post hub should use `Sheet`: `present()` on long-press or More, and return focus in `onDismiss`. Use `ClampedTitle` or `fitTitle` for long titles.
- `FeedbackProvider`, `ToastProvider` and the feed's `SavedBeatsSheet` still have their own styling, picking up Night Volt through tokens. The PM plan removes the duplicate Saved sheet in task 2.

## Blockers and open questions

There are no blockers. These points are for the lead:

1. **`DataContext.loadedUserId`.** I added this read-only field to the data layer. It doesn't change the repository contract, but the lead should confirm it.
2. **Native splash timing is unverified.** The cross-fade from the native splash to the JS overlay has only been run in Expo Go, which uses its own loading card. It still needs checking on a development or release build, which the integrated device build will provide.
3. **iOS is untested.** There is no iOS device or simulator on this host.

## Next actions

The controller reviews and integrates this branch onto `feature/prototype-baseline`. Task 2 (feed and post hub) can then start from this commit.
