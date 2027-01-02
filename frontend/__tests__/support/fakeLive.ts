// A scripted stand-in for the live adapter (issue 42): real sign-in, reaction and moderation
// methods over the deterministic fixture posts, with per-account state and injectable failures.
// Tests drive the screens and DataContext through it without a network or a Supabase client.
import type { Beat, ErrorCode, Page, Post, Profile, Session } from "@/src/contracts/m1";
import type { BlockedPerson, MyDecisions } from "@/src/contracts/safety";
import { FIXTURE_PROFILES, FIXTURE_VIEWER_STATE } from "@/src/data/sandboxFixtures";
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import {
  AppleCredential,
  DeletionProof,
  ProfileInput,
  ProfileInputError,
  SandboxAuth,
  SandboxModeration,
  SandboxReactions,
  SandboxRepository,
  SandboxRepositoryError,
} from "@/src/repositories/sandboxRepository";

export const GOOD_CODE = "123456";

export interface FakeAccount {
  /** Fixture profile id once the account has a profile; null for an admitted account without one. */
  profileId: string | null;
  /** The access verdict `sandbox_access_v1` returns for this account. */
  verdict?: "not_invited" | "revoked" | "forbidden";
  /** Apple user id, for an account that signs in with Apple. */
  apple?: string;
}

export interface FakeLive {
  repository: SandboxRepository;
  calls: {
    requestCode: string[];
    verifyCode: string[];
    signOut: number;
    signOutEverywhere: number;
    acceptTerms: string[];
    requestDeletionCode: number;
    deleted: string[];
    like: string[];
    unlike: string[];
    save: string[];
    unsave: string[];
    report: [string, string, string][];
    block: [string, boolean][];
    appeal: [string, string][];
    declaredListings: string[];
    listSaved: number;
  };
  /** Fails the next call of a method (`like`, `save`, `listPosts`, `requestCode`, ...) with this code. */
  failNext(method: string, code: ErrorCode, times?: number): void;
  /** Makes a post disappear for everyone, like a takedown. */
  remove(postId: string): void;
  /** Makes sign-out wait until the returned function runs, so a test can observe the pending state. */
  holdSignOut(): () => void;
  /** Replaces the stored session (cold start with or without a session). */
  setSession(email: string | null): void;
  profiles: Profile[];
}

