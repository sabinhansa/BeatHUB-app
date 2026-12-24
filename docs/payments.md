# Payments and payouts

Buying beats, kits and services, paid-file delivery, licence documents, refunds, BeatHUB's fee and producer payouts. Built for Stripe Connect in test mode.

**Partly tested against Stripe's own test mode (2026-12-24).** The function opened, canceled and checked real Checkout pages, and refunded a real test charge. That charge was paid with a test token through the API, because the build environment adds the secret key to every request to Stripe, and the payment page then refuses the card. Still untested against Stripe: a payment made on the page, webhooks, seller accounts, transfers and disputes. Those have only run against the local stand-in. Connect is not switched on in the Stripe sandbox yet. No phone has run any of it. The offline demo still simulates checkout.

Stripe's implementation planner recommends the same design: a marketplace with separate charges and transfers, Express accounts created with Accounts v2, and the platform responsible for fees and losses.

## Provider findings (checked 2026-12-24)

| Question | Finding | Source |
| --- | --- | --- |
| Can Paddle sell for BeatHUB? | No. Its acceptable use policy prohibits digital marketplaces where non-Paddle sellers sell to customers, and services unrelated to software. | [Paddle AUP](https://paddle.com/support/aup/) |
| Can Stripe act as merchant of record instead? | No. Managed Payments covers Romanian businesses but excludes Connect platforms and products sold through a marketplace. | [Eligibility](https://docs.stripe.com/payments/managed-payments/eligibility) |
| Does Stripe Connect work from Romania? | Yes. Separate charges and transfers are supported there. Transfers can reach sellers in the EEA (except Iceland), UK, Switzerland, US, Canada, Singapore and Australia. | [Charges](https://docs.stripe.com/connect/separate-charges-and-transfers), [cross-border](https://docs.stripe.com/connect/cross-border-payouts) |
| Who owes EU VAT? | Probably BeatHUB. A platform that authorises the charge or sets the terms of an electronic sale is presumed to be the supplier (Article 9a, Regulation 282/2011). Stripe Tax can calculate it with `automatic_tax[liability][type]=self`; registration and filing stay with BeatHUB. An accountant must confirm this. | [Article 9a](https://www.legislation.gov.uk/eur/2011/282/article/9a/data.htm), [Stripe Tax](https://docs.stripe.com/tax/tax-for-marketplaces) |
| Must beats sold in the iPhone app use in-app purchase? | It depends on the storefront. In the EU, terms effective 2026-10-01 allow another payment processor in the app or a link out. In the US, links to web checkout need no entitlement. Elsewhere, digital goods need in-app purchase, or a regional entitlement where Apple offers one. | [EU terms](https://developer.apple.com/support/apps-in-the-eu/), [guideline 3.1](https://developer.apple.com/app-store/review/guidelines/) |
| What does Apple charge in the EU? | 20% with another processor in the app, 15% on sales within 7 days of tapping a link, 26% with in-app purchase. Small Business Program rates are 10%, 10% and 15%. | [EU terms](https://developer.apple.com/support/apps-in-the-eu/) |

Apple charges on the full price the buyer pays. At a 10% BeatHUB fee, even the 10% small business rate takes the whole fee before Stripe's costs. Whether a beat licence or a human-made service counts as "consumed outside of the app" (guideline 3.1.3(e)) is untested, so the design does not rely on it. Re-check these pages before App Store submission.

## How it works

1. The app sends listing, option and offer ids. The database works out the price, bulk deals and agreed offers, and refuses an option with missing files or a seller who cannot be paid.
2. The Edge Function `payments` opens Stripe's hosted Checkout. BeatHUB charges the buyer once, even for several sellers.
3. A signed webhook, or a check with Stripe when the buyer returns, marks the order paid. What the browser says is never trusted. Repeated events change nothing.
4. The buyer gets the files and a licence PDF. Links last 60 seconds and are signed after a purchase check.
5. The seller's share is transferred after the hold (7 days for files, or when a service is accepted). A scheduled call to `run` sends transfers and refunds, and retries failures.

Rules worth knowing:

- An exclusive is reserved while its checkout is open and marks the listing `sold` once paid. Earlier leases stay valid.
- A buyer can cancel a digital item for 14 days if they never downloaded anything, and a service that is past its delivery date. The seller can refund a sale themselves.
- A refund ends file access and the licence, and takes back a transfer that already went out. Stripe can refuse that when the seller's balance is too low, so BeatHUB carries the risk. A dispute holds the payout.
- Orders and licences copy names, prices and terms, so they outlive a changed listing or a deleted account.
- Licence text is a draft that no lawyer has read. A PDF made with a test key says that nothing was paid and no rights are granted.

## What a sale costs

A real test charge of $29.99 settled as RON 149.81. Stripe took RON 8.72, of which RON 3.00 was for converting dollars to lei. A 10% fee is RON 14.98, which leaves RON 6.26. [Stripe's Romanian prices](https://stripe.com/en-ro/pricing) then add RON 1.50 and 0.25% per payout, and RON 10 a month for each producer who is paid. A producer with one such sale a month costs more than the fee brings in. A minimum payout amount, a higher fee on small sales, or prices in the settlement currency would help. The owner has not decided.

## Settings

One row in `private.commerce_settings`. A change applies to new orders only.

| Column | Default | Meaning |
| --- | --- | --- |
| `fee_bps` | 1000 | BeatHUB's share, 10%. A placeholder, the owner has not decided it |
| `web_only_platforms` | none | `ios` and `android` can be listed here to send people to the website to buy |
| `checkout_enabled` | true | Turns all buying off |
| `payout_hold`, `accept_after` | 7 days | Wait before paying a file sale, and before a delivered service counts as accepted |
| `cancel_window` | 14 days | How long an undownloaded purchase can be canceled |

## Database

Migration `20261224170000_commerce_v1.sql`. Every table is in `private` with row level security and no client access. People use these functions:

| Who | Functions |
| --- | --- |
| Buyer | `quote_cart_v1`, `create_order_v1`, `get_order_v1`, `list_purchases_v1`, `purchase_file_v1`, `cancel_purchase_v1`, `accept_delivery_v1` |
| Seller | `attach_listing_file_v1`, `list_listing_files_v1`, `list_sales_v1`, `deliver_service_v1`, `refund_sale_v1`, `payout_summary_v1` |
| Service role only | `commerce_*_v1` |

Shapes are in `frontend/src/contracts/commerce.ts`. A seller needs one uploaded file per format an option promises: MP3, WAV, Stems (zip), Tagged or Package.

Seams with other features:

- **Media.** `attach_listing_file_v1` links a listing to a master through `media_master_v1`. `commerce_master_in_use_v1(master_path)` says whether a listing or a buyer still needs a file. `private.account_media_retained_v1` keeps bought masters when a seller deletes their account.
- **Messages.** `private.accepted_offer_v1(offer_id, buyer)` gives the agreed price, `private.mark_offer_used_v1(offer_id, order_id)` makes an offer work once, and `private.notify_v1` tells both people ([Messages](messages.md)). Kinds: `sale`, `order_paid`, `order_refunded`, `order_delivered`.

## Edge Function `payments`

| Route | Purpose |
| --- | --- |
| `checkout`, `confirm` | Open the payment page, check a payment or close an unfinished one |
| `download` | A 60 second link to a bought file or the licence |
| `payout-setup`, `payout-status` | Stripe's identity and bank form, and whether it is done |
| `back` | Sends people from Stripe to an allowed app address |
| `webhook` | Stripe events, signature required |
| `run` | Transfers, refunds and retries. Needs the `x-run-secret` header. Call it every minute |

Secrets, set on the function and never in the repo:

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | A test key. A live key is refused unless `PAYMENTS_LIVE=yes` |
| `STRIPE_WEBHOOK_SECRETS` | Signing secrets, comma separated, one per webhook endpoint |
| `PAYMENTS_RUN_SECRET` | Any long random text, shared with the scheduler |
| `APP_RETURN_URLS` | Where Stripe may send people back to. Default `beathub://`, add the website |
| `STRIPE_TAX` | `on` adds VAT with Stripe Tax, after BeatHUB is registered |
| `PAYMENTS_PUBLIC_URL` | Only when the function has another public address |

Webhook endpoints: one for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.dispute.created`, `charge.dispute.closed`, `charge.refunded` and `refund.failed`, and one event destination for v2 account changes (`v2.core.account`).

## In the app

Screens use `DataContext` and `SandboxRepository.commerce`, which only a live session has. On a phone Stripe opens in a browser sheet. On the web it opens in a second tab, because a web session is kept in memory and leaving the page would sign the person out.

## Checks

- `scripts/verify-commerce.mjs` runs the whole flow against the local database and `scripts/payments-local.mjs`, a stand-in for Stripe. It covers access, prices, exclusives, repeated and forged events, outages, refunds, disputes, payouts, downloads and account deletion. `playground verify` includes it.
- `scripts/payments.test.mjs` covers the function and the PDF. `frontend/__tests__/live-payments.test.tsx` covers the screens.

## Before real money

1. A Stripe test key and network access to `api.stripe.com`, then the same flow against Stripe's test mode, starting with the seller accounts.
2. Deploy the function, create the webhooks and schedule `run`.
3. The owner's decisions: the fee, and whether people buy in the iPhone app or on the website.
4. A registered business, an accountant for VAT and a lawyer for the licence text.
