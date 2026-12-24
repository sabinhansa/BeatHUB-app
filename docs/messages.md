# Messages and notifications

Status: agreed design, nothing implemented yet. The migration will be `20261224130000_messages_v1.sql`, after the core catalog migration.

## Rules

- Clients write only through RPCs. Tables have row-level security, and only the two people in a conversation can read it.
- The contract is independent of the phone. A client core without React owns optimistic sends, reconnects and gap filling, so mobile and desktop share it.
- Fixture mode keeps its simulated replies. Live mode never simulates anything.
- Realtime events are hints on the private topic `inbox:<profile id>` and carry ids only. Clients then read through an RPC, which rechecks access. Typing uses the private topic `conversation:<id>`.
- The server builds attachment cards from ids. It reads the owner and list price from `public.listings` (`seller_id`) and `public.listing_options` (`listing_id`, `option_key`).
- Blocked pairs cannot open, send or push, and the chat is hidden from both inboxes (`private.sandbox_people_blocked_v1`).

## Data

`conversations` (one per pair), `conversation_members` (mute, read, delivered and cleared positions), `messages` (ordered by `seq`, repeat-safe through a client id), `offers` (licence offers and service requests), `notifications`, `notification_preferences`, `push_tokens` (tied to the sign-in session) and a private push outbox. An Edge Function drains the outbox to Expo's push service.

## Functions agreed with other lanes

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

## Local testing

`public.ecr.aws` image downloads fail in the cloud container. Set `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` before `supabase start`. The full stack, with Realtime and the Edge runtime, started that way with the existing migrations.
