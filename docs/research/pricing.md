# BeatHub Pricing & Stack

## Summary
For a 30-user, 100-beat audio MVP with 30–60 second MP3 previews, Supabase auth/DB, Expo mobile app, and a Lovable-powered web dashboard, you can stay under roughly 30–50 USD/month by leaning on free tiers and avoiding heavy hosting platforms.[web:7][web:11][web:12][web:14][web:13][web:15][web:18][web:22][web:20][web:31][web:39][web:46][web:49][web:52][web:54][web:47][web:50][web:55][web:48][web:51] Scaling to 100–300 testers mainly increases object storage and bandwidth costs.

## Key Findings

### Supabase
- Free tier: 0 USD/month, includes 500MB Postgres DB, 1GB bandwidth, auth, and unlimited API calls; Pro plan starts at 25 USD/month with 8GB storage and 250GB bandwidth.[web:7][web:11]

### Cloudflare R2
- Free tier: 10GB storage, 1M Class A ops, 10M Class B ops per month at 0 USD, then 0.015 USD/GB-month for storage and 4.50 USD/million Class A, 0.36 USD/million Class B.[web:12][web:14]

### Expo EAS
- Free plan: limited low-priority builds and free EAS Update; Starter plan at 19 USD/month with 45 USD of build credits; Production and Enterprise higher.[web:4]

### Bolt.new / Boltnew.ai (for web prototyping)
- Bolt.new: Free plan at 0 USD with hosting and 300K daily tokens, Pro at 25 USD/month.[web:13]
- Boltnew.ai: Free and Pro tiers, but you may not need this if using Lovable.[web:15]

### Lovable
- Free plan: includes daily build credits and monthly cloud credits; Pro around 25 USD/month; hosting often covered by included cloud credits for small apps.[web:18][web:22][web:25]

### Vercel
- Hobby (free) plan suitable for small static or serverless Next.js apps, Pro at 20 USD/user/month plus usage.[web:27][web:23][web:26][web:30]

### Railway
- Free trial: ~5 USD of free credits; ongoing Hobby plan at 5 USD/month minimum with usage-based billing.[web:31][web:35][web:39][web:37][web:43]

### Render
- Free compute and database tiers (web services, KV, Postgres) with tight limits; Starter web service from 7 USD/month.[web:20][web:24]

### Fly.io
- Retired legacy free allowances; now pure pay-as-you-go; smallest workloads often 2–5 USD/month; Hobby plan around 5 USD/month base.[web:46][web:49][web:52][web:54][web:58]

### Apple Developer Program
- 99 USD/year (about 8.25 USD/month) for app distribution; no free option for publishing to App Store.[web:47][web:50][web:55][web:57][web:59]

### Google Play Console
- 25 USD one-time registration fee; no annual subscription.[web:48][web:51]

## MVP Implications
- You can keep most infra on free tiers initially: Supabase free, Cloudflare R2 free, Lovable free, Vercel Hobby; pay only for Apple 99 USD/year and Google’s 25 USD one-time when you decide to ship to stores.

## Cheapest Setup (30 testers, 100 beats)

- Backend/auth: Supabase free (single project, Postgres, auth).[web:7][web:11]
- Object storage for audio: Cloudflare R2 free tier.
  - 100 beats × 2MB–4MB per MP3 preview ≈ 200–400MB storage – under 10GB free tier.
  - 30 testers streaming previews modestly fits in free operation limits.
- Mobile app: Expo + EAS free tier for occasional builds.[web:4]
- Web dashboard: Lovable free plan (Supabase integration, small app hosting).[web:18][web:22][web:25]
- Marketing site: Simple static Next.js on Vercel Hobby (free).[web:27][web:23]
- App stores: Delay Apple Developer Program and Google Play Console enrollment until later; use TestFlight internal testing or Android sideloading first.[web:47][web:50][web:55][web:48][web:51]

Estimated monthly cost at this stage:
- Infra: 0–10 USD (mostly free; small overages possible on R2).
- Apple/Google: effectively 8–10 USD/month if annualized, but can be delayed.

## Setup for 100–300 Testers

- Same stack, but monitor:
  - R2 storage/bandwidth: if previews or full files push past 10GB, expect 0.015 USD/GB-month and small operation charges.[web:12][web:14]
  - Supabase bandwidth: once >1GB/month, consider Pro at 25 USD/month.[web:7][web:11]
- If free Lovable hosting becomes constrained, consider small paid Lovable Pro (25 USD/month) or move dashboard to Vercel Hobby + Supabase directly.[web:18][web:22][web:23][web:27]

Estimated monthly cost for 100–300 testers:
- Supabase: 0–25 USD depending on bandwidth.
- R2: 0–5 USD for storage/ops at small scale.
- Lovable: 0–25 USD if you upgrade.
- Apple: 8.25 USD/month equivalent once you enroll.
- Total: roughly 20–60 USD/month.

## Hidden Costs
- R2 operations: many small reads/writes can incur Class A/B costs even with low storage.[web:12][web:14]
- Supabase egress/bandwidth beyond free tier, especially if you serve audio directly from Supabase instead of R2.[web:7][web:11]
- Expo EAS usage-based billing if you do frequent CI builds beyond free.
- Apple account: 99 USD/year is mandatory for App Store distribution and TestFlight at scale.[web:47][web:55]
- Domain names, email (e.g., custom domain at 10–15 USD/year).

## What to Avoid Spending on Early
- Fly.io, Railway, Render paid plans: overkill for small MVP; your use case is simple enough for Supabase + R2 + Vercel/Lovable on free tiers.[web:31][web:39][web:20][web:58]
- Heavy Expo EAS paid plans until you have frequent production builds.[web:4]
- Complex observability or analytics platforms; start with simple logging and free tools.

## Monthly Cost Estimate (MVP)

For 30–100 testers:
- Hosting + DB + storage: 0–20 USD/month (Supabase + R2 + Lovable + Vercel largely free).
- Developer programs: if enrolled, Apple 8.25 USD/month equivalent; Google zero ongoing.
- Realistic total: 10–30 USD/month at low scale.

For 100–300 testers:
- Hosting + DB + storage: 20–60 USD/month if Supabase Pro and Lovable Pro are needed.
- Developer programs: add Apple 8.25 USD/month equivalent.
- Realistic total: 30–70 USD/month.

## Risks
- Underestimating R2 and Supabase bandwidth as audio usage grows.
- Mixing storage between Supabase and R2 can complicate cost tracking.

## Decisions
- Use Supabase free + R2 free for core MVP; only upgrade Supabase Pro once metrics justify.
- Use Expo EAS free for building and avoid heavy CI.

## Open Questions
- Whether to store previews only (MP3) in R2 and keep full-quality stems off-platform at first.
- When to move from TestFlight/sideload to full App Store/Play Store distribution.

## Action Items
- Set up Supabase project and R2 bucket; wire up simple upload and streaming.
- Deploy basic Lovable dashboard and Vercel marketing site.
- Track storage and bandwidth monthly to avoid surprise bills.
