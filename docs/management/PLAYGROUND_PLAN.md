# BeatHUB multi-user testing playground

**Proceed with the playground now.** Use the real Supabase Auth, Postgres and Storage services in disposable containers and the #19 live adapter. Treat hosted deployment as a later environment check. This revises the acceptance recommendation for the [future backlog](FUTURE_BACKLOG.md). Entries remain AWAITING pending scoped approval.

## Replace the blanket hosted gate

All 19 items can reach functional acceptance on the playground. The last column names the extra evidence to collect only if that environment or service will be used. A real device or native development build is a separate requirement from a hosted database.

| Backlog item | Playground acceptance | Later environment check |
| --- | --- | --- |
| 01 Trusted ingest | Accept valid files and covers. Reject malformed, oversized and overlong inputs. Verify owner binding, manifest and cleanup. | Deployed worker limits and object lifecycle on the selected host. |
| 02 Abuse limits | Drive concurrent and repeated requests from two test accounts. Verify independent quotas, retries and limits at the write boundary. | Internet-edge limits, ingress quotas and distributed load on the deployed path. |
| 03 Moderation | Publish directly, report and audit takedown. Verify block, mute and suspension across accounts, including old sessions and media links. | Smoke the removal path on the deployed gateway and storage configuration. |
| 04 Beat posting | Producer uploads, retries, edits and removes. A second account sees the accepted beat and its playable preview. | Check deployed upload limits and mobile performance over the internet in the release smoke. |
| 05 Demo posting | Record on a physical device with a native development build, then upload, publish and play the credited demo on a second account. | Device and distribution coverage. |
| 06 Invite operations | Admit, resend, expire, revoke and restore with Mailpit. Verify owner-only actions, audit and invalidation. | Real SMTP delivery, templates and provider resend behavior. |
| 07 Profiles and avatars | Edit, replace and remove avatars. Verify another tester's view and invite and block boundaries. | Check deployed private media in the release smoke. |
| 08 Follows | Follow and unfollow across two accounts and verify ordered Following pages and block exclusion. | Covered by playground. |
| 09 Search and filters | Seed tied timestamps and varied metadata. Verify match, pagination and exclusion by invite, block and mute. | Query performance at target volume on selected infrastructure. |
| 10 Comments and replies | Comment, reply, remove and report across accounts. Check isolation, block and mute. | Covered by playground. |
| 11 Share links | Open installed-app links as admitted, signed-out, uninvited and blocked users. Exercise missing and removed posts. | Validate the actual HTTPS domain and installed app association. Requires a domain for that check. |
| 12 Notifications | Check per-user event delivery, deduplication, read state and safe fallback for removed sources. | Device push credentials and delivery if push is later scoped. |
| 13 Collaboration | Exercise request, withdraw, accept and decline with two accounts. Verify accepted credit on the linked post. | Covered by playground. |
| 14 Producer analytics | Replay events, verify deduplication and totals, and deny reads of another producer's aggregates. | Check deployed collection and aggregation capacity if used. |
| 15 Offline and playback | Drop and restore the device network. Verify resume, cache expiry, account switches and purge when revocation becomes known. | WAN latency and actual media edge behavior. |
| 16 Credits and licensing placeholders | Verify attribution, source links and preview-use labels with fixtures. | Covered by fixtures. |
| 17 Account deletion and export | Verify reauthentication, export contents, row and object cleanup, retained credits and stale-session denial. | Check retention and purge behavior for the actual deployment's backups and logs. |
| 18 Discovery ranking | Repeat deterministic cold-start and engagement ordering. Verify filtering and stable paging. | Performance and relevance with representative traffic and data. |
| 19 Inbox and DMs | Test recipient isolation, consent, reports, block and limits across accounts if the feature is approved. | Delivery and capacity on the selected deployment if adopted. |

## One-command design

