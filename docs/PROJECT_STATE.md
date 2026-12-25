# BeatHUB project state

The website is one landing page with a [demo signup](demo-signups.md) that the owner accepts or denies in the admin panel, in the app's blue palette. Its migration is online and was tested there with rolled-back data. The website itself is not deployed.

Buying, licence PDFs, paid-file delivery, exclusives, refunds, the platform fee and producer payouts work in the app on a live session, against a local stand-in for Stripe only. Nothing has reached Stripe, a hosted project or a phone. See [Payments](payments.md).

Reporting, blocking, takedown notices, a moderation queue, strikes, appeals, rights declarations, a data copy and draft legal pages are built and checked locally. The contact address and a lawyer's check are missing. See [Safety](safety.md).

Feedback sent from a signed-in app is stored for the team and read at `/admin`. Checked locally and, with rolled-back data, on the hosted project. No phone has sent any. See [Feedback](feedback.md).

Pages, tabs and sheets share one set of movements, and posts fade their sound in and out. Checked by the app tests and in a browser. The iPhone audio fix and the native screen transitions still need a check on a phone. See [Motion](motion.md).

Uploads, recording and playback are real on a live session: beats, videos, covers, profile photos and takes recorded over a beat. Paid files stay in a private bucket. Verified on the local stack and in a browser, not on a phone or the hosted project. See [Media pipeline](media-pipeline.md).

