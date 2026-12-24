import type { Post } from "@/src/contracts/m1";
import { createLivePreview, PreviewEngine, PreviewState, probeTicket, TicketProbe } from "@/src/feed/livePreview";
import { registerPlaybackStopper, stopAllPlayback } from "@/src/feed/playback";
import { FIXTURE_BEATS } from "@/src/data/sandboxFixtures";
import { MediaRequest, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

const beat = FIXTURE_BEATS[0];
const withTicket = (post: Post, ticket: string): Post => ({ ...post, audio: { ...post.audio, url: `/media/${ticket}` } });

function setup(options: { probes: TicketProbe[]; getPost?: (id: string) => Promise<Post> }) {
  const started: string[] = [];
  let stops = 0;
  const engine: PreviewEngine = { start: async (request: MediaRequest) => { started.push(request.uri); }, stop: () => { stops += 1; } };
  const states: PreviewState[] = [];
  const removed: string[] = [];
  const probes = [...options.probes];
  const getPost = jest.fn(options.getPost ?? (async (id: string) => withTicket({ ...beat, id }, "fresh")));
  const preview = createLivePreview({
    engine,
    getPost,
    mediaRequest: async (ref) => (ref.url ? { uri: ref.url, headers: { Authorization: "Bearer t" } } : null),
    probe: async () => probes.shift() ?? "ok",
    onState: (state) => states.push(state),
    onRemoved: (id) => removed.push(id),
  });
  return { preview, started, states, removed, getPost, stops: () => stops };
}

describe("live preview with signed media tickets", () => {
  test("a valid ticket plays without refetching the post", async () => {
    const { preview, started, getPost } = setup({ probes: ["ok"] });
    await preview.play(withTicket(beat, "one"));
    expect(started).toEqual(["/media/one"]);
    expect(getPost).not.toHaveBeenCalled();
    expect(preview.state()).toEqual({ status: "playing", postId: beat.id });
  });

  test("says when sound really comes out, and ignores a player that was replaced", async () => {
    const reports: ((sounding: boolean) => void)[] = [];
    const preview = createLivePreview({
      engine: { start: async (_request, onSound) => { reports.push(onSound); }, stop: () => undefined },
      getPost: async () => beat,
      mediaRequest: async (ref) => (ref.url ? { uri: ref.url, headers: { Authorization: "Bearer t" } } : null),
      probe: async () => "ok",
    });
    await preview.play(withTicket(beat, "one"));
    expect(preview.state()).toEqual({ status: "playing", postId: beat.id });
    reports[0](true);
    expect(preview.state()).toMatchObject({ sounding: true });
    reports[0](false);
    expect(preview.state()).toMatchObject({ sounding: false });
    await preview.play({ ...withTicket(beat, "two"), id: "other" });
    reports[0](true);
    expect(preview.state()).toEqual({ status: "playing", postId: "other" });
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

describe("probeTicket", () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });
  const request: MediaRequest = { uri: "https://sandbox.example.test/m?bh_sig=x", headers: { Authorization: "Bearer t" } };
  const answer = (status: number) => { global.fetch = jest.fn(async () => ({ ok: status >= 200 && status < 300, status }) as Response) as unknown as typeof fetch; };

  test.each([[200, "ok"], [206, "ok"], [400, "refused"], [401, "refused"], [403, "refused"], [404, "refused"], [408, "unreachable"], [429, "unreachable"], [500, "unreachable"], [503, "unreachable"]])(
    "status %i is %s",
    async (status, expected) => {
      answer(status);
      expect(await probeTicket(request)).toBe(expected);
    },
  );

  test("a transport failure is unreachable, and the probe asks for one byte with the bearer header", async () => {
    global.fetch = jest.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    expect(await probeTicket(request)).toBe("unreachable");
    answer(206);
    await probeTicket(request);
    expect(global.fetch).toHaveBeenCalledWith(request.uri, { method: "GET", headers: { Authorization: "Bearer t", Range: "bytes=0-0" } });
  });
});