- **Up.** Proposed `playground up --testers 6` uses the pinned CLI and Docker with a dedicated local project and known ports. Preflight tools and port ownership, start services, replay migrations, wait for Auth templates and Storage readiness, seed, then start Expo and print a QR and endpoint summary. Reuse `sandbox-local.mjs`, `seed-sandbox-media.mjs` and the identity and media verifiers. Use run-local output and keep privileged keys and OTPs out of logs and app bundles. [Supabase local development](https://supabase.com/docs/guides/local-development)
- **Seed and sign in.** Parameterize N admitted fictional users, with at least one artist and one producer, plus a separate owner, revoked and never-invited controls. Seed stable IDs, covers and listenable previews. Fixed path is select a seeded identity, request OTP, enter the short-lived code privately retrieved by the operator's local helper from Mailpit, then enter the live feed. Automated tests retrieve and redeem codes directly. Preserve Auth hooks, RLS and normal client roles throughout.
- **Verify, reset and stop.** `playground verify` runs the existing checks plus separate-session smoke tests on a disposable test seed. `reset` rebuilds only the named playground's database, Auth, Storage objects and Mailpit state and reseeds. Use clean app sessions after reset. `down` stops Expo and the named containers and removes their disposable state. Validate local target and ownership before each destructive action, and preserve failure logs without credentials.
- **Two devices.** Put phones on the same trusted LAN and use the host LAN IP for the API and the Expo QR for the bundle. An emulator can use its host alias (Android `10.0.2.2`) or the same reachable LAN address. Launch Metro with `EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live`, `EXPO_PUBLIC_SUPABASE_URL` and the local `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Confirm that each device reaches both endpoints and plays a signed preview. Prefer LAN first and use trusted HTTPS where required by device policy. [Expo CLI](https://docs.expo.dev/more/expo-cli/) · [Expo environment variables](https://docs.expo.dev/guides/environment-variables/)
- **Remote friends, opt-in.** Use a private tunnel or VPN to the API and Metro, or run the pinned containers on a small private host and distribute a test build pointed at its HTTPS API. An Expo bundle tunnel alone leaves the API address unchanged. Only expose the app gateway to named testers. Keep Mailpit, database, Studio and reset tools private. [Expo tunnel behavior](https://docs.expo.dev/more/expo-cli/#tunneling) · [Supabase Docker hosting](https://supabase.com/docs/guides/self-hosting/docker)
- **Manual.** First-time Docker and device network setup, scanning the QR, entering OTPs on devices, and recording and playback UX checks. Expo Go can cover compatible flows. Use a native development build for the planned recorder and installed-app link checks.

**Smallest later check.** Mailpit proves the OTP flow inside the stack. It cannot prove real email delivery, public internet exposure or production auth settings. When real invitations or a release are needed, smoke one isolated release-like deployment with the intended SMTP, HTTPS gateway and Auth settings. Use two real invited inboxes and one uninvited attempt. Verify code delivery and expiry, deny the outsider, play signed media on a device, revoke one tester and retry with the old session. Verify public reachability and that operator endpoints stay private. Compare production settings explicitly before any production release.

## Next six tasks

| Order | Backend or frontend task | Dependency and pass condition |
| --- | --- | --- |
| 1 | Codex Sol high · playground runner and fixtures | Extend the local scripts. Two clean runs produce the same seed and pass automated two-account, denial and reset checks. |
| 2 | Claude Sonnet high · device entry and live feed | Parallel with 1 after seed and endpoint contracts are pinned. Replace mock-only entry in playground mode with OTP UI and #19 session handling. Two devices sign in independently and play the same seeded media. |
| 3 | Codex Sol high · trusted ingest and upload limits (01, first slice of 02) | After 1. Validate bytes, format and duration, and enforce upload and concurrency budgets before registration. |
| 4 | Claude Sonnet high · producer posting UI (04) | Parallel with 3 after the upload contract is pinned. Exercise picker, progress, validation and retry with fixtures, then integrate against the runner. |
| 5 | Codex Sol high · moderation backend (03) | After 3. Prove report, takedown, block, mute and owner audit across accounts and old media access. |
| 6 | Claude Sonnet high · tester and owner moderation UI (03) | Parallel with 5 on a frozen API contract. Connect post-hub reporting and dashboard actions. Complete a two-device post, report and removal walkthrough before enabling tester publishing. |

Run the backend/frontend pairs with at most two workers. Demo recording (05) follows protected beat posting. Invite workflows and the rest of 06–19 proceed against the playground as their feature dependencies land. Hosted verification stays a separate release task.
