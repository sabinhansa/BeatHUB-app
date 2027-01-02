import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";

import { composeFeed, mockRepository, RepositorySnapshot } from "@/src/repositories/mockRepository";
import { BETA_STATS, EMPTY_PROFILE } from "@/src/data/mockData";
import { OWNER_LISTINGS } from "@/src/data/ownerListings";
import type { ProfileCard } from "@/src/contracts/catalog";
import type { Beat as SandboxBeat, Lane, MediaRef, Page, PageOptions, Post, Profile, Session } from "@/src/contracts/m1";
import { stopAllPlayback } from "@/src/feed/playback";
import { beatIdOf } from "@/src/feed/postText";
import { currentUri, keepFile } from "@/src/media/deviceFiles";
import { photoFile } from "@/src/media/files";
import { clearMediaCache, loadMedia } from "@/src/media/mediaCache";
import { forgetTakes } from "@/src/media/takes";
import { dropVideoDraft } from "@/src/video/drafts";
import { selectSandboxRepository } from "@/src/repositories";
import { MediaRequest, ProfileInput, SandboxAuth, SandboxRepository, SandboxRepositoryError, toRepoError, withRetry } from "@/src/repositories/sandboxRepository";
import { findProfile, postsBy, ProfilePost, PublicProfile, UNIFIED_PROFILE_KEY } from "@/src/repositories/profileRepository";
import { setPreviewResolver } from "@/src/components/shop/preview";
import { shopIdentity } from "@/src/repositories/shopRepository";
import { useApp } from "@/src/store/AppContext";
import { CommentsState, useCommentsState } from "@/src/store/useCommentsState";
import { FollowsState, useFollowsState } from "@/src/store/useFollowsState";
import { SafetyState, useSafetyState } from "@/src/store/useSafetyState";
import { useLiveComments } from "@/src/store/useLiveComments";
import { createEventQueue } from "@/src/feed/listening";
import { createFixtureSearch } from "@/src/repositories/fixtureSearch";
import { uuid } from "@/src/utils/uuid";
import type { ReportTarget } from "@/src/contracts/safety";
import type { FeedEvent, FeedName, SearchSource, ShareChannel } from "@/src/contracts/social";
import { MediaActions, useMediaState } from "@/src/store/useMediaState";
import { useLiveInbox } from "@/src/store/useLiveInbox";
import { MessagesState, useMessagesState } from "@/src/store/useMessagesState";
import { NotificationsState, useNotificationsState } from "@/src/store/useNotificationsState";
import { ShopState, useShopState } from "@/src/store/useShopState";
import {
  AnalyticsEvent,
  Beat,
  BeatDraftInput,
  Demo,
  FeedbackEntry,
  FeedItem,
  FeedLane,
  ProfileDetails,
  Listing,
  ProfileEdit,
  ProfileLinks,
  Submission,
} from "@/src/types";

const EMPTY: RepositorySnapshot = { beats: [], savedBeatIds: [], demos: [], responses: [], submissions: [] };

interface ProducerProfileView {
  name: string;
  handle: string;
  bio: string;
  genres: string[];
}

/** A listening signal as screens report it. DataContext adds the id. */
export type FeedSignal = FeedEvent extends infer Event ? (Event extends FeedEvent ? Omit<Event, "id"> : never) : never;

