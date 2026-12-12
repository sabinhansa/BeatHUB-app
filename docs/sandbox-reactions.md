# Sandbox likes and saved beats

Issue #21 adds persistent reactions to the invite-only sandbox. The RPCs use the existing [M1 post and page shapes](../frontend/src/contracts/m1.ts), [sandbox identity checks](sandbox-identity.md), and [post serializer](sandbox-media.md#post-reads-and-writes).

## PostgREST RPCs

| RPC | Arguments | Result |
| --- | --- | --- |
| `like_post_v1` | `post_id: uuid` | Updated `Post`. Sets the caller's like on a beat or demo. |
| `unlike_post_v1` | `post_id: uuid` | Updated `Post`. Removes the caller's like from a beat or demo. |
| `save_beat_v1` | `post_id: uuid` | Updated `Beat`. A demo ID saves its parent beat. |
| `unsave_beat_v1` | `post_id: uuid` | Updated `Beat`. A demo ID removes the save on its parent beat. |
| `list_saved_beats_v1` | `cursor?: string \| null`, `page_limit?: integer` | The caller's `Page<Beat>` with `items` and a nullable `nextCursor`. |

Mutation responses include current `viewer` flags and server-derived `counts`. Target IDs, like state and save state are resolved from the session and the requested post. The response to a save or unsave carries the canonical beat ID. A repeat returns the current result without inserting a duplicate or moving a saved beat to the top of the list. Unsaving and then saving again gives the beat a new save time.

On every post read, `viewer.liked` means the caller has a visible like on that post. On a demo, `viewer.saved` reflects the caller's visible save on the parent beat. The server counts visible likes per post and saves and attached demos per beat under the [moderation visibility rules](sandbox-moderation.md#visibility). A demo has zero saves and zero attached demos. Aggregate counts are available to admitted testers. The list and viewer flags reveal only the caller's reaction state.

Saved pages sort by save time descending, then beat ID descending. The default size is 20 and the allowed range is 1–50. Pass the opaque `nextCursor` as `cursor` for the next request. The cursor records a boundary so adding a save ahead of it or removing the row at the boundary leaves the next page stable. `nextCursor` is null at the end.

## Access and persistence

| SQLSTATE | Message | Meaning |
| --- | --- | --- |
| `42501` | `not_invited` | The signed-in caller has no invite grant. |
| `42501` | `revoked` | The invite was revoked, suspended or removed. |
| `42501` | `forbidden` | The session lacks the current invite grant, the caller has no profile for a write, or a write targets someone else's reaction row. |
| `P0002` | `not_found` | The requested post is unavailable, the cursor is invalid, or the page limit is invalid. |

Anonymous callers lack execution privileges and receive PostgreSQL's `42501` permission error. The RPCs take no tester ID. The reaction table sits in the unexposed `private` schema with an own-row RLS policy and column-scoped insert grants. A unique post, profile and reaction kind identifies each row. A foreign key restricts save targets to beats. Counts use set-based queries over persisted rows, so overlapping requests can observe different committed snapshots and subsequent reads reflect the committed state.

Reactions reference the owning profile, the post and the invite. Deleting any of those cascades to its reaction rows. Revoking or suspending an invite purges its reactions in the same transaction. Reaction inserts share a row lock on the invite and recheck authorization after acquiring it, so requests that race revocation cannot leave stale reactions behind. Restoring an invite starts with empty reaction state.

The migration follows the media migration and preserves its seeded reactions. Existing rows receive a save-order timestamp on upgrade. A legacy demo save moves to the parent beat. The local seed preserves existing reaction rows and skips fictional accounts with inactive grants.

## Isolated verification

Run [`playground verify`](playground.md#verify-reset-and-stop) with the pinned toolchain. The combined verifier checks repeated and concurrent writes, parent saves, save time and ID ordering, cursor stability across changes, private row isolation, anonymous and stale-session denial, revoked and suspended grants, invite and Auth deletion, and restore. It reapplies the media, reactions and ingest migrations in order against populated data, reruns the seed, and compares the persisted reaction rows.
