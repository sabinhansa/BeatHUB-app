# Media pipeline

How a beat, a take, a video, a cover or a profile photo gets from a phone to other people. The FFmpeg worker in `apps/web-dashboard/ingest` converts every file. The app never writes to Storage itself. The older [preview ingest](sandbox-ingest.md) (`PUT /uploads`) still works next to this one.

## Upload

`PUT /media/<uuid>?kind=<kind>&filename=<name>&options=<json>` on the ingest worker, with the user's access token as `Authorization: Bearer`, a `Content-Type` and the raw file as the body. Repeating the same UUID with the same details continues or returns the first upload, so retries are safe.

| Kind | Accepts | Options | Returns | Limit |
| --- | --- | --- | --- | --- |
| `master` | WAV, MP3, M4A, ZIP | `previewStartSec`, `previewLengthSec` | `master` and `preview` (ZIP: `master` only) | 50 MiB, 15 minutes |
| `take` | A recording from the app | `beatId`, `leadMs`, `withBeat` | `audio`, the voice mixed over the beat | 16 MiB, 60 seconds |
| `video` | MP4 or MOV, H.264 or HEVC | none | `video` (H.264, up to 720p, 30 fps), `poster`, `audio` | 50 MiB, 60 seconds |
| `cover` | JPEG, PNG, HEIC, WebP where the worker's FFmpeg reads it | none | `cover`, up to 1440 px | 15 MiB |
| `avatar` | Same as `cover` | none | `avatar`, 512 px square | 15 MiB |

Each account can start 40 uploads an hour and send 500 MiB a day, with 3 at a time. The limits live in `private.sandbox_ingest_config`. Changing a byte cap there also changes the bucket's cap.

Converted files carry no metadata, so a photo's location is dropped. An upload that no post, listing or profile uses is swept. Finished masters are never swept.

## Where files live

| Bucket | Holds | Who can read |
| --- | --- | --- |
| `beat-masters` | The untouched file a buyer pays for | Nobody through the API. Only the service role |
| `sandbox-audio`, `sandbox-covers` | Previews, takes, covers, posters | People who can see the post or listing, with a 60 second link bound to their session |
| `sandbox-video` | Converted videos | The same rule, with a 10 minute link, because a video streams in parts |
| `sandbox-avatars` | Profile photos | Public, under an unguessable name |

## Paid files

- A master has its own table, `private.beat_masters`. A post or listing can only reference `private.sandbox_media`, so the database refuses a master as anyone's preview.
- What people hear is a separate 128 kbps AAC file cut from the chosen window, at most 60 seconds. A beat shorter than its window is therefore heard whole at that quality.
- `public.media_master_v1(master_path)` gives the payment code the owner, name, type, size and hash. Only the service role can call it. Payments links a listing option to a master, checks the purchase and signs the download. `owner_id` is null after the seller deletes their account.
- Payments stores the master behind each format with `attach_listing_file_v1`. The seller uploads one file per format on the listing. [Contract](payments.md)

## Recording a take

1. The app downloads the beat's preview, then plays it while the microphone records only the voice.
2. The app measures how far the recording started ahead of the beat (`leadMs`). The person can shift the voice in the review step.
3. The take is a draft on the phone until it is posted. Clearing the app's data deletes it. On the web a take lasts until the page closes.
4. When posting, the worker cleans up the voice, mixes it over the same preview and limits the result. Without headphones the microphone already heard the beat, so it is not added again (`withBeat: false`).

## In the app

- `src/repositories/mediaUploads.ts` sends files and creates posts. Screens use it through `DataContext` (`media`). It is null only while nobody is signed in.
- The offline demo answers the same interface with `src/repositories/deviceMedia.ts`. It copies the picked file into the app's documents folder, converts nothing, and keeps posts across restarts. Nobody else sees them. In a browser they last until the page closes. A take plays as voice and beat together from `voiceOver`, which only device posts have.
- Open a picker only from a screen, or from `ModalSheet`'s `onDismissed`. On iOS a picker presented while a sheet is closing disappears with it and never answers.
- `src/media/` holds file picking, the download cache, the recorder and the players.
- The app chooses each post's id, so posting again after a lost reply cannot create two posts.
- Set `EXPO_PUBLIC_BEATHUB_INGEST_URL` to the worker's address. Without it a live build plays media, and an upload is refused with `not_ready` and a sentence that says so.

## Hosting

The worker is not hosted yet, so the [hosted project](hosted-supabase.md) has no uploads. It cannot be a Supabase Edge Function: those get 2 seconds of CPU and 256 MB of memory, and a video conversion needs far more.

The plan is Fly.io with `apps/web-dashboard/ingest/fly.toml`, which has not been deployed. The machine sleeps when nobody uploads. Checked on 2026-12-24 at [fly.io/pricing](https://fly.io/pricing.md): the machine in that file costs about $9 a month if it never sleeps, and an account with a card gets $5 of usage free each month, so light testing should cost nothing or a few dollars. Google Cloud Run has a larger free allowance but refuses uploads over 32 MiB unless the worker is changed to HTTP/2. Render's free server has 512 MB of memory and takes about a minute to wake.

To deploy, from `apps/web-dashboard/ingest`:

1. `fly apps create beathub-media`. If the name is taken, change `app` in `fly.toml`.
2. `fly secrets set INGEST_PUBLIC_KEY=... INGEST_SECRET_KEY=...` with the project's publishable and secret keys. Never commit the secret key.
3. `fly deploy --ha=false`, then open `/health`.
4. Set `EXPO_PUBLIC_BEATHUB_INGEST_URL` to the app's address and rebuild the app.

Keep one machine. The worker converts one file at a time.

A free Supabase project caps files at 50 MB, and drum kits are often larger. Raising that needs a paid plan.

## Verified, and not

Verified on 2026-12-24 against the local stack: `ingest/process.test.mjs`, `playground verify` (two clean runs), and a Chromium walkthrough at 390 by 844 with a test microphone: posting a beat with a cover, recording and posting a take, posting a video, a profile photo, Post to Shop, an unreadable file, and a lost connection followed by Try again. The posted take held both the voice and the beat.

Not verified: the hosted project, the ingest container image (it could not be built here, so the worker ran on the host's FFmpeg 6.1), and any phone.

### Check on a physical iPhone

- The microphone question appears once, and the app recovers after a no.
- Where the beat plays while recording without headphones. It may come from the quiet earpiece.
- Voice and beat line up with wired headphones, AirPods and no headphones. Bluetooth adds delay and can lower quality.
- A phone call or alarm during a take, the silent switch, and locking the phone.
- A video from the camera (HEVC and HDR colours) and a HEIC photo.
- Video in the feed while scrolling fast, and after ten minutes.
- A 50 MB beat on mobile data, and leaving the app during an upload.
