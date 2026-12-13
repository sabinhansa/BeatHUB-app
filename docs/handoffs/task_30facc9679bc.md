# Issue #27 fixture feed checkpoint

## Objective and state

Deliver a local, reviewable feed for the owner's product-feel review (issue #27): dark art-first canvas, lavender selected states, contrast-protected overlays, all interactions in local fixture state behind `DataContext`. All five acceptance criteria are met locally. The owner's product-feel judgement is the remaining gate.

- Branch `sabinhansa/control-27-frontend-bba8a9fa1787`, base `feature/prototype-baseline` at `585de2b` (integrated #17). Implementation commit `a981c09`, followed by this checkpoint. No push, publish or merge.
- Task `task_30facc9679bc`, dispatch `ctx_0adef53f7cb2`, session `orca_session_id:df807622-7a5d-47dd-99cc-7b87ec40dc49`. No helper workers. The worker settles with `worker_done` after this commit.
- `docs/management/DESIGN_PALETTE.md` does not exist on this base; the palette review and shared contract came in the task text, and the tokens follow that text.

## What shipped

Architecture and rationale are in [Frontend architecture](../frontend-architecture.md#fixture-feed-issue-27). In short:

- `src/components/feed/*` (screen, pager, card, rail, header, saved sheet, status chip, states, artwork), `src/hooks/useFeedLane.ts`, `src/feed/format.ts`. The route `app/artist/feed.tsx` only renders `FeedScreen`. Pager, card and hook are presentation-only so #22 and #23 can reuse them.
- `DataContext` gains `withViewerState`, `setPostLiked`, `savePost`, `unsavePost`, `savedPosts` (in-memory overlay over adapter reads) and stable `listPosts`/`getPost`/`listDemosForBeat` identities.
- `src/theme/index.ts` gains `palette.light|dark|feed`. Only the feed uses them.
- `src/data/sandboxFixtures.ts`: richer fictional content (24 beats, 12 demos, six profiles) with timestamps spread so For You interleaves. #17's ordering invariants and tests still hold. `src/contracts/m1.ts` is untouched.
- Removed the superseded `BeatCard.tsx` and `DemoFeedCard.tsx` (only the feed used them).

## Decisions worth a second look

- **Save semantics.** Swipe right and the accessibility action are idempotent adds (a repeat swipe says it is already saved). The labeled Save button toggles, so a tester can undo from the card; the Saved Beats sheet also removes. A pure add-only button is a one-line change if the owner prefers it.
- **Like semantics.** Double tap only adds a like; the labeled Like button toggles.
- **Demos.** Like only. No save control, no save gesture. Demo rail has Like and Play.
- **Local-only writes.** The M1 contract has no writes, so the overlay lives in `DataContext`, resets on restart, and is what the live issue replaces.
- **Tab bar unchanged.** The shared bottom tab bar still uses the legacy neon-green tint; the palette review says trial in the feed first, so it was left alone. Expect the owner to notice the clash.
- **Fixture default tester** remains `profile_ada` (a producer who liked `beat_fx_24`).
- **Deferred.** Legacy Saved tab, beat detail and record routes still read the prototype `MockRepository`; fixture posts are not linked into them. Demo to beat navigation, audio, pull to refresh, Following.

## Bugs found by the device and browser walkthroughs and fixed

1. `listPosts` was recreated every render, so each page load re-triggered the lane load (infinite reload). Now stable `useCallback`s.
2. `viewabilityConfigCallbackPairs` must be created once (FlatList invariant).
3. Web: the gesture layer set `touch-action: none` and blocked vertical paging that started on the artwork; fixed with `touchAction="pan-y"`.
4. Android: a swipe also counted as a single tap and paused playback; fixed with `maxDistance` on the tap gestures.
5. Android: status-bar text vanished over bright artwork; added a 70% scrim behind the status bar.

## Validation

| Check | Result |
| --- | --- |
| Toolchain (`. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1`) | Node v22.23.5, Corepack 0.36.0, Yarn 1.22.22, Bun 1.4.5 |
| `corepack yarn install --frozen-lockfile`, then `corepack yarn run verify` in `frontend/` | Passed. Lint clean, `tsc` clean, 9 suites and 60 Jest tests. `package.json` and `yarn.lock` unchanged. |
| `corepack yarn expo export --platform web --platform android` | Passed: web bundle 2.91 MB, Android Hermes bundle 4.73 MB. Output went to a temp directory, not the repo. |
| Android emulator (`Medium_Phone_API_36.1`, Expo Go, Metro on loopback) | Walked all three lanes, vertical paging (one post per swipe), double-tap like with heart burst, Like button, swipe-right save, repeat swipe keeps one entry, Saved Beats sheet, demo swipe-right does not save, lanes switch back. Screenshots in `docs/evidence/issue-27/android-*.jpg`. |
| Screen recording | `C:\Users\sabih\orca\evidence\issue-27\android-emulator-walkthrough.mp4` (about 7.7 MB, outside the repo because of size). It was recorded in the final run; screenshots `07`-`08` there match the fixed build. |
| Browser pass at 390x844 (Edge, touch events, exported web build) | Paging moved exactly one post (778px) per swipe; double tap 63 to 64 and a second double tap left it at 64; horizontal swipe saved without paging; no request left localhost. Log: `docs/evidence/issue-27/web-walkthrough-log.txt` (earlier build, before the status chip and tap fixes; its `save button selected: null` line reflects `aria-pressed` replacing `aria-selected` afterwards). |

Jest covers: palette contrast ratios against the review, For You mix, Beats only beats, Demos only demos, snap-pager props, like by button and double tap on both post types, swipe and flick saves, repeat save, demo without save, accessibility actions and states, no `fetch` call, retryable error recovery, denied and empty states, and the `DataContext` overlay rules.

## Not verified

- Real iOS device or simulator (the Mac-only path); the `touchAction`, `maxDistance` and scroll-lock choices target Android and web and should be checked on iOS before beta.
- A screen reader (TalkBack or VoiceOver) pass. Roles, states, values and custom actions are set and unit-tested, not heard.
- Real audio: playback and the progress bar are simulated.
- Jest still logs `act(...)` warnings from animation loops and async provider updates; they do not fail tests.

## Remaining work and next actions

1. Owner reviews product feel from the screenshots and video; collect feedback on save semantics, artwork, density and the tab-bar clash.
2. Controller review and integration onto the feature branch. Nothing was pushed.
3. Later issues: live adapter and real like/save writes, migrating the legacy Saved tab, beat detail and record routes to `Post` reads, audio, then extending the palette beyond the feed.