interface DataState extends RepositorySnapshot, ShopState, CommentsState, MessagesState, FollowsState, SafetyState, SearchSource {
  /** What happened while you were away: likes, comments, offers, sales. */
  notifications: NotificationsState;
  /**
   * The personal feeds. On a live session `drops` is ranked for this account and `following` comes
   * from the server. Fixtures answer both with every post, newest first, and `followingOnServer` is
   * false: the feed screen then filters by `isFollowing`.
   */
  listFeed: (feed: FeedName, options?: PageOptions) => Promise<Page<Post>>;
  followingOnServer: boolean;
  /** Queues a listening signal. Sent in the background, never blocks and never fails. No-op on fixtures. */
  recordSignal: (signal: FeedSignal) => void;
  /** Counts a finished share once per person and channel. No-op on fixtures. */
  recordShare: (postId: string, channel: ShareChannel) => void;
  ready: boolean;
  /** User id the current snapshot belongs to (null when signed out). `ready` can still describe the previous user for one render after a session change. */
  loadedUserId: string | null;
  error: string | null;
  producerProfile: ProducerProfileView;
  adminStats: typeof BETA_STATS;
  publishedBeats: Beat[];
  getBeat: (id: string) => Beat | undefined;
  getFeed: (lane: FeedLane) => FeedItem[];
  isSaved: (id: string) => boolean;
  toggleSave: (id: string) => void;
  saveDemo: (demo: Demo) => Promise<void>;
  upsertBeat: (input: BeatDraftInput, submitForReview: boolean, existingId?: string) => Promise<Beat>;
  reviewSubmission: (id: string, status: Submission["status"]) => Promise<void>;
  /** Resolves with where the message went: to the BeatHUB team, or only onto this device in the offline demo. */
  submitFeedback: (entry: FeedbackEntry) => Promise<"team" | "device">;
  track: (event: AnalyticsEvent, props?: Record<string, unknown>) => void;
  refresh: () => Promise<void>;
  /** M1 sandbox contract, served by the adapter chosen at the provider boundary. */
  sandboxSession: Session | null;
  listPosts: (lane: Lane, options?: PageOptions) => Promise<Page<Post>>;
  getPost: (id: string) => Promise<Post>;
  /** What the viewer posted since the app opened, newest first. Home shows it on top at once. */
  newPosts: Post[];
  listDemosForBeat: (beatId: string, options?: PageOptions) => Promise<Page<Post>>;
  /** Sign-in and account actions. `null` on the fixture adapter, which has no real sign-in. */
  sandboxAuth: SandboxAuthActions | null;
  /** Absolute URL plus bearer header for a signed media reference. Always null on fixtures. */
  mediaRequest: (ref: MediaRef) => Promise<MediaRequest | null>;
  /** Uploading and posting. `null` on fixtures, and on a live app without an ingest service. */
  media: MediaActions | null;
  /** Local feed actions (issue #27). State lives in memory only: no write reaches the adapter. */
  withViewerState: (post: Post) => Post;
  setPostLiked: (id: string, liked: boolean, onFailed?: () => void) => void;
  /** Idempotent: saving twice keeps one entry. Only beats can be saved, never demos. */
  savePost: (id: string) => SaveOutcome;
  unsavePost: (id: string) => void;
  /** Saved beats seen by this tester, most recent save first. */
  savedPosts: SandboxBeat[];
  /**
   * Post hub Save (issue 33). A beat saves itself; a demo saves its parent ("source") beat. Same
   * collection as `savePost` and `savedPosts`, so Profile > Saved shows it. Idempotent.
   */
  saveFromPost: (id: string) => SaveFromPostResult;
  /** Posts the server stopped returning, and posts by people the viewer blocked. Feeds drop them without a reload. */
  removedPostIds: ReadonlySet<string>;
  markPostRemoved: (id: string) => void;
  /** True when an admitted account still has to create its profile (live adapter only). */
  profilePending: boolean;
  /** Reads the stored session again, for example after a network failure on cold start. */
  restoreSession: () => Promise<void>;
  /** Live sign-out progress. `pending` and `failed` mean removal is not confirmed yet. */
  retirement: Retirement;
  /** Profile header details (bio, counts, music links) for the signed-in user. One profile per user. */
  viewerProfile: ProfileDetails;
  /** Stores the music links on the viewer's profile. Rejects when they could not be stored. */
  saveProfileLinks: (links: ProfileLinks) => Promise<ProfileDetails>;
  /**
   * Profile settings: name, handle, bio and photo. Fixture mode stores all four on the device. A live
   * session writes name, handle and bio to the server (keeping the stored role, and rejecting with
   * `ProfileInputError` for a taken or invalid handle) and uploads a new photo first.
   */
  saveProfileDetails: (edit: ProfileEdit) => Promise<ProfileDetails>;
  /** Anyone's public profile (lane U). The signed-in user's own id returns their header details. */
  getProfile: (id: string) => PublicProfile | null;
  /**
   * Reads a profile, its posts and its listings from the server, then `getProfile`, `profilePosts` and
   * `listingsByProducer` return them. Does nothing on fixtures, which hold everyone already.
   */
  loadProfile: (id: string) => Promise<void>;
  profileStatus: (id: string) => ProfileStatus;
  /** Published beats and demos by one profile, newest first. */
  profilePosts: (id: string) => ProfilePost[];
  /**
   * The Shop product attached to a post (`post.productId`), from the Shop catalog or the owner's
   * beat listings (lane S; the lead folds those into the catalog at merge). Undefined when unknown.
   */
  getPostProduct: (productId: string | null | undefined) => Listing | undefined;
}

export type { ProfilePost, PublicProfile };

/** `missing`: the person does not exist or is not visible to this account. */
export type ProfileStatus = "loading" | "ready" | "missing" | "error";

export interface SandboxAuthActions extends Pick<SandboxAuth, "handleAvailable" | "acceptTerms" | "account" | "requestDeletionCode" | "signInWithApple"> {
  /** Deletes the account, clears this device and signs out. The retirement gate then opens Welcome. */
  deleteAccount: SandboxAuth["deleteAccount"];
  /** Ends every session of this account, then signs out here. Rejects, still signed in, when the server can't be reached. */
  signOutEverywhere: () => Promise<void>;
  requestCode: (email: string) => Promise<void>;
  verifyCode: (email: string, token: string) => Promise<Session>;
  needsProfile: () => Promise<boolean>;
  createProfile: (input: ProfileInput) => Promise<Profile>;
  updateProfile: (input: ProfileInput) => Promise<Profile>;
  signOut: () => Promise<void>;
  switchAccount: (email: string) => Promise<void>;
}

const ACCESS_DENIED = ["not_invited", "revoked", "forbidden"];

/**
 * The session a denial leaves behind. A retryable denial means the server refused access but the
 * device could not confirm removing the session, so it surfaces as a retryable network failure:
 * the retry repeats removal and the repository keeps the denial of the earlier session.
 */
function deniedSession(cause: unknown, code: string): Session {
  const retryable = toRepoError(cause).retryable;
  return { status: "denied", error: retryable ? { code: "network", retryable: true } : { code: code as "forbidden", retryable: false } };
}

/** Where a live sign-out stands. Anything but `idle` keeps the protected UI covered. */
export type Retirement = "idle" | "pending" | "failed";

/** Local-only viewer actions layered over adapter reads until the live write path exists. */
type ViewerOverride = {
  liked?: boolean;
  saved?: boolean;
  /** Server truth from the last confirmed reaction. Counts are adjusted relative to it, not to the feed's older copy. */
  base?: { counts: Post["counts"]; viewer: Post["viewer"] };
};
export type SaveOutcome = "saved" | "already_saved" | "not_a_beat";
export interface SaveFromPostResult {
  outcome: SaveOutcome;
  /** The beat that was (or already is) saved: the post itself, or a demo's source beat. */
  beatId: string | null;
}

const DataContext = createContext<DataState | undefined>(undefined);

