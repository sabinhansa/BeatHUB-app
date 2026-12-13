# Sunday demo plan (Dec 13, 2026)

Goal: a self-contained, mobile-first BeatHUB demo that runs with no backend (fixture repository behind `DataContext`), shown on an iPhone simulator on the owner's Mac or in Expo Go.

## Phases

1. **Frontend refinement** (parallel): motion system, TikTok-style feed (For You, Beats, Demos), profile, welcome and navigation, all in phone format.
2. **Marketplace**: a Shop tab for beats, acapellas, loops, sample and drum kits, presets and services. Browse, filter, search, product pages with preview, and a posting flow for producers.
3. **Buying**: producers set license tiers and prices when posting (MP3 lease, WAV lease, trackout, unlimited, exclusive, or a fixed price for kits). Artists pick a tier, check out (simulated payment), and get the item in a Purchases library. "Buy" on any feed post opens that listing in the Shop.
4. **Music platforms and rehearsal**: link Spotify, Apple Music, SoundCloud and YouTube on a profile, show them on the profile, and open the artist page in the platform app. Then a scripted demo run on the simulator.

## Ownership (avoid edit collisions)

| Lane | Owns |
| --- | --- |
| A. Motion and shell | `src/motion/*`, `src/components/ui/*`, `src/components/navigation/*`, `src/components/ToastProvider.tsx`, `FeedbackProvider.tsx`, `src/components/welcome/*`, `src/components/launch/*`, `src/theme/*`, `app/_layout.tsx`, `app/index.tsx` |
| B. Feed | `src/components/feed/*`, `src/components/beat/*`, `src/components/demo/*` (if present), `WaveformVisualizer.tsx`, `BeatCover.tsx`, `src/feed/*`, `src/hooks/useFeedLane.ts`, `useSimulatedPlayback.ts` |
| C. Profile and creation | `src/components/profile/*`, `src/components/record/*`, `src/components/producer/*`, `app/producer/*`, `app/record/*` |
| D. Marketplace and buying | `app/shop/*`, `src/components/shop/*`, `src/data/shop*.ts`, shop types and repository methods, the Shop tab entry in `app/artist/_layout.tsx` |

Shared files (`src/types`, `src/store/DataContext.tsx`, repositories, `app/artist/_layout.tsx`): add, do not rewrite. The lead merges.

## Motion rules (contract: `frontend/src/motion`)

Ease out for entrances, ease in for exits, ease in out for moves. Dropdowns and popovers 150-250 ms, starting at scale 0.95 and entering from and exiting to their trigger. Exits 20% shorter. Stagger list rows by 30 ms and details as they settle. Scale 0.97 on press, with no tween while held. Moving knobs stretch 12% along their travel. Arcs for object movement. Pulse to confirm success. No bounce on everyday UI (springs `ui`/`settle`); `playful` only for expressive feedback. Overlap old and new states (crossfade), mask for reveals and colour changes, crossfade icons. Rubber band past bounds. Reuse one shared layout for moving indicators. Animation principles: squash and stretch, anticipation, staging, follow-through, slow in and out, arcs, secondary action, snappy timing, exaggerated feedback on key moments. Respect reduced motion.

UX laws: Fitts (44 pt minimum, 48 pt primary, bigger hit areas), Hick (few choices per screen, progressive disclosure), Doherty (respond under 400 ms, optimistic UI), Postel (forgiving inputs), Jakob (TikTok, Instagram and BeatStars conventions), frequency of use (common actions closest to the thumb). The app must not feel crowded.

## Do not use

Purple-to-blue gradients, gradient hero text, emojis in headings, Inter everywhere, Space Grotesk, Instrument Serif, serif italic accents, coloured-border cards, glassmorphism cards, low-contrast dark mode, three icon boxes in a row, a badge above a headline, Lucide icons everywhere, untouched shadcn, fade-in on scroll, cursor-following beams, buttons that fade on hover, inconsistent spacing, em dashes in copy, generic buzzword copy, grain over gradient.

## Verification

Every change is checked in phone format: `yarn typecheck`, targeted Jest tests, then `npx expo export --platform web` and `node scripts/phone/shoot.js <export> <out> <steps.json>` (393x852 touch viewport). Native check on the iOS simulator before the demo.
