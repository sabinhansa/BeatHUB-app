# BeatHUB mobile UX review

**Yes, the written redesign still exposes too many destinations.** The separate Saved and Create tabs, role switching as Profile's primary action, and a second producer review surface make navigation carry work the post or profile can start. Review below is against the written plan and current issue briefs. #39's integrated build still needs the device checks. [Redesign](FRONTEND_REDESIGN.md)

**TikTok reference.** TikTok documents a side Like button, double-tap to like, and access to secondary actions through a hold or Share. BeatHUB should borrow that interaction hierarchy. Keep BeatHUB's long-press hub and use a visible More button for discoverability. All numeric values below are proposed BeatHUB targets, based on design judgment. [TikTok Help Center](https://support.tiktok.com/en/using-tiktok/exploring-videos/liking?lang=en)

## What to fold or remove

| Screen or surface | Change and reason |
| --- | --- |
| Launch and Welcome | Keep Play B's one-shot spin and swipe-in. Welcome has one sentence and one **Enter demo** CTA that opens Home. Move the demo role picker to Profile settings. Keep recovery to one short message and one action. |
| Artist Feed | Keep For You, Beats and Demos as text lanes. Show cover, title, creator and quiet playback state. Fold BPM, key, tags, credits and full caption into the hub or beat detail. Drop badges, stat chips and persistent playback chrome. |
| Post hub | Open one sheet from long press or More. Put Save beat, Share, Details and Report in one labeled list. Keep Like in the rail. Label the demo variant **Save source beat**. |
| Saved and Create | Put Saved inside Profile and open the same collection the hub writes to. Fold Create into **Record on this beat** from Beat Detail and resume drafts from Profile. Preserve old routes as redirects. |
| Beat Detail, Recorder and Demo Detail | Open from a post or draft. Beat Detail leads with Record. Recorder exposes one action at each stage. Demo Detail plays the take and keeps editing in a secondary action. Drop similar-beat carousels and redundant metadata panels in this pass. |
| Profile and Feedback | Default to the person's work and Saved. Put role switch, sign-out and feedback in a single settings menu. Feedback stays a short sheet. |
| Studio, Responses, Editor and Beta Review | Studio leads with Add beat. Keep responses as one inline list or section and push the editor from Studio. Keep Beta Review behind the existing tester flag and out of everyday navigation. |

## Numeric spec for #33

All dimensions here are **judgment**. Use dp for layout and sp for text at default scale. Measure safe-area insets separately.

- Feed artwork fills the viewport above navigation. Put the three lane labels at 13–14 sp in one top row. Use a quiet underline for selection. Position metadata 16 dp from the left and at least 12 dp above the bottom bar, with room for the rail.
- Use a lower-right rail with exactly two controls, Like above More. Use 24 dp glyphs, 48 × 48 dp targets, 8 dp vertical gap and 12 dp right inset. Use at most one count at 11 sp inside Like's target. Save and Share live one tap into More. Keep Report and Details in the sheet.
- Post title is 16 sp semibold, stepping down to 14 sp for long titles and clamping at two lines. Creator is one line at 13 sp. Optional caption is 12–13 sp, one line maximum, with the full text in the hub. Preserve text scaling and accessible full labels. Playback state gets one small indicator and an accessible Play/Pause action on the artwork.
- Bottom bar is 52 dp plus the system inset, with 22–24 dp icons, 11 sp labels and 48 dp minimum targets. Use **Home / Profile** for artist and **Studio / Profile** for producer. Keep the overlay quiet and use Volt sparingly for selected state.
- Swipe up or down to move exactly one post, single tap toggles playback, double-tap sets Like, and the rail button toggles Like. A 450 ms hold opens the same sheet as More. Remove horizontal save from this feed pass. Only the active post plays, and a tap, hold or double-tap produces one outcome.

## Pass/fail on the integrated build

| Gate | Pass |
| --- | --- |
| #39 shell | Returning demo opens role content in **0** app taps. Fresh demo opens Home in **1** tap after the one-shot splash, with Reduce Motion respected. Welcome has one visible CTA. Each main bar has two labeled tabs, a 52 dp body and 48 dp targets. Recovery has one Home action. |
| #33 feed | Three lane selectors, two rail controls, at most one inline count, no standalone Save or Share, and no persistent play button. Code meets the numeric spec. Bright and dark screenshots show legible overlays, fixed rail positions and no clipped or overlapping text at default and large type. |
| #33 hub and playback | Save and Share are one tap from the open sheet. Repeated Save leaves one item. Holding or invoking More never pages or toggles play. Dismissal returns focus to the post, and swiping stops the prior audio. |
| #34–#36 whole app | Saved is at most two taps from Home. Every visible CTA lands somewhere, Back works, and local Report and draft actions show their outcomes. Capture Welcome, both role homes, bright/dark feed, hub, Profile/Saved and Studio/editor at the integrated SHA. Include a short launch and gesture clip and record device, OS and text scale. |

## Brief changes before approval

- **#33** Replace “Minimal feed with small clamped text, long-press or More opens the post hub (share, save, report, like, details). Depends on issue 1.” Require owner-accepted #39 and the #33 spec above. Put Like in the rail and the other four actions in the hub. Issue #33
- **#34** Replace “Saved, Create, Beat detail, Record, Demo detail, shared Profile and Feedback.” Put Saved and drafts under Profile, start Record from Beat Detail, and put Feedback and role controls under Profile settings. Issue #34
- **#35** Replace “Studio with inline Responses, Beat editor, Beta Review.” Specify Add beat as Studio's primary action, Responses inline, a pushed editor and a tester-flagged Review entry. Issue #35
- **#36** Replace “A QA agent walks the whole app and flags janky animations, dead-end screens and dead buttons, then writes how to try the app on a device.” Require the measurable checklist, captures and clip above, defect repros and device setup on the tested SHA. Run after #34 and #35 integrate on top of #39 and #33. Issue #36

After #41, do **phone OTP sign-in and live seeded feed → moderation UI → producer posting UI** for owner-facing integration. Playground API and session checks can start while the UX pass runs. Wait for owner acceptance of #39 before landing new shell UI, for #33 before wiring in hub moderation, and for #35 before landing the producer editor flow. Producer upload contract work can proceed against fixtures in parallel. Enable tester publishing only after the moderation walkthrough passes on two devices. [Playground plan](PLAYGROUND_PLAN.md)
