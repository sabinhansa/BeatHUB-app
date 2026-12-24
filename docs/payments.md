# Payments and payouts

Status on 2026-12-24: design only. No payment code exists yet and checkout in the app is still simulated. This page holds the provider findings and the contracts agreed with the other lanes.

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

## Proposed design

- Stripe Connect with separate charges and transfers. BeatHUB charges the buyer once, so a cart can hold several sellers, then transfers each seller's share with `source_transaction`.
- Stripe-hosted Checkout, opened from the app. It also serves the web.
- Prices, bulk deals and agreed offers are read in the database at checkout. The app sends only listing, option and offer ids.
- A signed webhook is the only thing that marks an order paid. Events are stored by Stripe id so a repeat does nothing.
- An exclusive is reserved while its checkout is open and marks the listing `sold` when paid. Earlier leases stay valid.
- A refund reverses the seller's transfer, ends file access and voids the licence. Stripe can refuse a reversal when the seller's balance is too low, so BeatHUB carries that risk.
- The fee is configuration, stored on each order line. 10% is a suggestion, not a decision.
- Orders and licences keep snapshots of names and terms, and outlive a deleted account or listing.

## Agreed contracts

- **Database**: `public.listings` and `public.listing_options`, primary key `(listing_id, option_key)`. Clients cannot set `sold`; the payments definer function does. Migration `20261224100000_core_catalog_v1.sql`.
- **Media**: full files live in the private `beat-masters` bucket with no client policy. After a purchase check, the server signs a 60-second download URL. `public.media_master_v1(master_path)` returns the owner, type, size, duration and hash, service role only. Payments owns the link from a listing option to `master_path`, and requested that cleanup skip paths where `public.commerce_master_in_use_v1(master_path)` is true.
- **Messages**: `private.accepted_offer_v1(offer_id, buyer)` and `private.mark_offer_used_v1(offer_id, order_id)`. Notices go through `private.notify_v1` with kinds `sale`, `order_paid`, `order_refunded` and `order_delivered`. Migration `20261224130000_messages_v1.sql`.
- **Payments**: migrations from `20261224160000` upward for orders, order items, reservations, webhook events, seller accounts, transfers, refunds and licences. Licence PDFs go in a private `licence-documents` bucket.

## Next steps

1. Write the commerce migration on top of the core catalog, with access tests.
2. Build the checkout, webhook, payout, refund and download functions, tested against a local Stripe stub.
3. Add licence PDFs and connect the app through `DataContext`, keeping the offline demo.
4. Run the same flow against Stripe test mode. This needs a test key and network access to `api.stripe.com`.
