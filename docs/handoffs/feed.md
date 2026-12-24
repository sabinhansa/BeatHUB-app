# Feed lane handoff

**Objective:** follows, likes, saves, comments, shares, Drops and Following feeds, search and discovery on real data, with the offline demo unchanged behind `DataContext`. Branch `feature/feed`, pull request into `feature/next-level`. No workers or background processes are active.

**Done:** both migrations, the live adapter, the feed, comments and share screens, the search screen, tests and [docs](../feed.md).

**Not done:** follower and following list screens (the functions exist), a post-type filter in search, a hosted run, a phone run, and ranking under many simultaneous users.

## Agreements
- Safety finds `private.safety_target_comment_v1` and `private.safety_remove_comment_v1` by name, and adds its own text check trigger on `private.post_comments.body`. The app shows a clear message when the server answers `objectionable_content`.
- Messages ships `private.notify_v1` and `private.unnotify_v1`. The feed looks them up by name and works without them.
- Database owns `sandbox_post_json_v1`. The feed only replaces the count hooks.
- Post counts now also carry `comments`, `shares` and `plays`. Verifiers that compare counts exactly spread `quiet` from `scripts/sandbox-local.mjs`.