Videos have their own flow: film or pick, trim, mix in and tag a beat, write on it, choose a cover, link a product, post or keep a draft. Checked locally and in a browser. It needs a new app build for the camera, and its migration (`20261225100000_video_posts_v1.sql`) is not online. See [Posting a video](media-pipeline.md#posting-a-video).

The offline demo now posts the real files people pick and keeps them on the device. The photo library opens from every menu; that fix has not run on an iPhone yet.

Profiles, posts and the Shop have a database, demo data and a live connection in the app, with the offline demo unchanged. `playground verify`, the live integration test and a browser walkthrough of sign-in, Shop, listing, seller and own profile passed against a local Supabase. The schema is also online in the [hosted project](hosted-supabase.md), where a first person signed up from the iPhone app. Preview sound on a phone is unverified. See the [core catalog](core-catalog.md).

Real accounts passed local verification: open sign-up by email code, Sign in with Apple (untested on a device), an invite-only switch, sign-out on all devices, suspension and in-app account deletion. See [Accounts](accounts.md).

Follows, comments, shares, listening signals, a ranked Drops, a real Following feed, search and discovery have a database and work in the app on a live session. They passed `playground verify`, the app's own adapter against a local Supabase, and a browser walkthrough. No hosted project or phone has run them. See [Feed, comments and search](feed.md).

Chats, offers, service requests and notifications work between real accounts on a live session, with live updates and read receipts. They passed `playground verify`, the app's tests and a walkthrough with two signed-in browsers. The offline demo keeps its simulated replies. Push is built and queued by the database but has reached no phone, because that needs a paid Apple Developer membership. No hosted project has run any of it. See [Messages and notifications](messages.md).

Issue #42 lets a device sign in to the local playground with an email OTP and use the live feed, with fixture mode unchanged. `verify`, `playground verify` and the playground integration test passed, and an Android emulator walkthrough is recorded. A physical device and audible playback are unverified. A follow-up fenced delayed denials and retries to their owning session (367 tests, Expo export passed, [handoff](handoffs/task_5b44b6e75cb8.md)). A second follow-up makes sign-out retire the persisted session even when server logout fails and fences auth completions to their session (375 tests, Expo export passed, [handoff](handoffs/task_fd21bfe3b90b.md)). See the [handoff](handoffs/task_b2486cb1eb50.md) and evidence.

Issue #36 completed an independent Android fixture walkthrough on integrated commit `b6681e8`. Lint, type checking and 276 Jest tests passed. The owner can preview the UX in Android Expo Go. Audible media, platform focus and the physical-device QR path still need verification. See the QA report, [owner setup](try-the-app.md) and [worker checkpoint](handoffs/task_48c69dc06247.md).

Issue #41 passed local verification for sandbox moderation on worker commit `bdcb95b`. Two clean playground runs verified report privacy, block and mute across reads, takedown and signed media, old-session denial, and immutable owner auditing. See the [moderation contract](sandbox-moderation.md) and [worker checkpoint](handoffs/task_76d5f3691424.md).

Issue #40 passed local verification for trusted sandbox ingest and per-account upload budgets on worker commit `827fec1`. Two clean playground runs verified the media and rate-limit contracts and passed the security advisor. See the [ingest contract](sandbox-ingest.md) and [worker checkpoint](handoffs/task_8663ec5b3a8b.md).

Issue #37 passed local verification for the multi-user playground on worker commit `7d994ae`. Two clean Docker runs matched seed fingerprints and passed the identity, media, reactions and security checks. See the [playground runbook](playground.md) and [worker checkpoint](handoffs/task_f1e450d285f7.md).

Issue #21 passed local verification for persistent likes and private saved beats on worker commit `1f9d53e`. See the [reactions contract](sandbox-reactions.md) and [worker checkpoint](handoffs/task_8b8406a72f56.md).

Issue #18 passed local verification for seeded beat and demo reads and invite-gated private media on worker commit `b2ea642`. See the [media contract](sandbox-media.md) and [worker checkpoint](handoffs/task_397dbc0f12b6.md).

Issue #16 passed the local M1 sandbox identity and profile checks on worker commit `a96895e`. Hosted validation awaits the owner-provisioned sandbox. See the [worker checkpoint](handoffs/task_71d9046a3eb4.md).

Issue #17 added the typed M1 fixture adapter behind `DataContext` in `frontend/`. See the [worker checkpoint](handoffs/task_cd7e76e68529.md).

Issue #27 delivered the local fixture feed with the reviewed dark palette. See the [worker checkpoint](handoffs/task_30facc9679bc.md) and [architecture notes](frontend-architecture.md#fixture-feed-issue-27).

Issue #19 added the live sandbox adapter behind the repository boundary, selected by environment variables, with fixtures still the default. See the [worker checkpoint](handoffs/task_53c8735d772e.md) and [architecture notes](frontend-architecture.md#live-sandbox-adapter-issue-19).

Issue #39 retuned the Night Volt theme and primitives to the owner's TikTok density direction: one system font, nothing above 17 sp, 40 dp pills, a thin 50 dp tab bar, slim headers and bare icon buttons with a feed `ActionRail`. It also simplified Welcome and route recovery. The launch animation and palette are unchanged. See the [worker checkpoint](handoffs/task_154332b4ac4b.md) and the [density contract](frontend-architecture.md#tiktok-density-issue-39).

Issue #34 rebuilt Profile (one shared screen with Work and Saved, drafts and Settings), Beat detail, Record, Demo detail and the Feedback sheet in that density, with loading, empty and error states and a way back on every path. See the [worker checkpoint](handoffs/task_f8a431105cc5.md) and the [screen contract](frontend-architecture.md#profile-beat-record-demo-and-feedback-issue-34).

Issue #32, task 1 of the Night Volt redesign, replaced the mobile theme with a single Night Volt token source and added shared UI primitives, the Play B app icon and splash, the cold-start launch animation, the Welcome demo entry, simplified role shells and route recovery. See the [worker checkpoint](handoffs/task_5ba312abf0a9.md) and the [route and primitive contract](frontend-architecture.md#route-map).

Verified on 2026-11-29 after the infrastructure merge and live controller upgrade.

The 2026-11-30 [issue #4 backend checkpoint](HANDOFF.md#issue-4-backend-checkpoint)
records the completed frozen installs, the optional API smoke check, and
the disposable catalog SQL validation on the worker branch.

| Area | State |
| --- | --- |
| GitHub | Read access verified through the CLI and connector. `origin/main` is at `1247ce1`, `origin/frontend` at `8286677`, and `origin/web-dashboard-lovable` at `15cedf8`. Issue #4 tracks the proposed baseline. |
| Product | Mobile and dashboard prototypes live on their source branches. See [Architecture](ARCHITECTURE.md). |
| Orca | Local runtime recognizes `codex` and `claude`. Both subscription sessions and model catalogs were verified in setup. Effective model/effort confirmation is pending the first implementation dispatch. See [Model routing](MODEL_ROUTING.md). |
| Database | Checked-in dashboard migrations cover waitlists, invites and roles. Reconciliation of the documented product tables and storage buckets with the authoritative Supabase schema is pending. |
| Validation | The host keeps Node 26. A pinned, isolated toolchain (Node 22.23.5, Corepack 0.36.0 with Yarn 1.22.22, Bun 1.4.5, Supabase CLI 3.4.0) is installed outside the repository and activated per session. See [engineering workflow](engineering-workflow.md). Docker is installed, and its engine state is unverified. The prototype installs, builds and smoke checks remain pending. |
| Delivery | Policy PR #1 and controller PR #2 are merged to `main` with merge commits (`1d85bd7`, `1247ce1`). The failover and lifecycle work is open as PR #5 and is not approved for merge. Issue #4 dispatch needs separate approval. See [Tasks](TASKS.md) and the [recovery checkpoint](HANDOFF.md). |
| Engineering controller | Synchronized dry-run is active with a 15% reserve and a 30% prediction margin. No active implementation tasks or queued controller work. Issue #3 is closed and the private SQLite backup was verified. Preserve the local task and telemetry state during reconciliation. The live dashboard runs the reviewed controller from `Resource-Control` (`c0bf5f7`, with failover disabled), restarted after a verified backup and migration. |
| Failover and role rotation | Failover is deployed disabled. The Technical Lead role is claimed at epoch 1 and the retired Codex lead is fenced. The native telemetry, recovery and `orca agent launch` successor transport are in PR #5, not deployed, and no live successor launch has run. 95 tests pass, and a mutation pass leaves one equivalent mutant. See [Decisions](DECISIONS.md) and the [runbook](../tools/engineering_control/README.md). |
| Providers | Verified 2026-11-29 through Orca. Codex Plus has its five-hour window at 97% and weekly at 15%, so Codex admission is blocked until its reset. Claude Pro is available. The Claude Code Technical Lead now owns coordination. |
