import type { ErrorCode, Lane, Page, PageOptions, Post, Session } from "@/src/contracts/m1";
import { FIXTURE_BEATS, FIXTURE_DEMOS, FIXTURE_KAIYO_POSTS, FIXTURE_PROFILES, FIXTURE_VIEWER_STATE } from "@/src/data/sandboxFixtures";
import type { DeviceMedia } from "@/src/repositories/deviceMedia";
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, SandboxRepository, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

export type FixtureScenario =
  | { kind: "signed_out" }
  | { kind: "denied"; code: Extract<ErrorCode, "not_invited" | "revoked" | "code_expired"> }
  | { kind: "tester"; profileId: string };

export interface FixtureOptions {
  scenario: FixtureScenario;
  /** Override the seeded posts, for example `[]` for the empty state. */
  posts?: Post[];
  /** Number of upcoming reads that fail with a retryable network error. */
  failNext?: number;
  /** Keeps what the person posts on this device, on top of the seeded posts. */
  device?: DeviceMedia;
}

export interface FixtureSandboxRepository extends SandboxRepository {
  failNext(count: number): void;
}

const encodeCursor = (post: Post) => `c1|${post.createdAt}|${post.id}`;

function decodeCursor(cursor: string): { createdAt: string; id: string } {
  const [tag, createdAt, id] = cursor.split("|");
  if (tag !== "c1" || !createdAt || !id) throw new SandboxRepositoryError("not_found");
  return { createdAt, id };
}

const newestFirst = (a: Post, b: Post) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1);

export function createFixtureSandboxRepository(options: FixtureOptions): FixtureSandboxRepository {
  const { scenario, device } = options;
  const seeded = (options.posts ?? [...FIXTURE_BEATS, ...FIXTURE_DEMOS, ...FIXTURE_KAIYO_POSTS]).slice().sort(newestFirst);
  const everything = async () => (device ? [...await device.posts(), ...seeded].sort(newestFirst) : seeded);
  let pendingFailures = options.failNext ?? 0;

  const profile = scenario.kind === "tester" ? FIXTURE_PROFILES.find((item) => item.id === scenario.profileId) : undefined;
  const session: Session =
    scenario.kind === "signed_out" ? { status: "signed_out" }
    : scenario.kind === "denied" ? { status: "denied", error: { code: scenario.code, retryable: false } }
    : profile ? { status: "signed_in", profile }
    : { status: "denied", error: { code: "not_invited", retryable: false } };

  // Every read requires an invited, non-revoked tester, enforced here at the data boundary.
  const authorize = (): string => {
    if (pendingFailures > 0) {
      pendingFailures -= 1;
      throw new SandboxRepositoryError("network");
    }
    if (session.status === "signed_in") return session.profile.id;
    throw new SandboxRepositoryError(session.status === "denied" ? session.error.code : "forbidden");
  };

  // Only the caller's own viewer flags are visible; counts stay server-derived.
  const present = (post: Post, viewerId: string, source: Post[]): Post => {
    const demos = post.kind === "beat" ? source.filter((item) => item.kind === "demo" && item.beatId === post.id).length : post.counts.demos;
    return {
      ...post,
      author: { ...post.author },
      counts: { ...post.counts, demos },
      viewer: { ...(FIXTURE_VIEWER_STATE[viewerId]?.[post.id] ?? { liked: false, saved: false }) },
    };
  };

  const paged = (viewerId: string, source: Post[], posts: Post[], { cursor, limit = DEFAULT_PAGE_LIMIT }: PageOptions = {}): Page<Post> => {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) throw new SandboxRepositoryError("not_found");
    let rest = posts;
    if (cursor) {
      const at = decodeCursor(cursor);
      rest = posts.filter((post) => post.createdAt < at.createdAt || (post.createdAt === at.createdAt && post.id < at.id));
    }
    const items = rest.slice(0, limit);
    const nextCursor = rest.length > limit ? encodeCursor(items[items.length - 1]) : null;
    return { items: items.map((post) => present(post, viewerId, source)), nextCursor };
  };

  return {
    media: device,
    failNext: (count) => { pendingFailures = count; },
    async getSession() { return session; },
    async listPosts(lane: Lane, opts) {
      const viewerId = authorize();
      const kind = lane === "beats" ? "beat" : lane === "demos" ? "demo" : null;
      const source = await everything();
      return paged(viewerId, source, kind ? source.filter((post) => post.kind === kind) : source, opts);
    },
    async getPost(id) {
      const viewerId = authorize();
      const source = await everything();
      const post = source.find((item) => item.id === id);
      if (!post) throw new SandboxRepositoryError("not_found");
      return present(post, viewerId, source);
    },
    async listDemosForBeat(beatId, opts) {
      const viewerId = authorize();
      const source = await everything();
      if (!source.some((item) => item.id === beatId && item.kind === "beat")) throw new SandboxRepositoryError("not_found");
      return paged(viewerId, source, source.filter((post) => post.kind === "demo" && post.beatId === beatId), opts);
    },
  };
}
