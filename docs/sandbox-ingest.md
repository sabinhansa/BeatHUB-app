# Sandbox trusted media ingest

The app uses the newer [media pipeline](media-pipeline.md) for full files, takes, video and photos. This page covers the shared admission rules and the older preview endpoint. That endpoint compares an MD5 with Storage's ETag, which can fail for files that hosted Storage writes in parts.

Issue #40 implements backlog item 01 and the upload budget slice of item 02. An invited tester with a profile can prepare a beat or demo preview and an optional cover. Each file gets a separate upload ID. Pass the returned paths to the existing `beats` or `demos` insert to publish.

## Upload request

Send `PUT /uploads/<uuid>?kind=beat&filename=<filename>` to the ingest service. Use `kind=demo` for demo media. Include the current Supabase access token as `Authorization: Bearer <token>`, the precise `Content-Length`, and the matching `Content-Type`. The body contains one raw file. Use a new UUID and filename for each new file. Filenames use the [private media path rules](sandbox-media.md#media). The server prefixes the filename with the authenticated account UUID.

A successful response is HTTP 200 with `{"media":{"path":"<account-uuid>/<filename>","url":null,"contentType":"audio/wav","bytes":4044,"durationSec":0.25}}`. Covers have `durationSec: null`. Fetch a published post for a session-bound playback URL. The file's extension, declared MIME type, signature and decoded streams must agree.

| Extension | Content-Type | Decoded format |
| --- | --- | --- |
| `.wav` | `audio/wav` | PCM in RIFF/WAVE (8-bit unsigned, 16/24/32-bit signed little-endian, or 32-bit float little-endian) |
| `.mp3` | `audio/mpeg` | MPEG Layer III, including common ID3 tags |
| `.m4a` | `audio/mp4` | AAC in the ISO Base Media container |
| `.jpg`, `.jpeg` | `image/jpeg` | One JPEG image |
| `.png` | `image/png` | One PNG image |

An interrupted upload can resend the whole file with the same UUID, kind, filename, type and length until the reservation expires. The reservation holds bytes and one upload count once, including unsuccessful attempts that reached admission. A completed UUID returns its original result. Changed request metadata for the same UUID receives `invalid_media`. A terminal rejection requires a fresh UUID and filename. Clients can call `reserve_sandbox_upload_v1(upload_id, post_kind, filename, mime, size_bytes)` to book ahead of the PUT. The PUT creates the same reservation implicitly.

## Configuration

The operator updates the singleton row in `private.sandbox_ingest_config`. Changes to the byte caps synchronize the private Storage buckets. The provider's transport ceiling still applies. Limits use rolling windows per account. A cover counts as a separate upload. Post publication rechecks the effective byte, duration and cover caps. Legacy fixtures retain their original verified-media provenance.

| Column | Default | Scope |
| --- | ---: | --- |
| `audio_bytes` | 8,388,608 (8 MiB) | One preview |
| `cover_bytes` | 2,097,152 (2 MiB) | One cover |
| `beat_seconds` | 90 | Decoded beat preview |
| `demo_seconds` | 60 | Decoded demo preview |
| `cover_edge_pixels` | 2,048 | Each cover dimension, minimum 1 |
| `uploads_per_hour` | 12 | Reservations in the preceding hour |
| `bytes_per_day` | 33,554,432 (32 MiB) | Reserved bytes in the preceding 24 hours |
| `in_flight` | 3 | Unfinished, unexpired reservations |
| `upload_ttl_seconds` | 600 | Reservation lifetime starting at admission |
| `attempt_seconds` | 120 | Exclusive processing lease, at least 120 seconds |

## Errors

Responses contain `{"code":"..."}`. Rate-limited responses also have an integer `retry_after` in seconds and the corresponding HTTP `Retry-After` header. In-flight bookings may finish before that time.

| Code | HTTP | Meaning |
| --- | ---: | --- |
| `unsupported_media` | 415 | Unknown extension, declared MIME, signature or codec |
| `too_large` | 413 | File exceeds its byte cap or the entire daily byte allowance |
| `too_long` | 422 | Decoded preview exceeds its kind's duration limit |
| `invalid_media` | 422 | Malformed or truncated file, type mismatch, invalid cover dimensions, or invalid upload parameters |
| `upload_expired` | 410 | Unfinished reservation has expired |
| `rate_limited` | 429 | Account budget or an active attempt for the same ID blocks this request |
| `not_invited`, `revoked`, `forbidden` | 403 | The caller lacks a current tester grant or profile |
| `unavailable` | 503 | Temporary worker capacity or dependency failure. Retry the same ID. |

## Probe and cleanup

Postgres serializes reservation admission per account and fences concurrent attempts. Storage RLS denies direct tester uploads to the private buckets. The trusted worker checks the live tester session before booking, bounds the request bytes, checks file signatures and framing, and uses restricted FFmpeg demuxers with audio or still-image decoding. Audio duration comes from decoded PCM sample count at 48 kHz. The worker stores accepted bytes with cache revalidation and commits the codec, dimensions or duration, SHA-256, byte count and exact Storage object version to the private manifest. Finalization rechecks the original invite grant. Post writes bind the manifest to the author's profile and the exact stored version.

Malformed inputs normally reach rejection before a Storage write. The worker scans every 15 seconds and removes objects left by expired or rejected uploads through the Storage API. Active attempt leases delay cleanup until they expire. A retry after a worker stops between Storage write and manifest commit checks the existing bytes by SHA-256 before reusing the object. Upload records retain terminal results and prevent filename reuse. Completed media stays available for later attachment. Deletion and retention of completed media and old upload records are later lifecycle work.

The probe estimates playback duration to the decoded sample resolution. Container trimming, encoder padding and player behavior can differ. The accepted file families have narrower constraints than the complete codec formats, including one stream and complete framing. A successful decode establishes technical eligibility. Content safety, ownership of creative rights, embedded metadata and compatibility across every player require other checks. Local execution caps decoder time and resources in a read-only non-root container. Hosted isolation, ingress controls, load tests and worker credential provisioning are release work. Posting UI, demo recording and moderation are deferred to the [future backlog](management/FUTURE_BACKLOG.md).

Run the [disposable playground verifier](playground.md#verify-reset-and-stop) for deterministic fixtures and the security advisor.