export function createFakeLive(accounts: Record<string, FakeAccount>, options: { startSignedInAs?: string; profiles?: Profile[]; decisions?: MyDecisions } = {}): FakeLive {
  const profiles = options.profiles ?? [...FIXTURE_PROFILES];
  const removed = new Set<string>();
  const failures = new Map<string, { code: ErrorCode; times: number }>();
  let email: string | null = options.startSignedInAs ?? null;
  const created = new Map<string, Profile>();
  const liked = new Map<string, Set<string>>();
  const saved = new Map<string, Set<string>>();
  const calls: FakeLive["calls"] = { requestCode: [], verifyCode: [], signOut: 0, signOutEverywhere: 0, acceptTerms: [], requestDeletionCode: 0, deleted: [], like: [], unlike: [], save: [], unsave: [], report: [], block: [], appeal: [], declaredListings: [], listSaved: 0 };
  let blocked: BlockedPerson[] = [];
  let decisions: MyDecisions = options.decisions ?? { strikes: 0, items: [] };

  let signOutGate: Promise<void> | null = null;
  const fail = (method: string) => {
    const entry = failures.get(method);
    if (entry && entry.times > 0) {
      entry.times -= 1;
      throw new SandboxRepositoryError(entry.code);
    }
  };

  const profileOf = (address: string | null): Profile | null => {
    if (!address) return null;
    const created_ = created.get(address);
    if (created_) return created_;
    const id = accounts[address]?.profileId;
    return id ? profiles.find((profile) => profile.id === id) ?? null : null;
  };

  const requireProfile = (): Profile => {
    const verdict = email ? accounts[email]?.verdict : undefined;
    if (!email) throw new SandboxRepositoryError("forbidden");
    if (verdict) throw new SandboxRepositoryError(verdict);
    const profile = profileOf(email);
    if (!profile) throw new SandboxRepositoryError("forbidden");
    return profile;
  };

  const setOf = (store: Map<string, Set<string>>, kind: "liked" | "saved", profileId: string) => {
    let set = store.get(profileId);
    if (!set) {
      set = new Set(Object.entries(FIXTURE_VIEWER_STATE[profileId] ?? {}).filter(([, flags]) => flags[kind]).map(([id]) => id));
      store.set(profileId, set);
    }
    return set;
  };

  const baseFor = (profileId: string) => createFixtureSandboxRepository({ scenario: { kind: "tester", profileId } });

  /** Re-derives viewer flags and counts from this fake's own reaction state. */
  const present = (post: Post, profileId: string): Post => {
    const fixtureViewer = FIXTURE_VIEWER_STATE[profileId]?.[post.id] ?? { liked: false, saved: false };
    const beatId = (post.kind === "demo" ? post.beatId : post.id) ?? "";
    const likedNow = setOf(liked, "liked", profileId).has(post.id);
    const savedNow = setOf(saved, "saved", profileId).has(beatId);
    return {
      ...post,
      counts: {
        ...post.counts,
        likes: post.counts.likes + Number(likedNow) - Number(fixtureViewer.liked),
        saves: post.kind === "beat" ? post.counts.saves + Number(savedNow) - Number(fixtureViewer.saved) : post.counts.saves,
      },
      viewer: { liked: likedNow, saved: savedNow },
    };
  };

  const visible = (page: Page<Post>, profileId: string): Page<Post> => ({
    items: page.items.filter((post) => !removed.has(post.id)).map((post) => present(post, profileId)),
    nextCursor: page.nextCursor,
  });

  const session = async (): Promise<Session> => {
    if (!email) return { status: "signed_out" };
    const verdict = accounts[email]?.verdict;
    if (verdict) return { status: "denied", error: { code: verdict, retryable: false } };
    const profile = profileOf(email);
    return profile ? { status: "signed_in", profile } : { status: "signed_out" };
  };

  const auth: SandboxAuth = {
    async requestCode(address) {
      fail("requestCode");
      const key = address.trim().toLowerCase();
      calls.requestCode.push(key);
      const account = accounts[key];
      if (!account) throw new SandboxRepositoryError("not_invited");
      if (account.verdict === "revoked" || account.verdict === "not_invited") throw new SandboxRepositoryError(account.verdict);
    },
    async verifyCode(address, token) {
      fail("verifyCode");
      calls.verifyCode.push(address);
      if (token !== GOOD_CODE) throw new SandboxRepositoryError("code_expired");
      email = address;
      return session();
    },
    async signInWithApple(credential: AppleCredential) {
      fail("signInWithApple");
      const found = Object.entries(accounts).find(([, account]) => account.apple === credential.appleUserId);
      if (!found) throw new SandboxRepositoryError("not_invited");
      email = found[0];
      return session();
    },
    async handleAvailable(handle) {
      fail("handleAvailable");
      return !profiles.some((profile) => profile.handle === handle);
    },
    async acceptTerms(version) { fail("acceptTerms"); calls.acceptTerms.push(version); },
    async account() { return email ? { email, apple: Boolean(accounts[email]?.apple) } : null; },
    async requestDeletionCode() { fail("requestDeletionCode"); calls.requestDeletionCode += 1; },
    async deleteAccount(proof: DeletionProof) {
      fail("deleteAccount");
      if (!email) throw new SandboxRepositoryError("forbidden");
      if (proof.kind === "code" && proof.code !== GOOD_CODE) throw new SandboxRepositoryError("code_expired");
      if (proof.kind === "apple" && proof.credential.appleUserId !== accounts[email]?.apple) throw new SandboxRepositoryError("wrong_account");
      calls.deleted.push(email);
      return { appleDisconnected: proof.kind === "apple" ? proof.credential.authorizationCode !== null : null };
    },
    async signOutEverywhere() { fail("signOutEverywhere"); calls.signOutEverywhere += 1; },
    async needsProfile() {
      return email !== null && !accounts[email]?.verdict && profileOf(email) === null;
    },
    async createProfile(input: ProfileInput) {
      if (!email) throw new SandboxRepositoryError("forbidden");
      if (profiles.some((profile) => profile.handle === input.handle)) throw new ProfileInputError("handle_taken");
      const profile: Profile = { id: `profile_new_${created.size + 1}`, handle: input.handle, displayName: input.displayName, avatar: null, role: input.role };
      created.set(email, profile);
      return profile;
    },
    async updateProfile() { throw new SandboxRepositoryError("forbidden"); },
    async signOut() {
      calls.signOut += 1;
      await signOutGate;
      fail("signOut");
      email = null;
    },
    async switchAccount(address) { email = null; await auth.requestCode(address); },
    async mediaRequest(ref) {
      return ref.url && email ? { uri: `https://sandbox.example.test${ref.url}`, headers: { Authorization: "Bearer test-token" } } : null;
    },
  };

  const reactions: SandboxReactions = {
    async likePost(id) {
      fail("like");
      const profile = requireProfile();
      calls.like.push(id);
      if (removed.has(id)) throw new SandboxRepositoryError("not_found");
      setOf(liked, "liked", profile.id).add(id);
      return present(await baseFor(profile.id).getPost(id), profile.id);
    },
    async unlikePost(id) {
      fail("like");
      const profile = requireProfile();
      calls.unlike.push(id);
      if (removed.has(id)) throw new SandboxRepositoryError("not_found");
      setOf(liked, "liked", profile.id).delete(id);
      return present(await baseFor(profile.id).getPost(id), profile.id);
    },
    async saveBeat(id) {
      fail("save");
      const profile = requireProfile();
      calls.save.push(id);
      const post = await baseFor(profile.id).getPost(id);
      const beatId = (post.kind === "demo" ? post.beatId : post.id) ?? "";
      if (removed.has(beatId)) throw new SandboxRepositoryError("not_found");
      setOf(saved, "saved", profile.id).add(beatId);
      return present(await baseFor(profile.id).getPost(beatId), profile.id) as Beat;
    },
    async unsaveBeat(id) {
      fail("save");
      const profile = requireProfile();
      calls.unsave.push(id);
      const post = await baseFor(profile.id).getPost(id);
      const beatId = (post.kind === "demo" ? post.beatId : post.id) ?? "";
      setOf(saved, "saved", profile.id).delete(beatId);
      return present(await baseFor(profile.id).getPost(beatId), profile.id) as Beat;
    },
    async listSavedBeats() {
      fail("listSaved");
      const profile = requireProfile();
      calls.listSaved += 1;
      const base = baseFor(profile.id);
      const items: Beat[] = [];
      for (const id of setOf(saved, "saved", profile.id)) {
        if (removed.has(id)) continue;
        items.push(present(await base.getPost(id), profile.id) as Beat);
      }
      return { items, nextCursor: null };
    },
  };

  const moderation: SandboxModeration = {
    async report(target, reason) {
      fail("report");
      requireProfile();
      calls.report.push([target.type, target.id, reason]);
    },
    async listBlocked() { fail("listBlocked"); return [...blocked]; },
    async listDecisions() { fail("listDecisions"); return decisions; },
    async appeal(id, message) {
      fail("appeal");
      calls.appeal.push([id, message]);
      decisions = { ...decisions, items: decisions.items.map((item) => (item.id === id ? { ...item, appeal: message, appealedAt: "2026-12-24T12:00:00Z", appealUntil: null } : item)) };
    },
    async exportData() { fail("exportData"); return "{}"; },
    async declareListingRights(id) { fail("declareListingRights"); calls.declaredListings.push(id); },
    async setBlock(id, enabled) {
      fail("block");
      calls.block.push([id, enabled]);
      const person = profiles.find((profile) => profile.id === id);
      blocked = blocked.filter((entry) => entry.id !== id);
      if (enabled && person) blocked.push({ id, handle: person.handle, displayName: person.displayName });
    },
    async setMute() { fail("mute"); },
  };

  const guarded = async <Value,>(method: string, run: (profile: Profile) => Promise<Value>): Promise<Value> => {
    fail(method);
    return run(requireProfile());
  };

  const repository: SandboxRepository = {
    auth,
    reactions,
    moderation,
    getSession: async () => { fail("getSession"); return session(); },
    listPosts: (lane, opts) => guarded("listPosts", async (profile) => visible(await baseFor(profile.id).listPosts(lane, opts), profile.id)),
    getPost: (id) => guarded("getPost", async (profile) => {
      if (removed.has(id)) throw new SandboxRepositoryError("not_found");
      return present(await baseFor(profile.id).getPost(id), profile.id);
    }),
    listDemosForBeat: (beatId, opts) => guarded("listDemos", async (profile) => visible(await baseFor(profile.id).listDemosForBeat(beatId, opts), profile.id)),
  };

  return {
    repository,
    calls,
    failNext: (method, code, times = 1) => { failures.set(method, { code, times }); },
    remove: (postId) => { removed.add(postId); },
    setSession: (address) => { email = address; },
    holdSignOut: () => {
      let open!: () => void;
      signOutGate = new Promise<void>((resolve) => { open = resolve; });
      return () => { signOutGate = null; open(); };
    },
    profiles,
  };
}
