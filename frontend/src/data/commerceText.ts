// Plain words for everything the server can refuse or report about a payment.
import type { CommerceProblem, QuoteLine, RefundReason, SaleRecord } from "@/src/contracts/commerce";
import { CommerceError } from "@/src/repositories/sandboxRepository";
import { PageBlockedError } from "@/src/services/paymentPage";

const PROBLEMS: Record<CommerceProblem | "not_found", string> = {
  not_found: "This is no longer in the Shop.",
  listing_sold: "Someone bought this exclusively.",
  listing_reserved: "Someone is buying this exclusively right now. Try again in a few minutes.",
  own_listing: "This is your own listing.",
  option_unavailable: "This option is no longer offered.",
  offer_invalid: "This offer has already been used or has ended.",
  seller_not_ready: "This creator can't take payments yet.",
  files_missing: "The creator hasn't uploaded all the files yet.",
  cart_invalid: "Something in this order can't be bought. Remove it and try again.",
  price_changed: "The price just changed. Check the new total.",
  checkout_closed: "Payments are paused right now. Try again later.",
  checkout_expired: "That payment page expired. Try again.",
  web_only: "You can't buy this inside the app.",
  not_configured: "Payments aren't switched on yet.",
  email_required: "Your account needs an email address before you can be paid.",
  not_cancelable: "This can no longer be canceled.",
  not_refundable: "There is nothing to refund.",
  already_accepted: "The buyer already accepted this.",
  invalid_note: "Write a short message for the buyer.",
  disputed: "The buyer's bank is reviewing this payment, so it can't be refunded here.",
  invalid_file: "That file has the wrong format for this.",
};

export const problemText = (problem: NonNullable<QuoteLine["problem"]>) => PROBLEMS[problem];

/** The sentence to show for a failed payment call. */
export const paymentError = (cause: unknown) =>
  cause instanceof CommerceError
    ? PROBLEMS[cause.reason]
    : cause instanceof PageBlockedError
      ? "Your browser blocked the payment page. Allow pop-ups for BeatHUB and try again."
      : "Couldn't reach BeatHUB. Check your connection and try again.";

const REFUNDS: Record<RefundReason, string> = {
  buyer_canceled: "You canceled this.",
  seller_refunded: "The creator refunded this.",
  service_overdue: "The creator didn't deliver in time.",
  sold_out: "Someone else bought it exclusively first.",
  offer_used: "The offer had already been used.",
  listing_removed: "It was taken down.",
  seller_left: "The creator closed their account.",
  buyer_left: "The buyer closed their account.",
  dispute: "Your bank returned the money.",
  support: "BeatHUB refunded this.",
};

export const refundText = (reason: RefundReason | null) => (reason ? REFUNDS[reason] : "This was refunded.");

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Where a seller's money for one sale is. */
export function payoutText(sale: SaleRecord): string {
  if (sale.status === "refunding" || sale.status === "refunded") return "Refunded";
  if (sale.paidCents === 0) return "Free";
  if (sale.service && !sale.service.acceptedAt) {
    if (sale.service.deliveredAt) return "Waiting for the buyer to accept";
    return sale.service.dueAt ? `Deliver by ${shortDate(sale.service.dueAt)}` : "Waiting for delivery";
  }
  if (sale.payout === "succeeded") return "Paid out";
  if (sale.payout === "on_hold") return "On hold, the buyer's bank is reviewing it";
  return sale.payoutDueAt && new Date(sale.payoutDueAt).getTime() > Date.now() ? `Pays out ${shortDate(sale.payoutDueAt)}` : "Paying out soon";
}
