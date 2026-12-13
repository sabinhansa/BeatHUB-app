# Changelog

## v0.2.0 — Backend-ready local contract (2026-07-04)

- Replaced ambiguous route groups with guarded `/artist/*` and `/producer/*` routes; Admin is disabled unless `EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW=true` and an authenticated producer session is active.
- Added a typed persistent mock repository, user-scoped saves/demos, legacy `bh.*` migration, local analytics/feedback, and backend-shaped domain inputs.
- Producer drafts, submissions, editing, and Admin review now persist locally. Existing demos open in a dedicated detail/editor instead of starting a new recording.
- Added truthful deferred labels for real media/licensing features, stopped simulated playback on route changes, and removed inert Settings actions.
- Added Yarn lockfile, TypeScript/lint/check scripts, Jest + React Native Testing Library, canonical-route tests, and repository/validation/component coverage.

## v0.1.2 — Unified app, feed lanes & onboarding (2026-06-28)
Refinement pass. BeatHub stays **one unified app** for artists and producers (role-aware flows, not separate apps).

### Added
- **Post-login onboarding slideshow** (`app/onboarding.tsx`): 5 slides explaining the beat-centric model, artist use, producer use, the three feed lanes, and how to start. Shown only after login / signup / demo entry (after role select), with Next / Back / Skip / Get started and dash progress. Persisted via `bh.hasSeenOnboarding` so it shows once.
- **Three feed lanes** as chips inside the Feed screen: **For You** (mixed beats + demos, default), **Beats** (pure beat discovery), **Demos** (artist responses over beats, via new `DemoFeedCard`). Single horizontal scroller; lane-aware primary actions.

### Changed
- **Right-side feed actions moved down** to sit alongside the lower producer/title/metadata block.
- **Lower feed content nudged closer to the nav** (with safe spacing) so the visual dominates more.
- **Bottom navigation made translucent & minimal**: blur glass background, hairline border, lighter labels, outline icons when inactive / filled when active, neon-green active state. Same tabs.

> Playback/recording remain mocked; auth and domain persistence are local-only. Supabase remains the next integration step.

## v0.1.1 — Feed refinement (2026-06-28)
UI polish pass focused on making the feed feel premium and content-first. No new features, same brand identity.

### Changed
- **Feed is now video-first / autoplay-style**: the active card "plays" automatically as it scrolls into view (`AppContext.playBeat`).
- **Removed the large central play button** — tapping the visual pauses/plays with a brief, subtle indicator only.
- **Removed the waveform from the feed** (still used on Beat Detail & Record screens).
- **Removed the large "Record on this" CTA from the feed** — the right-rail microphone action now handles recording, avoiding a duplicate control.
- **Compacted metadata**: BPM/key/genre/mood are smaller, tighter chips; tags are subtle text (first 3 + "+N"); stats collapsed to one muted line (`1.3k saves · 96 demos · 0:32`).
- Refined title/producer hierarchy and increased breathing room across the card.
- Subtle spacing cleanups on Welcome (section spacing) and Profile (section spacing).

> Playback remains mocked — autoplay is a visual state only; no audio is played.

## v0.1.0 — Frontend MVP (2026-06-28)
Initial BeatHub frontend MVP. Mock data + local storage, Supabase-ready structure.

### Added
- Onboarding: Splash/Welcome, mock Login, Role Select (Artist/Producer), session persistence.
- Artist mode: Home Feed (TikTok-style full-height beat cards), Beat Detail, Record on This (mock studio), Saved Beats (search + filters), Profile.
- Producer mode: Dashboard (stats + catalog), Submit Beat (mock upload form), Responses, Profile.
- Admin: Beta Review (stats + submission approve/reject table).
- Beta Feedback bottom sheet.
- Component library: BeatCard, WaveformVisualizer (reanimated), BeatCover, ActionButton, IconButton, TagPill, StatCard, ProducerBeatRow, SavedBeatRow, EmptyState, RoleSelectCard, MockUploadBox, AppHeader, Logo (scrambled neon wordmark), BetaBadge, Toast + Feedback providers.
- Design tokens (dark / neon-green / purple-glow), Space Grotesk + DM Sans fonts.
- Placeholder service layer + analytics `logEvent` + `supabaseClient` stub.
- Full docs set under `docs/`.

### Notes
- No real backend, audio, payments, watermarking, or recording — polished placeholders only.
