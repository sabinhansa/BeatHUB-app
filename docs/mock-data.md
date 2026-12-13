# Mock Data

All mock data lives in `frontend/src/data/`. No network calls are made.

## Beats — `mockBeats.ts` (12 beats)
Each `Beat` has:
`id, title, producerName, producerHandle, bpm, key, genre, mood, tags[], gradient[2], previewDuration, price, licenseType, saves, demos, saved, description, status, previewClicks`

Titles: Boulevard 95, Dark Rage Loop, Midnight Drill, Neon Summer, Lost Signal, G-Funk Cruise, Pluggnb Dreams, Metro Alley, Velvet 808, Cold Room Freestyle, Afrobeats Sunset, Static Hearts.

Cover art is a **2-stop linear gradient** (`gradient`) rendered by `BeatCover` — no image assets needed. Producers: Kaiyo, Veyra, Lumen, Mojo.

## Supporting data — `mockData.ts`
- `MOCK_RESPONSES` — artist demos (artistName, handle, caption, duration, likes) keyed by `beatId`
- `SEED_DRAFTS` — pre-seeded demo drafts for the artist profile/create tab
- `MOCK_SUBMISSIONS` — admin review queue (title, producer, genre, bpm, key, status)
- `BETA_STATS` — waitlist / submissions / approvedBeats / artistTesters counts
- `PRODUCER_PROFILE` — the demo producer (Kaiyo) used in producer mode

## Persisted local state (`@/src/utils/storage`)

Versioned keys include `bh.v2.session`, global mock catalog/submission/feedback/analytics records, and `bh.v2.users.<id>.*` saved/demo records. Legacy `bh.role`, `bh.user`, `bh.savedBeatIds`, and `bh.drafts` values migrate once for the active mock user.

## Analytics events (prepared, retained locally)
`beat_play`, `beat_skip`, `beat_save`, `beat_unsave`, `beat_detail_open`, `record_started`, `record_saved`, `download_preview_clicked`, `license_clicked`, `beat_submission_created`.

Emitted through `DataContext.track(event, props)` and retained by the current repository adapter. A Supabase/PostHog implementation can replace the adapter later.
