import type { ListingOption, ListingRecord, ListingRejection, ProfileCard } from "@/src/contracts/catalog";
import { MessagingError, MessagingRejection, SandboxMessaging } from "@/src/contracts/messages";
import type { CartQuote, CommerceProblem, ListingFile, OrderRecord, PayoutSummary, PurchaseRecord, SaleRecord } from "@/src/contracts/commerce";
import type { Beat, Demo, ErrorCode, Lane, MediaRef, Page, PageOptions, Post, Profile, Session, OverlayInk, VideoOverlay, VideoRef } from "@/src/contracts/m1";
import type { BlockedPerson, MyDecisions, RightsDeclaration } from "@/src/contracts/safety";
import { overlayInks } from "@/src/theme/overlayInks";
import { LEGAL_VERSION } from "@/src/legal/content";
import { sendFile, Transport } from "@/src/media/transport";
import { createUploader, MediaUploadError, NewBeatPost, NewDemoPost, SandboxMedia } from "@/src/repositories/mediaUploads";
import { createLiveMessaging, RealtimeClient } from "@/src/repositories/liveMessaging";
import {
  AppleCredential,
  CommerceError,
  ContentRejectedError,
  DEFAULT_PAGE_LIMIT,
  DeletionProof,
  isRefusal,
  ListingInputError,
  MediaRequest,
  ProfileInput,
  ProfileInputError,
  SandboxAuth,
  SandboxCommerce,
  SandboxModeration,
  SandboxProfiles,
  SandboxReactions,
  SandboxRepository,
  SandboxRepositoryError,
  SandboxShop,
  SandboxSocial,
} from "@/src/repositories/sandboxRepository";
import { createLiveSocial } from "@/src/repositories/liveSocial";

/** Error shape shared by supabase-js Auth, PostgREST and fetch failures. */
export interface ClientError {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}
interface Reply<Data> { data: Data | null; error: ClientError | null }
interface Query extends PromiseLike<Reply<unknown>> {
  select(columns?: string): Query;
  eq(column: string, value: string): Query;
  maybeSingle(): Query;
  single(): Query;
}
interface Table {
  select(columns: string): Query;
  insert(row: Record<string, unknown>): Query;
  update(row: Record<string, unknown>): Query;
}
export interface LiveSession {
  access_token: string;
  user: { id: string; email?: string; identities?: { provider: string; identity_data?: { sub?: string } }[] };
}

/** The slice of the supabase-js client this adapter uses, so tests can inject a mock. */
export interface LiveClient extends RealtimeClient {
  auth: {
    signInWithOtp(args: { email: string }): PromiseLike<{ error: ClientError | null }>;
    verifyOtp(args: { email: string; token: string; type: "email" }): PromiseLike<{ error: ClientError | null }>;
    signInWithIdToken(args: { provider: "apple"; token: string; nonce: string }): PromiseLike<{ error: ClientError | null }>;
    getSession(): PromiseLike<Reply<{ session: LiveSession | null }>>;
    signOut(args?: { scope: "local" | "global" }): PromiseLike<{ error: ClientError | null }>;
  };
  /**
   * Removes the persisted session from this device without a network call. The Auth client keeps the
   * session when its logout request fails with a retryable error, so sign-out falls back to this.
   */
  retireSession?(): PromiseLike<void>;
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<Reply<unknown>>;
  from(table: string): Table;
  functions: { invoke(name: string, options: { body: Record<string, unknown> }): PromiseLike<Reply<unknown>> };
}

const IDENTITY_CODES: readonly ErrorCode[] = ["not_invited", "revoked", "forbidden", "not_found"];
const DENIAL: readonly ErrorCode[] = ["not_invited", "revoked", "forbidden"];
const PROFILE_COLUMNS = "id,handle,display_name,avatar,role";
const LISTING_REJECTIONS: readonly ListingRejection[] = ["invalid_listing", "invalid_option", "missing_option", "invalid_price", "invalid_media", "invalid_post", "listing_sold"];
const COMMERCE_PROBLEMS: readonly CommerceProblem[] = [
  "listing_sold", "listing_reserved", "own_listing", "option_unavailable", "offer_invalid", "seller_not_ready", "files_missing",
  "cart_invalid", "price_changed", "checkout_closed", "checkout_expired", "web_only", "not_configured", "email_required",
  "not_cancelable", "not_refundable", "already_accepted", "invalid_note", "disputed", "invalid_file",
];
const LISTING_TYPES: readonly ListingRecord["type"][] = ["beat", "acapella", "loop", "sample_pack", "drum_kit", "midi_kit", "preset", "service"];
const LISTING_STATUSES: readonly ListingRecord["status"][] = ["draft", "published", "sold", "archived"];
const MESSAGING_REJECTIONS: readonly MessagingRejection[] = ["invalid_message", "message_too_long", "invalid_attachment", "invalid_offer", "invalid_answer", "offer_closed", "invalid_token"];
const HANDLE = /^[a-z0-9_]{3,24}$/;

function reject(code: ErrorCode): never {
  throw new SandboxRepositoryError(code);
}

