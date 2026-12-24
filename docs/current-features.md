# Current Features

Legend: ✅ functional (frontend) · 🟡 mocked placeholder · ❌ not built (excluded from MVP)

## Onboarding & auth
- ✅ Splash / Welcome with logo, tagline, CTAs, beta note, animated entrance
- ✅ Mock login (any credentials enter; "Continue as demo user")
- ✅ Role selection (Artist / Producer), persisted
- ✅ **Post-login onboarding slideshow** (5 slides: beat-centric model, artist use, producer use, three feed lanes, start). Appears once after login/signup/demo (flag `bh.hasSeenOnboarding`); Next / Back / Skip / Get started + dash progress.
- ✅ Unified app — artists & producers share one app with role-aware flows (not separate apps); switch modes from Profile
- ✅ Session persistence — relaunch lands you back in your last mode
- 🟡 No real authentication / accounts

## Artist mode
- ✅ **Feed** — video-first, autoplay-style vertical feed with **three lanes** (chips): **For You** (mixed beats + demos, default), **Beats** (pure beat discovery), **Demos** (artist responses over beats). Tapping the visual pauses/plays with a subtle indicator (no persistent play button, no waveform). Compact metadata chips + tags + a single muted stat line sit bottom-left; Save / Record (mic) / Details actions live on the right rail (positioned alongside the lower content). Recording is the mic action — no large "Record on this" CTA on the feed.
- ✅ **Beat Detail** — cover/waveform, producer snippet, BPM/key/genre/mood grid, tags, description, similar-beats carousel, artist responses, sticky Record CTA
- ✅ **Saved Beats** — search, genre + mood filter chips (single horizontal scroller), remove, play, record; empty state
- ✅ **Create hub** — suggested/current beat + record CTA + your demo list; existing demos open in a local detail/editor
- ✅ **Record on This** — mock studio state machine (idle → recording → recorded), live timer, lyric notes, Save draft / Post preview → creates a draft
- ✅ **Profile** — stats, draft/posted demos, saved count, beta tester badge, feedback button, switch to producer, logout
- 🟡 Audio playback is a UI state only (no sound)
- 🟡 Tagged download and licensing are explicitly labelled as planned backend/media features

## Producer mode
- ✅ **Dashboard** — profile card, stat grid, persistent local catalog, status + metrics and edit actions
- ✅ **Submit/Edit Beat** — validated metadata form, mock media, local drafts and persistent review submissions
- ✅ **Responses** — demos artists recorded on the producer's beats
- ✅ **Profile** — stats, CTAs, switch to artist, logout
- ✅ Submitted beats and edits persist in the local mock repository

## Admin / Beta
- ✅ **Beta Review** — persistent approve/reject; available only with the Admin preview flag and producer session
- ✅ **Beta Feedback** — a one-field sheet. A signed-in message goes to the team and is read at `/admin`; the offline demo keeps it on the device ([Feedback](feedback.md))

## Cross-cutting
- ✅ Toasts for all placeholder/confirmation actions (no native Alerts)
- ✅ Analytics events retained locally behind the repository contract
- ✅ Haptics on button press (native)
- ✅ Safe-area aware headers and CTAs, keyboard-aware forms

## Not production-ready
Everything is frontend-only. No data leaves the device. Sessions, user-scoped saves/demos, producer catalogs, submissions, reviews, feedback and analytics persist locally.
