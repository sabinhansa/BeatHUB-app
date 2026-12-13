# BeatHUB product roadmap

Technical Lead draft, 30 November 2026. PM review is pending. This plan builds on the PM's MVP definition, [playground plan](PLAYGROUND_PLAN.md) and [future backlog](FUTURE_BACKLOG.md). The [delivery checklist](../todo.md) maps the December milestone to GitHub and the Orca To-do board.

## December 11 pilot

By **Friday, 11 December 2026**, at least one invited producer and one invited artist on separate physical devices should be able to complete the core loop with a named operator available to help and act on reports. Invite a small cohort after the release rehearsal. Keep the two tabs for each role. Grow features through the existing Home, Studio and Profile flows.

1. **Entry.** Each tester installs the agreed build, receives and redeems an email OTP, and returns after a relaunch. An outsider is denied, and a revoked tester loses access from an existing session.
2. **Producer publishes.** From Studio, a producer uploads a cleared beat preview and optional cover with useful metadata, recovers from a rejected or interrupted upload, and publishes directly after technical validation. They can edit or remove their own post.
3. **Artist discovers and responds.** The artist swipes through live posts, hears only the active preview, likes a post, saves a beat to Profile, records a short demo over a cleared beat, and publishes a playable take with the source beat credited. The producer can open and hear the linked demo in the app.
4. **Owner moderates and supports.** The owner admits or revokes a tester, reviews a report and can take down or restore content with an audit entry. Block and mute affect the appropriate users, and removed or revoked access fails on existing media references.
5. **Evidence.** At the release SHA, record install route, device and OS, cold sign-in, playback and recording, two-account visibility, denial cases and open bugs. Ask testers to report steps and device details through the agreed private feedback channel.

The baseline at `9385686` contains the aligned shell and fixture QA, the live read adapter, persisted reaction backend, disposable playground, trusted ingest and moderation RPCs. The integrated app QA used fixtures, with simulated playback and recording. #42 owns live entry and a seeded preview smoke. The playback follow-up owns full audio lifecycle and waveform evidence, and the reaction follow-up owns real per-tester data across the new UI. Android QA

### Delivery slices

| Issue | Slice and owner | Dependency and acceptance |
| --- | --- | --- |
| #42 | Claude · OTP and live entry | Approved. On the playground, code, session restore, sign-out, role homes and seeded beat/demo playback work across two sessions. |
| #22 | Claude · Real feed audio | After #42. One audible post at a time with waveform, pause, retry and quiet transitions on swipe, exit, background or sign-out. Reuse any player work from #42. |
| #23 | Claude · Live likes and Saved | Starts from the #21 server contract and #42 live session. Preserve the #33 rail, double-tap like, hub Save and Save source beat, and Profile Saved. Repeated actions, failures and account switches reconcile with server state. |
| #44 | Claude · Tester and owner moderation | #41 RPCs and #42 for end-to-end. Connect Report, Block, Mute and owner queue. Prove role boundaries and takedown before enabling cohort posting. |
| #45 | Claude · Producer beat publishing | #40 trusted upload and #42 live session. Studio uses real uploads and validated writes. Start against the pinned contract. The two-account release check also needs #22 and #44. |
| #46 | Claude · Demo recording and publishing | #22 and #45, native build and cleared beat. Confirm capture format and playable take contract early. A second account plays the attributed demo. Scope a separate Codex brief if the backend contract needs a change. |
| #47 | Claude · Device QA fixes | Fix legacy Saved. Close or reproduce the TalkBack focus gap. Check that required editor and record controls are reachable at larger text sizes, coordinating shared paths with #45 and #46. |
| #48 | Codex · Invite operations | Use the integrated identity, moderation and playground contracts. Prove admit, resend or retry, revoke and restore under an owner session. |
| #49 | Codex · Hosted tester release | Begin planning once owner choices are set. Full hosted smoke needs #42, #48 and the intended release build. Check Auth hooks, SMTP, private media and the trusted ingest service on the selected host. |
| #24 | Codex · Independent pilot QA | Verify the integrated plan on two accounts and a physical target, incorporating the access checks from #20 and the open device checks from #36. Capture bugs and retest affected gates at the release SHA. |

The current shell and gesture decisions in #33 apply when older #22–#24 issue text describes different controls. Reconcile this plan in each brief before requesting its fingerprint approval. #42 is awaiting Claude allowance. The controller's admission rules, two-worker cap and frontend ownership govern the calendar below. Dates are targets. If Claude capacity is still blocked by December 3 or the native build path is unconfirmed, re-estimate the pilot with the owner. A fixture walkthrough or seeded playback session can collect limited feedback while the full pilot gates are open.

### 1–11 December

