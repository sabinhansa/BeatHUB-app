import { MessagingError } from "@/src/contracts/messages";
import { toRepoError } from "@/src/repositories/sandboxRepository";

/** Why a message or an answer did not go through, in one line with the next step. */
export function sendProblem(cause: unknown): string {
  if (cause instanceof MessagingError) {
    switch (cause.reason) {
      case "message_too_long":
        return "That message is too long.";
      case "invalid_attachment":
        return "That item can't be shared any more.";
      case "invalid_offer":
        return "That offer can't be sent for this listing.";
      case "offer_closed":
        return "This offer is no longer open.";
      default:
        return "That couldn't be sent.";
    }
  }
  const { code } = toRepoError(cause);
  if (code === "rate_limited") return "You're sending a lot at once. Wait a minute, then try again.";
  if (code === "not_found") return "This person can't be messaged any more.";
  return "Couldn't send that. Tap the message to retry.";
}
