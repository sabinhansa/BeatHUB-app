# BeatHUB decisions

Record new decisions here with a date, status, rationale and links to the affected contract or PR. Update superseded decisions with their replacement.

## 2026-12-25 Posting a video

**Implemented locally.** The app sends the whole file and the edit as a few numbers, and the worker cuts and mixes once. Phones then need no video encoder, and the beat always comes from its own preview. The database ties the tagged beat to the one that was mixed in. A video may go without a beat. Texts stay data next to the video instead of pixels in it, so they can be read aloud and filtered. [Contract](media-pipeline.md#posting-a-video)

## 2026-12-24 Messages and notifications

**Implemented locally.** Live events carry ids only, and the app reads the content through functions that check access again, so a stale connection cannot leak a message. The sending and catching-up logic has no React in it, so the desktop app can reuse it. `SandboxRepository.messaging` is optional: without it the app runs the offline demo, and the two never mix. The server builds offer cards and prices itself. Every feature notifies through `private.notify_v1`. The iPhone push entitlement is left out unless `BEATHUB_PUSH=1`, because a free Apple ID cannot sign it. [Messages and notifications](messages.md)

## 2026-12-24 Media pipeline

**Implemented locally.** One worker converts every upload. Full beat files sit in a private bucket and table that no post or listing can reference, and people hear a separately encoded preview of at most 60 seconds. The app records the voice alone and the worker mixes it over the beat, so timing can be corrected and the quality does not depend on the phone's speaker. Profile photos are public under unguessable names, everything else needs a short-lived link. [Media pipeline](media-pipeline.md)

## 2026-12-24 Accounts

**Implemented locally.** Sign-up is open, with an invite-only switch for closed tests. Sign-in is an email code or Sign in with Apple, and there are no passwords. The existing access function keeps its name and now covers open accounts, so every policy follows one rule. Deletion is immediate, needs a sign-in from the last ten minutes, and also removes demos recorded on the deleted person's beats, because a demo contains the beat. Apple tokens are never stored: the app gets a fresh authorization code at deletion. [Accounts](accounts.md)

## 2026-11-30 Sandbox moderation

**Implemented locally for issue #41.** Apply block, mute, and takedown visibility at the database and Storage boundaries. Bind media tickets to the post and its moderation revision so removing one post cannot authorize its old tickets through another reference to the same object. Keep the existing invite grant as the suspension authority and append the owner audit record in the same transaction. [Sandbox moderation](sandbox-moderation.md)

## 2026-11-30 Sandbox media ingest

**Implemented locally for issue #40.** Admit uploads at a trusted worker with PostgreSQL account reservations. Restrict direct Storage writes, decode files before storing accepted bytes, and commit manifest provenance against the exact object version. Use Storage API deletion for expired and rejected uploads. [Sandbox ingest](sandbox-ingest.md)

## 2026-11-30 Multi-user playground

**Implemented locally for issue #37.** Build the playground from the sandbox migrations and OTP templates using a checkout-owned Docker project. Verification uses a second disposable project because the sandbox verifiers replay migrations and mutate accounts. Reset recreates the Docker stack so it clears both Storage bytes and Mailpit along with the database. [Playground](playground.md)

## 2026-11-30 Sandbox reactions

**Implemented locally for issue #21.** Reuse the seeded reaction table so the upgrade preserves existing state. Store saves on canonical beats, derive counts from reaction rows, and tie cleanup to the live invite lifecycle. [Sandbox reactions](sandbox-reactions.md)

## 2026-11-30 — Sandbox post and media access

**Implemented locally for issue #18.** Session-bound, short-lived URLs allow playback from private buckets while Storage RLS checks the live invite on each download. A trusted media manifest supplies verified duration. Posts become visible when inserted with registered media. [Sandbox media](sandbox-media.md)

## 2026-11-30 — Sandbox membership and profile authorization

**Implemented on the issue #16 worker branch.** Reuse dashboard invite rows as the allowlist and keep the existing operator-assigned admin grant for dashboard management. Auth hooks gate account creation and token issuance. Product RLS checks the live invite and its current session on every request so revocation takes effect before JWT expiry. Producer and artist are editable profile roles. See the [identity contract and sandbox configuration](sandbox-identity.md).

## 2026-11-29 — Repository-backed context

**Adopted.** Keep stable agent policy and current engineering state in the GitHub repository. A single mutable checkpoint, backed by Git history, lets a new session reconcile actual commits and worker liveness without repeating completed work. See [Agent instructions](../AGENTS.md).

## 2026-11-29 — Integrate the prototypes from the main history

**Proposed.** Start an integration branch from `main`. Import `frontend/` and its technical docs from `origin/frontend` and `apps/web-dashboard/` from `origin/web-dashboard-lovable`. This preserves the research baseline and takes the newer mobile implementation without importing the dashboard branch's older mobile copy. Keep current app paths for the baseline and record the source commits in the PR. Preserve the Lovable-linked branch's published history. Audio processing and licensing are outside the baseline.

## 2026-11-29 — Publish a read-only mobile preview catalog

**Proposed.** Connect the web approval flow to the mobile repository boundary first. A typed fixture lets the UI and data work proceed independently once the contract is agreed. Define publication status and legacy mappings for `approved`/`published`/`live`, `musical_key` versus `key`, `price_cents` versus `price`, and `preview_url` versus `audio_url`. Capture field types, nullability, ordering, access rules and empty/error behavior in the existing component schema and integration docs. The preview payload excludes originals and admin-only data.

Reconcile the product tables and storage buckets with the authoritative Supabase schema before applying migrations to a fresh non-production database. Verify RLS and storage access for anonymous visitors, artists, producers and administrators. Acceptance requires an approved preview in the feed and access controls that exclude drafts, rejected entries and originals from feed users.

## Dry-run engineering control

**Adopted for initial verification.** Use a foreground Python and SQLite service with a Rich console. Keep quota admission, recovery, and forecasts deterministic. This keeps the controller available during exhausted cloud usage and preserves local approvals across interruptions. Real worker dispatch requires a separately approved smoke test. The publishable resource plan omits account telemetry. [Controller runbook](../tools/engineering_control/README.md)

## Replace sealed worker sessions from committed checkpoints

**Adopted for one-shot supervision.** Orca delegated the checkpoint question when the smoke-test coordinator stopped. Native question delivery and delegation are outside the Python transaction. End the assignment at a committed checkpoint and require exact exit, a quiet mailbox, and fresh quota from both providers before replacement. Reserve and submit through a single-use SQLite lease. The bounded live test verified this path. Keep ambiguous submissions fenced for operator reconciliation. [Recovery runbook](../tools/engineering_control/README.md)

## Fail over across providers inside the existing admission gate

**Adopted for simulation. Live use stays disabled.** A provider that is exhausted or unobservable no longer stops all work, and none of the existing gates is bypassed. Failover lives in the scheduler's single admission path. It follows the same task approval, synchronized freshness, reserve, lease and committed-checkpoint rules.

- **Trigger.** Switch only when waiting is worse. A fresh window that blocks admission must reset more than `min_wait_seconds` away. Missing or stale telemetry must last at least `outage_grace_seconds`. Shorter blocks hold and report the wait.
- **Scope.** Each alternate route is opt-in per role and complexity. Complex backend and QA work have none, so security, schema and authentication work waits for Codex. A degraded peer is dropped from the synchronized requirement only under a stricter `reserve_percent` and a lower `max_workers`.
- **Approval.** An alternate needs its own fingerprint over the task digest, replacement checkpoint, configured route and alternate route. The one-shot launch must repeat it, and a recovered primary rejects it. The lease pins the route and rechecks it at submission.
- **Failback.** Running workers never migrate. An interrupted worker is replanned from its configured route through the normal replacement flow.
- **Gate.** `failover.enabled` ships `false`. The plan reports `failover disabled; would use ...` so operators can review before enabling. [Runbook](../tools/engineering_control/README.md)

## Hold management roles exclusively and rotate them from committed handoffs

**Adopted. The live successor transport is implemented but unvalidated, and no live launch has run.** Each management role (Technical Lead, Project Manager, Resource Control) has one holder in the controller's SQLite registry. Every hand-over increments an epoch, which acts as the fencing token. Guarded commands (queue, approval, launch, checkpoint, mode) require the current epoch once a Technical Lead holds the role. A previous holder cannot act after a successor is adopted. `pause` stays unguarded as the emergency stop, and `--operator` is a recorded human override.

- **Triggers.** Rotate at the configured context percentage when a fresh reading exists, or when the holder's provider cannot cover a handoff above the management floor. A missing or stale reading never rotates. An expired lease only warns, because it cannot prove the holder is dead.
- **Sequence.** `active -> rotating -> handoff_ready -> vacant -> active` at epoch + 1. A handoff needs a clean committed `docs/HANDOFF.md` change made after rotation began. The holder must be quiescent in Orca inventory. The successor route is chosen adaptively, so the other provider is used when the holder's provider lacks headroom. Any route change invalidates a pending approval.
- **Launch.** A successor needs a human-approved fingerprint, admission above the floor rather than the full reserve, and a single-use lease that mirrors the worker lease. Adoption is the claim, and a lost receipt stays fenced until Orca proves the session. The controller monitor advances only read-only evidence and SQLite state. It never launches. [Runbook](../tools/engineering_control/README.md)

## Launch management successors in reused workspaces from native telemetry

**Adopted. Live validation needs a bounded, approved launch.** The controller reads context from each CLI's own session record, with no wrapper, model call or network use. Claude Code writes per-call usage to its project transcript. Codex writes `token_count` events with the window to its rollout file. A workspace holds one management session, so its newest record belongs to the holder. Claude Opus, Sonnet and Haiku 5.5 have 1M windows, so absolute `rotate_tokens` and `warn_tokens` ceilings apply alongside the percentages. Without a fresh reading, rotation falls back to `milestone_checkpoints` handoff commits or `max_session_seconds`.

- **Recover.** A holder that never writes a handoff is recovered from its last clean commit after `handoff_timeout_seconds`, and only once it is quiescent. The exit is marked unclean, and the approval fingerprint covers that. Uncommitted work blocks recovery for an operator.
- **Launch.** `orca agent launch` starts the successor in an existing workspace. The workspace must be registered, clean, quiet and free of other roles, and it must hold the handoff commit. It switches to a new marker branch at that commit, leaving the old branch intact. The provider's home workspace is preferred, then the previous holder's own. No worktree creation or new infrastructure is involved.
- **Prove.** The new session is identified in Orca's inventory by the lease marker in its first prompt. The reply must state the effective model and effort. Otherwise the lease stays fenced and `role reconcile --accept-unverified-settings` adopts only exactly one marked session. The reply's shape is unverified until the first approved launch.
- **Duplicates.** Registry compare-and-swap, a launch-time check for any other working session in the role's workspaces, and a monitor alert on a duplicate session. [Runbook](../tools/engineering_control/README.md)

## Night Volt shell contract for the mobile redesign (issue 32)

**Adopted by redesign task 1. The lead confirms it at integration.**

- **Tokens.** `frontend/src/theme` is the only colour source. Semantic `color.*` roles map onto the owner's Night Volt palette. The legacy `colors` object remains only as an alias onto those roles, so screens not yet rebuilt still render in Night Volt. The light palette and the #27 `palette.*` constants are removed. Contrast is asserted in tests.
- **Routes.** Producer Dashboard becomes `/producer/studio`. Submit becomes `/producer/beat-editor`, opened on top of a `(tabs)` group inside a producer `Stack`. Login, Role Select and Onboarding fold into Welcome at `/`. Retired paths are resolved in one table (`LEGACY_ROUTES`) read by `+not-found`, rather than kept as redirect files.
- **Launch.** The animation plays once per JS process, chosen by pure functions. The overlay hands off only when `DataContext.loadedUserId` matches the restored user, because `ready` can still describe the signed-out snapshot for one render. `loadedUserId` is an additive, read-only field.
- **Icons.** A dependency-free Node rasterizer renders PNGs byte-identically from the approved SVG, and a test fails if any committed asset drifts from the source. [Contract](frontend-architecture.md#route-map)

## TikTok density for the Night Volt shell (issue 39)

**Adopted by the issue 39 tone-down at the owner's direction. It supersedes the issue 32 type and sizing choices. The lead confirms it at integration.**

- **One family.** All copy uses the platform system sans (Roboto, SF Pro) in regular, medium or semibold. No semibold DM Sans or Inter file was available offline, and the system face matches TikTok's look, needs no font load and follows OS text scaling. Space Grotesk Bold stays only as the wordmark logotype in the unchanged launch lockup.
- **Scale and sizes.** Nothing is larger than 17 sp. Primary pills are 40 dp, compact pills and chips 32 dp, the tab bar 50 dp, headers 44 dp and bare icon glyphs 24 to 28 dp. Every target stays at least 44 dp through hit slop. Legacy size keys are capped at 17 sp, so screens that tasks 2, 3A and 3B have not rebuilt shrink automatically.
- **Guard.** `__tests__/density.test.tsx` fails on off-scale text, other weights, caps or a sub-44 dp target in any shared primitive. [Contract](frontend-architecture.md#tiktok-density-issue-39)

## Device entry and live feed (issue 42)

**Adopted by the issue 42 frontend worker. The lead confirms it at integration.**

- **Session storage.** `expo-secure-store` was already a dependency and already backs the Supabase client (`src/services/secureSessionStorage.ts`, 1800-character chunks, memory only on web). Issue 42 reuses it. No new storage package was added. The app never writes the email, code or a token to AsyncStorage, logs or the persisted app session (`bh.v2.session` holds only the display name and `@handle`).
- **Audio.** Real preview playback needs a native audio module, so `expo-audio@~1.1.1` (the Expo SDK 54 version, bundled in Expo Go) was added. It is required lazily and only in live mode. Fixture mode and Jest keep the deterministic stand-in player.
- **Ticket recovery.** A signed media ticket lives 60 seconds. Before each play the app probes it with one ranged request. A 401, 403 or 404 means the ticket was refused: fetch the post again for a fresh ticket and resume once, then show **Preview unavailable. Retry**. A post that comes back `not_found` is treated as removed and leaves the pager.
- **Reactions.** Likes and saves are optimistic over the idempotent RPCs. One writer per (kind, post) sends the latest wanted value and the reply's counts replace the cached ones. A failure rolls back. `SandboxRepository` gained optional `reactions` and `moderation` members (live only); the backend contract is unchanged.
- **Report reason.** The post hub has one Report action and no reason picker, so a live report is filed as `other`. A reason picker, block and mute UI are moderation-UI work and out of scope. The repository methods exist as a typed seam.
- **Live identity.** The live profile id is the app user id, and the profile role is the app role. The profile carries no email, so the app user has none. Producer screens still read the local prototype data in live mode until producer posting lands.
- **Session fencing (issue 42).** Delayed work belongs to the session that started it. DataContext rejects retries and ignores denials from an earlier session epoch, and the live repository applies a denial and local sign-out only while the requesting account is still the active session. See the [handoff](handoffs/task_5b44b6e75cb8.md).

## Core catalog and live Shop

- **One listing table.** Beats, kits and services share `listings`, and everything with a price is a row in `listing_options`. Checkout has one place to read a price from.
- **Writes through functions.** Listings are written only by `save_listing_v1` and `set_listing_status_v1`, so a listing and its options change together. The client picks the id, which makes a retry safe.
- **Extension functions.** Feed counts, post media, follower counts and plays come from small replaceable functions, so other features add fields without redefining the serializers.
- **Optional repository slices.** Live profiles and the Shop are optional members of `SandboxRepository`. Without them `DataContext` uses fixtures, so the offline demo is unchanged.
- **No pretend purchases on a live session.** The simulated checkout belongs to the offline demo only. [Contract](core-catalog.md)

## Feed ranking, signals and comments

- **Arithmetic, not a model.** Drops is a score computed in the database, with its numbers in one place. There is too little listening data to train on, and a score can be explained and changed in a migration. Signals are stored per listen, so a later model would have data to learn from.
- **One stored order per visit.** Ranking on every page would repeat and skip posts as scores move. The first page stores the order and the cursor is a place in it.
- **Private tables, functions only.** No client reads follows, comments or signals directly, so blocks and takedowns are applied in one place.
- **Losing a signal is fine.** Listening events are sent in the background and never show an error.
- **An optional repository slice.** `SandboxRepository.social` is live only. Without it the offline demo behaves as before. [Contract](feed.md)

## Payments

- **Stripe Connect, separate charges and transfers.** One charge can cover several sellers, and a payout can wait. BeatHUB carries refunds and disputes. Paddle and Stripe's merchant of record service do not accept marketplaces.
- **Fee and place of purchase are settings.** The owner has not decided either, so both are database values and need no release.
- **The database decides, the function carries messages.** Prices, access and state live in SQL. Only the function holds the Stripe key.
- **A second tab on the web.** Web sessions live in memory, so leaving the page for Stripe would sign the person out.
- **Fonts inside the function.** The licence PDF embeds its fonts as text, because the edge runtime does not ship extra files. [Contract](payments.md)

## Safety

- **People decide, software only refuses words.** Strikes recommend a suspension and never cause one. The word filter is short, because song titles are full of strong language.
- **Moderating needs an email code.** Moderator functions refuse password sessions, like the older owner functions.
- **Content types are found by name.** A feature adds two functions and becomes reportable, without a change to the safety migration.
- **One source for legal texts.** Both clients are generated from `docs/legal`, and the pages say they are drafts until a lawyer has read them. [Contract](safety.md)

## Motion

- **Direction carries meaning.** Neighbours slide sideways, deeper pages come from the right, tasks rise from the bottom, and only a change of session fades. [Rules](motion.md#pages-and-sheets)
- **The system draws screen transitions.** They stay native, so swipe back keeps working. Only the pull from the feed to a profile is drawn by the app, because the navigator can't follow a finger forward.
- **The app slides the bottom tabs itself.** The navigator's own slide attaches and detaches native screens as it goes, and the Shop could come up blank on iOS. `TabScene` keeps every tab attached and moves it. The blank Shop was seen in the simulator, and its exact cause was not proven.
- **The Shop has its screens twice.** The tab keeps its own stack, and anything opened from elsewhere sits on top of the app. Pushing into the tab replaced its front page and broke swipe back.
- **The iPhone's audio session stays on.** Turning it off after each beat silenced the video that followed.

## Look

- **Blue leads, accents mean something.** Coral records, pink likes, lime is money and amber is kept or on offer. Filters and sorting use the same set as labels. This replaces the rule that every shade shares one hue. [Accents](frontend-architecture.md#night-volt-theme-and-primitives)
- **The tab bar has its own drawings and your photo.** Stock icons are gone from it. The owner picked the studio set (turntable, record crate, phone) over 3D blocks and two-tone shapes.