/** Maps any client, PostgREST or Auth failure onto the pinned `ErrorCode`s. Transport failures are `network`. */
export function mapClientError(error: ClientError | unknown): SandboxRepositoryError {
  if (error instanceof SandboxRepositoryError) return error;
  const e = (error && typeof error === "object" ? error : {}) as ClientError;
  const message = typeof e.message === "string" ? e.message : "";
  if (e.code === "otp_expired" || /otp_expired|code_expired/.test(message)) return new SandboxRepositoryError("code_expired");
  const named = IDENTITY_CODES.find((code) => new RegExp(`(^|[^a-z_])${code}($|[^a-z_])`).test(message));
  if (named) return new SandboxRepositoryError(named);
  // 22023 is input the server refuses, such as a second appeal. It must not read as a denial.
  if (e.code === "P0002" || e.code === "22P02" || e.code === "22023") return new SandboxRepositoryError("not_found");
  if (e.code === "42501" || e.code === "PGRST301" || e.code === "PGRST303" || /jwt/i.test(message)) return new SandboxRepositoryError("forbidden");
  const status = typeof e.status === "number" ? e.status : undefined;
  if (status === 429 || e.code === "PT429" || e.code === "54000") return new SandboxRepositoryError("rate_limited");
  if (status !== undefined && status >= 400 && status < 500 && status !== 408) return new SandboxRepositoryError("forbidden");
  return new SandboxRepositoryError("network");
}

/** Like `mapClientError`, for writes of text that people typed. */
const writeError = (error: ClientError) => (error.message === "objectionable_content" ? new ContentRejectedError() : mapClientError(error));

export interface LiveOptions {
  client: LiveClient;
  /** Supabase API origin (for example `https://abc.supabase.co`). Relative media URLs resolve against it. */
  apiUrl: string;
  /** Origin of the ingest service. Without it every upload is refused with `not_ready`. */
  ingestUrl?: string;
  send?: Transport;
}

export interface LiveSandboxRepository extends SandboxRepository {
  readonly auth: SandboxAuth;
  readonly reactions: SandboxReactions;
  readonly moderation: SandboxModeration;
  readonly profiles: SandboxProfiles;
  readonly shop: SandboxShop;
  readonly messaging: SandboxMessaging;
  readonly commerce: SandboxCommerce;
  readonly social: SandboxSocial;
}

type Json = Record<string, any>;

