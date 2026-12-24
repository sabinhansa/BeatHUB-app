# Core catalog

The tables and functions behind profiles, posts and the Shop. Migration: `apps/web-dashboard/supabase/migrations/20261224100000_core_catalog_v1.sql`. TypeScript shapes: [`catalog.ts`](../frontend/src/contracts/catalog.ts) and [`m1.ts`](../frontend/src/contracts/m1.ts). Generated row types: [`database.ts`](../frontend/src/contracts/database.ts).

## Tables

| Table | Holds | Who can write |
| --- | --- | --- |
| `public.profiles` | One row per person. Adds `bio` (160), `location` (80), `links` and `created_at` to the [identity columns](sandbox-identity.md). | The person, on their own row |
| `public.sandbox_posts` | Beats and demos. Adds `listing_id`, the one Shop listing a post promotes. Publishing a listing with a `postId` fills it when it is empty. | The author. The `beats` and `demos` views carry `listing_id` too. |
| `public.listings` | Everything the Shop sells, one row per listing, owned by `seller_id`. | `save_listing_v1` and `set_listing_status_v1` only |
| `public.listing_options` | What a buyer can pick and its price, keyed by `(listing_id, option_key)`. | `save_listing_v1` only |

Beats offer `basic`, `premium`, `trackout`, `unlimited` and `exclusive`, each with `files` and `terms`. Services offer `basic`, `standard` and `premium` with `delivery_days`. Every other type has one option, `standard`. A null number in `terms` means unlimited.

Prices are integer cents in US dollars. An enabled option costs at least 50 cents. Zero is allowed only for a single-price item marked `free_download`, which must cost zero. Checkout must read prices from `listing_options`, never from the client.

A listing is `draft`, `published`, `sold` or `archived`. Drafts and archived listings are visible to the seller only. Sold listings stay visible, leave the catalog pages and can no longer be edited. Only trusted database code sets `sold`. `removed_at` is a takedown: it hides the listing from everyone except the platform owner, and the seller cannot undo it. Raise `media_revision` with it to void issued media links.

All of these rows are deleted with the profile. Records that must outlive an account, such as orders, need their own copy of the title, price and terms.

## Functions

| Function | Arguments | Result |
| --- | --- | --- |
| `get_profile_v1` | `profile_id` | `ProfileCard` |
| `list_profile_posts_v1` | `profile_id`, `cursor?`, `page_limit?` | `Page<Post>`, newest first |
| `get_listing_v1` | `listing_id` | `ListingRecord` |
| `list_listings_v1` | `seller_id?`, `listing_type?`, `cursor?`, `page_limit?` | `Page<ListingRecord>` of published listings, newest first |
| `list_my_listings_v1` | `cursor?`, `page_limit?` | `Page<ListingRecord>` of the caller's listings in every state |
| `save_listing_v1` | `listing: ListingInput`, `publish: boolean` | The saved `ListingRecord`. Replaces the listing and its options together. |
| `set_listing_status_v1` | `listing_id`, `status` | The saved `ListingRecord`. Accepts `draft`, `published` and `archived`. |

Pages, cursors, `42501` and `P0002` behave as described in [sandbox posts](sandbox-media.md#post-reads-and-writes). A refused listing returns SQLSTATE `22023` with one of the `ListingRejection` codes as its message. Send the same `id` again to retry a save. The first publication date is kept, so editing does not move a listing up the catalog.

Access, blocks and media follow the existing rules. Every read goes through `private.sandbox_access_error_v1()` and hides people who blocked each other. `preview` and `cover` are session-bound links that last 60 seconds. Fetch the listing again to renew them.

## In the app

`SandboxRepository` has two optional slices, `profiles` and `shop`. The live adapter fills them and the offline demo leaves them out, so the demo keeps its fixtures.

- `useLiveShop` holds the newest 200 published listings, and search and filters run on those. A listing or seller outside them is read when its screen opens. Server-side search is needed before the catalog outgrows that.
- `loadProfile(id)` reads a profile, its posts and its listings together. `profileStatus(id)` tells a screen whether to show loading, the profile, not found or an error.
- Bio, links, name and handle are saved to the server. The profile photo stays on the device until avatars can be uploaded.
- A listing from the server plays its own preview or nothing. The player asks for a new link before each start. Browsers cannot send the sign-in header with an audio element, so previews are silent in the web build.
- Post to Shop publishes to the server without audio, because the form does not upload files yet.
- The cart stays on the device. Checkout and free downloads are refused on a live session until payments and file delivery exist.

## Adding fields from another feature

`sandbox_post_json_v1`, `profile_json_v1` and `listing_json_v1` merge the functions below. Replace the one you need in a new migration instead of redefining the serializer.

| Function | Merged into | Default |
| --- | --- | --- |
| `private.post_feed_counts_v1(post)` | `counts` of a post | `{}` |
| `private.post_media_json_v1(post, expires)` | the post itself | `{}` |
| `private.profile_feed_counts_v1(profile_id)` | `counts` of a profile | followers, following and plays at 0 |
| `private.listing_plays_v1(listing_id)` | `counts.plays` of a listing | 0 |

## Types and checks

With the [playground](playground.md) running, `bun run db:types` in `apps/web-dashboard` rewrites `database.ts`. Add `--check` to compare only. After a merge conflict in that file, regenerate it. `playground verify` runs `verify-core-catalog.mjs`, which covers who can read and write each table.

## Demo catalog

`playground up` and `playground reset` also load 13 people, 44 posts and 60 listings, the same ones the offline demo shows, with the owner's beats as preview audio. Sign in as any of them at `<handle>@example.com`, for example `kaiyo@example.com`. The rows live in `apps/web-dashboard/supabase/seed/catalog.json`. A frontend test fails when they differ from the fixtures; rewrite them with `UPDATE_SEED=1 yarn jest seed-catalog` in `frontend`. Counts come from real rows, so they are far lower than the offline demo's. Video posts play the beat behind them until posts can carry video.
