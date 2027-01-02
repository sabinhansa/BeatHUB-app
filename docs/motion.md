# Motion system

Contract: `frontend/src/motion` (tokens, hooks, `rubberBand`, `haptic`). Rules: [Demo plan, motion rules](DEMO_PLAN.md#motion-rules-contract-frontendsrcmotion). Every animation reads these tokens; nothing hard-codes a duration or curve. All hooks respect Reduce Motion.

## Pages and sheets

Every move of a whole page follows one of these rules. Pages and sheets share one curve (`easing.glide`) and one length (`duration.page`), except where the system draws the transition.

| Move | What happens | Where |
| --- | --- | --- |
| Between neighbours, sideways | Pages sit side by side and follow the finger. A tap slides the same way, and the indicator moves with the pages. | Drops and Following, Profile tabs, Shop categories (`SwipePages`, `PageSlot`), bottom tabs (`TabScene`, tap only) |
| Deeper | The new page covers the old one from the right. The old one moves back. Swipe from the left edge to return. | Profiles, posts, listings, chats, settings (`DEEPER`) |
| Steps inside one screen | The same as deeper, drawn by `CoverPages`. A step that asks before it lets go can't be swiped back. | Post a video: film, edit, post, pick a beat |
| A creator's profile from the feed | The same, pulled in by the finger from the right edge (`PageCover`). | Feed |
| A task | Rises from the bottom. | Record, post a video, beat editor, Post to Shop, share in a chat (`TASK`), every sheet (`useSheetMotion`) |
| Post to post | The system's own paging. Names, captions and buttons fade and lag with the distance from the middle, so they follow the finger too. | `FeedPager`, `useArrival` |
| Signing in or out | Fades, because nothing is next to it. | `SESSION` |

- Screen transitions live in `src/navigation/transitions.ts`. Don't write an `animation` in a layout.
- A released page starts at the finger's speed (`settlePage`), so a fast flick finishes sooner.
- A page that slides in arrives complete: `EntranceProvider value={false}` turns off its staggered entrances.
- Tabs and Following are built right after the launch animation (`useAfterLaunch`), before anyone opens them, so they don't slide in empty.
- A listing or purchase opened from outside the Shop sits on top of the app (`app/shop`), like a profile or a post. Never push into another tab: it slides sideways, can't be swiped back, and leaves that tab on the pushed page.
- Use `SafeArea`, not the library's `SafeAreaView`, which moves the header during the slide.
- Name `index` first in a `Stack`. The first screen named there is the one it opens on.
- With Reduce Motion, pages change without a slide.
- Browsers don't play the `DEEPER` and `TASK` transitions. Check those on a phone.

## Sound between posts

`useSoundFade` fades a post in over 160 ms and out over 90 ms, and never pauses a player that was not started. Give every expo-audio player `SHARED_SESSION`. Without it, pausing one beat switches off the iPhone's audio for the video that follows.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `duration.instant` | 100 ms | press, icon crossfade |
| `duration.fast` | 160 ms | popovers, menus, chips, toggles |
| `duration.base` | 220 ms | sheets, rows, tab indicator, toasts |
| `duration.page` | 340 ms | whole pages and sheets |
| `duration.slow` | 320 ms | staged screen reveals (Welcome) |
| `exit(ms)` | 80% of entrance | every exit |
| `easing.enter` / `exit` / `move` | ease-out / ease-in / ease-in-out | entrances / exits / moves |
| `easing.glide` | fast start, soft landing | whole pages and sheets, both ways |
| `curve.*` | bezier points | the same curves for React Native `Animated` (gesture-driven sheets) |
| `stagger.row` / `detail` | 30 / 45 ms | list rows / details settling |
| `scale.press` / `popoverFrom` / `pulse` / `knobStretch` | 0.97 / 0.95 / 1.12 / 1.12 | |
| `spring.ui` / `settle` | critically damped / no visible bounce | everyday UI; `playful` only for expressive feedback |

Hooks: `usePressScale`, `usePulse`, `useChangePulse(trigger)` (pulses when a value changes after mount), `useStaggeredEntrance`, `useVisibility`, `usePopover`, `useCrossfade`. `haptic("light" | "selection" | "success")` is a no-op on web.

## Primitives (`src/components/ui`)

| Primitive | Motion |
| --- | --- |
| `PressableScale` | The base tappable: 0.97 while held (no tween), follow-through on release, optional haptic (`haptics="light"` for primary actions). Plain `style` only, not the function form. |
| `AnimatedIconSwap` | Change `icon` or `color` and it crossfades (old shrinks to 0.8, new grows from 0.8, overlapping). |
| `StaggerItem`, `StaggerScope` | Rise 8 dp and fade in, 30 ms apart. Inside a `StaggerScope` items take their slot in render order; `ModalSheet`, `Sheet` and `Popover` provide one. |
| `Popover`, `Menu`, `useAnchor` | Anchored to a measured trigger, scales from 0.95 with its transform origin at the trigger, 160 ms in, 128 ms out. `Menu` is a Popover with staggered rows. |
| `Button` | PressableScale; primary fires a light haptic. `pressedScale` deepens the press for anticipation (Welcome uses 0.94). |
| `IconButton` | Press scale, crossfaded outline/filled glyph, pulse when `active` turns on, pulse on every `pulseKey` change, the count echoes the pulse (secondary action). |
| `ActionRail` | Same as IconButton; pass `pulseKey` on a `RailAction` after a confirmed action. |
| `Chip` | Press scale, panel to volt fill crossfade, check scales in. |
| `Segmented` | One shared indicator slides with ease-in-out and stretches 12%; label colours follow it. |
| `ModalSheet` | Rises 340 ms, leaves 272 ms, on the glide curve; the scrim follows the sheet; drag down to close, drag up rubber-bands; rows stagger. |
| `Sheet` (gorhom) | The same glide, over-drag resistance, staggered rows. |
| `SheetRow` | Press scale, auto stagger inside a sheet, crossfaded glyph. |
| `Header` | A changed title crossfades. |
| `EmptyState` / `ErrorState` | Glyph, title, line and action settle 45 ms apart. |
| `ToastProvider` | Drops from the top edge it is anchored to, leaves back into it 20% faster; success pulses its check and fires a success haptic. |

Shell: the artist tab bar (`src/components/navigation/TabBar.tsx`) crossfades each tab's icon and pops a bubble in under the selected one. The centre `CreateButton` opens a `Menu` from the button (Record a demo, Post to Shop) and turns its plus into a close glyph.

A sideways gesture reads the page it is on from a shared value, not from a React prop. A second swipe can start before React has drawn the page the first one opened.
