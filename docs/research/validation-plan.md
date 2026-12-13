# BeatHub Validation Plan

## Summary
Before building a full BeatHub MVP, you should validate two core behaviors: artists scrolling beat previews, saving, and recording short demos; and producers uploading beats and accepting tagged previews and simple licensing.[web:1][web:6][web:16][web:62][web:66] This plan is designed for a student founder with low budget and 30–300 testers.

## Key Findings
- Existing apps show strong desire to record over beats on mobile, but frustration with lag, UX clutter, and licensing confusion.[web:1][web:6][web:62][web:65][web:69][web:72][web:74]
- Indie artists and producers are most reachable via Instagram, TikTok, Discord, Reddit, and local scenes; they respond well to tools that save time and pain.

## MVP Implications
- Validation should focus on proving the core loop works and feels better than existing tools, not on building full communities or complex monetization.

## Ideal Target Niche for First Test
- Artists: Independent rappers and melodic trappers in NYC and similar urban scenes, who currently use BandLab/Rapchat/OffTop for rough ideas but complain about lag and messy projects.[web:62][web:65][web:69][web:72][web:74]
- Producers: Small but serious YouTube “type beat” producers (100–5,000 subs) who want more engaged artists and are frustrated with BeatStars noise and license confusion.[web:16][web:60][web:61]

## Outreach Messages

### Outreach to Producers
- DM / email script:
  > Hey [name], I’m building a tiny beat discovery app for indie artists. The idea: your beats show up in a TikTok-style mobile feed, artists can save them, record quick demos, and then license clean versions.
  >
  > I’m running a 30-producer beta. You’d upload 5–10 beats, set simple license terms, and we handle tagged previews and basic anti-leak protection. No platform fees, just feedback and early access.
  >
  > If you’re down to try it, I’ll send a 2-minute Loom showing the upload flow. Totally fine if it’s not a fit.

### Outreach to Artists
- DM / message script:
  > Hey [name], I’m testing a simple app for writing and recording ideas over beats without dealing with BandLab/Rapchat lag.
  >
  > You scroll a feed of curated beats, save the ones you like, and record 30–60 second demos right on your phone. Later, you can license the beat if you want to drop a full song.
  >
  > I’m adding 30–50 testers. You’d get free access, and I’ll ask for blunt feedback after a week. Interested?

## Landing Page Copy

> **BeatHub — scroll beats, record ideas, license clean.**
>
> BeatHub is a lightweight mobile studio for indie artists and producers.
>
> - Artists: Discover curated beats in a vertical feed, save what hits, and record short vocal demos in seconds.
> - Producers: Upload beats once, get real artists testing them, and offer simple licenses when they’re ready to release.
>
> No DAW bloat, no confusing contracts, no paywalls on basic features.
>
> **Join the private beta**
>
> - 30 artists, 30 producers
> - 100 beats, 30–60 second previews
> - Tagged audio previews, clean files after license
>
> Drop your email and we’ll send a quick demo and invite.

## Waitlist Questions

For artists:
- What app(s) do you currently use to record over beats? (BandLab, Rapchat, OffTop, Voloco, DAW, other)
- Biggest headache when recording over beats on your phone?
- How often do you browse for new beats per week?
- Would you mainly use BeatHub for: freestyles, song ideas, full songs, collabs?
- Are you comfortable licensing beats online? (Yes/No/Unsure)

For producers:
- Where do you currently sell or share beats? (BeatStars, Airbit, YouTube, Instagram, other)
- Biggest headache with your current platform(s)?
- Approx. number of beats uploaded and average monthly sales?
- How do you prefer to protect previews? (Tags, watermark, shorter snippets, other)
- Are you open to simple license templates (Basic/Premium/Exclusive) instead of custom contracts?

## Beta Acceptance Criteria

Artists:
- Actively recording at least weekly.
- Already using a mobile app or DAW for ideas.
- Willing to give feedback via short calls or forms.

Producers:
- At least 20 finished beats ready for upload.
- Some experience with BeatStars/Airbit/YouTube type beat ecosystem.
- Willing to accept tagged previews and simple licensing.

## Metrics That Prove Traction

Core loop metrics (first 30–100 testers):
- % of artists who complete: scroll → save at least 3 beats → record at least 3 demos within first week.
- Average demos per active artist per week.
- % of producers who upload at least 5 beats and keep them live.
- Number of demos that lead to license inquiries or off-platform releases.
- Net Promoter-style question: “How disappointed would you be if BeatHub went away?” with at least 40% answering “Very.”

Engagement / UX metrics:
- Time to first demo after sign-up.
- Crash rate and latency reports from real devices.
- % of users who say BeatHub feels faster/cleaner than their current app.

## Metrics That Signal Stop or Pivot

- <20% of artists complete the scroll → save → demo loop within first week.
- Average demos per artist per week <1 after initial novelty.
- Producers do not see any engagement (no saves, no demos) despite curated catalogs.
- Majority feedback says “I’d rather just use BandLab/Rapchat/BeatStars” with specific feature gaps you can’t realistically close.

## Risks
- Recruiting enough serious producers and artists to get non-noise data.
- Over-indexing on local scene feedback that doesn’t generalize.
- Under-measuring technical issues like latency because early testers are tolerant.

## Decisions
- Limit beta to 30–60 total testers to keep feedback manageable.
- Prioritize qualitative feedback and small, fast iterations over big feature builds.

## Open Questions
- Should licenses and payments be handled entirely off-platform in MVP (manual deals) or via lightweight Stripe integration?
- Is there a better niche (e.g., drill, pluggnb, R&B) that is more underserved than trap/hip-hop?

## Action Items
- Build a simple landing page and waitlist form.
- Start DM outreach to 50–100 artists and 50–100 producers with the scripts above.
- Define data collection: what events you log in the app and how you’ll review them weekly.
- Schedule weekly 30–60 minute feedback sessions with at least 5 artists and 5 producers during beta.