export function DataProvider({ children, sandbox }: { children: React.ReactNode; sandbox?: SandboxRepository }) {
  const { user } = useApp();
  const userId = user?.id;
  // Fixture selection is isolated here: tests and the app root may inject an adapter.
  const sandboxRepository = useMemo(() => sandbox ?? selectSandboxRepository(), [sandbox]);
  const [sandboxSession, setSandboxSession] = useState<Session | null>(null);
  const [profilePending, setProfilePending] = useState(false);
  const [retirement, setRetirement] = useState<Retirement>("idle");
  const retiring = useRef<Promise<void> | null>(null);
  // The session generation. Bumped on sign-in start, logout, switch and denial: anything that started
  // under an earlier generation is dropped, never published, so a stale result cannot replace newer state.
  const epoch = useRef(0);

  /**
   * An admitted account without a profile row reads as `signed_out`; this tells the two apart.
   * `started` is the generation the work began in: a result from an older generation is returned
   * to its caller but never published.
   */
  const settleSession = useCallback(async (session: Session, started: number): Promise<Session> => {
    let pending = false;
    if (session.status === "signed_out" && sandboxRepository.auth) {
      pending = await sandboxRepository.auth.needsProfile().catch(() => false);
    }
    if (started !== epoch.current) return session;
    setProfilePending(pending);
    setSandboxSession(session);
    return session;
  }, [sandboxRepository]);

  const restoreSession = useCallback(async () => {
    const started = epoch.current;
    try {
      await settleSession(await sandboxRepository.getSession(), started);
    } catch {
      if (started !== epoch.current) return;
      setProfilePending(false);
      setSandboxSession({ status: "denied", error: { code: "network", retryable: true } });
    }
  }, [sandboxRepository, settleSession]);

  useEffect(() => {
    let active = true;
    const started = epoch.current;
    sandboxRepository.getSession().then(
      (session) => (active ? settleSession(session, started) : undefined),
      () => { if (active && started === epoch.current) setSandboxSession({ status: "denied", error: { code: "network", retryable: true } }); },
    );
    return () => { active = false; };
  }, [sandboxRepository, settleSession]);

  const [overrides, setOverrides] = useState<Record<string, ViewerOverride>>({});
  const overridesRef = useRef(overrides);
  const [saveOrder, setSaveOrder] = useState<string[]>([]);
  const [knownPosts, setKnownPosts] = useState<Record<string, Post>>({});
  const knownRef = useRef(knownPosts);
  const [gonePostIds, setGonePostIds] = useState<ReadonlySet<string>>(() => new Set());
  const [cards, setCards] = useState<Record<string, ProfileCard>>({});
  const [cardStatus, setCardStatus] = useState<Record<string, ProfileStatus>>({});

  /** Forgets every post, local like and save so nothing from the previous session stays reachable. */
  const clearSessionData = useCallback(() => {
    epoch.current += 1;
    stopAllPlayback();
    clearMediaCache();
    setGonePostIds(new Set());
    knownRef.current = {};
    overridesRef.current = {};
    setKnownPosts({});
    setOverrides({});
    setSaveOrder([]);
    setCards({});
    setCardStatus({});
  }, []);

  const remember = useCallback((posts: Post[]) => {
    const next = { ...knownRef.current };
    for (const post of posts) next[post.id] = post;
    knownRef.current = next;
    setKnownPosts(next);
  }, []);

  const applyOverride = useCallback((post: Post, override: ViewerOverride | undefined): Post => {
    if (!override) return post;
    const base = override.base ?? { counts: post.counts, viewer: post.viewer };
    const liked = override.liked ?? base.viewer.liked;
    const saved = override.saved ?? base.viewer.saved;
    return {
      ...post,
      counts: {
        ...base.counts,
        likes: base.counts.likes + Number(liked) - Number(base.viewer.liked),
        saves: base.counts.saves + Number(saved) - Number(base.viewer.saved),
      },
      viewer: { liked, saved },
    };
  }, []);

  const withViewerState = useCallback((post: Post) => applyOverride(post, overrides[post.id]), [applyOverride, overrides]);

  const patchOverride = useCallback((id: string, patch: ViewerOverride) => {
    const next = { ...overridesRef.current, [id]: { ...overridesRef.current[id], ...patch } };
    overridesRef.current = next;
    setOverrides(next);
  }, []);

  const markPostRemoved = useCallback((id: string) => {
    setGonePostIds((current) => (current.has(id) ? current : new Set(current).add(id)));
    const { [id]: _gone, ...rest } = knownRef.current;
    knownRef.current = rest;
    setKnownPosts(rest);
    const { [id]: _override, ...restOverrides } = overridesRef.current;
    overridesRef.current = restOverrides;
    setOverrides(restOverrides);
    setSaveOrder((order) => order.filter((item) => item !== id));
  }, []);

  /**
   * Wraps one attempt so a retry that starts after the session changed never reaches the adapter,
   * where it would run under the new account. The error is non-retryable, so `withRetry` stops.
   */
  const inSession = useCallback(<Value,>(started: number, run: () => Promise<Value>) => () => {
    if (started !== epoch.current) return Promise.reject(new SandboxRepositoryError("forbidden"));
    return run();
  }, []);

  /** An access denial from any live call ends the session the same way a denied read does. Stale calls never do. */
  const endIfDenied = useCallback((cause: unknown, started: number) => {
    const { code } = toRepoError(cause);
    if (started === epoch.current && ACCESS_DENIED.includes(code)) {
      clearSessionData();
      setSandboxSession(deniedSession(cause, code));
    }
    return code;
  }, [clearSessionData]);

  // Live reactions: the local override shows the change at once, then one writer per (kind, post)
  // sends the latest wanted value until the server agrees. The RPCs are idempotent, so a repeated
  // write never duplicates a like or a save. A reply replaces the cached post and its counts.
  const syncing = useRef(new Set<string>());
  const syncReaction = useCallback(async (id: string, kind: "like" | "save", onFailed?: () => void) => {
    const reactions = sandboxRepository.reactions;
    if (!reactions) return;
    const started = epoch.current;
    // Keyed by session too: a writer left over from the previous account must not block or serve the next one.
    const key = `${started}:${kind}:${id}`;
    if (syncing.current.has(key)) return; // the running writer re-reads the wanted value
    syncing.current.add(key);
    try {
      for (;;) {
        const override = overridesRef.current[id];
        const wanted = kind === "like" ? override?.liked : override?.saved;
        const known = knownRef.current[id];
        if (wanted === undefined || !known) return;
        const truth = (override?.base ?? known).viewer;
        if (wanted === (kind === "like" ? truth.liked : truth.saved)) return;
        let reply: Post;
        try {
          reply = await withRetry(inSession(started, () => kind === "like"
            ? (wanted ? reactions.likePost(id) : reactions.unlikePost(id))
            : (wanted ? reactions.saveBeat(id) : reactions.unsaveBeat(id))));
        } catch (cause) {
          if (started !== epoch.current) return;
          const code = endIfDenied(cause, started);
          if (code === "not_found") {
            markPostRemoved(id);
          } else if (!ACCESS_DENIED.includes(code)) {
            // Roll back to what the server last confirmed.
            patchOverride(id, kind === "like" ? { liked: undefined } : { saved: undefined });
            if (kind === "save") setSaveOrder((order) => (wanted ? order.filter((item) => item !== id) : order.includes(id) ? order : [...order, id]));
            onFailed?.();
          }
          return;
        }
        if (started !== epoch.current) return;
        remember([reply]);
        patchOverride(id, { base: { counts: reply.counts, viewer: reply.viewer } });
      }
    } finally {
      syncing.current.delete(key);
    }
  }, [endIfDenied, inSession, markPostRemoved, patchOverride, remember, sandboxRepository]);

  const setPostLiked = useCallback((id: string, liked: boolean, onFailed?: () => void) => {
    if (!knownRef.current[id]) return;
    patchOverride(id, { liked });
    void syncReaction(id, "like", onFailed);
  }, [patchOverride, syncReaction]);

  const savePost = useCallback((id: string): SaveOutcome => {
    const post = knownRef.current[id];
    if (!post || post.kind !== "beat") return "not_a_beat";
    if (applyOverride(post, overridesRef.current[id]).viewer.saved) return "already_saved";
    patchOverride(id, { saved: true });
    setSaveOrder((order) => [...order.filter((item) => item !== id), id]);
    void syncReaction(id, "save");
    return "saved";
  }, [applyOverride, patchOverride, syncReaction]);

  const unsavePost = useCallback((id: string) => {
    if (!knownRef.current[id]) return;
    patchOverride(id, { saved: false });
    setSaveOrder((order) => order.filter((item) => item !== id));
    void syncReaction(id, "save");
  }, [patchOverride, syncReaction]);

  const saveFromPost = useCallback((id: string): SaveFromPostResult => {
    const post = knownRef.current[id];
    if (!post) return { outcome: "not_a_beat", beatId: null };
    const beatId = beatIdOf(post);
    if (!beatId) return { outcome: "not_a_beat", beatId: null };
    return { outcome: savePost(beatId), beatId };
  }, [savePost]);

  const savedPosts = useMemo(() => {
    const saved = Object.values(knownPosts)
      .filter((post): post is SandboxBeat => post.kind === "beat")
      .map((post) => applyOverride(post, overrides[post.id]) as SandboxBeat)
      .filter((post) => post.viewer.saved);
    const rank = (id: string) => saveOrder.indexOf(id);
    return saved.sort((a, b) => (rank(b.id) - rank(a.id)) || (a.createdAt < b.createdAt ? 1 : -1));
  }, [applyOverride, knownPosts, overrides, saveOrder]);

  // Stable identities: screens put these in effect dependencies, so they must not change per render.
  // One read path: retry network errors only, drop results that outlive their session, and treat an
  // access denial as the end of the session (clear everything, surface `denied`).
  const guarded = useCallback(async <Value,>(run: () => Promise<Value>, keep: (value: Value) => void): Promise<Value> => {
    const started = epoch.current;
    let value: Value;
    try {
      value = await withRetry(inSession(started, run));
    } catch (cause) {
      const { code } = toRepoError(cause);
      // A denial that belongs to an earlier session must leave the current one signed in.
      if (started === epoch.current && ACCESS_DENIED.includes(code)) {
        clearSessionData();
        setSandboxSession(deniedSession(cause, code));
      }
      throw cause;
    }
    if (started !== epoch.current) throw new SandboxRepositoryError("forbidden");
    keep(value);
    return value;
  }, [clearSessionData, inSession]);

  const listPosts = useCallback<DataState["listPosts"]>(
    (lane, options) => guarded(() => sandboxRepository.listPosts(lane, options), (page) => remember(page.items)),
    [guarded, remember, sandboxRepository]);
  const getPost = useCallback<DataState["getPost"]>(
    (id) => guarded(() => sandboxRepository.getPost(id), (post) => remember([post])),
    [guarded, remember, sandboxRepository]);
  const listDemosForBeat = useCallback<DataState["listDemosForBeat"]>(
    (beatId, options) => guarded(() => sandboxRepository.listDemosForBeat(beatId, options), (page) => remember(page.items)),
    [guarded, remember, sandboxRepository]);

  const run = useCallback(<Value,>(task: () => Promise<Value>) => guarded(task, () => undefined), [guarded]);

  // A live session starts with the saves the server already holds for this account.
  const profileId = sandboxSession?.status === "signed_in" ? sandboxSession.profile.id : null;
  useEffect(() => {
    const reactions = sandboxRepository.reactions;
    if (!reactions || !profileId) return;
    const started = epoch.current;
    void (async () => {
      const found: SandboxBeat[] = [];
      let cursor: string | null = null;
      for (let pages = 0; pages < 4; pages += 1) {
        const page: Page<SandboxBeat> = await withRetry(inSession(started, () => reactions.listSavedBeats({ cursor, limit: 50 })));
        found.push(...page.items);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      if (started !== epoch.current) return;
      remember(found);
      setSaveOrder([...found].reverse().map((beat) => beat.id)); // the newest save is last
    })().catch((cause) => { endIfDenied(cause, started); });
  }, [endIfDenied, inSession, profileId, remember, sandboxRepository]);

  const sandboxAuth = useMemo<SandboxAuthActions | null>(() => {
    const auth = sandboxRepository.auth;
    if (!auth) return null;
    // Viewer data and playback go at once. The UI stays covered until removal is confirmed, and a
    // second request while one runs joins it, so repeat taps never start concurrent sign-outs.
    const signOut = () => {
      if (retiring.current) return retiring.current;
      clearSessionData();
      setProfilePending(false);
      setSandboxSession({ status: "signed_out" });
      setRetirement("pending");
      const run = auth.signOut().then(
        () => { retiring.current = null; setRetirement("idle"); },
        (cause) => { retiring.current = null; setRetirement("failed"); throw cause; },
      );
      retiring.current = run;
      return run;
    };
    const enter = async (redeem: () => Promise<Session>) => {
      clearSessionData();
      const started = epoch.current;
      return settleSession(await redeem(), started);
    };
    return {
      handleAvailable: auth.handleAvailable,
      acceptTerms: auth.acceptTerms,
      account: auth.account,
      requestDeletionCode: auth.requestDeletionCode,
      signInWithApple: (credential) => enter(() => auth.signInWithApple(credential)),
      deleteAccount: async (proof) => {
        const result = await auth.deleteAccount(proof);
        if (userId) await Promise.all([mockRepository.forgetUser(userId), forgetTakes(userId), dropVideoDraft(userId)]).catch(() => undefined);
        // The account is gone. If this device can't drop the session, the retirement gate offers Retry.
        await signOut().catch(() => undefined);
        return result;
      },
      signOutEverywhere: async () => {
        await auth.signOutEverywhere();
        await signOut().catch(() => undefined);
      },
      requestCode: auth.requestCode,
      needsProfile: auth.needsProfile,
      createProfile: async (input) => {
        const started = epoch.current;
        const profile = await auth.createProfile(input);
        await settleSession(await sandboxRepository.getSession(), started);
        return profile;
      },
      updateProfile: async (input) => {
        const started = epoch.current;
        const profile = await auth.updateProfile(input);
        await settleSession(await sandboxRepository.getSession(), started);
        return profile;
      },
      verifyCode: (email, token) => enter(() => auth.verifyCode(email, token)),
      signOut,
      switchAccount: async (email) => {
        clearSessionData();
        setProfilePending(false);
        setSandboxSession({ status: "signed_out" });
        await auth.switchAccount(email);
      },
    };
  }, [clearSessionData, sandboxRepository, settleSession, userId]);

  const mediaRequest = useCallback<DataState["mediaRequest"]>(
    async (ref) => (sandboxRepository.auth ? sandboxRepository.auth.mediaRequest(ref) : null),
    [sandboxRepository]);

  const [snapshot, setSnapshot] = useState<RepositorySnapshot>(EMPTY);
  const [ready, setReady] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setSnapshot(EMPTY);
      setLoadedUserId(null);
      setReady(true);
      return;
    }
    try {
      setError(null);
      setSnapshot(await mockRepository.load(user.id));
      setLoadedUserId(user.id);
    } catch (cause) {
      console.error("[data] Failed to load local repository", cause);
      setError("Your local BeatHUB data could not be loaded.");
    } finally {
      setReady(true);
    }
  }, [user]);

  useEffect(() => {
    setReady(false);
    void refresh();
  }, [refresh]);

  const isSaved = useCallback((id: string) => snapshot.savedBeatIds.includes(id), [snapshot.savedBeatIds]);

  const toggleSave = useCallback((id: string) => {
    if (!user) return;
    const saved = !snapshot.savedBeatIds.includes(id);
    setSnapshot((current) => ({
      ...current,
      savedBeatIds: saved ? [...current.savedBeatIds, id] : current.savedBeatIds.filter((beatId) => beatId !== id),
    }));
    void mockRepository.setSaved(user.id, id, saved).catch((cause) => {
      console.error("[data] Failed to persist saved beat", cause);
      setError("That saved-beat change could not be stored.");
      void refresh();
    });
  }, [refresh, snapshot.savedBeatIds, user]);

  const saveDemo = useCallback(async (demo: Demo) => {
    if (!user) throw new Error("A session is required to save a demo.");
    const demos = await mockRepository.saveDemo(user.id, demo);
    setSnapshot((current) => ({ ...current, demos }));
  }, [user]);

  const [newPosts, setNewPosts] = useState<Post[]>([]);
  useEffect(() => setNewPosts([]), [userId]);
  const postInSession = useCallback(async (run: () => Promise<Post>) => {
    const started = epoch.current;
    try {
      const post = await run();
      if (started === epoch.current) {
        remember([post]);
        setNewPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
      }
      return post;
    } catch (cause) {
      // `forbidden` can also mean that this one post was refused, so only an ended access signs out.
      if (["not_invited", "revoked"].includes(toRepoError(cause).code)) endIfDenied(cause, started);
      throw cause;
    }
  }, [endIfDenied, remember]);

  const upsertBeat = useCallback(async (input: BeatDraftInput, submitForReview: boolean, existingId?: string) => {
    if (!user) throw new Error("A session is required to save a beat.");
    const existing = existingId ? snapshot.beats.find((beat) => beat.id === existingId) : undefined;
    const beat = await mockRepository.upsertBeat(user, input, submitForReview, existing);
    await refresh();
    return beat;
  }, [refresh, snapshot.beats, user]);

  const reviewSubmission = useCallback(async (id: string, status: Submission["status"]) => {
    await mockRepository.reviewSubmission(id, status);
    await refresh();
  }, [refresh]);

  const submitFeedback = useCallback(async (entry: FeedbackEntry) => {
    if (!user) throw new Error("A session is required to submit feedback.");
    if (sandboxRepository.sendFeedback) {
      await run(() => sandboxRepository.sendFeedback!(entry, { platform: Platform.OS, appVersion: Constants.expoConfig?.version ?? null }));
      return "team" as const;
    }
    await mockRepository.submitFeedback(user.id, entry);
    return "device" as const;
  }, [run, sandboxRepository, user]);

  const track = useCallback((event: AnalyticsEvent, props: Record<string, unknown> = {}) => {
    if (!user) return;
    void mockRepository.track(user.id, event, props).catch((cause) => console.warn("[analytics] Local event failed", cause));
  }, [user]);

  const producerBeats = useMemo(() => snapshot.beats.filter((beat) => beat.producerId === user?.id), [snapshot.beats, user?.id]);
  const producerProfile = useMemo<ProducerProfileView>(() => {
    const first = producerBeats[0];
    return {
      name: first?.producerName ?? user?.name ?? "You",
      handle: first?.producerHandle ?? user?.handle ?? "@you",
      bio: user?.id === "producer_kaiyo" ? "Atlanta-based producer. Dark trap, drill & ambient textures." : "Independent creator building a BeatHUB catalog.",
      genres: Array.from(new Set(producerBeats.map((beat) => beat.genre))).slice(0, 3),
    };
  }, [producerBeats, user]);

  const [storedProfile, setViewerProfile] = useState<ProfileDetails>(EMPTY_PROFILE);
  // On a live session the photo belongs to the account, so it is the same on every device.
  const livePhoto = sandboxSession?.status === "signed_in" && sandboxAuth ? sandboxSession.profile.avatar?.url ?? undefined : null;
  // Everybody has the same kind of profile: one stored profile per user, whatever role a session holds.
  const profileRole = UNIFIED_PROFILE_KEY;
  useEffect(() => {
    if (!user) {
      setViewerProfile(EMPTY_PROFILE);
      return;
    }
    let live = true;
    void mockRepository.loadProfile(user.id, profileRole)
      .then((profile) => { if (live) setViewerProfile(profile); })
      .catch((cause) => console.warn("[data] Profile details could not be loaded", cause));
    return () => { live = false; };
  }, [profileRole, user]);

  const profiles = sandboxRepository.profiles;
  const keepCard = useCallback((card: ProfileCard) => setCards((current) => ({ ...current, [card.id]: card })), []);
  // On a live session the server owns the viewer's header, photo included.
  const ownCard = profileId ? cards[profileId] : undefined;
  const viewerProfile = useMemo<ProfileDetails>(() => {
    const shown = livePhoto === null ? { ...storedProfile, ...(storedProfile.avatarUri ? { avatarUri: currentUri(storedProfile.avatarUri) } : {}) } : { ...storedProfile, avatarUri: livePhoto };
    return ownCard ? {
      ...shown, bio: ownCard.bio, links: ownCard.links,
      followers: ownCard.counts.followers, following: ownCard.counts.following, plays: ownCard.counts.plays,
    } : shown;
  }, [livePhoto, ownCard, storedProfile]);

  const { displayName, handle: storedHandle } = viewerProfile;
  // On a live session the server knows who posts. A post kept on this device needs its author from here.
  const author = useMemo<Post["author"] | undefined>(() => user ? {
    id: user.id, handle: (storedHandle ?? user.handle).replace(/^@/, ""), displayName: displayName ?? user.name, avatar: null,
  } : undefined, [displayName, storedHandle, user]);
  const media = useMediaState({ media: sandboxRepository.media, userId, author, saveDemo, inSession: postInSession });

  const saveProfileLinks = useCallback(async (links: ProfileLinks) => {
    if (!user) throw new Error("A session is required to edit a profile.");
    if (profiles) {
      const clean = Object.fromEntries(Object.entries(links).filter(([, value]) => typeof value === "string" && value.trim())) as ProfileLinks;
      const card = await run(() => profiles.updateDetails({ links: clean }));
      keepCard(card);
      return { ...viewerProfile, links: card.links };
    }
    const next = await mockRepository.setProfileLinks(user.id, profileRole, links);
    setViewerProfile(next);
    return next;
  }, [keepCard, profileRole, profiles, run, user, viewerProfile]);
  const saveProfileDetails = useCallback(async (edit: ProfileEdit) => {
    if (!user) throw new Error("A session is required to edit a profile.");
    const live = sandboxAuth && sandboxSession?.status === "signed_in" ? sandboxSession.profile : null;
    if (live && sandboxAuth) {
      const handle = edit.handle.trim().replace(/^@/, "");
      const displayName = edit.displayName.trim();
      const shownPhoto = live.avatar?.url ?? null;
      let avatar: MediaRef | null = live.avatar && { ...live.avatar, url: null };
      if (edit.avatarUri !== shownPhoto) {
        if (edit.avatarUri && !media) throw new Error("Photo uploads are not configured.");
        avatar = edit.avatarUri && media
          ? (await media.upload("avatar", photoFile(edit.avatarUri), {})).avatar
          : null;
      }
      if (handle !== live.handle || displayName !== live.displayName || edit.avatarUri !== shownPhoto) {
        await sandboxAuth.updateProfile({ handle, displayName, role: live.role, avatar });
      }
    }
    const photo = !live && edit.avatarUri && edit.avatarUri !== viewerProfile.avatarUri ? await keepFile(edit.avatarUri, "jpg") : edit.avatarUri;
    const card = profiles ? await run(() => profiles.updateDetails({ bio: edit.bio.trim() })) : null;
    const next = await mockRepository.setProfileDetails(user.id, profileRole, { ...edit, avatarUri: live ? null : photo }, { localIdentity: !live });
    setViewerProfile(next);
    if (card) keepCard(card);
    return card ? { ...next, links: card.links } : next;
  }, [keepCard, media, profileRole, profiles, run, sandboxAuth, sandboxSession, user, viewerProfile.avatarUri]);
  // Shop (lane D): catalog, cart and purchases from the shop repository.
  const social = sandboxRepository.social;
  const liveSocial = useMemo(() => (social ? { social, profileId, run } : null), [profileId, run, social]);
  const { isFollowing, setFollowing } = useFollowsState(user?.id, liveSocial, keepCard);

  const moderation = sandboxRepository.moderation;
  const onGone = useCallback(({ type, id }: ReportTarget) => { if (type === "post") markPostRemoved(id); }, [markPostRemoved]);
  const safety = useSafetyState(user?.id, useMemo(() => (moderation ? { moderation, profileId, run } : null), [moderation, profileId, run]), onGone);
  const { isBlocked } = safety;
  const removedPostIds = useMemo<ReadonlySet<string>>(
    () => new Set([...gonePostIds, ...Object.values(knownPosts).filter((post) => isBlocked(post.author.id)).map((post) => post.id)]),
    [gonePostIds, isBlocked, knownPosts]);

  const listFeed = useCallback<DataState["listFeed"]>(
    (feed, options) => (social
      ? guarded(() => social.listFeed(feed, options), (page) => remember(page.items))
      : listPosts("for_you", options)),
    [guarded, listPosts, remember, social]);

  // Listening signals go out in batches, under the account that made them.
  const events = useMemo(() => (social && profileId ? createEventQueue((batch) => run(() => social.recordEvents(batch))) : null), [profileId, run, social]);
  useEffect(() => {
    if (!events) return;
    const sub = AppState.addEventListener("change", (state) => { if (state !== "active") events.flush(); });
    return () => { sub.remove(); events.clear(); };
  }, [events]);
  const recordSignal = useCallback((signal: FeedSignal) => events?.push({ ...signal, id: uuid() }), [events]);
  const recordShare = useCallback((postId: string, channel: ShareChannel) => {
    // A lost share only costs a signal, so nothing is shown.
    if (social && profileId) run(() => social.recordShare(postId, channel)).catch(() => undefined);
  }, [profileId, run, social]);

  const search = useMemo<SearchSource>(() => {
    if (!social) return createFixtureSearch(listPosts);
    return {
      searchPosts: (query, options) => guarded(() => social.searchPosts(query, options), (page) => remember(page.items)),
      searchPeople: (query, limit) => run(() => social.searchPeople(query, limit)),
      discover: () => guarded(() => social.discover(), ({ trending }) => remember(trending)),
    };
  }, [guarded, listPosts, remember, run, social]);

  const liveShop = sandboxRepository.shop;
  const liveCommerce = sandboxRepository.commerce;
  const shop = useShopState(user, useMemo(
    () => (liveShop ? { shop: liveShop, profileId, run, commerce: liveCommerce ? { commerce: liveCommerce, profileId, run } : null } : null),
    [liveCommerce, liveShop, profileId, run],
  ));
  const { loadListing, loadSellerListings } = shop;

  // A listing's preview link lasts a minute, so the preview is fetched to this device and played there.
  useEffect(() => {
    if (!liveShop) return;
    setPreviewResolver(async (listingId) => {
      const preview = (await loadListing(listingId))?.preview;
      if (!preview) return null;
      const request = await mediaRequest(preview);
      return request && { uri: await loadMedia(preview.path, request) };
    });
    return () => setPreviewResolver(null);
  }, [liveShop, loadListing, mediaRequest]);

  // Products on loaded posts that the catalog pages did not include.
  const wantedProducts = useRef(new Set<string>());
  useEffect(() => { wantedProducts.current = new Set(); }, [profileId]);
  useEffect(() => {
    if (!liveShop || !profileId || !shop.shopReady) return;
    for (const { productId } of Object.values(knownPosts)) {
      if (!productId || wantedProducts.current.has(productId) || shop.getListing(productId)) continue;
      wantedProducts.current.add(productId);
      void loadListing(productId).catch(() => undefined);
    }
  }, [knownPosts, liveShop, loadListing, profileId, shop]);

  const loadProfile = useCallback(async (id: string) => {
    if (!profiles || !profileId) return;
    const started = epoch.current;
    // A profile that is already on screen stays there while it is read again.
    setCardStatus((current) => (current[id] === "ready" ? current : { ...current, [id]: "loading" }));
    try {
      const [card, posts] = await Promise.all([
        run(() => (social ? social.getPerson(id) : profiles.getProfile(id))),
        run(() => profiles.listProfilePosts(id, { limit: 50 })),
        loadSellerListings(id),
      ]);
      remember(posts.items);
      keepCard(card);
      setCardStatus((current) => ({ ...current, [id]: "ready" }));
    } catch (cause) {
      if (started !== epoch.current) return;
      const missing = toRepoError(cause).code === "not_found";
      setCardStatus((current) => (current[id] === "ready" && !missing ? current : { ...current, [id]: missing ? "missing" : "error" }));
    }
  }, [keepCard, loadSellerListings, profileId, profiles, remember, run, social]);
  const profileStatus = useCallback((id: string): ProfileStatus => (profiles ? cardStatus[id] ?? "loading" : "ready"), [cardStatus, profiles]);

  // The viewer's own header comes from the server too. `loadedUserId` waits for the device's copy.
  useEffect(() => {
    if (profileId && user?.id === profileId) void loadProfile(profileId);
  }, [loadProfile, profileId, user?.id]);
  // Comments (lane E): seeded per post, additions and likes stored by the mock repository.
  const localComments = useCommentsState(user);
  const serverCommentCount = useCallback((id: string) => knownRef.current[id]?.counts.comments ?? 0, []);
  const liveComments = useLiveComments(liveSocial, user, serverCommentCount);
  const comments = social ? liveComments : localComments;
  // Messages and notifications (lane M). Real conversations on a live session; the fixture demo has
  // seeded threads with simulated replies, and those never run next to the live ones.
  const messaging = sandboxRepository.messaging;
  const liveInbox = useLiveInbox(useMemo(() => (messaging ? { messaging, profileId, run } : null), [messaging, profileId, run]));
  const localMessages = useMessagesState(messaging ? null : user);
  const localNotifications = useNotificationsState(messaging ? null : user);
  const inbox = liveInbox?.messages ?? localMessages;
  // Blocking hides the chat at once. The server hides it from both people when the inbox is next read.
  const messages = useMemo<typeof inbox>(() => ({
    ...inbox,
    listThreads: (query) => inbox.listThreads(query).filter(({ peer }) => !isBlocked(peer.id)),
    getThread: (threadId) => {
      const summary = inbox.getThread(threadId);
      return summary && isBlocked(summary.peer.id) ? undefined : summary;
    },
  }), [inbox, isBlocked]);
  const notifications = liveInbox?.notifications ?? localNotifications;

  const getProfile = useCallback((id: string): PublicProfile | null => {
    if (user && id === user.id) {
      return {
        id,
        displayName: viewerProfile.displayName ?? user.name,
        handle: (viewerProfile.handle ?? user.handle).replace(/^@/, ""),
        bio: viewerProfile.bio,
        followers: viewerProfile.followers,
        following: viewerProfile.following,
        plays: viewerProfile.plays,
        links: { ...(viewerProfile.links ?? {}) },
        avatarUri: viewerProfile.avatarUri,
      };
    }
    if (profiles) {
      const card = cardStatus[id] === "missing" ? undefined : cards[id];
      return card ? {
        id, displayName: card.displayName, handle: card.handle, bio: card.bio, links: card.links,
        // Screens add the viewer's own follow on top, so it shows the moment they tap.
        followers: card.counts.followers - Number(card.viewer?.following ?? false),
        following: card.counts.following, plays: card.counts.plays,
        avatarUri: card.avatar?.url ?? undefined,
      } : null;
    }
    return findProfile(id, snapshot.beats);
  }, [cards, cardStatus, profiles, snapshot.beats, user, viewerProfile]);
  // On a live session a storefront shows the server's profile, once it is loaded.
  const { getShopProducer: shopProducer } = shop;
  const getShopProducer = useCallback((id: string) => {
    const known = shopProducer(id);
    const card = cards[id];
    if (!card) return known;
    return { ...shopIdentity({ id, name: card.displayName, handle: `@${card.handle}` }), bio: card.bio, location: card.location, followers: card.counts.followers };
  }, [cards, shopProducer]);
  const profilePosts = useCallback(
    (id: string) => postsBy(id, snapshot.beats, Object.values(knownPosts), sandboxAuth === null),
    [knownPosts, sandboxAuth, snapshot.beats],
  );
  const { getListing } = shop;
  const getPostProduct = useCallback((productId: string | null | undefined) => {
    if (!productId) return undefined;
    return getListing(productId) ?? OWNER_LISTINGS.find((listing) => listing.id === productId);
  }, [getListing]);

  const value = useMemo<DataState>(() => ({
    ...snapshot,
    ...shop,
    ...comments,
    ...search,
    listFeed,
    followingOnServer: !!social,
    recordSignal,
    recordShare,
    ...messages,
    notifications,
    ready,
    loadedUserId,
    error,
    producerProfile,
    adminStats: BETA_STATS,
    publishedBeats: snapshot.beats.filter((beat) => beat.status === "published"),
    getBeat: (id) => snapshot.beats.find((beat) => beat.id === id),
    getFeed: (lane) => composeFeed(snapshot.beats, snapshot.responses, lane),
    isSaved,
    toggleSave,
    saveDemo,
    upsertBeat,
    reviewSubmission,
    submitFeedback,
    track,
    refresh,
    sandboxSession,
    sandboxAuth,
    mediaRequest,
    media,
    listPosts,
    getPost,
    newPosts,
    listDemosForBeat,
    withViewerState,
    setPostLiked,
    savePost,
    unsavePost,
    savedPosts,
    saveFromPost,
    ...safety,
    removedPostIds,
    markPostRemoved,
    profilePending,
    restoreSession,
    retirement,
    viewerProfile,
    saveProfileLinks,
    saveProfileDetails,
    getShopProducer,
    getProfile,
    loadProfile,
    profileStatus,
    profilePosts,
    isFollowing,
    setFollowing,
    getPostProduct,
  }), [search, listFeed, social, recordSignal, recordShare, getPostProduct, getShopProducer, getProfile, loadProfile, profileStatus, profilePosts, isFollowing, setFollowing, shop, comments, messages, notifications, viewerProfile, saveProfileLinks, saveProfileDetails, retirement, markPostRemoved, profilePending, removedPostIds, restoreSession, safety, saveFromPost, error, getPost, newPosts, loadedUserId, isSaved, listDemosForBeat, listPosts, producerProfile, ready, refresh, reviewSubmission, sandboxAuth, media, mediaRequest, sandboxSession, saveDemo, savePost, savedPosts, setPostLiked, snapshot, submitFeedback, toggleSave, track, unsavePost, upsertBeat, withViewerState]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

/** For leaf screens that may render outside a provider (fixture-only tests, route recovery). */
export function useOptionalData(): DataState | undefined {
  return useContext(DataContext);
}

export function useData(): DataState {
  const context = useContext(DataContext);
  if (!context) throw new Error("useData must be used within DataProvider");
  return context;
}
