import type { ListingInput, ListingRecord, ListingRejection, ListingStatus, ProfileCard, ProfileDetailsInput } from "@/src/contracts/catalog";
import { MessagingError, SandboxMessaging } from "@/src/contracts/messages";
import type { CartQuote, CheckoutInput, CheckoutLine, CommerceProblem, FileKind, ListingFile, OrderRecord, PayoutSummary, PurchaseRecord, SalePlatform, SaleRecord } from "@/src/contracts/commerce";
import type { SandboxMedia } from "@/src/repositories/mediaUploads";
import type { Beat, ErrorCode, Lane, MediaRef, Page, PageOptions, Post, ProductRole, Profile, RepoError, Session } from "@/src/contracts/m1";
import type { CommentRecord, CommentThreadRecord, FeedEvent, FeedName, NewComment, Person, SearchSource, ShareChannel } from "@/src/contracts/social";
import type { BlockedPerson, MyDecisions, ReportReason, ReportTarget, RightsDeclaration } from "@/src/contracts/safety";
import type { FeedbackEntry } from "@/src/types";
import type { ListingType } from "@/src/types/shop";

/** Adapter for the M1 sandbox contract. Authorization is enforced behind this boundary, never in screens. */
export interface SandboxRepository {
  getSession(): Promise<Session>;
  listPosts(lane: Lane, options?: PageOptions): Promise<Page<Post>>;
  getPost(id: string): Promise<Post>;
  listDemosForBeat(beatId: string, options?: PageOptions): Promise<Page<Post>>;
  /** Present only on adapters that own real sign-in (the live adapter). Fixtures leave it undefined. */
  readonly auth?: SandboxAuth;
  /** Server-side likes and saves (docs/sandbox-reactions.md). Fixtures leave it undefined and keep local state. */
  readonly reactions?: SandboxReactions;
  /** Server-side reports, blocks and mutes (docs/safety.md). Fixtures leave it undefined. */
  readonly moderation?: SandboxModeration;
  /** Uploads and posting (docs/media-pipeline.md). Undefined on fixtures and when no ingest service is configured. */
  readonly media?: SandboxMedia;
  /** Public profiles from the server (docs/core-catalog.md). Fixtures leave it undefined. */
  readonly profiles?: SandboxProfiles;
  /** The server's Shop catalog (docs/core-catalog.md). Fixtures leave it undefined. */
  readonly shop?: SandboxShop;
  /** Conversations, offers and notifications between real accounts (docs/messages.md). Fixtures leave it undefined. */
  readonly messaging?: SandboxMessaging;
  /** Payments, purchases and payouts (docs/payments.md). Fixtures leave it undefined and simulate them. */
  readonly commerce?: SandboxCommerce;
  /** Personal feeds, follows, comments, signals and search (docs/feed.md). Fixtures leave it undefined. */
  readonly social?: SandboxSocial;
  /** Sends a message to the BeatHUB team (docs/feedback.md). Fixtures leave it undefined and keep it on the device. */
  sendFeedback?(entry: FeedbackEntry, device: { platform: string; appVersion: string | null }): Promise<void>;
}

/** Rejects with `CommerceError` when the server refuses, for example because a beat was just sold. */
export interface SandboxCommerce {
  quote(items: CheckoutLine[], platform: SalePlatform): Promise<CartQuote>;
  /** Places the order. `url` is Stripe's payment page, or null when nothing has to be paid. */
  checkout(input: CheckoutInput): Promise<{ orderId: string; url: string | null }>;
  /** Asks the server to check the payment now. `leave` also closes a payment page nobody finished. */
  confirm(orderId: string, leave: boolean): Promise<OrderRecord>;
  getOrder(orderId: string): Promise<OrderRecord>;
  listPurchases(options?: PageOptions): Promise<Page<PurchaseRecord>>;
  listSales(options?: PageOptions): Promise<Page<SaleRecord>>;
  /** A link to a bought file, or to the licence, that works for one minute. */
  download(itemId: string, file: string | "licence"): Promise<string>;
  cancelPurchase(itemId: string): Promise<PurchaseRecord>;
  acceptDelivery(itemId: string): Promise<PurchaseRecord>;
  deliverService(itemId: string, note: string): Promise<SaleRecord>;
  refundSale(itemId: string): Promise<SaleRecord>;
  /** The full files behind the seller's own listing. */
  listFiles(listingId: string): Promise<ListingFile[]>;
  /** Sets the file buyers get for one format. `path` comes from a `master` upload. */
  attachFile(listingId: string, kind: FileKind, file: { path: string; name: string }): Promise<ListingFile[]>;
  payouts(): Promise<PayoutSummary>;
  /** Stripe's page for the seller's identity and bank details, or their dashboard once that is done. */
  payoutSetup(returnTo: string): Promise<string>;
}

