# Sandbox moderation

Issue #41 adds post-publication moderation to the invite-only sandbox. Beats and demos publish immediately through the existing validated write path. The sandbox owner has the provisioned `user_roles.admin` grant. Moderation RPCs require the owner's active sandbox OTP session. Profile roles carry no owner privileges.

## Reports and personal controls

| RPC | Arguments | Result |
| --- | --- | --- |
| `report_post_v1` | `post_id: uuid`, `reason_code: string`, `note?: string \| null` | The caller's open report for a visible beat or demo. An existing open report returns with its original reason, note, and timestamps. |
| `get_report_v1` | `report_id: uuid` | The report, visible to its reporter and the owner. |
| `set_block_v1` | `target_id: uuid`, `enabled: boolean` | Void. Set or clear the caller's block of the target profile. |
| `set_mute_v1` | `target_id: uuid`, `enabled: boolean` | Void. Set or clear the caller's mute of the target profile. |

The report reason codes are `spam` for spam or deceptive promotion, `harassment` for abuse, `inappropriate_content` for unsuitable material, `copyright` for suspected rights infringement, and `other` for other concerns. Notes have a 500-character limit. The backend trims surrounding spaces and stores a blank note as null. The unique open report is scoped to the reporter and post. After resolution, the reporter can submit a new report. Report history survives deletion of a post. Deleting a profile clears its id, note and words from reports.

A report contains `id`, `postId`, `reporterId`, `reasonCode`, nullable `note`, `status`, `createdAt`, and nullable `resolvedAt`. Status is `open`, `reviewed`, or `dismissed`. Timestamps are ISO 8601 strings. The post author receives no report information from the backend.

## Owner RPCs

| RPC | Arguments | Result |
| --- | --- | --- |
| `list_reports_v1` | `status_filter?: string \| null`, `cursor?: uuid \| null`, `page_limit?: integer` | `{ items: Report[], nextCursor: uuid \| null }`. A null filter includes all statuses. |
| `resolve_report_v1` | `report_id: uuid`, `status: "reviewed" \| "dismissed"`, `reason: string` | The saved report with the new status and resolution timestamp. The owner can revise a resolution. |
| `set_post_removed_v1` | `post_id: uuid`, `removed: boolean`, `reason: string` | `{ postId: uuid, removedAt: string \| null }`. True takes down the post. False restores it. |
| `set_account_suspended_v1` | `invite_id: uuid`, `suspended: boolean`, `reason: string` | `{ inviteId: uuid, status: string }`. Unsuspension of a suspended invite sets it to `accepted` and requires a fresh OTP sign-in. |

The report queue sorts by creation time and report ID in descending order. Page size defaults to 20 and accepts 1–50. Pass `nextCursor` with the same filter to fetch the next page. The cursor remains usable if the report at the page boundary changes status.

Every successful owner mutation appends an audit row in the same transaction, including repeat calls. A row records the actor Auth UUID, action, report/post/invite UUID, timestamp, and trimmed reason of 1–500 characters. Legacy dashboard invite changes that suspend or reactivate an invite also write audit rows, with the reason `Dashboard invite status change`. Client roles have no audit table access. A database trigger rejects updates, deletes, and truncation. The owner queue returns report data and resolution status.

## Visibility

- Blocking works in both directions. Testers lose access to each other's profiles, posts, signed playback, and reaction targets. They also lose access to demos linked to each other's beats and cannot attach new demos to them. Like and save counts exclude reactions between the blocked pair and reactions by a blocked profile in the viewer's results on third-party posts. Reverse blocks are independent. The relationship rows stay private and existing reactions are available again when both blocks are cleared.
- Muting hides posts by the muted profile from the caller's feed, direct post reads, linked demo lists, saved lists, and signed playback. The muted profile can still see the caller. Muted authors' demos are excluded from the caller's demo counts. Muting the author of a parent beat still allows the caller to see another creator's demo, with the parent save flag off. Profiles and other reactions remain visible under the normal block rules.
- Takedown hides a beat or demo from testers, including its author. Demos attached to a removed beat are hidden until the beat is restored. The owner can inspect removed metadata with null media URLs, zero counts, and false viewer flags. Counts exclude removed demos. Restore makes the existing post and its surviving reactions visible again under the caller's block and mute rules.
- Suspension uses the existing live invite check. Old sessions immediately lose reads, writes, and signed playback. The reaction cleanup trigger removes the suspended account's likes and saves. Previously published posts stay available subject to the post's moderation state. Unsuspension does not restore access to the old session.

RLS applies these rules to direct profile and post-table reads, including the security-invoker `beats` and `demos` views. The existing feed, single-post, demo-list, and saved-list RPCs use the same policies and the moderated serializer. Storage checks the exact post reference, session, and current visibility per request.

## Media and errors

The backend denies access to the removed post's media immediately, including previously issued links and cover links. Moderation changes invalidate tickets for that post and tickets for any demo whose parent was removed. After restoration, fetch a new ticket. If another visible post references the same object, its independent ticket still works. Takedown retains the post, manifest, and bytes for restore. Physical object cleanup is later retention work and must account for shared references and the restore window. Clients holding a ticket from before this migration must fetch the post again.

| SQLSTATE | Message | Meaning |
| --- | --- | --- |
| `42501` | `not_invited` | The signed-in caller has no invite. |
| `42501` | `revoked` | The caller's invite was revoked, suspended or removed. The account RPC also returns this for a revoked target invite. |
| `42501` | `forbidden` | The caller lacks the required role, session grant or profile, targets themself for a block or mute, or supplies invalid mutation fields. |
| `P0002` | `not_found` | A post, report, profile or invite is missing or hidden, or the queue filter, cursor or page size is invalid. |

Anonymous requests receive PostgreSQL's `42501` execution permission error. Malformed UUIDs fail PostgREST type parsing before the RPC executes.

Run [`playground verify`](playground.md#verify-reset-and-stop) to replay the migration and seed and exercise the moderation boundary in separate local sessions. Reports on other content, decisions, appeals and the moderation screens are in [Safety](safety.md).
