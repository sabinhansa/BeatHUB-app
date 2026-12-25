# Frontend Architecture

BeatHUB is one Expo app for creators. Since lane U (owner direction, Dec 2026) everybody has the same kind of profile and the same app shell under `app/artist/*` (the folder keeps its historical name); the producer shell is gone and its old paths redirect (see `LEGACY_ROUTES` and `LEGACY_PREFIXES` in `src/navigation/routes.ts`). The stored `role` is kept only for live auth and nothing in the UI branches on it. Issue 32 is task 1 of the Night Volt redesign ([plan](management/FRONTEND_REDESIGN.md)). It added the theme, the app shell, the launch animation, the Welcome entry screen and route recovery, all described below. Issue 39 retuned the theme and primitives to the owner's TikTok density direction (one system font, nothing above 17 sp, 40 dp pills, a thin tab bar) and simplified Welcome, the tab bars, the headers and route recovery. Issue 33 (task 2 v3) applied the PM TikTok review ([review](management/TIKTOK_UX_REVIEW.md)): two tabs per role, a one-CTA Welcome, Profile settings, and the TikTok-like feed and post hub described in [Feed and post hub](#feed-and-post-hub-issue-33). Issue 34 (task 3A v3) rebuilt Profile, Beat detail, Record, Demo detail and Feedback in the same density: see [Profile, Beat, Record, Demo and Feedback](#profile-beat-record-demo-and-feedback-issue-34). Tasks 2, 3A and 3B build on the [route map](#route-map) and the [Night Volt theme and primitives](#night-volt-theme-and-primitives). Treat those two sections as their contract.

## Route map

The app uses expo-router, so each file under `app/` is a route. To navigate, call the helpers in `src/navigation/routes.ts` (`ROUTES`, `roleHome`, `roleProfile`, `beatRoute`, `recordRoute`, `demoRoute`, `postRoute`, `beatEditorRoute`, `newVideoRoute`) instead of writing paths as string literals. `__tests__/routing.test.ts` fails if a screen hard-codes a retired path.