export function createLiveSandboxRepository({ client, apiUrl, ingestUrl, send = sendFile }: LiveOptions): LiveSandboxRepository {
  const origin = new URL(apiUrl).origin;
  // The only state held here. Never posts, profiles or tokens: those stay in the client's secure store.
  let denied: ErrorCode | null = null;
  // A denial whose local session removal could not be confirmed. The verdict stands until removal
  // succeeds, whatever the server says on a retry; only a new sign-in or an explicit sign-out clears it.
  let unconfirmed: { ownerId: string; code: ErrorCode } | null = null;
  // Identifies the current sign-in. Bumped by every sign-in, sign-out and switch, so a denial that
  // belongs to an earlier session (even one of the same account) cannot act on the current one.
  let generation = 0;

  const guard = async <Value>(run: () => PromiseLike<Value> | Value): Promise<Value> => {
    try {
      return await run();
    } catch (cause) {
      if (isRefusal(cause)) throw cause;
      throw mapClientError(cause);
    }
  };

  const currentSession = async (): Promise<LiveSession | null> => {
    const { data, error } = await client.auth.getSession();
    if (error) throw mapClientError(error);
    return data?.session ?? null;
  };

  /**
   * Retires the persisted session. The Auth client returns retryable logout errors (offline, 5xx)
   * before it removes the stored session, so a failed or thrown sign-out is followed by a direct
   * removal. Resolves to whether no session remains on the device.
   */
  const dropNow = async (): Promise<boolean> => {
    generation += 1;
    let failed = false;
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      failed = Boolean(error);
    } catch {
      failed = true;
    }
    if (failed) {
      try {
        await client.retireSession?.();
      } catch {
        // Checked below: what matters is whether a session is still persisted.
      }
    }
    try {
      // A read that errors proves nothing: only an error-free read with no session confirms retirement.
      const { data, error } = await client.auth.getSession();
      return !error && !data?.session;
    } catch {
      return false;
    }
  };

  // Auth transitions that touch storage (logout, denial cleanup, the OTP session save) run one at a
  // time in the order they were requested. The Auth client removes the persisted session when its
  // logout request returns and saves an OTP session without taking its own lock, so overlapping them
  // lets a late logout delete a newer login or a login survive an explicit logout.
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <Value,>(task: () => Promise<Value>): Promise<Value> => {
    const next = tail.then(task, task);
    tail = next.then(() => undefined, () => undefined);
    return next;
  };
  const dropLocalSession = (): Promise<boolean> => serial(async () => { denied = null; unconfirmed = null; return dropNow(); });

  const resolveUrl = (url: unknown): string | null => {
    if (typeof url !== "string") return null;
    try {
      const resolved = new URL(url, `${origin}/`);
      // A foreign host must never receive the session token.
      return resolved.origin === origin ? resolved.toString() : null;
    } catch {
      return null;
    }
  };

  const mapMedia = (value: unknown): MediaRef | null => {
    if (value === null || value === undefined) return null;
    const m = value as Json;
    if (typeof m.path !== "string" || typeof m.contentType !== "string" || typeof m.bytes !== "number") return reject("not_found");
    if (m.durationSec !== null && typeof m.durationSec !== "number") return reject("not_found");
    return { path: m.path, url: resolveUrl(m.url), contentType: m.contentType, bytes: m.bytes, durationSec: m.durationSec };
  };

  /** Counts that only a server with the feed functions sends. */
  const feedCounts = (counts: Json) =>
    Object.fromEntries(["comments", "shares", "plays"].filter((key) => typeof counts[key] === "number").map((key) => [key, counts[key]]));

  /** A video without its size can't be framed, so it is left out and the post plays its audio. */
  const mapVideo = (value: unknown): VideoRef | null => {
    const video = mapMedia(value);
    const { width, height } = (value ?? {}) as Json;
    return video && typeof width === "number" && typeof height === "number" ? { ...video, width, height } : null;
  };

  /** An ink this version does not know shows as white. */
  const mapOverlays = (value: unknown): VideoOverlay[] => (Array.isArray(value) ? value : []).flatMap((item: Json) =>
    (typeof item?.text === "string" && typeof item.x === "number" && typeof item.y === "number"
      ? [{ text: item.text, x: item.x, y: item.y, ink: (typeof item.ink === "string" && item.ink in overlayInks ? item.ink : "white") as OverlayInk, filled: item.filled === true }]
      : []));

  const mapPost = (value: unknown): Post => {
    const p = (value ?? {}) as Json;
    const audio = mapMedia(p.audio);
    const a = (p.author ?? {}) as Json;
    if (typeof p.id !== "string" || typeof p.title !== "string" || typeof p.createdAt !== "string" || !audio) return reject("not_found");
    if (typeof a.id !== "string" || typeof a.handle !== "string" || typeof a.displayName !== "string") return reject("not_found");
    const counts = (p.counts ?? {}) as Json;
    const viewer = (p.viewer ?? {}) as Json;
    const base = {
      id: p.id as string,
      author: { id: a.id as string, handle: a.handle as string, displayName: a.displayName as string, avatar: mapMedia(a.avatar) },
      title: p.title as string,
      caption: typeof p.caption === "string" ? p.caption : null,
      createdAt: p.createdAt as string,
      audio,
      cover: mapMedia(p.cover),
      ...(p.video ? { video: mapVideo(p.video), poster: mapMedia(p.poster), overlays: mapOverlays(p.overlays) } : {}),
      counts: { likes: Number(counts.likes ?? 0), saves: Number(counts.saves ?? 0), demos: Number(counts.demos ?? 0), ...feedCounts(counts) },
      viewer: { liked: viewer.liked === true, saved: viewer.saved === true },
      ...(p.productId === undefined ? {} : { productId: typeof p.productId === "string" ? p.productId : null }),
    };
    if (p.kind === "beat") {
      if (typeof p.bpm !== "number" || typeof p.genre !== "string" || typeof p.mood !== "string") return reject("not_found");
      const beat: Beat = {
        ...base,
        kind: "beat",
        bpm: p.bpm,
        musicalKey: typeof p.musicalKey === "string" ? p.musicalKey : null,
        genre: p.genre,
        mood: p.mood,
        tags: Array.isArray(p.tags) ? p.tags.filter((tag: unknown): tag is string => typeof tag === "string") : [],
      };
      return beat;
    }
    if (p.kind === "demo" && (typeof p.beatId === "string" || p.video)) {
      const demo: Demo = { ...base, kind: "demo", beatId: typeof p.beatId === "string" ? p.beatId : null };
      return demo;
    }
    return reject("not_found");
  };

  const pageOf = <Item,>(value: unknown, mapItem: (item: unknown) => Item): Page<Item> => {
    const page = (value ?? {}) as Json;
    if (!Array.isArray(page.items)) return reject("not_found");
    return { items: page.items.map(mapItem), nextCursor: typeof page.nextCursor === "string" ? page.nextCursor : null };
  };
  const mapPage = (value: unknown): Page<Post> => pageOf(value, mapPost);

  const mapCard = (value: unknown): ProfileCard => {
    const p = (value ?? {}) as Json;
    if (typeof p.id !== "string" || typeof p.handle !== "string" || typeof p.displayName !== "string") return reject("not_found");
    if (p.role !== "producer" && p.role !== "artist") return reject("not_found");
    const counts = (p.counts ?? {}) as Json;
    return {
      id: p.id, handle: p.handle, displayName: p.displayName, role: p.role, avatar: mapMedia(p.avatar),
      bio: typeof p.bio === "string" ? p.bio : "",
      location: typeof p.location === "string" ? p.location : "",
      links: (p.links ?? {}) as ProfileCard["links"],
      createdAt: String(p.createdAt ?? ""),
      counts: {
        posts: Number(counts.posts ?? 0), listings: Number(counts.listings ?? 0),
        followers: Number(counts.followers ?? 0), following: Number(counts.following ?? 0), plays: Number(counts.plays ?? 0),
      },
    };
  };

  const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

  const mapOption = (value: unknown): ListingOption => {
    const o = (value ?? {}) as Json;
    if (typeof o.id !== "string" || typeof o.name !== "string" || !Number.isInteger(o.priceCents)) return reject("not_found");
    return {
      id: o.id as ListingOption["id"], name: o.name, enabled: o.enabled !== false, priceCents: o.priceCents,
      files: strings(o.files) as ListingOption["files"], terms: (o.terms ?? null) as ListingOption["terms"],
      deliveryDays: o.deliveryDays ?? null, revisions: o.revisions ?? null, includes: strings(o.includes),
    };
  };

  const mapListing = (value: unknown): ListingRecord => {
    const l = (value ?? {}) as Json;
    const s = (l.seller ?? {}) as Json;
    if (typeof l.id !== "string" || typeof l.title !== "string" || typeof l.createdAt !== "string" || !l.artwork) return reject("not_found");
    if (!LISTING_TYPES.includes(l.type) || !LISTING_STATUSES.includes(l.status) || !Array.isArray(l.options)) return reject("not_found");
    if (typeof s.id !== "string" || typeof s.handle !== "string" || typeof s.displayName !== "string") return reject("not_found");
    const counts = (l.counts ?? {}) as Json;
    return {
      id: l.id, type: l.type, status: l.status, title: l.title,
      description: typeof l.description === "string" ? l.description : "",
      seller: { id: s.id, handle: s.handle, displayName: s.displayName, avatar: mapMedia(s.avatar) },
      artwork: l.artwork as ListingRecord["artwork"],
      preview: mapMedia(l.preview), cover: mapMedia(l.cover),
      previewStartSec: Number(l.previewStartSec ?? 0), previewLengthSec: Number(l.previewLengthSec ?? 30),
      bpm: typeof l.bpm === "number" ? l.bpm : null,
      musicalKey: typeof l.musicalKey === "string" ? l.musicalKey : null,
      genre: typeof l.genre === "string" ? l.genre : "",
      moods: strings(l.moods), tags: strings(l.tags), contents: strings(l.contents),
      postId: typeof l.postId === "string" ? l.postId : null,
      currency: "usd", createdAt: l.createdAt,
      freeDownload: l.freeDownload === true, offersEnabled: l.offersEnabled === true, exclusiveAvailable: l.exclusiveAvailable === true,
      bulkDeal: (l.bulkDeal ?? null) as ListingRecord["bulkDeal"],
      options: l.options.map(mapOption),
      counts: { plays: Number(counts.plays ?? 0), likes: Number(counts.likes ?? 0) },
    };
  };

  const mapProfile = (value: unknown): Profile => {
    const r = (value ?? {}) as Json;
    if (typeof r.id !== "string" || typeof r.handle !== "string" || typeof r.display_name !== "string") return reject("not_found");
    if (r.role !== "producer" && r.role !== "artist") return reject("not_found");
    return { id: r.id, handle: r.handle, displayName: r.display_name, avatar: mapMedia(r.avatar), role: r.role };
  };

  /**
   * Records a denial and discards the local session, but only while the account that owned the
   * request is still the active one. A late denial for account A must not sign out or mark account B.
   */
  const denyOwner = async (ownerId: string, owner: number, code: ErrorCode): Promise<boolean | "unconfirmed"> => {
    if (owner !== generation) return false;
    // Ownership is checked again once earlier transitions have finished, right before cleanup starts.
    return serial(async () => {
      if (owner !== generation) return false;
      const active = await currentSession().catch(() => null);
      if (owner !== generation || !active || active.user.id !== ownerId) return false;
      const confirmed = await dropNow();
      denied = code;
      unconfirmed = confirmed ? null : { ownerId, code };
      return confirmed ? true : "unconfirmed";
    });
  };

  /** Repeats removal for a denial that could not confirm it. Resolves to whether the device is clear now. */
  const retryRetirement = (ownerId: string): Promise<boolean> =>
    serial(async () => {
      if (!unconfirmed || unconfirmed.ownerId !== ownerId) return true;
      const confirmed = await dropNow();
      if (confirmed) unconfirmed = null;
      return confirmed;
    });

  /** Runs a read RPC. A denial from the server also discards the local session so nothing stays reachable. */
  const read = (fn: string, args: Record<string, unknown>, refusals?: "commerce") => request(() => client.rpc(fn, args), refusals);
  const request = async (call: () => PromiseLike<Reply<unknown>>, refusals?: "commerce"): Promise<unknown> => {
    const owner = generation;
    const session = await currentSession();
    if (!session) throw new SandboxRepositoryError(denied ?? "forbidden");
    if (unconfirmed?.ownerId === session.user.id) {
      // The earlier denial stands. Try the removal again instead of serving anything.
      const { code } = unconfirmed;
      throw new SandboxRepositoryError(code, !(await retryRetirement(session.user.id)));
    }
    const reply = await call();
    if (reply.error) {
      const problem = refusals === "commerce" ? COMMERCE_PROBLEMS.find((code) => code === reply.error?.message) : undefined;
      if (problem) throw new CommerceError(problem);
      const rejection = reply.error.code === "22023" ? LISTING_REJECTIONS.find((code) => code === reply.error?.message) : undefined;
      if (rejection) throw new ListingInputError(rejection);
      const refusal = reply.error.code === "22023" ? MESSAGING_REJECTIONS.find((code) => code === reply.error?.message) : undefined;
      if (refusal) throw new MessagingError(refusal);
      if (reply.error.message === "objectionable_content") throw new ContentRejectedError();
      const failure = mapClientError(reply.error);
      if (DENIAL.includes(failure.code)) {
        const outcome = await denyOwner(session.user.id, owner, failure.code);
        if (outcome === "unconfirmed") throw new SandboxRepositoryError(failure.code, true);
      }
      throw failure;
    }
    return reply.data;
  };

  const pageArgs = ({ cursor, limit }: PageOptions = {}) => ({ cursor: cursor ?? null, page_limit: limit ?? DEFAULT_PAGE_LIMIT });

  const readProfile = async (id: string): Promise<Profile | null> => {
    const reply = await client.from("profiles").select(PROFILE_COLUMNS).eq("id", id).maybeSingle();
    if (reply.error) throw mapClientError(reply.error);
    return reply.data ? mapProfile(reply.data) : null;
  };

  const resolveSession = async (): Promise<Session> => {
    const owner = generation;
    const session = await currentSession();
    if (!session) return denied ? { status: "denied", error: { code: denied, retryable: false } } : { status: "signed_out" };
    if (unconfirmed?.ownerId === session.user.id) {
      const { code } = unconfirmed;
      if (await retryRetirement(session.user.id)) return { status: "denied", error: { code, retryable: false } };
      throw new SandboxRepositoryError("network");
    }
    const access = await client.rpc("sandbox_access_v1");
    let verdict: unknown = access.data;
    if (access.error) {
      const failure = mapClientError(access.error);
      if (!DENIAL.includes(failure.code)) throw failure;
      verdict = failure.code;
    }
    if (verdict !== null && verdict !== undefined) {
      const code: ErrorCode = verdict === "not_invited" || verdict === "revoked" ? verdict : "forbidden";
      const outcome = await denyOwner(session.user.id, owner, code);
      if (outcome === "unconfirmed") throw new SandboxRepositoryError("network");
      if (outcome) return { status: "denied", error: { code, retryable: false } };
      // Another account took over while this check ran: report the account that is active now.
      return resolveSession();
    }
    const active = await currentSession();
    // A logout or another account's sign-in finished while the checks ran: report what is on the device now.
    if (owner !== generation || !active || active.user.id !== session.user.id) return resolveSession();
    denied = null;
    const profile = await readProfile(session.user.id);
    if (owner !== generation) return resolveSession();
    // An admitted tester with no profile row stays out of the signed-in state until `createProfile` runs.
    return profile ? { status: "signed_in", profile } : { status: "signed_out" };
  };

  const checkInput = (input: ProfileInput) => {
    if (!HANDLE.test(input.handle)) throw new ProfileInputError("invalid_handle");
    const name = input.displayName.trim();
    if (name.length < 1 || name.length > 200) throw new ProfileInputError("invalid_display_name");
    const avatar = input.avatar;
    const badAvatar = avatar && (
      avatar.url !== null || avatar.durationSec !== null || !Number.isInteger(avatar.bytes) || avatar.bytes <= 0
      || !["image/jpeg", "image/png", "image/webp"].includes(avatar.contentType)
    );
    if (badAvatar) throw new ProfileInputError("invalid_avatar");
  };

  const writeProfile = async (input: ProfileInput, mode: "create" | "update"): Promise<Profile> => {
    checkInput(input);
    const session = await currentSession();
    if (!session) throw new SandboxRepositoryError("forbidden");
    const fields = { handle: input.handle, display_name: input.displayName.trim(), role: input.role, avatar: input.avatar };
    const table = client.from("profiles");
    const query = mode === "create" ? table.insert(fields) : table.update(fields).eq("id", session.user.id);
    const reply = await query.select(PROFILE_COLUMNS).single();
    if (reply.error) {
      if (reply.error.code === "23505") throw new ProfileInputError("handle_taken");
      if (reply.error.message === "invalid_avatar") throw new ProfileInputError("invalid_avatar");
      if (reply.error.code === "23514") throw new ProfileInputError("invalid_handle");
      // PostgREST reports a write that matched no visible row as PGRST116.
      throw reply.error.code === "PGRST116" ? new SandboxRepositoryError("not_found") : writeError(reply.error);
    }
    return mapProfile(reply.data);
  };

  const normalize = (email: string) => email.trim().toLowerCase();

  const requestCode = async (email: string) => {
    denied = null;
    const { error } = await client.auth.signInWithOtp({ email: normalize(email) });
    if (error) throw mapClientError(error);
  };

  /** Runs one Auth sign-in. The new session replaces whatever was on the device. */
  const startSession = async (redeem: () => PromiseLike<{ error: ClientError | null }>) => {
    const error = await serial(async () => {
      generation += 1;
      // The earlier denial and its pending cleanup stay until the Auth client confirms a new session.
      const { error: rejected } = await redeem();
      if (!rejected) { denied = null; unconfirmed = null; }
      return rejected;
    });
    if (!error) return;
    const failure = mapClientError(error);
    if (failure.code === "not_invited" || failure.code === "revoked") denied = failure.code;
    throw failure;
  };
  const redeemCode = (email: string, token: string) =>
    startSession(() => client.auth.verifyOtp({ email: normalize(email), token: token.trim(), type: "email" }));
  const redeemApple = ({ identityToken, nonce }: AppleCredential) =>
    startSession(() => client.auth.signInWithIdToken({ provider: "apple", token: identityToken, nonce }));

  const requireSession = async (): Promise<LiveSession> => {
    const session = await currentSession();
    if (!session) throw new SandboxRepositoryError(denied ?? "forbidden");
    return session;
  };
  const appleIdOf = (session: LiveSession) => session.user.identities?.find(({ provider }) => provider === "apple")?.identity_data?.sub;

  // The sign-in that confirmed a deletion, so a retry after a lost connection does not need a second code.
  let confirmedDeletion: number | null = null;
  const confirmDeletion = async (proof: DeletionProof) => {
    if (confirmedDeletion === generation) return;
    const session = await requireSession();
    if (proof.kind === "apple") {
      // Another Apple account would sign in as somebody else, and that account would be deleted.
      if (proof.credential.appleUserId !== appleIdOf(session)) throw new SandboxRepositoryError("wrong_account");
      await redeemApple(proof.credential);
    } else {
      if (!session.user.email) throw new SandboxRepositoryError("forbidden");
      await redeemCode(session.user.email, proof.code);
    }
    const active = await requireSession();
    if (active.user.id !== session.user.id) throw new SandboxRepositoryError("wrong_account");
    confirmedDeletion = generation;
  };

  const auth: SandboxAuth = {
    requestCode: (email) => guard(() => requestCode(email)),
    verifyCode: (email, token) => guard(async () => { await redeemCode(email, token); return resolveSession(); }),
    signInWithApple: (credential) => guard(async () => { await redeemApple(credential); return resolveSession(); }),
    handleAvailable: (handle) =>
      guard(async () => {
        const { data, error } = await client.rpc("handle_available_v1", { candidate: handle });
        if (error) throw mapClientError(error);
        return data === true;
      }),
    acceptTerms: (version) =>
      guard(async () => {
        const { error } = await client.rpc("accept_terms_v1", { version });
        if (error) throw mapClientError(error);
      }),
    account: () =>
      guard(async () => {
        const session = await currentSession();
        return session ? { email: session.user.email ?? null, apple: Boolean(appleIdOf(session)) } : null;
      }),
    requestDeletionCode: () =>
      guard(async () => {
        const { user } = await requireSession();
        if (!user.email) throw new SandboxRepositoryError("forbidden");
        const { error } = await client.auth.signInWithOtp({ email: normalize(user.email) });
        if (error) throw mapClientError(error);
      }),
    deleteAccount: (proof) =>
      guard(async () => {
        await confirmDeletion(proof);
        let appleDisconnected: boolean | null = null;
        if (appleIdOf(await requireSession())) {
          appleDisconnected = false;
          if (proof.kind === "apple" && proof.credential.authorizationCode) {
            // Deletion must not depend on Apple being reachable, so a failure is only reported.
            try {
              const { error } = await client.functions.invoke("apple-revoke", { body: { authorizationCode: proof.credential.authorizationCode } });
              appleDisconnected = !error;
            } catch {
              appleDisconnected = false;
            }
          }
        }
        const { error } = await client.rpc("delete_account_v1");
        if (error) {
          if (error.message === "reauth_required") {
            confirmedDeletion = null;
            throw new SandboxRepositoryError("code_expired");
          }
          throw mapClientError(error);
        }
        confirmedDeletion = null;
        return { appleDisconnected };
      }),
    signOutEverywhere: () =>
      guard(async () => {
        const { error } = await client.auth.signOut({ scope: "global" });
        if (error) throw mapClientError(error);
      }),
    needsProfile: () =>
      guard(async () => {
        const session = await currentSession();
        return session ? (await readProfile(session.user.id)) === null : false;
      }),
    createProfile: (input) => guard(() => writeProfile(input, "create")),
    updateProfile: (input) => guard(() => writeProfile(input, "update")),
    signOut: async () => {
      // Throws only when the session is still on the device, so the caller can tell the user.
      if (!(await dropLocalSession())) throw new SandboxRepositoryError("network");
    },
    switchAccount: (email) =>
      guard(async () => {
        if (!(await dropLocalSession())) throw new SandboxRepositoryError("network");
        await requestCode(email);
      }),
    mediaRequest: (ref): Promise<MediaRequest | null> =>
      guard(async () => {
        const uri = resolveUrl(ref.url);
        const session = uri ? await currentSession() : null;
        return uri && session ? { uri, headers: { Authorization: `Bearer ${session.access_token}` } } : null;
      }),
  };

  const asBeat = (value: unknown): Beat => {
    const post = mapPost(value);
    return post.kind === "beat" ? post : reject("not_found");
  };

  const reactions: SandboxReactions = {
    likePost: (id) => guard(async () => mapPost(await read("like_post_v1", { post_id: id }))),
    unlikePost: (id) => guard(async () => mapPost(await read("unlike_post_v1", { post_id: id }))),
    saveBeat: (id) => guard(async () => asBeat(await read("save_beat_v1", { post_id: id }))),
    unsaveBeat: (id) => guard(async () => asBeat(await read("unsave_beat_v1", { post_id: id }))),
    listSavedBeats: (options) =>
      guard(async () => {
        const page = mapPage(await read("list_saved_beats_v1", pageArgs(options)));
        return { items: page.items.map((post) => (post.kind === "beat" ? post : reject("not_found"))), nextCursor: page.nextCursor };
      }),
  };

  const declareRights = async (type: "post" | "listing", id: string, { samples, details }: RightsDeclaration): Promise<void> => {
    await read("declare_rights_v1", { target_type: type, target_id: id, samples, sample_details: details, terms_version: LEGAL_VERSION });
  };

  const moderation: SandboxModeration = {
    report: ({ type, id }, reason, note = null) =>
      guard(async () => { await read("report_content_v1", { target_type: type, target_id: id, reason_code: reason, note }); }),
    listBlocked: () =>
      guard(async () => ((await read("list_blocked_people_v1", {})) as (BlockedPerson & { relationship: string })[])
        .filter(({ relationship }) => relationship === "block")
        .map(({ id, handle, displayName }) => ({ id, handle, displayName }))),
    listDecisions: () => guard(async () => (await read("list_my_decisions_v1", {})) as MyDecisions),
    appeal: (decisionId, message) => guard(async () => { await read("appeal_decision_v1", { decision_id: decisionId, message }); }),
    exportData: () => guard(async () => JSON.stringify(await read("export_my_data_v1", {}), null, 2)),
    declareListingRights: (id, declaration) => guard(() => declareRights("listing", id, declaration)),
    setBlock: (targetId, enabled) => guard(async () => { await read("set_block_v1", { target_id: targetId, enabled }); }),
    setMute: (targetId, enabled) => guard(async () => { await read("set_mute_v1", { target_id: targetId, enabled }); }),
  };

  /**
   * Inserts the post, then reads it back with its counts and links. A second insert of the same id
   * means an earlier answer was lost, so it counts as success.
   */
  const createPost = async (table: "beats" | "demos", input: NewBeatPost | NewDemoPost, fields: Record<string, unknown>): Promise<Post> => {
    await requireSession();
    await declareRights("post", input.id, input.rights);
    const { error } = await client.from(table).insert({
      id: input.id,
      title: input.title,
      caption: input.caption,
      audio_path: input.audio.path,
      cover_path: input.cover?.path ?? null,
      video_path: input.video?.video.path ?? null,
      poster_path: input.video?.poster.path ?? null,
      ...fields,
    });
    if (error && error.code !== "23505") throw writeError(error);
    return mapPost(await read("get_post_v1", { post_id: input.id }));
  };

  const media: SandboxMedia = {
    upload: ingestUrl
      ? createUploader({ ingestUrl, send, accessToken: async () => (await currentSession())?.access_token ?? null })
      : async () => { throw new MediaUploadError("not_ready"); },
    postBeat: (input) =>
      guard(() => createPost("beats", input, { bpm: input.bpm, musical_key: input.musicalKey, genre: input.genre, mood: input.mood, tags: input.tags })),
    postDemo: (input) => guard(() => createPost("demos", input, { beat_id: input.beatId, ...(input.productId ? { listing_id: input.productId } : {}), ...(input.overlays?.length ? { overlays: input.overlays } : {}) })),
  };

  const getCard = async (id: string) => mapCard(await read("get_profile_v1", { profile_id: id }));

  const profiles: SandboxProfiles = {
    getProfile: (id) => guard(() => getCard(id)),
    listProfilePosts: (id, options) =>
      guard(async () => mapPage(await read("list_profile_posts_v1", { profile_id: id, ...pageArgs(options) }))),
    updateDetails: ({ bio, location, links }) =>
      guard(async () => {
        const session = await currentSession();
        if (!session) throw new SandboxRepositoryError("forbidden");
        const fields = Object.fromEntries(Object.entries({ bio, location, links }).filter(([, value]) => value !== undefined));
        if (Object.keys(fields).length) {
          const reply = await client.from("profiles").update(fields).eq("id", session.user.id).select("id").single();
          if (reply.error?.code === "23514") throw new ProfileInputError("invalid_details");
          if (reply.error) throw reply.error.code === "PGRST116" ? new SandboxRepositoryError("not_found") : writeError(reply.error);
        }
        return getCard(session.user.id);
      }),
  };

  const shop: SandboxShop = {
    listListings: ({ sellerId = null, type = null, ...options } = {}) =>
      guard(async () => pageOf(await read("list_listings_v1", { seller_id: sellerId, listing_type: type, ...pageArgs(options) }), mapListing)),
    listMyListings: (options) => guard(async () => pageOf(await read("list_my_listings_v1", pageArgs(options)), mapListing)),
    getListing: (id) => guard(async () => mapListing(await read("get_listing_v1", { listing_id: id }))),
    saveListing: (listing, publish) => guard(async () => mapListing(await read("save_listing_v1", { listing, publish }))),
    setListingStatus: (id, status) => guard(async () => mapListing(await read("set_listing_status_v1", { listing_id: id, status }))),
  };

  const purchase = (fn: string, args: Json) => read(fn, args, "commerce");
  /** Calls the payments function, which answers a refusal with `{ code }`. */
  const payments = (route: string, body: Json) =>
    request(async () => {
      const { data, error } = await client.functions.invoke(`payments/${route}`, { body });
      if (!error) return { data, error };
      const response = (error as { context?: unknown }).context;
      if (!(response instanceof Response)) return { data: null, error: { message: "unavailable" } };
      const { code = "" } = (await response.json().catch(() => ({}))) as { code?: string };
      // Anything else is an outage or a gateway page. It must not read as a denial, which signs people out.
      return { data: null, error: { message: /^[a-z_]+$/.test(code) ? code : "unavailable" } };
    }, "commerce");
  const urlFrom = (value: unknown): string => {
    const url = resolveUrl(value);
    return url ?? reject("network");
  };
  const httpsFrom = (value: unknown): string => (typeof value === "string" && value.startsWith("https://") ? value : reject("network"));

  // These shapes are pinned by the database verifier, so they are passed through as they are.
  const commerce: SandboxCommerce = {
    quote: (items, platform) => guard(async () => (await purchase("quote_cart_v1", { items, platform })) as CartQuote),
    checkout: (input) =>
      guard(async () => {
        const reply = (await payments("checkout", { ...input })) as { orderId: string; url: string | null };
        return { orderId: reply.orderId, url: reply.url === null ? null : httpsFrom(reply.url) };
      }),
    confirm: (orderId, leave) => guard(async () => (await payments("confirm", { orderId, leave })) as OrderRecord),
    getOrder: (orderId) => guard(async () => (await purchase("get_order_v1", { order_id: orderId })) as OrderRecord),
    listPurchases: (options) => guard(async () => pageOf(await purchase("list_purchases_v1", pageArgs(options)), (item) => item as PurchaseRecord)),
    listSales: (options) => guard(async () => pageOf(await purchase("list_sales_v1", pageArgs(options)), (item) => item as SaleRecord)),
    download: (itemId, file) =>
      guard(async () => urlFrom(((await payments("download", { itemId, ...(file === "licence" ? { licence: true } : { fileId: file }) })) as Json).path)),
    cancelPurchase: (itemId) => guard(async () => (await purchase("cancel_purchase_v1", { item_id: itemId })) as PurchaseRecord),
    acceptDelivery: (itemId) => guard(async () => (await purchase("accept_delivery_v1", { item_id: itemId })) as PurchaseRecord),
    deliverService: (itemId, note) => guard(async () => (await purchase("deliver_service_v1", { item_id: itemId, note })) as SaleRecord),
    refundSale: (itemId) => guard(async () => (await purchase("refund_sale_v1", { item_id: itemId })) as SaleRecord),
    listFiles: (listingId) => guard(async () => (await purchase("list_listing_files_v1", { listing_id: listingId })) as ListingFile[]),
    attachFile: (listingId, kind, { path, name }) =>
      guard(async () => (await purchase("attach_listing_file_v1", { listing_id: listingId, kind, master_path: path, name: name.slice(0, 160) })) as ListingFile[]),
    payouts: () => guard(async () => (await payments("payout-status", {})) as PayoutSummary),
    payoutSetup: (returnTo) => guard(async () => httpsFrom(((await payments("payout-setup", { returnTo })) as Json).url)),
  };

  return {
    auth,
    commerce,
    reactions,
    moderation,
    media,
    profiles,
    shop,
    messaging: createLiveMessaging({ client, call: (fn, args) => guard(() => read(fn, args)), mapMedia }),
    social: createLiveSocial({ guard, read, pageArgs, mapPost, mapPage, mapCard }),
    sendFeedback: ({ id, message }, { platform, appVersion }) =>
      guard(async () => { await read("submit_feedback_v1", { feedback_id: id, message, platform, app_version: appVersion }); }),
    getSession: () => guard(resolveSession),
    listPosts: (lane: Lane, options) =>
      guard(async () => mapPage(await read("list_posts_v1", { lane, ...pageArgs(options) }))),
    getPost: (id) => guard(async () => mapPost(await read("get_post_v1", { post_id: id }))),
    listDemosForBeat: (beatId, options) =>
      guard(async () => mapPage(await read("list_demos_for_beat_v1", { beat_id: beatId, ...pageArgs(options) }))),
  };
}
