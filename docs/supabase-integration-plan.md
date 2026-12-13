# Supabase Integration Plan

The MVP is mock-only, with one data boundary: **`DataContext` + repository adapter**. Screens never import seed data. Implement a Supabase repository with the same operations as `MockRepository`, then select it at the provider boundary.

## 1. Install & configure
```bash
yarn expo install @supabase/supabase-js
```
Add to `frontend/.env`:
```
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```
Replace the placeholder client in `src/services/supabaseClient.ts` and add a Supabase repository adapter.

## 2. Proposed schema
```sql
-- profiles (extends auth.users)
profiles(id uuid pk, role text, display_name text, handle text, created_at timestamptz)

beats(
  id uuid pk, producer_id uuid fk->profiles, title text, bpm int, key text,
  genre text, mood text, tags text[], price numeric, license_type text,
  description text, cover_url text, audio_url text, status text, -- published|pending|draft
  saves int default 0, demos int default 0, preview_clicks int default 0,
  created_at timestamptz
)

saved_beats(user_id uuid fk, beat_id uuid fk, created_at timestamptz, pk(user_id,beat_id))

demos(
  id uuid pk, beat_id uuid fk, artist_id uuid fk, caption text,
  duration int, status text, -- draft|posted
  audio_url text, likes int default 0, created_at timestamptz
)

submissions(id uuid pk, beat_id uuid fk, status text, reviewed_by uuid, created_at timestamptz)

feedback(id uuid pk, user_id uuid, tried text, confusing text,
  would_find bool, would_record bool, missing_feature text, rating int, created_at timestamptz)

analytics_events(id uuid pk, user_id uuid, event text, props jsonb, created_at timestamptz)
```

## 3. Repository mapping
| Repository operation | Supabase query |
|---|---|
| `getPublishedBeats()` | `from('beats').select('*').eq('status','published')` |
| `getBeatById(id)` | `from('beats').select('*').eq('id',id).single()` |
| `getResponsesForBeat(id)` | `from('demos').select('*').eq('beat_id',id).eq('status','posted')` |
| `getSimilarBeats(beat)` | `from('beats').select('*').or('genre.eq..,mood.eq..').neq('id',beat.id)` |
| `saveBeat(id)` / `unsaveBeat(id)` | insert/delete in `saved_beats` |
| `getSavedBeats(ids)` | join `saved_beats` → `beats` for current user |
| `submitBeat(payload)` | insert `beats` (status `pending`) + `submissions` |
| `submitFeedback(entry)` | insert `feedback` |
| `logEvent(event, props)` | insert `analytics_events` |

## 4. Auth & storage
- Replace mock login with `supabase.auth.signInWithOtp` / OAuth; map `role` onto `profiles`.
- Cover art & audio → Supabase Storage buckets (`covers/`, `audio/`); store public URLs on `beats`.
- Migrate `AppContext` persisted keys: keep local cache, treat Supabase as source of truth, reconcile on launch.

## 5. RLS (row-level security)
- `beats`: anyone reads `published`; producers write their own.
- `saved_beats`, `demos`, `feedback`: scoped to `auth.uid()`.
- `submissions` review: admin role only.