export interface SandboxSocial extends SearchSource {
  /** `drops` is ranked for the caller, `following` is newest first. Cursors belong to one account. */
  listFeed(feed: FeedName, options?: PageOptions): Promise<Page<Post>>;
  getPerson(id: string): Promise<Person>;
  /** Idempotent. Resolves to the person as the server now sees them. */
  setFollowing(id: string, following: boolean): Promise<Person>;
  /** Everyone the caller follows. */
  listFollowedIds(): Promise<string[]>;
  listComments(postId: string, options?: PageOptions): Promise<Page<CommentThreadRecord>>;
  /** Safe to repeat with the same `id`. */
  addComment(comment: NewComment): Promise<CommentRecord>;
  deleteComment(id: string): Promise<void>;
  setCommentLiked(id: string, liked: boolean): Promise<CommentRecord>;
  recordShare(postId: string, channel: ShareChannel): Promise<void>;
  /** At most 50 at a time. Repeating an event id stores it once. */
  recordEvents(events: FeedEvent[]): Promise<void>;
}

export interface SandboxProfiles {
  getProfile(id: string): Promise<ProfileCard>;
  /** Published beats and demos by one person, newest first. */
  listProfilePosts(id: string, options?: PageOptions): Promise<Page<Post>>;
  /** Updates the signed-in user's own bio, location and links. Omitted fields keep their value. */
  updateDetails(input: ProfileDetailsInput): Promise<ProfileCard>;
}

export interface ListingQuery extends PageOptions {
  sellerId?: string | null;
  type?: ListingType | null;
}

export interface SandboxShop {
  /** Published listings, newest first. */
  listListings(query?: ListingQuery): Promise<Page<ListingRecord>>;
  /** The signed-in user's own listings in every state. */
  listMyListings(options?: PageOptions): Promise<Page<ListingRecord>>;
  getListing(id: string): Promise<ListingRecord>;
  /** Creates or replaces a listing. Safe to repeat with the same `id`. Rejects with `ListingInputError`. */
  saveListing(input: ListingInput, publish: boolean): Promise<ListingRecord>;
  setListingStatus(id: string, status: Exclude<ListingStatus, "sold">): Promise<ListingRecord>;
}

/** Idempotent reaction writes. Every method returns the post as the server now sees it (viewer flags and counts). */
export interface SandboxReactions {
  likePost(id: string): Promise<Post>;
  unlikePost(id: string): Promise<Post>;
  /** A demo id saves its parent beat; the result is always the canonical beat. */
  saveBeat(id: string): Promise<Beat>;
  unsaveBeat(id: string): Promise<Beat>;
  listSavedBeats(options?: PageOptions): Promise<Page<Beat>>;
}

/** Reports, blocks, decisions about the viewer and rights declarations (docs/safety.md). */
export interface SandboxModeration {
  report(target: ReportTarget, reason: ReportReason, note?: string | null): Promise<void>;
  listBlocked(): Promise<BlockedPerson[]>;
  listDecisions(): Promise<MyDecisions>;
  /** Asks a moderator to look again. Possible once per decision. */
  appeal(decisionId: string, message: string): Promise<void>;
  /** Everything stored about the viewer, as JSON text. */
  exportData(): Promise<string>;
  /** Posts carry their declaration themselves; a listing gets one here. */
  declareListingRights(id: string, declaration: RightsDeclaration): Promise<void>;
  setBlock(targetId: string, enabled: boolean): Promise<void>;
  setMute(targetId: string, enabled: boolean): Promise<void>;
}

/** Everything a caller needs to play a private media object: the absolute URL and the session header. */
export interface MediaRequest {
  uri: string;
  /** Empty for a file that is already on this device. */
  headers: { Authorization?: string };
}

export interface ProfileInput {
  handle: string;
  displayName: string;
  role: ProductRole;
  avatar: MediaRef | null;
}

/** Thrown for profile input the database would reject. Not a `RepoError`: the form shows it, retry never helps. */
export class ProfileInputError extends Error {
  constructor(readonly reason: "invalid_handle" | "invalid_display_name" | "invalid_avatar" | "handle_taken" | "invalid_details") {
    super(`profile input rejected: ${reason}`);
    this.name = "ProfileInputError";
  }
}

/** The line a form shows for a `ContentRejectedError`. */
export const REJECTED_TEXT = "Some of your text breaks our community rules. Change it and try again.";

/** Thrown when the server's language filter refuses what somebody wrote. Sending it again never helps. */
export class ContentRejectedError extends Error {
  constructor() {
    super("content rejected");
    this.name = "ContentRejectedError";
  }
}

