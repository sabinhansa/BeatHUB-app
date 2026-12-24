# Messages and notifications

Private chats, licence offers and service requests between real accounts, the notifications list, and push. Migration: `20261224180000_messages_v1.sql`. TypeScript shapes: [`messages.ts`](../frontend/src/contracts/messages.ts).

Tested on a local Supabase and in two browsers signed in to two accounts. No hosted project has run this yet, and no push has reached a phone: Expo's push service was replaced by a stand-in.

## Rules

- Clients write only through functions. The tables live in the `private` schema with row security on and no policies.
- The contract is independent of the phone, so the desktop app can use it as it is.
- The offline demo keeps its simulated replies. A live session never simulates anything.
- The server builds attachment cards from ids. It reads the owner and list price itself, so a client cannot invent a price.
- Two people who blocked each other cannot open a chat, send or push, and the chat is hidden from both inboxes until the block is lifted.
- Deleting a chat clears it for one person. A new message brings back only what is new.

## Tables

| Table | Holds |
| --- | --- |
| `conversations`, `conversation_members` | One chat per pair, and each person's mute, read, delivered and cleared positions |
| `messages` | Ordered by `seq` within a chat. The app picks an id, so a retry stores it once. |
| `offers` | Licence offers and service requests: `pending`, `accepted`, `declined` or `withdrawn` |
| `notifications`, `notification_actors` | What happened, and everyone behind a grouped like or follow |
| `notification_preferences` | Which kinds may push. The list in the app always shows everything. |
| `push_tokens`, `push_outbox`, `push_receipts` | Devices, waiting pushes, and Expo's later reports of dead devices |

## Functions

Every function needs a signed-in person with access and a profile.

| Function | Result |
| --- | --- |
| `list_conversations_v1`, `get_conversation_v1`, `open_conversation_v1(profile_id)` | Chats with the other person, last message, unread count and positions |
| `list_messages_v1(conversation_id, before_seq, after_seq, page_limit)` | Older messages, or everything after a gap |
| `send_message_v1(conversation_id, client_id, body, attachment)` | The stored message |
| `mark_conversation_v1(conversation_id, up_to, opened)` | Nothing. Moves the delivered position, and the read position when opened. |
| `set_conversation_muted_v1`, `clear_conversation_v1` | Nothing |
| `respond_to_offer_v1(offer_id, answer)` | The changed message. The other person accepts or declines, the sender withdraws. |
| `list_people_v1(search, page_limit)` | People to start a chat with |
| `list_notifications_v1`, `mark_notifications_read_v1(up_to)`, `inbox_counts_v1` | The list, and the numbers for badges |
| `notification_preferences_v1`, `set_notification_preferences_v1` | Messages, offers, activity and sales, each on or off |
| `register_push_token_v1`, `unregister_push_token_v1` | Nothing. A token stops working when its session ends. |

Limits: 1,000 characters a message, 40 messages a minute and 50 new chats a day. An offer lapses after 14 days without an answer.

## Live updates

Realtime carries ids and never message text, on two private topics. The app then reads through a function, which checks access again.

- `inbox:<profile id>`: `message`, `offer`, `receipt`, `notification`. Only that person can join.
- `conversation:<id>`: typing, sent by the app. Only its two members can join.

[`inboxClient.ts`](../frontend/src/messaging/inboxClient.ts) has no React in it. It shows a message at once and sends in order, retries with the same id, fills gaps by `seq` after a reconnect, and polls every 20 seconds while the live connection is down. It also looks again 3 and 15 seconds after connecting, because a Realtime server that was asleep can drop the first events. `useLiveInbox` connects it to `DataContext`, and `useMessagesState` serves the offline demo.

## Functions for other features

None is executable by client roles or `service_role`.

| Function | Used by |
| --- | --- |
| `private.accepted_offer_v1(offer_id uuid, buyer uuid)` returns `listing_id, option_key, price_cents, currency, expires_at`, or no row if not accepted, expired, used or another buyer's. An accepted price lasts 7 days. | Payments |
| `private.mark_offer_used_v1(offer_id uuid, order_id uuid) returns boolean`. True again for the same order, false if another order used it. | Payments |
| `private.notify_v1(recipient uuid, kind text, actor uuid, target_type text, target_id uuid, preview text)`, last four optional | All lanes |
| `private.unnotify_v1(recipient uuid, kind text, actor uuid, target_type text, target_id uuid)` | Feed |
| `private.safety_target_message_v1(target uuid, as_viewer boolean) returns jsonb` with `authorId` and `text`, or null | Safety |
| `private.safety_remove_message_v1(target uuid, removed boolean) returns boolean` | Safety |

Notification kinds: `follow`, `comment`, `reply`, `comment_like` (Feed); `sale`, `order_paid`, `order_refunded`, `order_delivered` (Payments); `moderation` (Safety); `like`, `demo`, `offer_received`, `offer_accepted`, `offer_declined`, `service_request` (sent by this lane).

A buyer who adds an accepted offer to the cart sends its id to checkout, and the database charges the agreed price. Sales notifications open the Shop and other order notifications open Purchases, because orders have no screen of their own yet.

## Push

A notification or message adds a row to `private.push_outbox` when the person has a registered device. The database then calls the [`push-dispatch`](../apps/web-dashboard/supabase/functions/push-dispatch/index.ts) Edge Function, and again every minute for retries and receipts. It sends through Expo's push service. A push is dropped if the message was read, the chat muted, the kind switched off, the person blocked or the device signed out in the meantime. Message text appears on the lock screen.

Nothing is sent, and nothing fails, until all of this exists:

1. A paid Apple Developer Program membership and an APNs key. A free Apple ID cannot sign an app that receives pushes. Build with `BEATHUB_PUSH=1` to include the entitlement, which `app.config.js` otherwise leaves out so that free signing keeps working.
2. An Expo project with that key uploaded, and its id in `EXPO_PUBLIC_EAS_PROJECT_ID`. Without the id the app never asks for permission.
3. For Android, a Firebase project whose service account key is uploaded to Expo.
4. `push-dispatch` deployed with the function secret `PUSH_DISPATCH_SECRET` (32 or more random characters). `EXPO_ACCESS_TOKEN` is only needed if the Expo project requires it.
5. Two Vault secrets in the database: `push_dispatch_url` (the function's address) and `push_dispatch_secret` (the same value as in step 4).

## Checks

- `bun run playground verify` runs `verify-messages.mjs` with the other backend checks: access, ordering, repeats, limits, blocks, offers, notifications from real likes, demos, follows and comments, live topics and the push queue.
- `push-dispatch.test.mjs` covers the Edge Function with Expo replaced by a stand-in.
- In `frontend`, `inbox-client`, `live-messaging`, `messages-live` and `push` are the app tests. `live-messages.integration.test.ts` runs the app's adapter against a local stack when `BEATHUB_LIVE_INTEGRATION=1`.

Not done: photos and voice notes in chat, group chats, and reporting from inside a chat, which belongs to the safety work.
