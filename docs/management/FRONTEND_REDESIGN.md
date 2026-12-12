# BeatHUB mobile redesign

Owner-approved icon is round 5 concept 02, **Play B / Night Volt**. Start from the integrated mobile baseline at `28a8d01` and import the approved `design/app-icon/round5/palette/02-play-b-volt.svg` from `6dd6fa3`. Ship a device-ready Expo build using bundled artwork, audio and deterministic artist and producer fixtures through `DataContext`. The walkthrough runs offline with no hosted sandbox or credentials.

## Design and Night Volt tokens

- Make each screen serve one clear purpose. Lead with artwork and sound on the feed, leave room around controls, and use the Play B angle sparingly in the brand treatment. Use flat fills, minimal motion and the existing Space Grotesk and DM Sans type.
- Show artwork, title, creator and playback state on each post, with one visible **More actions** target. Put secondary metadata and actions in the post hub. Step long titles down to a smaller readable size (14 sp floor at default scale), then clamp to two lines. Give the full title in the hub and to assistive tech. Respect system text scaling and let captions expand in the hub.

| Token | Night Volt | Change from [DESIGN_PALETTE.md](DESIGN_PALETTE.md) |
| --- | --- | --- |
| Canvas / panels / overlay surface | `#0F0A1A` / `#1B1429` / `#151021` | Extend the dark feed surfaces across the app, including tab bar, forms and sheets. Retire the legacy mobile backgrounds and light screen palette for this pass. |
| Main / secondary / outline | `#FAF7FF` / `#CBBFDB` / `#8D7C9F` | Retain dark text and control-outline tokens. Retain `#FFFFFF` and `#E5D9F5` for primary and secondary text over artwork. |
| Primary / on primary | `#CCFF00` / `#0F0A1A` | Volt replaces legacy green and pale-lavender selection fills. Use it for the main action and selected states with an icon, underline or label cue. Contrast is 16.57:1 on canvas. |
| Purple / on purple | `#8E2DE2` / `#FFFFFF` | Use the existing purple for sparse accents and optional filled callouts (white on purple 5.80:1). Keep purple small text off dark surfaces. |
| Artwork scrim / error | 70% black / `#FF9DA9` | Keep contrast protection over artwork and opaque interactive controls. Pair errors with a message and icon. Check 4.5:1 for normal text and 3:1 for large text and essential control boundaries. |

## Screen inventory

| Screen | Shows | Primary action |
| --- | --- | --- |
| Launch | Play B spins once and swipes into place, then hands off to the ready destination. Static mark or brief fade with Reduce Motion. | Continue automatically. |
| Welcome / demo entry | One short intro and local demo identity, with artist or producer choice inline. Returning sessions open their role home. | Enter demo. |
| Artist Feed | Full-screen For You, Beats and Demos lanes. One post per vertical swipe, compact metadata and local previews. | Play or pause the active post. |
| Post hub sheet | Full title and attribution. Like, share, save beat (parent beat for demos, explicitly labeled), report and open details. | Save beat. |
| Saved | Saved beats, artwork and a clear empty state linking to Feed. Use the same collection as the hub. | Open a saved beat. |
| Create | Start from a saved or suggested beat and resume a recent demo draft. | Choose a beat. |
| Beat detail | Preview, creator, compact metadata and linked demos. | Record on this beat. |
| Record | Local mock recorder with beat context, take state and preview. | Start recording, then stop and keep the take. |
| Demo detail | Playback, beat link and existing notes or status. | Save edits. |
| Shared Profile | Identity and role-specific work, with role switch and sign-out accessible. | Switch role. |
| Feedback sheet | Message field and local confirmation, reached from Profile. | Submit feedback locally. |
| Producer Studio | Owned beats and drafts, with linked Responses inline. | Add a beat. |
| Beat editor | Create or edit metadata and choose bundled preview and cover placeholders. | Save beat draft. |
| Beta Review | Existing opt-in preview with a local queue for authorized demo users. | Review the next item. |
| Route recovery | Clear explanation when a link has no matching screen or item. | Return home. |

Fold standalone Login, Role Select and the onboarding slideshow into Welcome. Merge both Profile routes into one shared screen and Responses into Studio. Keep Beat Editor as a Studio destination and drop the Submit tab. Remove the duplicate feed Saved sheet, license CTA, filler stats and any teaser without a destination. Map legacy routes to their replacement and preserve useful entry points, including record and edit deep links.

## Implementation waves

Use separate Claude worktrees and integrate at each dependency below. The lead owns the navigation and fixture contracts, approval and allocation. Peak parallelism is two implementation workers.

| Task | Route and dependency | Owns and passes |
| --- | --- | --- |
| 1. Theme, shell and splash | Claude Opus high, first | Own shared tokens, primitives, root and role layouts, launch/entry and route recovery. One Night Volt source styles shell and system bars. Cold start animates once, session restoration picks the right home, Reduce Motion works, and token contrast checks pass. Publish route and component contracts before 2. |
| 2. Feed and post hub | Claude Sonnet high after 1 | Own feed route, pager, sheet and fixture action contract. Page all lanes, play only the active post and preserve double-tap Like with a labeled equivalent. Long-press or More opens the same hub and focus returns on dismiss. Taps, swipes and holds do not trigger each other. Save is idempotent, system share sends attribution as text, and report records a local mock outcome. |
| 3A. Artist and shared screens | Claude Sonnet high after 2, parallel with 3B | Own Saved, Create, beat/demo detail, Recorder, Profile and Feedback. Walk Feed → Save → Saved → Beat → Record → Demo; edits, role switching and local feedback complete with recoverable empty and error states. |
| 3B. Producer screens | Claude Sonnet medium after 2, parallel with 3A | Own Studio, inline Responses, Beat Editor and opt-in Beta Review. Create, reopen and update a draft, open a response and return to Studio. Review has a complete local outcome for authorized demo users. Use shared primitives and the frozen route contract. |

Lead integrates the set, runs `corepack yarn run verify` and produces the Expo build for the owner's device. A separate Codex QA agent walks the integrated build after both implementation workers finish. Give QA the build instructions and fixture entry paths.

## Independent device walkthrough

- Use the integrated SHA and record build, device, OS and fixture identities. Test on the owner's device target. Try cold and warm launch, returning and signed-out sessions, both roles, offline mode, Reduce Motion and large text. Check focus and labels with the platform screen reader.
- Swipe every lane and play or pause successive posts. Try long and short titles, light and dark artwork, rapid gestures, double-tap and long-press. Verify hub actions, dismissal and focus, no unintended paging, no double playback and no duplicate saves.
- Follow every visible CTA and tab and test Back, cancel and legacy links. Complete the artist and producer journeys above plus role switch, sign-out and the opt-in preview. Verify local results, account isolation and clear empty, missing-item and error recovery.
- Flag jank, dropped or delayed input, layout jumps, contrast and text clipping, dead ends and misleading mock actions. Include severity, route, steps, expected and actual behavior, and a clip or screenshot. Retest fixes on the integrated build before owner review.
