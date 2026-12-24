# Feed, comments and search

Follows, comments, shares, listening signals, the two feeds, search and discovery. Likes and saves are in [Reactions](sandbox-reactions.md). Migrations: `20261224150000_feed_social_v1.sql` (what people do) and `20261224151000_feed_ranking_v1.sql` (what they see). TypeScript shapes: [`social.ts`](../frontend/src/contracts/social.ts).

Tested on a local Supabase only. No hosted project has run this yet.

## Tables

All of them live in the `private` schema with row security on and no policies, so no app or API key reads them directly. The functions below are the only way in, and everything is deleted with the profile.

| Table | Holds |
| --- | --- |
| `follows` | One row per follower and followed person. A block in either direction removes the follow and prevents a new one. |
| `post_comments` | Comments and one level of replies, up to 340 characters. The app stops at 300. |
| `comment_likes` | One like per person and comment. |
| `post_shares` | A post sent to a chat or through the phone's share sheet. |
| `feed_events` | Listens (how long, out of how long) and licence pages opened from a post. |
| `feed_sessions` | The Drops order one person is scrolling through. The latest five per person are kept. |

## Functions

Every function needs a signed-in person with access, and hides removed posts and people blocked in either direction.

| Function | Result |
| --- | --- |
| `follow_profile_v1(profile_id)`, `unfollow_profile_v1(profile_id)` | The person, with how the caller and they follow each other |
| `get_person_v1(profile_id)` | A [profile card](core-catalog.md) plus that follow state |
| `list_followers_v1`, `list_followed_people_v1`, `list_followed_ids_v1` | Who follows whom |
| `list_comments_v1(post_id, cursor, page_limit)` | Newest comments first, each with its replies, oldest first |
| `add_comment_v1(comment_id, post_id, body, parent_id)` | The stored comment. The app picks the id, so a retry stores it once. |
| `delete_comment_v1(comment_id)` | For the comment's author and the post's creator. Deleting a comment takes its replies along. |
| `set_comment_like_v1(comment_id, liked)` | The comment with its new count |
| `record_share_v1(post_id, channel)`, `record_feed_events_v1(events)` | Nothing. Repeating an event id stores it once. |
| `list_drops_v1`, `list_following_v1` | A page of posts |
| `search_posts_v1`, `search_people_v1`, `discover_v1` | Matches, or what to browse before anything is typed |

More than 20 comments a minute fails with `slow_down`, which the app shows as "wait a minute". Follow, comment, reply and comment like send a notification when `private.notify_v1` exists, and work without it.

## How Drops is ordered

Plain arithmetic in `private.rank_drops_v1`. There is no machine learning and nothing to train. The first page ranks the 400 most recent posts the person may see and stores that order, so scrolling never repeats or skips a post. Refreshing ranks again.

1. **Points from other people.** Each counts once per person.

   | Signal | Points |
   | --- | --- |
   | Left within 3 seconds | -0.5 |
   | Listened for longer | 0.3 |
   | Heard at least 80% | 1 |
   | Like, comment | 3 |
   | Save, opened the licence page | 4 |
   | Share | 5 |
   | Recorded a demo on it | 6 |

2. **Per listener.** `(points + 4) / (listeners + 8)`. The constants stand for an average post, so one like from one listener does not beat fifty likes from a hundred.
3. **Age.** The score halves every 48 hours.
4. **Taste.** Up to 80% more for genres and up to 40% more for a BPM within 25 of what the person liked, saved or finished in the last 60 days, and 50% more for creators they follow.
5. **Already heard.** In the last 7 days: 20% of the score, or 10% if they left within 3 seconds. Their own posts get 10%.
6. **A test audience for new posts.** Every fifth place goes to a post under 72 hours old with fewer than 30 listeners.
7. **Variety.** No more than two posts in a row by one creator, unless nobody else is left.

On a local database with 2,000 posts, 20,000 listens and 8,000 likes, ranking took about 0.1 seconds. That was one request at a time. Load with many people at once is unmeasured. If it becomes slow, store the points per post on a schedule instead of adding them up for each refresh.

Following is everything by the people you follow, newest first.

## In the app

`useData()` offers `listFeed`, `isFollowing`, `setFollowing`, the comment functions, `searchPosts`, `searchPeople`, `discover`, `recordSignal` and `recordShare`. On a live session they use `SandboxRepository.social`. The offline demo keeps its bundled follows and comments, filters Following on the device, searches the bundled posts, and records no signals.

- **Listening** is time the device reports sound for the post on screen, measured once per visit. A preview that fails or stalls adds nothing. Previews do not play in the web build, because a browser cannot send the sign-in header with audio, so listens come from phones only. Signals go out ten at a time, after 15 seconds, or when the app goes to the background. They are dropped on sign-out, and up to 50 are kept while offline. A listen still being measured when the app is closed for good is lost.
- **System shares** count only when the phone reports that something was sent. Android always reports that, even when the sheet was closed.
- **Search** opens from the magnifier on the feed at `/search`.

## Checks

`node scripts/verify-feed.mjs` runs inside `playground verify` ([playground](playground.md)) and covers who can and cannot read or write, blocks, limits, paging and the order. `live-social.integration.test.ts` runs the app's own adapter against the playground. `live-social.test.tsx` and `feed-listening.test.ts` run in `yarn verify`.

Not there yet: screens for follower and following lists (the functions exist), and a filter for post type in search.
