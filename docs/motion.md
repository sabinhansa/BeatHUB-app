# Motion system

Contract: `frontend/src/motion` (tokens, hooks, `rubberBand`, `haptic`). Rules: [Demo plan, motion rules](DEMO_PLAN.md#motion-rules-contract-frontendsrcmotion). Every animation reads these tokens; nothing hard-codes a duration or curve. All hooks respect Reduce Motion.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `duration.instant` | 100 ms | press, icon crossfade |
| `duration.fast` | 160 ms | popovers, menus, chips, toggles |
| `duration.base` | 220 ms | sheets, rows, tab indicator, toasts |
| `duration.slow` | 320 ms | staged screen reveals (Welcome) |
| `exit(ms)` | 80% of entrance | every exit |
| `easing.enter` / `exit` / `move` | ease-out / ease-in / ease-in-out | entrances / exits / moves |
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
| `ModalSheet` | Rises ease-out 220 ms, leaves ease-in 176 ms; drag down to close, drag up rubber-bands; rows stagger. |
| `Sheet` (gorhom) | Ease-out timing config, over-drag resistance, staggered rows. |
| `SheetRow` | Press scale, auto stagger inside a sheet, crossfaded glyph. |
| `Header` | A changed title crossfades. |
| `EmptyState` / `ErrorState` | Glyph, title, line and action settle 45 ms apart. |
| `ToastProvider` | Drops from the top edge it is anchored to, leaves back into it 20% faster; success pulses its check and fires a success haptic. |

Shell: the artist tab bar (`src/components/navigation/TabBar.tsx`) crossfades each tab's icon and slides one shared volt indicator between tabs. The centre `CreateButton` opens a `Menu` from the button (Record a demo, Post to Shop) and turns its plus into a close glyph.
