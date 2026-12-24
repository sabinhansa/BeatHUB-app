# Feed lane handoff

Paused on 2026-12-24 at sabin's request to run about three threads at a time. Resume when the coordinator says so. No workers or background processes are active.

**Objective:** follows, likes, saves, comments, shares, Drops and Following feeds, search and discovery on real data, with the fixture demo unchanged behind `DataContext`.

## Done
- `20261224150000_feed_social_v1.sql`: follows, comments, comment likes, shares, listening events, their RPCs and the count hooks. **Written, never applied or tested.** Likes and saves already exist (`docs/sandbox-reactions.md`).

## Next
1. Merge `feature/next-level` once the database schema has landed. Check that the parameter names and types of `private.post_feed_counts_v1`, `private.profile_feed_counts_v1` and `private.listing_plays_v1` match, since `create or replace` cannot rename them. `listing_plays_v1` is still to be replaced.
2. Apply the migration to a local stack and fix what breaks. A follow racing a block of the same pair can survive the block's cleanup: take a shared lock per pair, or hide it at read time.
3. Notifications: call `private.notify_v1(recipient, kind, actor, target_type, target_id, preview)` and `private.unnotify_v1(...)` for `follow`, `comment`, `reply` and `comment_like`. Messages ships them in `20261224130000_messages_v1.sql` and already sends `like` and `demo`.
4. Ranking migration (`feed_sessions` is its table). First page ranks recent visible posts and stores the order, the cursor is session plus offset. Score: smoothed engagement (finished plays, likes, saves, comments, shares, licence opens, demos, minus skips under 3 seconds), age decay, affinity by genre, BPM and follows, penalty for posts already heard. Every fifth slot goes to a new post with few listens. At most two posts in a row from one creator. No machine learning.
5. Following feed (newest first), people and post search (including BPM and key), and an empty-query discover page.
6. App: an optional `social` adapter beside `reactions`, live comments and follows in `DataContext`, a listening tracker from feed playback, and a search screen that follows existing components. Comments need a client-made UUID so a retry is stored once. Do not surface bad input as `forbidden`, because the app treats that code as a denied session and signs out.
7. A `verify-sandbox-feed.mjs` covering who can and cannot read or write each table, the Jest suite, then a PR into `feature/next-level`.

## Agreements
- Safety finds `private.safety_target_comment_v1` and `private.safety_remove_comment_v1` by name, and adds its own text check trigger on `private.post_comments.body`.
- Database keeps the `sandbox_*` names and owns `sandbox_post_json_v1`. Do not redefine it.

## Local stack
Start `dockerd`, install `supabase@3.4.0`, copy `apps/web-dashboard/supabase` to a scratch folder and run `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io supabase start` there. The eight existing migrations applied cleanly this way.