/** Thrown for a listing the server refuses. Not a `RepoError`: retrying the same listing never helps. */
export class ListingInputError extends Error {
  constructor(readonly reason: ListingRejection) {
    super(`listing rejected: ${reason}`);
    this.name = "ListingInputError";
  }
}

/** Thrown when the server refuses a purchase or a change to one. Not a `RepoError`: the screen explains it. */
export class CommerceError extends Error {
  constructor(readonly reason: CommerceProblem) {
    super(`payment refused: ${reason}`);
    this.name = "CommerceError";
  }
}

/** What the app gets back from the system Sign in with Apple sheet. */
export interface AppleCredential {
  /** Apple's stable id for this person, used to check that a confirmation comes from the same Apple account. */
  appleUserId: string;
  identityToken: string;
  /** The raw nonce. Apple signed its hash into the token. */
  nonce: string;
  /** Single use, five minutes. Lets the server disconnect the app from Apple on deletion. */
  authorizationCode: string | null;
  /** Only sent the first time somebody uses Apple with this app. */
  fullName: string | null;
}

export interface AccountInfo {
  email: string | null;
  /** The account can confirm with Apple. */
  apple: boolean;
}

/** Fresh proof that the person deleting the account owns it. */
export type DeletionProof = { kind: "code"; code: string } | { kind: "apple"; credential: AppleCredential };

export interface SandboxAuth {
  /** Signs in or signs up with Apple. Resolves like `verifyCode`. */
  signInWithApple(credential: AppleCredential): Promise<Session>;
  /** Whether a handle is free, allowed and well formed. Your own handle counts as free. */
  handleAvailable(handle: string): Promise<boolean>;
  /** Records which version of the terms this account accepted. */
  acceptTerms(version: string): Promise<void>;
  /** The email and sign-in methods of the account on this device, or null when signed out. */
  account(): Promise<AccountInfo | null>;
  /** Emails a code to the account's own address, to confirm deletion. */
  requestDeletionCode(): Promise<void>;
  /**
   * Deletes the account for good. A failure after the proof was accepted can be retried with the
   * same proof. `appleDisconnected` is false when the person still has to remove the app in their
   * Apple account settings, and null when Apple was not involved.
   */
  deleteAccount(proof: DeletionProof): Promise<{ appleDisconnected: boolean | null }>;
  /** Ends every session of this account, on every device. */
  signOutEverywhere(): Promise<void>;
  /** Sends a one-time code to an allowlisted address. */
  requestCode(email: string): Promise<void>;
  /** Redeems the code and returns the resulting session (`signed_in`, `denied`, or `signed_out` while a profile is still required). */
  verifyCode(email: string, token: string): Promise<Session>;
  /** True after an admitted sign-in that has no profile row yet. */
  needsProfile(): Promise<boolean>;
  createProfile(input: ProfileInput): Promise<Profile>;
  updateProfile(input: ProfileInput): Promise<Profile>;
  /** Drops the local session, tokens and every in-memory remnant. Always completes locally. */
  signOut(): Promise<void>;
  /** Signs out, then requests a code for another allowlisted address. */
  switchAccount(email: string): Promise<void>;
  /** Absolute URL plus bearer header for a signed media reference, or null when it cannot be played. */
  mediaRequest(ref: MediaRef): Promise<MediaRequest | null>;
}

export class SandboxRepositoryError extends Error implements RepoError {
  readonly retryable: boolean;
  /**
   * `retryable` defaults to true for `network` only. A denial whose local session removal could not
   * be confirmed is the one retryable denial: the access verdict stands, the retry repeats removal.
   */
  constructor(readonly code: ErrorCode, retryable: boolean = code === "network") {
    super(`sandbox repository error: ${code}`);
    this.name = "SandboxRepositoryError";
    this.retryable = retryable;
  }
}

export function toRepoError(cause: unknown): RepoError {
  if (cause instanceof SandboxRepositoryError) return { code: cause.code, retryable: cause.retryable };
  return { code: "network", retryable: true };
}

/** The server understood the input and refused it. The caller shows why; retrying never helps. */
export function isRefusal(cause: unknown): boolean {
  return cause instanceof ProfileInputError || cause instanceof ListingInputError || cause instanceof CommerceError || cause instanceof ContentRejectedError || cause instanceof MessagingError;
}

/** Retries only retryable errors (network). Other codes surface immediately. */
export async function withRetry<Value>(run: () => Promise<Value>, attempts = 3): Promise<Value> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run();
    } catch (cause) {
      last = cause;
      if (isRefusal(cause) || !toRepoError(cause).retryable) throw cause;
    }
  }
  throw last;
}

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 50;
