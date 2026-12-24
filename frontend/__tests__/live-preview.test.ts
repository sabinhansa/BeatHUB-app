import type { Post } from "@/src/contracts/m1";
import { createLivePreview, PreviewEngine, PreviewState } from "@/src/feed/livePreview";
import { registerPlaybackStopper, stopAllPlayback } from "@/src/feed/playback";
import { linkExpired, loadPostFile, streamPostFile } from "@/src/feed/postFiles";
import { FIXTURE_BEATS } from "@/src/data/sandboxFixtures";
import { clearMediaCache, loadMedia, MediaFetchError } from "@/src/media/mediaCache";
import { MediaRequest, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

const { __present: present, downloadAsync } = jest.requireMock("expo-file-system/legacy");
const beat = FIXTURE_BEATS[0];
const withTicket = (post: Post, ticket: string): Post => ({ ...post, audio: { ...post.audio, path: `media/${ticket}.m4a`, url: `/media/${ticket}` } });

/** What the server answers to each download in turn. Anything after the list succeeds. */
type Answer = "ok" | "refused" | "unreachable";
const STATUS = { ok: 200, refused: 403 };

function setup(options: { probes: Answer[]; getPost?: (id: string) => Promise<Post> }) {
  const started: string[] = [];
  const sources = new Map<string, string>();
  const answers = [...options.probes];
  downloadAsync.mockImplementation(async (url: string, uri: string) => {
    const answer = answers.shift() ?? "ok";
    if (answer === "unreachable") throw new TypeError("no network");
    sources.set(uri, url);
    return { uri, status: STATUS[answer] };
  });
  let stops = 0;
  const engine: PreviewEngine = { start: async (uri) => { started.push(sources.get(uri) ?? uri); }, stop: () => { stops += 1; } };
  const states: PreviewState[] = [];
  const removed: string[] = [];
  const getPost = jest.fn(options.getPost ?? (async (id: string) => withTicket({ ...beat, id }, "fresh")));
  const mediaRequest = async (ref: { url: string | null }) => (ref.url ? { uri: ref.url, headers: { Authorization: "Bearer t" } } : null);
  const preview = createLivePreview({
    engine,
    load: (post) => loadPostFile(post, "audio", { getPost, mediaRequest }),
    onState: (state) => states.push(state),
    onRemoved: (id) => removed.push(id),
  });
  return { preview, started, states, removed, getPost, mediaRequest, stops: () => stops };
}

afterEach(() => clearMediaCache());

describe("live preview with signed media tickets", () => {
  test("a valid ticket plays without refetching the post", async () => {
    const { preview, started, getPost } = setup({ probes: ["ok"] });
    await preview.play(withTicket(beat, "one"));
    expect(started).toEqual(["/media/one"]);
    expect(getPost).not.toHaveBeenCalled();
    expect(preview.state()).toEqual({ status: "playing", postId: beat.id });
  });

  test("an expired ticket (refused) fetches the post again and resumes once", async () => {
    const { preview, started, getPost } = setup({ probes: ["refused", "ok"] });
    await preview.play(withTicket(beat, "stale"));
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(started).toEqual(["/media/fresh"]);
    expect(preview.state().status).toBe("playing");
  });

  test("a second refusal after the new ticket is a failure, not a loop", async () => {
    const { preview, started, getPost } = setup({ probes: ["refused", "refused", "ok"] });
    await preview.play(withTicket(beat, "stale"));
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(started).toEqual([]);
    expect(preview.state()).toEqual({ status: "failed", postId: beat.id, reason: "unavailable" });
  });

  test("a post with no ticket at all asks for one", async () => {
    const { preview, started, getPost } = setup({ probes: ["ok"] });
    await preview.play({ ...beat, audio: { ...beat.audio, url: null } });
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(started).toEqual(["/media/fresh"]);
  });

  test("a removed post disappears: not_found while renewing marks it removed and plays nothing", async () => {
    const { preview, started, removed } = setup({
      probes: ["refused"],
      getPost: async () => { throw new SandboxRepositoryError("not_found"); },
    });
    await preview.play(withTicket(beat, "stale"));
    expect(removed).toEqual([beat.id]);
    expect(started).toEqual([]);
    expect(preview.state()).toEqual({ status: "failed", postId: beat.id, reason: "removed" });
  });

  test("offline is distinct from a refused ticket, and Retry plays once the network is back", async () => {
    const { preview, started, getPost } = setup({ probes: ["unreachable", "ok"] });
    await preview.play(withTicket(beat, "one"));
    expect(preview.state()).toEqual({ status: "failed", postId: beat.id, reason: "offline" });
    expect(getPost).not.toHaveBeenCalled();
    await preview.retry();
    expect(started).toEqual(["/media/one"]);
    expect(preview.state().status).toBe("playing");
  });

  test("a network failure while renewing is reported as offline", async () => {
    const { preview } = setup({ probes: ["refused"], getPost: async () => { throw new SandboxRepositoryError("network"); } });
    await preview.play(withTicket(beat, "stale"));
    expect(preview.state()).toEqual({ status: "failed", postId: beat.id, reason: "offline" });
  });

  test("a newer post wins: a slow earlier start never plays", async () => {
    const { preview, started } = setup({ probes: ["ok", "ok"] });
    const first = preview.play(withTicket(beat, "first"));
    const second = preview.play(withTicket({ ...beat, id: "other" }, "second"));
    await Promise.all([first, second]);
    expect(started).toEqual(["/media/second"]);
  });

  test("stop silences the engine and clears the state", async () => {
    const { preview, stops } = setup({ probes: ["ok"] });
    await preview.play(withTicket(beat, "one"));
    const before = stops();
    preview.stop();
    expect(stops()).toBeGreaterThan(before);
    expect(preview.state()).toEqual({ status: "idle" });
  });

  test("stopAllPlayback reaches every registered engine (sign-out)", () => {
    const stop = jest.fn();
    const unregister = registerPlaybackStopper(stop);
    stopAllPlayback();
    expect(stop).toHaveBeenCalledTimes(1);
    unregister();
    stopAllPlayback();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe("private media on the device", () => {
  const request: MediaRequest = { uri: "https://sandbox.example.test/m?bh_sig=x", headers: { Authorization: "Bearer t" } };

  test.each([[400, "refused"], [401, "refused"], [403, "refused"], [404, "refused"], [408, "unreachable"], [429, "unreachable"], [500, "unreachable"], [503, "unreachable"]])(
    "status %i is %s and leaves no file",
    async (status, reason) => {
      downloadAsync.mockImplementation(async (_url: string, uri: string) => { present.add(uri); return { uri, status }; });
      await expect(loadMedia("a/1.m4a", request)).rejects.toMatchObject({ reason });
      expect([...present]).toEqual([]);
    },
  );

  test("is fetched once with the session header, shared, and dropped on sign-out", async () => {
    downloadAsync.mockClear();
    downloadAsync.mockImplementation(async (_url: string, uri: string) => ({ uri, status: 200 }));
    const [one, two] = await Promise.all([loadMedia("a/2.m4a", request), loadMedia("a/2.m4a", request)]);
    expect(one).toBe(two);
    expect(one).toMatch(/\.m4a$/);
    expect(downloadAsync).toHaveBeenCalledTimes(1);
    expect(downloadAsync).toHaveBeenCalledWith(request.uri, one, { headers: request.headers });
    clearMediaCache();
    await loadMedia("a/2.m4a", request);
    expect(downloadAsync).toHaveBeenCalledTimes(2);
  });

  test("a video link close to its expiry is renewed before the player gets it", async () => {
    const now = Date.now();
    const link = (seconds: number) => `/video?bh_exp=${Math.floor(now / 1000) + seconds}`;
    expect(linkExpired(link(-1))).toBe(true);
    expect(linkExpired(link(300))).toBe(false);
    const video = (url: string): Post => ({ ...beat, video: { path: "v/1.mp4", url, contentType: "video/mp4", bytes: 1, durationSec: 5, width: 720, height: 1280 } });
    const { mediaRequest } = setup({ probes: [] });
    const getPost = jest.fn(async () => video(link(600)));
    expect((await streamPostFile(video(link(300)), "video", { getPost, mediaRequest })).uri).toBe(link(300));
    expect((await streamPostFile(video(link(5)), "video", { getPost, mediaRequest })).uri).toBe(link(600));
    expect(getPost).toHaveBeenCalledTimes(1);
    getPost.mockResolvedValue(video(link(5)));
    await expect(streamPostFile(video(link(5)), "video", { getPost, mediaRequest })).rejects.toBeInstanceOf(MediaFetchError);
  });
});
