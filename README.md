# BeatHUB

**Find a beat and make it yours.**

BeatHUB brings music discovery, production, collaboration and selling into one mobile app. Artists swipe through beats the way they swipe through short videos, record a take over a beat before they pay for it, and license it in a few taps. Producers post beats, kits and services, see who recorded over their work, and sell straight from their profile.

Today there are three separate places for this: video apps for discovery, beat marketplaces for licensing, and chat apps for working together. BeatHUB puts all three in one flow: **discover → record a demo → license → collaborate**.

<p>
  <img src="docs/screenshots/feed.png" width="200" alt="For You feed with a demo playing">
  <img src="docs/screenshots/beat-listing.png" width="200" alt="Beat listing with license tiers">
  <img src="docs/screenshots/record.png" width="200" alt="Recording a demo over a beat">
  <img src="docs/screenshots/shop.png" width="200" alt="Shop home with trending beats and kits">
</p>
<p>
  <img src="docs/screenshots/messages.png" width="200" alt="Messages with offers and service requests">
  <img src="docs/screenshots/comments.png" width="200" alt="Comments sheet on a feed post">
  <img src="docs/screenshots/profile.png" width="200" alt="Profile with posts, shop, saved and purchases">
  <img src="docs/screenshots/checkout.png" width="200" alt="Checkout with simulated payment">
</p>

## What we built

A working iOS and Android app (Expo / React Native) that runs end to end on demo data, plus a web dashboard for the closed beta.

### Mobile app (`frontend/`)

- **Feed.** Full-screen For You, Beats and Demos lanes with video and audio, swipe gestures, likes, saves, shares and threaded comments. "Use this beat" goes straight from a demo to its beat.
- **Record a demo.** Record over any beat, review the take and post it as a demo or a response to the producer.
- **Shop.** Search, filters and sorting across beats, kits, vocals and services. Listings with a live preview scrubber, license tiers and a side-by-side compare sheet, a cart, checkout with simulated Apple Pay, card or PayPal, and a purchases page with license summaries and file downloads.
- **Messages.** Direct chats with typing indicators, price offers that can be accepted into the cart, service requests and sharing of posts from the feed.
- **Producer studio.** Your beats, the responses artists recorded over them, your storefront, a step-by-step "post to shop" flow with a license editor, and a beat editor.
- **Profiles.** Artist and producer profiles with demos, saved items, purchases, kits and streaming links, plus a settings page for photo, name, handle and bio.
- **Sign-in.** Email sign-in with a 6 digit code and profile creation (live mode), and a branded launch animation.

All screens read data through one repository boundary (`DataContext`). By default it uses bundled fixture data, so the app works offline with no account. It can be switched to a Supabase sandbox for live data.

### Web dashboard (`apps/web-dashboard/`)

A TanStack Start site with the landing page, the demo signup, and an admin dashboard (behind Supabase Auth and an admin role) for triaging signups, approving submitted beats, sending beta invites and exporting seed data. See [its docs](apps/web-dashboard/docs/project-overview.md).

## Run it

You need Node 22 and Yarn 1. The fastest way to try it is Expo Go on a phone.

```bash
cd frontend
yarn install
npx expo start        # scan the QR code with Expo Go, or press i / a for a simulator
```

The app starts on demo data. Tap **Enter demo** on the welcome screen to go straight into the feed. Payments are simulated and no money moves.

To use a Supabase sandbox instead, copy `frontend/.env.example` to `frontend/.env.local` and set `EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live` with the sandbox URL and publishable key.

Checks (lint, type check and the Jest tests):

```bash
cd frontend
npm run check
```

The web dashboard:

```bash
cd apps/web-dashboard
bun install
bun run dev
```

## Tech stack

| Part | Tools |
| --- | --- |
| Mobile | Expo SDK 54, React Native 0.81, React 19, Expo Router, Reanimated, expo-video, expo-audio, Gorhom bottom sheet |
| Web | TanStack Start, React 19, Tailwind CSS v4, shadcn/ui |
| Data and auth | Supabase (Postgres, Auth, Storage, row-level security), with an offline fixture repository |
| Quality | TypeScript, ESLint, Jest with React Native Testing Library |

## Repository layout

```text
frontend/               Expo mobile app (screens in app/, components and data layer in src/)
apps/web-dashboard/     Landing page, demo signup and admin dashboard
fixtures/               SQL catalog fixture for the dashboard
design/app-icon/        Source SVG for the app icon
docs/                   Architecture, decisions, project state, demo script and screenshots
tools/, tests/          Engineering control service that ran the AI workers, and its tests
```

## How it was built

BeatHUB was built by one person working with AI coding agents. Claude Code did the frontend, UX and animation work and Codex did backend and data work, with a technical-lead agent splitting the work into small tasks, reviewing each one and merging it through pull requests. Every change in this repository's history came in as a reviewed pull request. The AI conversation history from the build is included with the hand-in.

The rules the agents worked under are in [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md), and the [model routing policy](docs/MODEL_ROUTING.md) says which model did what.

## Engineering docs

- [Architecture](docs/ARCHITECTURE.md), [frontend architecture](docs/frontend-architecture.md) and [decisions](docs/DECISIONS.md)
- [Project state](docs/PROJECT_STATE.md), [tasks](docs/TASKS.md) and [latest handoff](docs/HANDOFF.md)
- [Demo script](docs/DEMO_SCRIPT.md) and [motion rules](docs/motion.md)
- [Engineering workflow](docs/engineering-workflow.md) and [model routing](docs/MODEL_ROUTING.md)
- [Product roadmap](docs/management/ROADMAP.md) and [pilot checklist](docs/todo.md)
- [Multi-user playground](docs/playground.md), [media pipeline](docs/media-pipeline.md), [payments](docs/payments.md), [messages and notifications](docs/messages.md), [sandbox media ingest](docs/sandbox-ingest.md), [sandbox moderation](docs/sandbox-moderation.md) [safety and legal pages](docs/safety.md), [feedback](docs/feedback.md) and [demo signups](docs/demo-signups.md)
- [Hosted Supabase project](docs/hosted-supabase.md): what is online, the settings left to finish and how later migrations are applied
- [Orca control service and dashboard](tools/engineering_control/README.md), [project management](docs/management/PROJECT_MANAGER.md) and [resource plan](docs/management/RESOURCE_PLAN.md)
