import { feedSwipeOutcome, startsAtEdge, swipeTarget } from "@/src/feed/swipe";

const W = 390;
const base = { width: W, velocityX: 0, profileEnabled: true } as const;

describe("feed swipe rule", () => {
  test("the edge zone is the right 15% of the screen", () => {
    expect(startsAtEdge(W - 1, W)).toBe(true);
    expect(startsAtEdge(W * 0.86, W)).toBe(true);
    expect(startsAtEdge(W * 0.8, W)).toBe(false);
    expect(startsAtEdge(10, 0)).toBe(false);
  });

  test("left from the edge opens Profile on either tab; elsewhere it moves For You to Following", () => {
    expect(feedSwipeOutcome({ ...base, startX: 380, translationX: -120, lane: "for_you" })).toBe("profile");
    expect(feedSwipeOutcome({ ...base, startX: 380, translationX: -120, lane: "following" })).toBe("profile");
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -120, lane: "for_you" })).toBe("following");
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -120, lane: "following" })).toBeNull();
  });

  test("right moves Following to For You, wherever it starts", () => {
    expect(feedSwipeOutcome({ ...base, startX: 380, translationX: 120, lane: "following" })).toBe("for_you");
    expect(feedSwipeOutcome({ ...base, startX: 100, translationX: 120, lane: "following" })).toBe("for_you");
    expect(feedSwipeOutcome({ ...base, startX: 100, translationX: 120, lane: "for_you" })).toBeNull();
  });

  test("without Profile the edge behaves like the middle", () => {
    expect(feedSwipeOutcome({ ...base, profileEnabled: false, startX: 380, translationX: -120, lane: "for_you" })).toBe("following");
  });

  test("short drags need a flick in the same direction", () => {
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -60, lane: "for_you" })).toBeNull();
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -60, velocityX: -800, lane: "for_you" })).toBe("following");
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -60, velocityX: 800, lane: "for_you" })).toBeNull();
    expect(feedSwipeOutcome({ ...base, startX: 200, translationX: -10, velocityX: -2000, lane: "for_you" })).toBeNull();
  });

  test("swipeTarget previews the destination while dragging", () => {
    expect(swipeTarget(380, W, -5, "for_you", true)).toBe("profile");
    expect(swipeTarget(200, W, 5, "for_you", true)).toBeNull();
    expect(swipeTarget(200, W, 0, "following", true)).toBeNull();
  });
});
