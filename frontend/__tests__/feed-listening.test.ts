// docs/feed.md: how long a post was heard, and how those listens reach the server.
import type { FeedEvent } from "@/src/contracts/social";
import { createEventQueue, createListenTracker, EVENT_BATCH, EVENT_DELAY_MS, Listen } from "@/src/feed/listening";

const event = (n: number): FeedEvent => ({ id: `e${n}`, postId: "p", source: "drops", kind: "play", playedMs: n, durationMs: null });
const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

describe("listen tracker", () => {
  let clock = 0;
  let heard: Listen[] = [];
  const tracker = () => createListenTracker((listen) => heard.push(listen), () => clock);
  beforeEach(() => { clock = 0; heard = []; });

  test("adds up audible time across a pause and reports it when the viewer moves on", () => {
    const t = tracker();
    t.update("a", true);
    clock = 3000; t.update("a", false);
    clock = 9000; t.update("a", true);
    clock = 10_000; t.update("b", false);
    expect(heard).toEqual([{ postId: "a", playedMs: 4000 }]);
  });

  test("a post that never made a sound is not reported, and hiding the feed ends the listen", () => {
    const t = tracker();
    t.update("a", false);
    clock = 5000; t.update("b", true);
    clock = 6000; t.update(null, false);
    t.update(null, false);
    expect(heard).toEqual([{ postId: "b", playedMs: 1000 }]);
  });
});

describe("event queue", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("sends a full batch at once and a smaller one after the delay", async () => {
    const send = jest.fn(async (_events: FeedEvent[]) => undefined);
    const queue = createEventQueue(send);
    for (let n = 0; n < EVENT_BATCH; n += 1) queue.push(event(n));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toHaveLength(EVENT_BATCH);
    await settle();
    queue.push(event(99));
    expect(send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(EVENT_DELAY_MS);
    expect(send.mock.calls[1][0].map((e) => e.id)).toEqual(["e99"]);
  });

  test("keeps a failed batch with the same ids for the next send", async () => {
    const send = jest.fn(async (_events: FeedEvent[]) => undefined);
    send.mockRejectedValueOnce(new Error("offline"));
    const queue = createEventQueue(send);
    queue.push(event(1)); queue.flush();
    await settle();
    queue.push(event(2)); queue.flush();
    expect(send.mock.calls[1][0].map((e) => e.id)).toEqual(["e1", "e2"]);
  });

  test("clearing drops everything, even a batch that fails afterwards", async () => {
    let fail!: () => void;
    const send = jest.fn((_events: FeedEvent[]) => new Promise<void>((_, reject) => { fail = () => reject(new Error("offline")); }));
    const queue = createEventQueue(send);
    queue.push(event(1)); queue.flush();
    queue.clear();
    fail();
    await settle();
    queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