| Date | Target |
| --- | --- |
| Tue 1 Dec | Confirm the pilot scope, cohort devices, operator, budget and build route. Review #44 and #45 briefs and identify any #42 overlap with #22. Keep the approved #42 available for controller admission. |
| Wed 2 Dec | Freeze the playback, upload and demo handoff contracts. Record current recorder format and mixing assumptions in #46. Start the owner invite rehearsal when approved. |
| Thu 3 Dec | Prove native build installation and device access to the playground. Check Claude capacity and review the deadline against actual dispatch progress. Confirm isolated hosting and SMTP decisions. |
| Fri 4 Dec | Target an integrated local OTP and signed playback build with two accounts. Start the remaining playback, reactions and moderation work as dependencies and allowance permit. |
| Sat 5 Dec | Exercise two-account likes and Saved and the report-to-takedown path. Record a hosted release readiness check for real SMTP, ingest and distribution. |
| Sun 6 Dec | Target the first producer upload-to-discovery walkthrough and a native recording spike with a cleared beat and a trusted-ingest-compatible take. |
| Mon 7 Dec | Complete the producer and artist loop in the playground. Verify published demo playback and edit, remove, revoke and retry behavior. |
| Tue 8 Dec | Freeze the candidate. Exercise Saved, TalkBack and text scaling, publish the private build after authorization, and check device installation and operator access. |
| Wed 9 Dec | Run a release-like smoke with two real invited inboxes and one outsider. Verify auth, signed media, ingest, audience restrictions and revoke on the hosted configuration. |
| Thu 10 Dec | Rehearse the complete pilot with independent QA, close release blockers, and record the tested SHA and the go/no-go decision. |
| Fri 11 Dec | Start the invite-only pilot if the release gates pass. Capture time to first playable beat, time to first published beat and demo, playback or upload errors, and tester feedback. |

### Owner inputs and latest useful dates

| By | Owner decision or input | Effect |
| --- | --- | --- |
| 1 Dec | Name the operator and a small cohort with at least one producer and one artist, choose the supported device target, and agree on the release gate and private feedback channel. | Device choice sets the build and recorder test path. The planning default is Android first, with iOS added once signing and devices are confirmed. |
| 2 Dec | Confirm the isolated Supabase project or who may provision it, the approved ingest host, access and spend limits. Share access through the approved private mechanism. | The app needs a reachable HTTPS API and ingest endpoint. The playground handles local validation while hosting is arranged. |
| 3 Dec | Confirm a sender and SMTP access for real OTPs, the authorized private build route, and required signing access. | Real tester inboxes and a clean install can be checked early. An Android internal build is the working assumption, with TestFlight if the cohort needs iOS and has the required access. |
| 7 Dec | Supply tester addresses through the private operator workflow, confirm cleared beat samples and the upload limits, and confirm the invitation window. | The operator can seed safe material and stage the release smoke. Current ingest limits are 90 s per beat, 60 s per demo, 8 MiB per audio file and 2 MiB per cover. |
| 10 Dec | Authorize pilot distribution once presented with release evidence and unresolved defects. | A missing release gate moves the cohort start or requires the owner to explicitly approve a narrower test. |

Use the [playground runbook](../playground.md) for local qualification and [trusted ingest](../sandbox-ingest.md) and [moderation](../sandbox-moderation.md) for component contracts. A native development build supports local recorder verification. Choose a private install channel for the pilot and verify it independently of the Metro network. Use custom SMTP for the real hosted cohort. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/), [Expo internal distribution](https://docs.expo.dev/build/internal-distribution/), [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## After the pilot

| Phase | What the producer can do | Work and exit evidence |
| --- | --- | --- |
| 1. Producer toolkit | Manage a catalog, find suitable collaborators and see which beats lead to demos. | Ship profile and avatar editing, follows and Following, search by title, creator, BPM, key, genre and mood, attribution, playable responses, deduplicated notifications and aggregate analytics. Add invited post links and collaboration requests when the pilot shows demand. Deliver evidence for repeat posting, successful discovery and useful producer feedback. |
| 2. Browser studio | Start, save, reopen and finish a song in BeatHUB. | Validate scheduling and microphone latency on target browsers. Deliver audio and MIDI tracks, clip editing, tempo and grid, basic arrangement and mixing, undo and autosave, revision history and WAV/stem export. Store original project media separately from private previews. A pilot producer should finish and export a song from a blank project, then publish a preview with credit. |
| 3. Desktop studio | Open the same project on desktop and work with stable audio I/O and offline recovery. | Pick the desktop implementation after a prototype measures latency, driver support and project/render parity. Prove local caching, reopening unsynced edits, sync conflicts, file import/export and update recovery on the selected desktop operating systems. Evaluate plug-in support after the shared project format and audio engine stabilize. |
| 4. Audience and placements | Share release-ready clips, see reach and pitch cleared tracks for placements. | Add opt-in share links, attributable preview exports and campaign measurement. Pilot placement briefs and submissions with real buyers. Gate fielded submissions on rights and split consent, credits, usage terms, versioned delivery and a recorded decision. Require real conversion or accepted placements before expanding automation. |
| 5. Licensing and DSP delivery | Move a finished master into a licensed deal or deliver it to music providers and follow its status. | Scope partner-backed delivery and licensing after rights and business review. Cover master/stem delivery, artwork and metadata validation, contributor/split approvals, distributor identifiers where applicable, status and rejection handling, corrections, takedowns and payout/report reconciliation. Prove one authorized release from studio export through partner delivery and a follow-up correction before widening access. |

Review the pilot before adding profile/follow as December gates or scheduling ranking, comments and inbox. The earlier MVP placed profiles and follows in P0. This draft keeps basic identity and credits in the pilot and proposes moving profile editing and Following to the producer toolkit. Expand write limits, account deletion/export and support processes before a larger cohort. Public signup, payments, licensing contracts and DSP delivery require their own approval and evidence. Use the [future backlog](FUTURE_BACKLOG.md) for detailed post-pilot scenarios.
