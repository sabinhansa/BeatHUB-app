import { composeFeed, MockRepository } from "@/src/repositories/mockRepository";
import { BeatDraftInput, SessionUser } from "@/src/types";

class MemoryStorage {
  values = new Map<string, unknown>();
  async getItem<Value>(key: string, fallback: Value): Promise<Value> { return (this.values.has(key) ? this.values.get(key) : fallback) as Value; }
  async setItem<Value>(key: string, value: Value): Promise<boolean> { this.values.set(key, value); return true; }
  async removeItem(key: string): Promise<boolean> { this.values.delete(key); return true; }
}

const user: SessionUser = { id: "producer_test", email: "producer@test.dev", name: "Test Producer", handle: "@test" };
const input: BeatDraftInput = {
  title: "Persistent Beat", genre: "Trap", mood: "Focused", bpm: "140", key: "A minor", tags: "808 dark",
  description: "Persists through the mock repository.", price: "25", licenseType: "Basic Lease",
  coverAdded: true, audioAdded: true, rightsConfirmed: true,
};

describe("mock repository", () => {
  test("scopes saved beats by user", async () => {
    const repository = new MockRepository(new MemoryStorage());
    await repository.setSaved("user_a", "beat_01", true);
    expect((await repository.load("user_a")).savedBeatIds).toEqual(["beat_01"]);
    expect((await repository.load("user_b")).savedBeatIds).toEqual([]);
  });

  test("migrates double-encoded legacy values", async () => {
    const store = new MemoryStorage();
    store.values.set("bh.savedBeatIds", JSON.stringify(["beat_03"]));
    const repository = new MockRepository(store);
    expect((await repository.load("legacy_user")).savedBeatIds).toEqual(["beat_03"]);
  });

  test("persists producer submissions and review results", async () => {
    const repository = new MockRepository(new MemoryStorage());
    const beat = await repository.upsertBeat(user, input, true);
    let snapshot = await repository.load(user.id);
    expect(snapshot.beats.find((item) => item.id === beat.id)?.status).toBe("pending");
    const submission = snapshot.submissions.find((item) => item.beatId === beat.id);
    expect(submission).toBeDefined();
    await repository.reviewSubmission(submission!.id, "approved");
    snapshot = await repository.load(user.id);
    expect(snapshot.beats.find((item) => item.id === beat.id)?.status).toBe("published");
  });

  test("composes beat, demo and mixed feed lanes", async () => {
    const repository = new MockRepository(new MemoryStorage());
    const snapshot = await repository.load("viewer");
    expect(composeFeed(snapshot.beats, snapshot.responses, "beats").every((item) => item.type === "beat")).toBe(true);
    expect(composeFeed(snapshot.beats, snapshot.responses, "demos").every((item) => item.type === "demo")).toBe(true);
    expect(composeFeed(snapshot.beats, snapshot.responses, "foryou").some((item) => item.type === "demo")).toBe(true);
  });
});
