# Media lane handoff

Paused on 2026-12-24 before implementation, because the owner asked for about three lanes at a time. No application code has changed. No workers, stacks or background jobs are active.

## Objective

A real user can upload a beat, video or profile photo, record a take over a beat with the microphone, post it, and have others play it smoothly in the feed. Previews of paid beats never expose the full files.

## What is real and what is simulated on `main`

| Area | State |
| --- | --- |
| Feed playback of bundled demo media | Real (`PostMedia`, expo-audio and expo-video) |
| Feed playback of live posts | Real sound through `livePreview`, but the progress line is a simulated clock with no seek, covers are not shown, and there is no video |
| Recording | Simulated. `RecordScreen` runs a timer and a fake level meter, and no file is saved |
| Playing back a take | Simulated (`useSimulatedPlayback`, `DemoPlayer`) |
| Beat Editor cover and preview | Simulated, picks from bundled placeholders |
| Post to Shop file picker | Simulated, one bundled beat stands in per type |
| Profile photo | Real picker, but the photo stays on the device |
| Server ingest | Real for short audio previews and covers. The app never calls it. No video, avatar, full-file or take support |

## Agreed with other lanes

- Database: `sandbox_posts` and its media trigger stay. This lane adds nullable `video_path` and `poster_path`, and fills `private.post_media_json_v1(post public.sandbox_posts, expires text)`, which the Database lane ships returning `{}`. Keep the listing branch when changing `private.sandbox_storage_read_v1`. `public.listings` has `audio_path` and `cover_path`. Wiring the Shop player to a listing's signed `preview` belongs to this lane. Their schema lands as `20261224100000_core_catalog_v1.sql`; use `20261224150000` or later here.
- Payments: full files go in the private bucket `beat-masters` with no client policy. This lane provides `public.media_master_v1(master_path)`, service role only, returning `owner_id`, `content_type`, `bytes`, `duration_sec` and `sha256`. Payments owns the link from a listing option to `master_path` and issues 60-second download URLs after checking the purchase. Masters are immutable, cleanup skips any path where `public.commerce_master_in_use_v1(master_path)` is true, and the bucket must accept WAV and ZIP.

## Planned design

1. **Upload jobs.** Add v2 reserve, claim, finish and sweep functions beside the v1 ones, for the kinds `master`, `take`, `video`, `avatar` and `cover`. Claiming a job records its planned output paths, so finish can validate them and the sweep can find orphans. Stream request bodies to disk. The v1 server buffers in memory and has a 25 second request timeout, which is too short for large files on mobile.
2. **Masters.** Store the untouched file in `beat-masters`, and cut a separate AAC preview for the chosen window into `sandbox-audio`. Record masters in their own private table, not `private.sandbox_media`, so a post or listing foreign key cannot point at one.
3. **Takes.** The app records the voice alone and uploads it with the beat ID and timing offset. The worker mixes it over the beat's preview. Cap a take at the shorter of 60 seconds and the beat preview.
4. **Video.** Transcode to H.264 and AAC at up to 720p with faststart, make a poster, and extract the audio track, because `audio_path` is required on every post.
5. **Images.** Resize and strip metadata, since phone photos can carry GPS data. Proposed: serve avatars from a public bucket with unguessable names. `profiles_avatar_reference` currently requires a null `url`, and avatars are client-written JSON, so set them through a function that reads the verified manifest.
6. **App.** Add an optional media interface behind `DataContext`, plus `expo-document-picker` and `expo-file-system` at their SDK 54 versions, and the `expo-audio` config plugin for the microphone permission text. Fixture mode keeps working and can save a real local take.
7. **Feed.** Real clock and seek for live audio, covers, live video with a poster, and neighbour preloading. Review the 60-second ticket lifetime: a looping video can request more data after its ticket expires.

## Check on a physical iPhone

Microphone permission, speaker or earpiece routing while recording (expo-audio switches to the play-and-record category), wired and Bluetooth headphone delay, voice and beat alignment, the silent switch, interruptions such as calls, uploads on mobile data and in the background, and HEVC videos from the photo library.

## Local environment notes

- Baseline at `8ad4367`: type checking passed. Jest ran 755 tests with 742 passed, 12 skipped and 1 failed (`profile-screen`). That file passed when run alone, so the failure looks load-related.
- The Supabase stack started from migrations in the cloud container. The ingest image did not build there because the Alpine package host is blocked, so ingest is unverified in this session. Host FFmpeg 6.1 can run the worker directly.
- `bun install` failed there because `bun.lock` points some packages at a blocked registry host.
- Hosting needs a small container service for the FFmpeg worker. Supabase Edge Functions cannot run it.

## Next actions

Rebase on `feature/next-level` once the core schema lands, then build in the order above, starting with the migration and worker.
