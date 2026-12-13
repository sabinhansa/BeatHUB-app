# BeatHUB future backlog

All entries are **AWAITING** (queued in this backlog and unapproved). Controller admission requires the owner's approval of each scoped fingerprint. M1 already covers identity, profile data and seeded posts. M2 covers likes, saves, the paged live feed and playback. Build on those contracts. [Roadmap](MVP_ROADMAP.md) · [M1/M2 plan](M1_M2_PLAN.md) · [Model routing](../MODEL_ROUTING.md)

**Priority** P0 closes the posting and discovery loop, P1 grows and hardens the invited sandbox, P2 follows sandbox evidence. **Routes** Sol = Codex `gpt-6.2-sol` high (backend/security), Sonnet = Claude `claude-sonnet-5-5` medium for standard or high for complex frontend. Both means split backend and frontend work at the contract. **Hosted** means acceptance needs the hosted invite-only sandbox. Start implementation and verification with an isolated local stack or fixtures.

| Priority / task | Tester or operator scenario | Scope | Depends on | Route | Size | Hosted |
| --- | --- | --- | --- | --- | --- | --- |
| P0 · 01 Trusted media ingest | A tester uploads a preview and cover. A trusted probe checks file contents, codecs, bytes, cover dimensions and decoded duration, records validated metadata, and cleans up rejected or abandoned objects. | Backend | M1 private media and owner-confirmed limits | Sol | Complex | Yes |
| P0 · 02 Write and abuse limits | An invited tester retries an upload or sends too many requests. Server-side account and action limits bound storage and traffic and return a clear retry time. Extend to social writes and inbox as they land. | Both | M1 identity, 01 ingest contract | Sol + Sonnet | Complex | Yes |
| P0 · 03 Reports, takedowns, block and mute | A tester reports a post, blocks contact or mutes a creator. The owner reviews the queue and can remove content or suspend accounts with an audit trail. Accepted uploads publish directly. | Both | M1 owner privileges and post visibility, 02 | Sol + Sonnet | Complex | Yes |
| P0 · 04 Producer beat posting | A producer uploads a cleared preview and cover, adds BPM, key, genre and mood, and publishes directly after validation. They can retry, edit or remove the beat. Another tester sees the result. | Both | M1 posts, 01–03 | Sol + Sonnet | Complex | Yes |
| P0 · 05 Artist demo recording and posting | An artist records over an eligible beat, previews or retries a take, then directly publishes or removes a linked demo with producer attribution. Verify recording in a native development build. | Both | 01–04, owner-cleared recording fixtures | Sol + Sonnet | Complex | Yes |
| P0 · 06 Owner invite operations | The owner admits a cohort, resends expired invitations, sees delivery or acceptance status and audits revokes and restores using the existing dashboard controls. | Both | M1 allowlist and owner role | Sol + Sonnet | Standard | Yes |
| P0 · 07 Profile editing and avatars | A tester edits their name, handle or role, replaces a private-bucket avatar and opens another tester's profile and posts. Avatar reads respect invite and block controls. | Both | M1 profile data, 01 image validation, 03 | Sol + Sonnet | Complex | Yes |
| P0 · 08 Follows and Following lane | An artist follows a producer, sees their latest beats and demos in Following, and stops seeing them there after unfollowing or blocking. | Both | M2 paging, 03, 07 | Sol + Sonnet | Complex | Yes |
| P1 · 09 Search and filters | An artist searches titles or handles and narrows beats by BPM range, key, genre and mood. Results page and honor invite, mute and block visibility. | Both | M2 paging, 03, 04, 07 | Sol + Sonnet | Complex | Yes |
| P1 · 10 Comments and replies | A tester comments on a beat and its producer replies. Authors can remove their messages and testers can report comments or hide blocked and muted authors. | Both | 02–04, 07 | Sol + Sonnet | Complex | Yes |
| P1 · 11 Invited share links | A recipient opens a shared post link after sign-in if admitted and allowed. Missing or removed posts resolve to a safe fallback. | Both | M1 auth, 03–05 | Sol + Sonnet | Standard | Yes |
| P1 · 12 In-app notifications | A producer sees deduplicated alerts for a new demo, reply, like or follow, can mark them read, and can open the source if it is still visible. | Both | M2 likes, 03, 05, 08, 10 | Sol + Sonnet | Complex | Yes |
| P1 · 13 Collaboration requests | An artist requests a collaboration from a beat or linked demo. The producer accepts or declines, the artist can withdraw, and accepted contributors appear in credits on the resulting post. | Both | 03–05, 12, 16 | Sol + Sonnet | Complex | Yes |
| P1 · 14 Producer analytics | A producer checks daily plays, completion, saves and demos on their own beats. Deduplicated events and aggregates show trends without exposing individual listeners. | Both | M2 playback and saves, 04–05 | Sol + Sonnet | Complex | Yes |
| P1 · 15 Offline cache and playback recovery | A tester on a train resumes an interrupted preview and sees recently viewed metadata. Scope cached data to the account, expire it with the access window and clear it on sign-out or detected revocation. | Both | M1 media access policy, M2 player, 03 | Sol + Sonnet | Complex | Yes |
| P1 · 16 Credits and licensing placeholders | A listener sees the producer, source beat and contributed credits, plus a plain preview-use label. Fixture screens describe preview access without a checkout or agreement flow. | Frontend | M1 post and attribution fields | Sonnet | Standard | No |
| P1 · 17 Account deletion and export | A tester exports their profile and authored activity or requests deletion. Confirm identity, revoke access, clean up private media and define how links and credits remain readable for other authors' posts. | Both | M1 identity and storage, 03–05, 06; extend coverage as new data ships | Sol + Sonnet | Complex | Yes |
| P1 · 18 For You discovery ranking | A tester gets a mix of recent and engaging posts with an explainable ordering and a cold-start mix. Removed, blocked and muted content stays excluded. | Both | M2 stable feed, 03, 08, 14 | Sol + Sonnet | Complex | Yes |
| P2 · 19 Opt-in inbox and DMs | An invited artist opens a request thread and can accept, decline or report a message. Blocks prevent contact, and message limits and deletion rules apply. Revisit after the sandbox shows a need beyond collaboration requests. | Both | 02, 03, 12, 13, 17 | Sol + Sonnet | Complex | Yes |

Use the M1 assumptions of beat previews up to 90 seconds, demos up to 60 seconds, audio up to 8 MiB and covers up to 2 MiB as the starting point for 01. Confirm accepted formats and limits before enabling uploads. Product moderation begins after publication. Technical ingest validation gates media eligibility.

## Recommended next eight tasks

1. **01 Trusted media ingest.** Pin the upload contract and verify it locally against valid and rejected files.
2. **02 Write and abuse limits.** Enforce byte, request and concurrency budgets before admitting tester uploads.
3. **03 Reports, takedowns, block and mute.** Prove the report-to-removal path and visibility rules before enabling direct posting.
4. **04 Producer beat posting.** Prove upload, validation and publication with a second tester.
5. **05 Artist demo recording and posting.** Prove the record-and-post loop on the selected native device.
6. **06 Owner invite operations.** Harden cohort onboarding ahead of wider testing. This can run alongside an independent frontend slice after the lead pins the interfaces.
7. **07 Profile editing and avatars.** Complete cross-tester profile views and avatar lifecycle.
8. **08 Follows and Following lane.** Verify follow, unfollow and blocked visibility across two accounts.

Keep at most two implementation workers active. Verify each hosted gate with invited test accounts after local checks pass. Set deletion and export behavior before expanding the cohort. Hold messaging for a product decision informed by sandbox usage.
