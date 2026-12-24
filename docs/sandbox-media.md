# M1 sandbox posts and private media

Video, posters, profile photos and paid files are described in [Media pipeline](media-pipeline.md).

Issue #18 adds immediately published beat and demo posts to the invite-only sandbox. The [identity migration](sandbox-identity.md) supplies the live invite and session check. The [M1 TypeScript contract](../frontend/src/contracts/m1.ts) defines the response shapes.

## Post reads and writes

| Repository method | PostgREST RPC | Response |
| --- | --- | --- |
| `listPosts(lane, options)` | `list_posts_v1(lane, cursor?, page_limit?)` | `Page<Post>`. `for_you` mixes beats and demos chronologically. `beats` and `demos` filter to their respective kinds. |
| `getPost(id)` | `get_post_v1(post_id)` | One `Beat` or `Demo`. |
| `listDemosForBeat(beatId, options)` | `list_demos_for_beat_v1(beat_id, cursor?, page_limit?)` | `Page<Post>` containing only demos for that beat. A visible beat with no demos gives an empty page. |

- Every post includes `id`, `kind`, `author` (`id`, `handle`, `displayName`, `avatar`), `title`, nullable `caption`, UTC `createdAt`, `audio`, nullable `cover`, `counts` and `viewer`. Beats add `bpm`, nullable `musicalKey`, `genre`, `mood` and `tags`. Demos add `beatId`. The profile's existing avatar reference passes through.
- `counts.likes` and `counts.saves` come from private reaction rows. `counts.demos` counts the demos attached to a beat and is zero on demos. `viewer.liked` and `viewer.saved` come from the caller's rows. See [Sandbox reactions](sandbox-reactions.md) for the mutation API and demo-to-beat save behavior.
- The default page size is 20 and the inclusive range is 1–50. Results sort by `createdAt DESC, id DESC`. Pass `nextCursor` unchanged to the same query for the next page. The cursor records an ordering boundary, so newly inserted posts ahead of that boundary do not shift subsequent pages. `nextCursor` is null when there are no more rows.
- Missing posts and parent beats, invalid lanes, malformed cursors and out-of-range page sizes return `P0002` with message `not_found`. An authenticated caller denied by the live invite check receives `42501` with the applicable identity code. Anonymous callers lack RPC execution privileges.
- The security-invoker `beats` and `demos` views write through to `sandbox_posts`, which owns the shared UUID namespace and RLS policies. An admitted tester with a profile can create a post with their own registered media and edit or delete their own posts. Product roles remain profile labels. The parent FK protects other authors' demos when a beat has demos attached. The insert publishes immediately.

## Media

The [trusted ingest service](sandbox-ingest.md) publishes verified audio in `sandbox-audio` and covers in `sandbox-covers`. Its configuration defines the accepted sizes and durations.

Each object path is `<auth-user-uuid>/<filename>`. The filename starts with an ASCII letter, digit, underscore or hyphen. Remaining characters can also include periods, with a 255-character maximum. Sandbox objects are immutable through the tester API. Use a new filename for a new upload.

Post creation requires an owner-matched entry in the private media manifest with matching Storage metadata. Trusted ingest registers the verified file and its exact object version.

`MediaRef` contains `path`, `url`, `contentType`, `bytes` and `durationSec`. Resolve the returned relative `url` against the configured Supabase API origin and request it with the same session's access token in the `Authorization: Bearer` header. GET and ranged GET are supported. Fetch the post again to renew the 60-second URL. A missing Storage object yields a null URL.

Storage checks the signature, expiration, post reference, post visibility and live tester grant each time the URL is requested. Signatures bind the post, bucket, path and Auth session. See [Sandbox moderation](sandbox-moderation.md#media-and-errors) for takedown and restore behavior. The sandbox policies deny unsigned downloads, native Storage bearer links and pre-signed uploads. The implementation uses the Storage request path and operation context verified on Storage API v1.98.8. Keep `private` outside PostgREST's exposed schemas.

## Disposable verification

Run [`playground verify`](playground.md#verify-reset-and-stop) with the pinned toolchain. The verifier reapplies the media, reactions, ingest and moderation migrations in order to populated PostgreSQL, then exercises the three read RPCs, tie-break paging, owner writes, upload caps, signed playback and pre-revocation URLs.

The seed uses fixed fictional accounts, three posts, two synthetic WAV previews and two PNG covers. It ingests the files under the fictional owners' OTP sessions and inserts fixture rows through the named disposable database. Repeating the seed preserves IDs and timestamps, checks existing object size, MIME type and digest, and inserts missing rows.