| Route | File | Screen | Owner (redesign) |
| --- | --- | --- | --- |
| `/` | `app/index.tsx` → `src/components/welcome/WelcomeScreen.tsx` | Welcome / demo entry. A restored session that has a role redirects to that role's home. `?role=artist\|producer` silently picks the role. | Task 1 |
| `/sign-in`, `/code`, `/create-profile` | `app/sign-in.tsx`, `app/code.tsx`, `app/create-profile.tsx` → `src/components/auth/` | Live mode only: email, six-digit code, first-time profile. Never reached in fixture mode. | Issue 42 |
| `/account`, `/delete-account` | `app/account.tsx`, `app/delete-account.tsx` → `src/components/account/` | Live mode only, from Settings: sign-in details, sign out on all devices and [account deletion](accounts.md#deleting-an-account). |
| `/artist/feed` | `app/artist/feed.tsx` | Artist **Home** tab: the feed | Task 2 |
| `/artist/profile` | `app/artist/profile.tsx` → `ProfileScreen` | Profile tab, shared with the producer. `?tab=saved` opens Saved. | Task 3A (done, issue 34) |
| `/post/[id]` | `app/post/[id].tsx` → `BeatDetailScreen` | The hub's **Open details**. It is Beat detail: a demo post shows its source beat. `PostDetailsScreen` was removed in issue 34. | Task 3A (done, issue 34) |
| `/beat-editor?id=` | `app/beat-editor.tsx` | Beat Editor, formerly Submit. Opens over the tabs from the Create menu (Post a beat) or a Profile beat draft. Without an `id` it starts a new draft. | Lane U |
| `/shop/*` | `app/shop/` → the screens of `app/artist/shop/`, wrapped in `overTheApp` | A listing, storefront, checkout, order, purchase or Post to Shop opened from a post, chat, profile, notification or the Create button. On top of the tabs, so going back returns there. `useShopRoutes` picks these or the tab's own, `/artist/shop/*`. | Lane D |
| `/profile/[id]` | `app/profile/[id].tsx` → `ProfileScreen` (`profileId`) | Anyone's public Profile, read-only: Posts and Shop tabs, Follow (optimistic, pulse) and Message (`/artist/messages/with/<id>`). Opened from creator names in the feed, Beat and Demo detail, the listing producer line and the storefront header. | Lane U |
| `/response/[id]` | `app/response/[id].tsx` | One response on one of your beats (moved from `/producer/response/[id]`). | Lane U |
| `/beat/[id]` | `app/beat/[id].tsx` → `BeatDetailScreen` | Beat detail | Task 3A (done, issue 34) |
| `/record` | `app/record/index.tsx` → `PickBeatScreen` | Pick a beat: the first step of Create > Record a demo. Saved beats first, then new ones, with search and a preview on each row. Picking replaces the route with `/record/[id]`. | Look |
| `/new-video` | `app/new-video.tsx` → `VideoFlow` | [Post a video](media-pipeline.md#posting-a-video). `beatId` starts it with a beat. A task without swipe back, so a video in progress is not lost. | Video |
| `/record/[id]` | `app/record/[id].tsx` → `RecordScreen` | Record on this beat | Task 3A (done, issue 34) |
| `/demo/[id]` | `app/demo/[id].tsx` → `DemoDetailScreen` | Demo detail | Task 3A (done, issue 34) |
| `/admin` | `app/admin.tsx` | Beta Review: tester-flagged local queue, producer only | Task 3B |
| Any other path | `app/+not-found.tsx` | Redirect for a retired path, otherwise route recovery | Task 1 |

The two role shells:

- `app/artist/_layout.tsx` is a `Tabs` layout with **Home** (the `feed` route) and **Profile**. There is no Saved or Create tab (PM TikTok review): Saved lives in Profile, and Record starts from a post or a draft.
- There is no producer shell (lane U). The Beat Editor, public profiles and responses are root stack routes pushed over the tabs.
- Both layouts check the session first. With no session or no role they redirect to `/`, and a user with the other role is sent to that role's home. Until `DataContext` is ready they show `LoadingState`, or `RepositoryError` if loading fails.
- The tab glyphs are BeatHUB's own drawings (`tabGlyphShapes.ts`, drawn by `TabGlyphs.tsx`). The Profile tab shows your photo, or your initial, in a circle outlined in blue.
- Both tab bars use `NightVoltTabBar` (`src/components/navigation/TabBar.tsx`) with `ARTIST_TABS` or `PRODUCER_TABS`. To add or rename a tab, edit those arrays and the matching route file.
- The Submit and Responses tabs no longer exist.

Feedback is a short bottom sheet (`FeedbackProvider`), not a route. It opens from the Profile **Settings** sheet (`src/components/profile/ProfileSettingsSheet.tsx`, shared by both Profiles), which also holds the demo role switch that used to be on Welcome and **Sign out**.

### Retired routes and recovery

`app/+not-found.tsx` passes the path to `resolveLegacyRoute(pathname, params, role)`. If the path is a retired route, the screen redirects to its replacement and keeps only the params listed below. Otherwise it shows `RouteRecovery`: one short centred message ("Page not found", the failed path in 12 sp) and one volt text button, **Home** (`roleHome`, or Welcome when signed out). System Back covers going back. When an item is missing, the detail screens show `RouteRecovery` with their own title and message (`beat-not-found`, `record-not-found`, `demo-not-found`).

| Retired path | Redirects to | Params kept |
| --- | --- | --- |
| `/login`, `/welcome` | `/` | `role` (only `artist` or `producer`) |
| `/role-select` | the role's Profile, where the role switch now lives (Welcome when signed out) | `role`, only when the target is Welcome |
| `/artist/saved`, `/artist/create` | `/artist/profile` (issue 33 removed both tabs) | none |
| `/onboarding` | `/` | none |
| `/producer`, `/producer/studio`, `/producer/profile`, `/producer/dashboard`, `/dashboard`, `/studio` | `/artist/profile` (Studio folded into Profile) | none |
| `/producer/shop/*`, `/producer/response/<id>` | `/artist/shop/*`, `/response/<id>` (prefix kept) | all query params |
| `/producer/submit`, `/submit`, `/producer/beat-editor` | `/beat-editor` | `id` (so edit deep links still work) |
| `/feed` | `/artist/feed` | none |
| `/saved`, `/create` | the role's Profile (Welcome when signed out) | none |
| `/responses`, `/producer/responses` | `/artist/profile` | none |
| `/profile`, `/home` | the role's Profile or home (Welcome when signed out) | none |
| `/beat`, `/demo`, `/post` without an id | the role's home | none |

Matching ignores letter case, trailing slashes, doubled slashes and query strings.

## Launch and entry

| Case | Animation | Destination |
| --- | --- | --- |
| Cold start: the first time the root mounts in this JS process | `spin`. The Play B mark spins once while it swipes up into the logo lockup, and the BeatHUB wordmark swipes in. This takes about 1 s and runs on the UI thread (Reanimated). A 220 ms fade then reveals the destination. | The role's home if the stored session has a role, otherwise Welcome |
| Cold start with Reduce Motion on | `fade`. The mark does not move. It fades out over 260 ms. | Same as a cold start |
| Warm resume: returning from the background, or the root remounting after the launch already played | No animation | No change |

- **Where the code lives.** The decisions are pure functions in `src/launch/launchDecision.ts` (`launchMotion`, `launchDestination`, `launchHandoffReady`, `isColdStart`, `markLaunchPlayed`), tested in `__tests__/launch-and-routes.test.ts`. `LaunchGate` in `app/_layout.tsx` draws `LaunchOverlay` (`src/components/launch/`) on top of the navigator.
- **When the overlay hands off.** It waits until `launchHandoffReady` is true: the session has loaded and `DataContext.loadedUserId` matches the restored user, or the data load failed. This avoids flashing a loading screen during the hand-off.
- **Native splash alignment.** The native splash draws `splash-image.png` at `imageWidth` 280 on `#0F0A1A`. The overlay's first frame shows `play-b-mark.png` at 140 dp, which is the centre half of the same image, so the mark doesn't jump.
- **Reduce Motion fade.** The final fade uses `ReduceMotion.Never` because it is already the Reduce Motion alternative. Without it, Reanimated would skip the fade.
- **Expo Go.** Expo Go shows its own loading card instead of the native splash and doesn't support `SplashScreen.setOptions`, so the layout skips that call there.

Welcome replaces the old Login, Role Select and onboarding slideshow. Since issue 33 (PM TikTok review) it is one centred column in empty dark space:

- the Play B mark (56 dp, no wordmark);
- one sentence, "Find a beat and make it yours." (14 sp, secondary);
- one 40 dp volt pill, **Enter demo**, 240 dp wide. It enters the local demo identity (`DEMO_USER`, or the stored user if a session has lost its role), which its accessibility hint names. It calls `loginAs(identity, role)`, marks onboarding as seen and replaces the route with `roleHome(role)`: Home for a fresh demo, so Home is one tap after the splash. The role is `?role=` when a legacy link carries one, else the stored role, else artist. The role picker lives in Profile > Settings.

A returning demo still opens its role home with no tap (`launchDestination`).

### Tapping the active tab

`useScrollToTopOnTabPress(toTop)` (`src/navigation/`) runs when the tab you are already on is tapped. Home, Shop, Messages and Profile use it to go back to the top. On a pushed screen the same tap goes back to the tab's first screen, which the stack does itself.

Form fields are filled with `color.panel` and have no outline; the border shows only for an error. Fields inside a panel card use `color.canvas`.

## State management
`AppContext` holds only the mock session, the role and short-lived playback and navigation state. `DataContext` exposes the repository-backed beats, saved state, demos, submissions, feedback and analytics. It also exposes `ready`, `error` and `loadedUserId`, the user the loaded data belongs to. `MockRepository` is the current adapter. A Supabase adapter can replace it without changing screens.

Persistence stores typed JSON values through `@/src/utils/storage`. New keys use the `bh.v2.*` prefix. Values under the old `bh.*` keys are migrated once into per-user records.

Two more app-wide providers live at the root (`app/_layout.tsx`):
- `ToastProvider` → `useToast().showToast(message, type)`
- `FeedbackProvider` → `useFeedback().openFeedback()`

## Provider tree (root layout)
`GestureHandlerRootView › KeyboardProvider › SafeAreaProvider › BottomSheetModalProvider › AppProvider › DataProvider › ToastProvider › FeedbackProvider › (Stack, LaunchGate)`

## Night Volt theme and primitives

All colours and other design tokens come from `src/theme/` (`tokens.ts`, `typography.ts` and `contrast.ts`, re-exported from `index.ts`). Screens never use raw hex values. Use flat fills only: no glow, bloom or decorative gradients. The one allowed gradient protects text over artwork, and it ends at the 70% scrim.

**Accents (Dec 2026).** Blue leads. `src/theme/accents.ts` adds a wider set beside it, and `color` names the ones with a job:

| Role | Colour | Use |
| --- | --- | --- |
| `record` | coral | The record button, every mic, demo news |
| `like` | pink | Liked hearts and like news |
| `money` | lime | Prices in lists, buying and paying, sales (`Button` variant `money`) |
| `keep` | amber | Saves, deals and offers |

Filters, sorting and lists use the whole set as labels: `listingAccent[type]` for what is sold and `wordAccent(word)` for genres and moods, through `Chip`'s `accent` (a dot while off, the fill while on). Accents are flat, always sit beside an icon or a word, and carry black ink at 7:1 or better, which `__tests__/theme-contrast.test.ts` checks. The table below lists the older roles.

| Role (`color.*`) | Value | Use |
| --- | --- | --- |
| `canvas` | `#0F0A1A` | App, stack, tab and tab-bar backgrounds, system bars, splash, adaptive icon background |
| `panel` | `#1B1429` | Inputs, list rows, chips and the segmented track |
| `overlay` | `#151021` | Sheets, toasts and opaque controls over artwork |
| `text` / `textSecondary` | `#FAF7FF` / `#CBBFDB` | Text on dark surfaces. `text` is also the selected-segment fill. |
| `outline` | `#8D7C9F` | Captions, placeholders, unselected tab icons and labels, the hairline on secondary pills (at least 4.5:1 on every surface) |
| `divider` | `#2A2140` | Decorative separators only (the tab bar's top hairline). Never the only border of a control. |
| `primary` / `onPrimary` | `#CCFF00` / `#0F0A1A` | The one main action per screen, link text, active toggles. Always add an icon, bar or label so colour isn't the only cue. |
| `accent` / `onAccent` | `#8E2DE2` / `#FFFFFF` | Occasional fills (avatars, callouts). Not for small text on dark surfaces (contrast below 4.5:1) |
| `error` / `onError` | `#FF9DA9` / `#0F0A1A` | Errors, always with an icon and a message |
| `scrim` | `rgba(0, 0, 0, 0.70)` | Behind text and controls over artwork |
| `artText` / `artTextSecondary` | `#FFFFFF` / `#E5D9F5` | Text over artwork, on the scrim or with a 1 dp soft shadow (never a box) |

### TikTok density (issue 39)

The owner asked for "a lot simpler", with TikTok's font, sizing and buttons, so content is the hero and chrome nearly disappears. These are the final numbers. They live in `tokens.ts` and `typography.ts` only.

**One font family: the platform system sans** (Roboto on Android, SF Pro on iOS). It has true regular, medium and semibold weights. It needs no download or font load, so it never flashes. It follows the OS text-size setting, and it is the neutral sans TikTok-style apps use. Space Grotesk and DM Sans are retired. The BeatHUB wordmark logotype (launch lockup, `BrandMark`, `Wordmark`) is the same system sans at weight 900 (`brandFont`, `brandWeight`) with tight tracking, "Beat" in white and "HUB" in volt; no face is bundled. Readable text never sets `fontFamily`; emphasis comes from `weight.regular` (400), `weight.medium` (500) or `weight.semibold` (600). Text is never uppercase or letter-spaced.

| Text style (`textStyles`) | sp / line | Weight | Use |
| --- | --- | --- | --- |
| `title` | 17 / 22 | semibold | Screen title in a slim header. The largest text in the app. |
| `heading` | 15 / 20 | semibold | Post title, username, section and sheet headings, state titles |
| `body` | 14 / 19 | regular | Body copy |
| `bodyStrong` | 14 / 19 | medium | Emphasised body, unselected segment labels |
| `label` | 14 / 18 | semibold | Button and selected-segment labels |
| `caption` | 13 / 17 | regular | Captions, state messages. `sm` buttons and chips use 13 sp. |
| `meta` | 12 / 16 | regular | Secondary metadata, failed paths |
| `count` | 11 / 14 | medium | Counts under icons, quiet tags (`BetaBadge`) |
| `tab` | 11 / 14 | medium (semibold when selected) | Tab bar labels (PM review: 11 sp) |
| `postTitle` | 16 / 21 | semibold | Feed post title (PM review). `fitPostTitle` steps it to 14 sp. |
| `row` | 15 / 20 | regular | Sheet and list row labels (post hub, Settings) |

`TYPE_SCALE` is `[11, 12, 13, 14, 15, 16, 17]` since issue 33 (the 10 sp tab label is gone, the 16 sp post title is added). The raw `fontSize` keys are `xs` 11, `sm` 12, `base` 13, `md` 14, `lg` 15, `post` 16 and `xl` 17. The legacy keys `2xl` to `5xl` are deprecated and capped at 17, so screens that tasks 2, 3A and 3B have not rebuilt shrink automatically. `wordmarkStyle` (32 sp brand font) is only for the launch lockup, and it is not an `AppText` variant.

`fitTitle(title, maxSize = 15)` steps titles to the scale: up to 32 characters is 15 sp, and anything longer is 14 sp, the PM's floor. It clamps to two lines, and the full title goes to the accessibility label and the post hub. The feed uses `fitPostTitle(title)`: 16 sp up to 28 characters, 14 sp beyond, two lines.

| Layout token | Value | Notes |
| --- | --- | --- |
| `layout.minTouch` | 44 dp | Every control, even when its glyph or pill is smaller (`hitSlop` makes up the rest) |
| `layout.buttonHeight` / `buttonHeightSm` | 40 / 32 dp | Primary pill / compact pill, chip and segment |
| `layout.tabBarHeight` | 52 dp | Above the bottom inset (PM review). Each tab is at least 48 dp wide and 52 dp tall. |
| `layout.tabIconSize` | 24 dp | Tab glyphs (PM review: 22 to 24) |
| `layout.headerHeight` | 44 dp | Slim header |
| `layout.iconSize` / `iconSizeSm` | 26 / 16 dp | Bare icon buttons and tab icons use 24 to 28. Glyphs inside pills and rows use 16. |
| `layout.gutter` | 16 dp | Screen edges |
| `layout.headerIcon` | 24 dp | Back, close and every right-side action on headers and sheet title rows (44 dp target) |
| `layout.inlineIcon` | 20 dp | Glyphs inside rows, cards and fields |
| `layout.scrollEnd` | 48 dp | Space after the last item of every scrolling screen, above the tab bar or home indicator |
| `avatar` | 24 / 32 / 40 / 52 / 72 / 88 dp | `meta` byline, `sm` header and comments, `md` people lists, `lg` inbox, `xl` conversation top and a creator's Shop, `hero` profile |
| `layout.controlBorder` | 1 dp | The few borders left (the secondary pill) |
| `spacing` | 4, 8, 12, 16, 24, 32, 48 | Rhythm between elements is 8, 12 and 16. `Screen` pads 12 vertically and spaces children 12 apart. |
| `radius` | 4, 8, 12, 16 (sheet top), pill | |
| `motion` | `fastMs` 150, `baseMs` 200 | UI motion stays within 150 to 250 ms. The launch timings are unchanged. Reduce Motion is respected. |
| `feedLayout` | see [Feed and post hub](#feed-and-post-hub-issue-33) | Every feed overlay, rail, gesture and hub number, in the same token file |

`src/theme` also exports `nightVolt` (the owner's raw palette), `contrast`, `luminance` and `overBlack`.

The old `colors` object remains only as a deprecated alias. Every key maps to a Night Volt role. `__tests__/theme-contrast.test.ts` checks:

- the owner's exact values;
- every text and border pairing on canvas, panel and overlay;
- labels on filled roles;
- the scrim over pure white artwork;
- the thin chrome: tab labels on canvas, both segment states and volt link text.

`__tests__/density.test.tsx` fails if a token leaves the spec (scale, weights, 44 dp, tab bar 48 to 52, pill 36 to 40, icon 24 to 28, gutter 12 to 16). It renders every primitive and fails if any text is off the scale, uses another weight or is uppercase, or if any button, tab or radio has a touch target under 44 dp. It also scans the `ui`, `navigation`, `welcome`, `profile` and `feed` sources for hard-coded off-scale sizes, caps and glyphs above 28 dp.

Primitives (`src/components/ui`; import them from the folder's index):

| Primitive | Contract |
| --- | --- |
| `Screen` | A canvas page. Takes safe-area `edges` (tab screens pass `["top"]`), optional `scroll`, a `padded` gutter (16 horizontal, 12 vertical, 12 between children) and a pinned `footer` for the primary action. |
| `Header` | Slim 44 dp row: optional back chevron (`onBack`), a 17 sp one-line title and a `right` slot (icon buttons or a small text button). No border. `inset` pads the top safe area. The legacy `AppHeader` renders through it, and its `showBeta` and `showLogo` are now no-ops. |
| `AppText` | Takes a `variant` (a `textStyles` key) and a `tone` (`default`, `secondary`, `muted`, `primary`, `onPrimary`, `error`, `art`, `artSecondary`). Screen readers announce `title` and `heading` as headers. |
| `ClampedTitle` | Sizes with `fitTitle` (15 then 14 sp), clamps to two lines and uses the full title as the accessibility label. |
| `Button` | A compact pill. Variants: `primary` (volt fill, dark 14 sp semibold label; one per screen), `secondary` (quiet pill filled with `color.raised`, no outline), `ghost` (plain white text), `link` (plain volt text, for a lone text action), `danger` (plain error text). Sizes: `md` 40 dp, `sm` 32 dp with a 13 sp label, and `lg`, a legacy alias of `md`. Vertical `hitSlop` lifts each to 44 dp. Options: `icon` (16 dp), `iconAfter`, `loading`, `disabled`, `fullWidth`, `accessibilityHint`. Gives a light haptic on native. `ActionButton` is the old name, where `fullWidth` means `flex: 1`. |
| `IconButton` | A bare glyph with no container (24 to 28 dp, default 26), a 44 dp target (`targetSize` raises it; the feed rail uses 48) and an optional 11 sp `count` beneath, inside the target. `label` is required; `accessibilityValue` speaks a count. `active` swaps to `activeIcon`, tints it volt and is exposed as selected. `tone="art"` draws white glyphs and counts with a soft 1 dp shadow for use over artwork. The legacy `src/components/IconButton` renders through it. |
| `ActionRail` | A right-side column of art-tone `IconButton`s at 28 dp, 12 dp apart. The feed does not use it: the PM review limits the feed rail to Like and More at 24 dp in 48 dp targets, 8 dp apart (see `FeedPostCard`). |
| `Segmented` | A compact one-of-many switch: 32 dp segments in a 36 dp panel pill. The selected segment has a white fill and dark semibold text, so the screen's single volt fill stays the primary action. Each segment is a checked radio inside a labelled radio group, with a 44 dp target. |
| `SearchField` | The one search field: a 44 dp panel pill with a magnifier and a clear button. |
| `FooterBar` | The pinned bar for a screen's main action. Content dissolves into it through an eased fade, so it needs no rule. |
| `Chip` | A 32 dp pill with a 13 sp label and no border, on a panel fill. When selected it has a volt fill plus a check or icon. Its `role` is `button`, `radio` or `tab`, and screen readers hear it as selected or checked. |
| `ModalSheet` | Issue 33. The compact bottom sheet for the post hub and Profile Settings. It is a native `Modal`, so system Back closes it and assistive tech stays inside (`accessibilityViewIsModal`, `onAccessibilityEscape`). 70% scrim, 16 dp top corners, a 32 × 4 handle that is also a labelled **Close** button (44 dp target). Closes on swipe down (80 dp or 800 dp/s), scrim tap, the handle or Back. Opens in 200 ms and closes in 150 ms, instantly with Reduce Motion. `onDismissed` fires after it has gone so callers can return focus. Props: `visible`, `onRequestClose`, `onDismissed`, `label`, `testID`. |
| `SheetRow` | Issue 33. One sheet action: a 22 dp glyph and a 15 sp regular label in a 48 dp full-width row, no box. `active` tints the glyph volt (always with a changed label); `tone="danger"` for Log out. |
| `Sheet` | A bottom sheet with a ref (`SheetHandle`) that has `present()` and `dismiss()`. It sizes to its content up to 90% of the window over a 70% black backdrop, with 16 dp top corners, a 15 sp title and a bare close glyph. Close it by swiping down, tapping the backdrop or using the labelled Close button. `onDismiss` lets the caller return focus, and `scrollable` handles long content. It follows the system Reduce Motion setting. |
| `EmptyState`, `ErrorState`, `LoadingState` | Small centred states: a bare 28 dp glyph, a 15 sp title, a 13 sp message and up to two compact actions. `ErrorState` announces itself to screen readers as an alert. `LoadingState` is a small spinner with a 12 sp label. `fill` makes the state take the whole screen. |
| `BrandMark` | The Play B mark. The wordmark is off by default and is a fixed-size logotype when shown. Use it once per screen at most. |
| `NightVoltTabBar` (`src/components/navigation`) | A thin bar on canvas with a hairline top: a 52 dp body plus the system inset, artist Home, Shop, a centre Create button (a menu: Record a demo, Post to Shop) and Profile; producer Studio and Profile. 24 dp icons and 11 sp labels, each tab at least 48 dp. One small shared volt indicator slides to the selected tab, whose icon crossfades to the volt filled variant with a semibold white label (motion: [motion.md](motion.md)); unselected tabs have outlined icons and medium labels in `outline`. Labels scale up to 1.5×. |
| `RouteRecovery` (`src/components/navigation`) | The missing-route and missing-item screen described above. |

The older shared components `EmptyState`, `RepositoryError`, `Logo`, `ActionButton`, `AppHeader`, `IconButton` and `BetaBadge` (now a quiet dot and 11 sp label with no box) render through these primitives. The rest pick up the density through the capped `fontSize` keys and the `colors` alias until the task that owns them rebuilds them: `StatCard`, `TagPill`, `BeatCover`, `BeatCard`, `SavedBeatRow`, `ProducerBeatRow` (its metrics row now wraps at large text), `MockUploadBox`, `WaveformVisualizer`, `ToastProvider`, `FeedbackProvider` and the feed's `RailButton` and `FeedHeader`.

## Profile, Beat, Record, Demo and Feedback (issue 34)

**Look refresh (Dec 2026).** Where the older notes below differ, this list wins. The patterns behind it are in [ux-patterns.md](research/ux-patterns.md).

- **Profile:** the handle is the header title and the avatar sits beside the stats, so posts start higher. Drafts shows only when there are drafts; Create holds Post a beat.
- **Beat and Demo detail:** the footer is Record and License with its starting price (`licenseLabel`). A chip appears only for something else the post links, such as a kit. Landscape clips get a 16:10 hero (`isWidePost`).
- **Beat listing:** one play control, and **Record over it first** under the player when the recorder can open that beat.
- **Edit profile:** one line says what stays on the phone.


Task 3A v3 rebuilt the artist and shared screens in the TikTok density: content first, one primary pill per screen, bare icon buttons, dividers and space instead of boxes, and no new tokens (every size comes from `textStyles`, `layout` and `spacing`). Each screen has loading, empty and error states and a Back or Home action, so no control is a dead end.

| Screen | What it holds |
| --- | --- |
| `ProfileScreen` (`src/components/profile/`) | The one Profile everybody has (lane U), on `/artist/profile` and read-only on `/profile/[id]`. Header: avatar, name, `@handle` (no role label), followers / following / plays, bio, Edit profile and Share profile (public: Follow and Message, Share in the header), the Listen on music links. Tabs with one sliding indicator: **Posts** (beats and demos together, newest first, 3-column grid), **Shop** (their listings, with a Your store row that opens the storefront; empty: Post to Shop), and on your own profile **Saved** and **Purchases**. Your own Posts tab starts with a Drafts row: a Post a beat chip (Beat Editor), unpublished beats (Beat Editor) and demo drafts (Demo detail). Settings holds Music links, Give feedback, Beta Review (tester flag) and Sign out; there is no role switch. Data: `getProfile`, `profilePosts`, `isFollowing` / `setFollowing` on `useData()` (`src/repositories/profileRepository.ts`). |
| `ProfileSettingsSheet` | **Music links**, **Give feedback**, **Beta Review** (tester flag only), **Sign out**. |
| `FeedbackProvider` | One `ModalSheet`: a message field and **Send** (disabled while empty). **Send** goes through `submitFeedback` to the server on a live session ([Feedback](feedback.md)) and onto this device in the offline demo, then shows "Thanks, got it." with **Done**. A failure shows one line and **Try again** and keeps the message. |
| `BeatDetailScreen` (`src/components/beat/`) | Slim header (Back, one Save bookmark for feed beats), 4:3 artwork up to 280 dp, a 15 sp title (14 sp when long, two lines), creator, one metadata line ("146 BPM · D♯ minor · Drill"), a compact **Demos** list and one 40 dp pill, **Record on this beat**. Your demos open Demo detail; sandbox demos are plain rows. No similar-beat carousels, licensing or download placeholders. A demos failure keeps the beat and shows **Try again** beside the list. |
| `RecordScreen` (`src/components/record/`) | The beat as a 56 dp thumbnail and a title over a centred timer, a 20-bar level meter placeholder and a status line. One action per stage: **Start recording**, then **Stop**, then **Keep take** (with **Retake** as a plain text button). A take stops itself at 60 seconds (`MAX_TAKE_SECONDS`, the M1 demo limit). **Keep take** saves a draft and opens it in Demo detail; a failed save shows one line and **Try again**. The meter holds still with Reduce Motion. The take is simulated: no microphone or audio module yet. |
| `DemoDetailScreen` (`src/components/demo/`) | The take's title, creator and length, a bare Play/Pause icon with a progress line and clock (simulated), an **Open beat** link, the notes, and two actions: **Post demo** (drafts only, primary) and **Edit** (secondary). Edit shows the notes field with **Save edits** and **Cancel**. A failed save shows one line and keeps the editor open. |
| `DetailState` (`src/components/beat/StatePanels.tsx`) | The shared whole-screen loading, not-found ("Beat not found" or "Demo not found" with **Home**) and error ("Couldn't load this" with **Try again** and **Go back**) states, all under a slim header with Back. |

`useBeatInfo(id)` (`src/hooks/useBeatInfo.ts`) resolves a beat through `DataContext`: the sandbox feed post first (a demo id resolves to its source beat), then the prototype catalogue that older demos and producer beats still use. `network` is an error with retry; anything else unknown is not found. `useSimulatedPlayback` is the shared stand-in player, like `feedPlayer`.

Legacy `/saved`, `/create` and `/role-select` redirect as listed under [Retired routes](#retired-routes-and-recovery). `__tests__/profile-screen.test.tsx`, `beat-detail.test.tsx`, `record-screen.test.tsx`, `demo-detail.test.tsx` and `feedback-sheet.test.tsx` cover each screen's states and recovery; `artist-walkthrough.test.tsx` runs the whole walkthrough through the real route files. The shared harness is `__tests__/support/providers.tsx`. `jest.setup.js` now mocks `react-native-keyboard-controller` for every test.

## App icon and splash assets

`frontend/scripts/generate-app-icons.js` generates the icons from the approved `design/app-icon/play-b-volt.svg`. It is a Node script with no dependencies: `yarn icons` writes the files and `yarn icons:check` compares them. It writes into `assets/images/`:

- `icon.png`: 1024 px, opaque;
- `adaptive-icon.png` and `splash-image.png`: 1024 px, the mark on a transparent background, inside the Android safe circle;
- `play-b-mark.png`: 512 px, the centre half of the image, transparent;
- `favicon.png`: 48 px, opaque.

The script only understands what this SVG uses (straight path segments, nonzero and evenodd fills, one stroke) and throws an error on anything else.

`__tests__/app-icons.test.ts` re-renders every asset and requires byte-identical output. It also checks the `app.json` settings:

- the icon path;
- adaptive icon and splash backgrounds of `#0F0A1A`;
- the splash `imageWidth` of 280;
- `userInterfaceStyle: dark` and the root `backgroundColor`;
- the light status bar;
- the `expo-system-ui` plugin.

## Repository boundary

Screens use `DataContext`; only `src/repositories/mockRepository.ts` imports seed data. The adapter covers feed/detail queries, saved-state mutation, demos, producer catalog CRUD, submission review, feedback and analytics. `src/services/supabaseClient.ts` remains the future integration point.

### M1 sandbox adapter

`src/contracts/m1.ts` holds the Technical Lead's pinned M1 types. `SandboxRepository` (`src/repositories/sandboxRepository.ts`) exposes `getSession`, `listPosts`, `getPost` and `listDemosForBeat`. `DataContext` surfaces them as `sandboxSession`, `listPosts`, `getPost` and `listDemosForBeat`, with retry of `network` errors only. `src/repositories/index.ts` is the only place that selects an adapter (`EXPO_PUBLIC_BEATHUB_DATA_SOURCE`, default `fixture`); `DataProvider` also accepts a `sandbox` prop for tests. The live adapter is described in [Live sandbox adapter](#live-sandbox-adapter-issue-19). The fixture adapter (`fixtureSandboxRepository.ts`, data in `src/data/sandboxFixtures.ts`) models signed-out, denied and per-tester states, deterministic cursors and injected network failures. Legacy screens still read the prototype `MockRepository` shapes.

## Fixture feed (issue #27)

`app/artist/feed.tsx` renders `FeedScreen` (`src/components/feed/`). It reads only through `DataContext`, so the live adapter replaces the fixtures without touching the screen. Nothing in the feed makes a network request, and cover URLs are never loaded: artwork is a deterministic placeholder derived from the post id (`FeedArtwork`, four bright and four dark looks on purpose; a demo shows its source beat's artwork). `useFeedLane(lane)` pages one lane through `listPosts` (page size 8), resolves each demo's parent beat with `getPost`, and exposes loading, empty, error (retry for `network` only) and load-more.

Fixtures (`src/data/sandboxFixtures.ts`) hold 24 beats, 12 demos and six fictional profiles with timestamps spread so For You interleaves beats and demos. Beats 13 and 22 and demo 5 carry very long titles (beat 22 also a long caption) so the title step and clamps are exercised; 11 beats use bright artwork and 13 dark. The seeded ordering invariants from #17 still hold.

## Feed and post hub (issue 33)

**Look refresh (Dec 2026).** The rail is Like, Comments, Save, Share and **Record**, whose filled disc opens the recorder on the post's sound (a demo uses its source beat). The product chip in the copy is the one way into the listing, so the rail no longer repeats Shop. **Follow** sits beside the creator's name until you follow them. A landscape clip plays whole over a dimmed blur of its own poster. Where the older notes below differ, this paragraph wins.


Issue 33 rebuilt the feed to the PM TikTok review. The artwork is the hero: three text lanes at the top, the post copy on the 70% bottom scrim, a rail of exactly two bare controls, a 2 dp progress line on the bottom edge, and nothing else over the artwork. Secondary actions and metadata live one tap away in the post hub.

| Piece | Role |
| --- | --- |
| `FeedScreen` | Owns the lane, the active post, the paused post, the hub and the focus registry. Takes `focused`, `bottomInset`, `initialLane` and `onOpenDetails` (the route passes navigation in). |
| `FeedLanes` | For You, Beats and Demos as one centred row of 14 sp text (`tablist` of `tab`s, 44 dp targets). Selected: white semibold with a 16 × 2 dp white underline. Others: medium in `artTextSecondary`. Soft 1 dp text shadow, no box. |
| `FeedPager` | One post per vertical swipe (`pagingEnabled`, with `snapToInterval` and `disableIntervalMomentum` on Android only, fixed `getItemLayout`), reports the active post, freezes paging while a hold is in progress. Render window of 3 (`windowSize`), `removeClippedSubviews` and memoised cards keep paging at 60 fps. |
| `FeedPostCard` (memo) | Full-bleed artwork as the gesture surface and accessible Play / Pause control; creator, title and caption on the scrim; the Like and More rail; the paused glyph; the double-tap heart; the progress line. |
| `PostHubSheet` | The hub, on `ModalSheet`. |
| Post details | `/post/[id]` is Beat detail since issue 34 (see below). |
| `src/feed/playback.ts` | `feedPlayer` (one player: starting a post stops the previous one) and `audiblePost(active, paused, focused)`. |
| `src/feed/postText.ts` | `creatorLine`, `metadataLine`, `tagLine`, `shareMessage`: the exact copy, pure and tested. |
| `src/feed/focus.ts` | `focusOn(view)`: screen-reader focus (native) or DOM focus (web). |

### Numbers (`feedLayout` in `src/theme/tokens.ts`)

All values are BeatHUB design targets from the PM review, not measured TikTok values.

| What | Value |
| --- | --- |
| Lane labels | 14 sp (`bodyStrong`; semibold when selected), 44 dp row under the status bar, underline 16 × 2 dp |
| Top scrim | 70% black from the top through the lane row, fading to clear over 24 dp |
| Post copy | Starts 16 dp from the left; bottom padding 12 dp + 2 dp progress line above the tab bar; right padding 68 dp (48 rail + 12 inset + 8 gap) |
| Creator | 13 sp semibold, one line. A demo reads "Artist · on Source Beat". |
| Title | 16 sp semibold (`postTitle`), 14 sp past 28 characters (`fitPostTitle`), two lines max |
| Caption | 13 sp regular, one line. The full caption is in the hub. |
| Bottom scrim | 48 dp fade into 70% black behind the copy |
| Rail | Like above More, 24 dp glyphs, 48 × 48 dp targets, 8 dp gap, 12 dp right inset, bottom aligned with the copy. One 11 sp count, inside Like's target. |
| Paused glyph | 28 dp play glyph, centred, only on the active post while paused |
| Double-tap heart | 28 dp volt heart scaled to 1.6×: 150 ms in, 250 ms out after 200 ms. Reduce Motion: no scale, a plain fade. |
| Progress line | 2 dp, white on 20% white, on the bottom edge of the active post (right above the tab bar) |
| Gestures | Hold 450 ms (10 dp slop), double tap within 250 ms (24 dp slop), single tap 10 dp slop |
| Hub | 48 dp rows, 22 dp glyphs, 15 sp labels; closes on an 80 dp drag or an 800 dp/s flick |

No metadata (BPM, key, tags, counts other than the like count) is shown on the post; it is in the hub and on details.

### Gestures and playback

- **One outcome per touch.** The artwork's gesture is `Gesture.Exclusive(hold, doubleTap, singleTap)`: a hold wins over taps and a double tap wins over a single tap. Vertical drags are left to the list, and the taps fail after 10 to 24 dp of movement, so a swipe is never also a tap.
- **Swipe** moves exactly one post. **Single tap** pauses or resumes. **Double tap** likes and never un-likes; the rail's Like toggles. **Hold** (450 ms) opens the hub: it freezes paging from touch-down (`onBegin`) until release (`onFinalize`), and it neither likes nor toggles playback. **More** opens the same hub. There is no horizontal save.
- **Playback.** `audiblePost` makes the active post audible unless it is paused or the feed is not focused (another tab or screen on top). `FeedScreen` drives `feedPlayer` from that one value, so when the pager settles on a new post the previous one stops first. A newly reached post always starts playing; opening the hub does not pause. The app has no audio module or bundled clips yet, so `feedPlayer` is a deterministic stand-in that records which post would be audible and the progress line is simulated; a real player plugs in behind `play`, `stop` and `current`.
- **Accessibility.** The artwork is one button labelled "Play <title>" or "Pause <title>" (selected while playing) with actions `activate` (play or pause), `like` and `more`. The copy is one text group with the full title and caption. Like exposes selected state and speaks its count as a value. Text follows the system size; only the lane labels cap at 1.5×.

### Post hub

`PostHubSheet` opens from a hold or More. Rows, in order: **Share**, **Save beat** (on a demo, **Save source beat**), **Report**, **Open details**. With a screen reader running, **Like** or **Unlike** is the first row (`useScreenReader`); otherwise Like stays in the rail only. Under the rows: a one-line status after an action (polite live region), a divider, then the full title, creator line, caption, tags and metadata in 12 to 15 sp.

| Row | Outcome |
| --- | --- |
| Share | `Share.share({ message: shareMessage(post, parent) })`: plain-text attribution, e.g. `"Last Train Out" by Ada Fixture (@fixture_ada), a beat on BeatHUB.` A demo adds its source beat and producer. Failure shows "Sharing isn't available here." |
| Save beat / Save source beat | `saveFromPost(id)`. The label becomes **Saved** or **Source beat saved** with a volt glyph; the status says "Saved to Profile." or "Source beat saved to Profile.", and a repeat says "Already in Saved." |
| Report | `reportPost(id)`. The label becomes **Reported**; the status says "Reported. Thanks, we'll take a look.", and a repeat says "Already reported." |
| Open details | Closes the hub, then calls `onOpenDetails(id)` (`/post/[id]`). |

Dismiss by swipe down, scrim tap, the handle's Close, or system Back. After the sheet has gone, `focusOn` moves focus back to that post's artwork surface (the registry in `FeedScreen` maps post ids to mounted surfaces). Open details skips the focus return because it navigates away.

### Fixture action contract (`DataContext`)

Every feed action goes through `useData()`. State is in memory, per session, and is cleared on logout, account switch or denial with the rest of the session data. The adapter stays read-only per the M1 contract; a later issue swaps these overlays for real writes without changing screens.

| Call | Contract |
| --- | --- |
| `withViewerState(post)` | The post with this tester's local like and save applied; counts move by one. |
| `setPostLiked(id, liked)` | Sets (not toggles) the like on a known post. |
| `savePost(id)` | Beats only. Idempotent: `saved`, then `already_saved` (still one entry); `not_a_beat` for demos and unknown ids. |
| `saveFromPost(id)` | The hub's Save: a beat saves itself, a demo saves its parent beat (`beatId`). Returns `{ outcome, beatId }`. Same collection as `savePost`. |
| `unsavePost(id)` | Removes a save. |
| `savedPosts` | **The** saved collection: saved beats, newest save first. Profile > Saved lists it today; task 3A's Saved and Profile work must read it (and write through `saveFromPost` / `unsavePost`) rather than the legacy `savedBeatIds` / `toggleSave`, which belong to the old mock repository. |
| `reportPost(id)` | Local mock report: `reported` once, then `already_reported`; `not_found` for unknown ids. |
| `isReported(id)` | Whether this session reported the post. |

### Tests

`__tests__/feed-screen.test.tsx` covers the PM gates: three lanes with no box; exactly Like and More per post with one count and no Save, Share or play button; the rail and copy geometry; double tap likes once and does not toggle play; single tap pauses without liking; swiping stops the previous post and plays only the new one; a hold freezes paging, opens the hub and changes nothing else; More keeps playback; hub rows, Share text, idempotent Save, demo Save source beat, Report, Open details; focus returning to the post after the handle, scrim, Back and swipe dismissals; offline, error, denied and empty states. `__tests__/feed-post-card.test.tsx` covers the 16/14 sp step and two-line clamp, one-line creator and caption, metadata kept off the post, text scaling, the paused indicator and the fixture mix. `__tests__/data-context-feed.test.tsx` covers the action contract and `__tests__/profile-settings.test.tsx` the settings sheet. Issue 34 replaced the post-details and profile-saved tests with the Beat detail and Profile tests listed below.

## Live sandbox adapter (issue #19)

`src/repositories/liveSandboxRepository.ts` implements `SandboxRepository` over Supabase, behind the same boundary the fixtures use. It talks to the [#16 identity](sandbox-identity.md) and [#18 post](sandbox-media.md) RPCs and returns the pinned `m1.ts` shapes. Screens, `useFeedLane` and the feed are unchanged.

### Configuration

| Variable | Meaning |
| --- | --- |
| `EXPO_PUBLIC_BEATHUB_DATA_SOURCE` | `fixture` (default, and what tests use) or `live`. Anything else throws. |
| `EXPO_PUBLIC_SUPABASE_URL` | API origin of the sandbox. Required for `live`; relative media URLs resolve against it. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (public by design). Required for `live`; selection throws if either is missing. |

`.env.example` lists them with placeholders. Put real values in the untracked `.env.local`. Never use a service-role key, password or token here. `selectSandboxRepository` in `src/repositories/index.ts` is the only selector, and loads the Supabase client only for `live`.

### Behavior

| Concern | Rule |
| --- | --- |
| Reads | `listPosts` calls `list_posts_v1(lane, cursor, page_limit)`, `getPost` calls `get_post_v1`, `listDemosForBeat` calls `list_demos_for_beat_v1`. Default page size 20; cursors pass through untouched. Rows are rebuilt field by field into `Beat` or `Demo`; a malformed row is `not_found` (not retryable). |
| Errors | The server's `not_invited`, `revoked`, `forbidden` and `not_found` messages pass through. `otp_expired` becomes `code_expired`. `42501` without a known message, an expired JWT and other 4xx become `forbidden`. `22P02` and `P0002` become `not_found`. Transport failures and 5xx become `network`, the only retryable code (`DataContext` retries it up to three times). |
| Sign-in | `auth.requestCode(email)` then `verifyCode(email, code)` (email OTP; #16 defines no separate invite-code flow). The address is trimmed and lowercased. `verifyCode` runs `sandbox_access_v1`, then reads `profiles`. An admitted user with no profile row gets `signed_out` plus `needsProfile() === true` until `createProfile` runs. |
| Profile | `createProfile` and `updateProfile` write `handle`, `display_name`, `role` and `avatar`, validating first (`ProfileInputError`: `invalid_handle`, `invalid_display_name`, `invalid_avatar`, `handle_taken`). |
| Denial | A denied `sandbox_access_v1`, or a read that returns `not_invited`, `revoked` or `forbidden`, discards the local session and remembers the code. `getSession` then returns `denied` and reads fail without touching the network. A fresh `requestCode` or `signOut` clears the memory. |
| Logout | `auth.signOut()` clears the local session and tokens and always completes locally. `DataContext.sandboxAuth.signOut`, `switchAccount` and `verifyCode` also clear cached posts, local likes and saves, and bump a session epoch so reads still in flight are dropped, never cached. A denial seen on any read does the same and sets `sandboxSession` to `denied`. |
| Media | Post `url`s are resolved to absolute against the API origin; a URL on any other origin becomes `null`, so the token never leaves the sandbox. `auth.mediaRequest(ref)` (`DataContext.mediaRequest`) returns `{ uri, headers: { Authorization: "Bearer <access token>" } }` from the current session, or `null`. The URL lives 60 seconds; refetch the post to renew it. Nothing logs or stores the token. |
| Token storage | The Supabase client persists its session through `src/services/secureSessionStorage.ts`: `expo-secure-store` in 1800-character chunks on native, memory only on web (the session is lost on reload rather than written to `localStorage`). |

### Tests

`__tests__/live-sandbox-repository.test.ts` (mocked client: mapping, error codes, denial, token handling, secure-store chunks, selection) and `__tests__/data-context-live-auth.test.tsx` (logout and revocation cleanup, in-flight drop, network is not a denial) run in `yarn verify`.

### Local live check

`__tests__/live-sandbox.integration.test.ts` is skipped unless `BEATHUB_LIVE_INTEGRATION=1`. It signs in as the seeded fictional testers through local Mailpit, pages all lanes, plays media with the bearer header, edits and restores a profile, and revokes then restores an invite. Start and seed the disposable stack as in [sandbox identity](sandbox-identity.md#disposable-local-verification) and [sandbox media](sandbox-media.md#disposable-verification), then run from the repository root in PowerShell:

```powershell
. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1
$env:BEATHUB_LOCAL_PUBLISHABLE_KEY = (supabase --workdir apps/web-dashboard status -o json | ConvertFrom-Json).PUBLISHABLE_KEY
node apps/web-dashboard/scripts/seed-sandbox-media.mjs
$env:BEATHUB_LIVE_INTEGRATION = "1"
Push-Location frontend; corepack yarn jest --runInBand __tests__/live-sandbox.integration; Pop-Location
Remove-Item Env:BEATHUB_LIVE_INTEGRATION, Env:BEATHUB_LOCAL_PUBLISHABLE_KEY
supabase --workdir apps/web-dashboard stop --no-backup
```

To run the app against the local stack, set `EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live`, `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54621` and the status key in `.env.local`. An Android emulator reaches the host at `http://10.0.2.2:54621` instead.

### Not yet verified

- **Sign-in and device run:** the sign-in screens and live feed landed in [issue 42](#device-entry-and-live-feed-issue-42). The tests cover them against a fake live adapter and the local playground. A real-device run is recorded in the issue 42 handoff.
- **Hosted sandbox.** Check once it exists: Auth hooks enabled (Before User Created, Custom Access Token), OTP expiry and templates, SMTP delivery, the `sb_publishable_` key behaving as locally (the client strips it from `Authorization`), media playback from the hosted Storage origin on iOS and Android with the bearer header, and secure-store persistence across app restarts on device.
- **Contract questions for the lead:** writes the database rejects (taken handle, bad value) surface as `ProfileInputError` rather than a `RepoError`, because `ErrorCode` has no fitting member. A payload that fails shape checks maps to `not_found`.

## Device entry and live feed (issue 42)

Live mode (`EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live`) lets a real device sign in to the [local playground](playground.md) with an email OTP and use the live feed. Fixture mode is unchanged: no sign-in route is reachable and Welcome still shows **Enter demo**. Live mode is detected by `useData().sandboxAuth !== null`; screens never import Supabase.

### Routes and screens

| Route | Screen | Notes |
| --- | --- | --- |
| `/` | `WelcomeScreen` | Live: one **Sign in or sign up** pill that opens `/sign-in`. Fixture: **Enter demo**, exactly as before. |
| `/sign-in` | `SignInScreen` | Mark, an email field, **Send code** and, on iOS, Sign in with Apple. New addresses get an account. Also where a session that failed to restore lands, with its one line. |
| `/code` | `CodeScreen` | Six digits, **Verify**, a **Resend** text action that reads `Resend in 60s` and counts down, and **Use another email**. |
| `/create-profile` | `CreateProfileScreen` | Handle with a live check, display name and the terms line for an account with no profile. **Create my profile** creates it and lands on role home. |

`src/auth/entryMachine.ts` is the pure state machine (`email → code`, `busy: idle | sending | verifying`, the resend deadline) and the error-to-line table. `EntryProvider` (`src/auth/EntryContext.tsx`) holds it across the routes and calls `useData().sandboxAuth`. Never log, store or persist the address, the code or a token.

| Error | Line | Action |
| --- | --- | --- |
| `not_invited` | This email isn't invited yet. | none |
| `revoked` | Access for this email was removed. | none |
| `code_expired` | That code expired or was already used. | none (Resend) |
| `network` | Can't reach BeatHUB. | Retry |
| `forbidden` | Please sign in again. | Back to sign in |

### Session handling

- `DataProvider` resolves the stored session once (`getSession`). `LiveSessionBridge` then signs the app in (`AppContext.loginAs`, role from the profile) or out, so a leftover demo identity or a revoked session never reaches a role home. The bridge stores only the display name and handle, never an email.
- `app/index.tsx` waits for the session in live mode, then redirects: signed in → role home; an admitted account without a profile → `/create-profile`; `denied` (revoked, forbidden, or a network failure on restore) → `/sign-in` with the mapped line and, for network, **Retry** (`restoreSession`); otherwise Welcome. The launch overlay hands off only after the session and the signed-in profile's data are ready, so the launch animation is unchanged.
- Sign-out (Profile > Settings) calls `sandboxAuth.signOut()`. That clears the viewer's cached posts, likes, saves, reports and removed-post set, bumps the session epoch and stops all playback (`stopAllPlayback`), then returns to Welcome. A second account on the same device starts from nothing.
- The Supabase session lives in `expo-secure-store` (already a dependency; see [Decisions](DECISIONS.md#device-entry-and-live-feed-issue-42)).

### Live feed

- The feed route is unchanged. `useFeedLane` pages `listPosts` through `DataContext`, with the existing loading, empty and error-with-retry states.
- Like and Save call the live repository (`reactions`: `like_post_v1`, `unlike_post_v1`, `save_beat_v1`, `unsave_beat_v1`, `list_saved_beats_v1`). The change shows at once and one writer per post and kind sends the latest wanted value, so repeats are idempotent. The reply replaces the cached post's counts. A failed write rolls back and announces it. Saved beats load when the session starts.
- A post the server stops returning (`not_found` on a reaction or when renewing media) is added to `removedPostIds` and leaves the pager without a reload.
- `src/feed/livePreview.ts` plays the signed preview. It asks the session for the bearer header and probes the 60 second ticket with one ranged request. On 401, 403 or 404 it fetches the post again for a fresh ticket and resumes once. A second refusal shows **Preview unavailable. Retry**; an unreachable network shows **Can't load the preview. Retry**. The engine is `expo-audio` (`src/feed/expoAudioEngine.ts`), loaded only in live mode. Fixtures keep the deterministic stand-in player.
- Report in the post hub also calls `report_post_v1` (reason `other`) and undoes the local mark if it fails. Block and mute exist as typed repository methods (`SandboxModeration.setBlock`, `setMute`) with no UI: moderation UI is out of scope.

### Tests

`entry-machine`, `live-entry` (Welcome, sign-in, code, mapped errors, first-time profile, cold-start routing and the fixture regression), `data-context-live-session` (restore, sign-out cache clearing, account switching, reactions, removed posts, report), `live-preview` (expired ticket recovery), `live-feed` (feed states and removed posts) and the reaction cases in `live-sandbox-repository` run in `yarn verify` against `__tests__/support/fakeLive.ts`. `live-playground.integration.test.ts` runs only when `BEATHUB_PLAYGROUND_URL` and `BEATHUB_PLAYGROUND_KEY` are set; the commands are in [Playground](playground.md#sign-in-on-a-device-and-use-the-live-feed).

## Producer screens (issue 35)

Task 3B v3 rebuilt the producer flow in the TikTok density style. All numbers come from the existing tokens; nothing new was added to `src/theme`. Studio, Beat Editor, Response and Beta Review use only the shared primitives plus three small components in `src/components/producer/`: `BeatThumb` (bundled artwork square), `FormField` (12 sp label, 44 dp panel input, one inline error line) and `DemoPlayer` (progress line, clock and one 40 dp Play/Pause pill).

| Screen | Contents |
| --- | --- |
| Studio (`/producer/studio`) | 44 dp header with a small `Add beat` primary pill (32 dp, 44 dp target). **Your beats**: a 3-column thumbnail grid of owned beats and drafts, a one-line 13 sp title, an 11 sp `Draft` or `In review` label when not published. **Responses**: 48 dp rows (artist, `on <beat> · 0:24`, chevron). Loading, error (retry) and empty states (`No beats yet` with Add beat, `No responses yet.`). No stats, profile card or Submit tab. |
| Beat Editor (`/producer/beat-editor?id=`) | Pushed over the tabs, so Back returns to Studio. Title, BPM and Key, a genre chip row, Mood, Tags, a bundled cover picker (the eight artwork looks, stored as `bundled://cover/<n>`) and a bundled preview picker (three loops, `bundled://preview/<id>`). One `Save beat draft` pill. Validation uses `validateBeatDraft(form, false)`: title required (max 80), BPM empty or 40 to 260. Errors show inline with an icon and a live-region alert; a repository failure shows one error line and keeps the form. An unknown or foreign beat id shows `RouteRecovery`. |
| Response (`/producer/response/[id]`) | Back, artwork, `artist @handle`, `on <beat>`, caption, likes, a progress line and Play/Pause. Playback is local (simulated progress through `feedPlayer`), stops on leave. Responses on other producers' beats show recovery. |
| Beta Review (`/admin`) | Kept out of everyday navigation: reachable only from a quiet `Beta Review` text button at the foot of Studio, and only when `EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW=true` (put it in the untracked `.env.local`) for the producer demo role (`src/config/betaReview.ts`); otherwise the route redirects to the role home. One pending item at a time (`1 of 3 pending`) with Approve, Decline and Next, a one-line outcome (`Approved "Phantom Limb".`) in a polite live region, a save-error line, and an empty state (`Queue is clear`, Back to Studio). Decisions go through `reviewSubmission`, so they persist locally. |

Additive shared changes: `BeatDraftInput` gains optional `coverUrl` and `previewUrl` (`MockRepository.upsertBeat` stores them instead of the `mock://` defaults); `validateBeatDraft` checks an optional draft BPM and the title length; `routes.ts` gains `responseRoute` and drops `ROUTES.producerResponses`. Removed: the Submit-style form, `ProducerBeatRow` and `MockUploadBox` (no other user); `StatCard` and `BetaBadge` stay because the producer Profile still uses them (task 3A).

Tests: `__tests__/producer-flow.test.tsx` runs the real screens over an in-memory router: Studio, Add beat, validation, save a draft, reopen it with its values and picks, open a response and play it, return to Studio, Beta Review (next, decline, approve, empty state, back), plus empty Studio, missing response and beat, out-of-range BPM and the flag. `__tests__/validation.test.ts` covers the draft rules.
