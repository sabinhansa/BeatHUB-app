// Lane S: the scrub position math. Dragging back and forth must never land at the end.
import { END_GUARD_SEC, isBackwardJump, progressRatio, ratioFromX, seekTarget } from "@/src/feed/scrub";

describe("scrub math", () => {
  test("touch x maps to a 0..1 ratio, clamped past both ends", () => {
    expect(ratioFromX(0, 390)).toBe(0);
    expect(ratioFromX(195, 390)).toBe(0.5);
    expect(ratioFromX(390, 390)).toBe(1);
    expect(ratioFromX(-40, 390)).toBe(0);
    expect(ratioFromX(900, 390)).toBe(1);
    expect(ratioFromX(100, 0)).toBe(0); // not laid out yet
    expect(ratioFromX(Number.NaN, 390)).toBe(0);
  });

  test("a drag back and forth ends where the finger is, not at the end", () => {
    const path = [100, 350, 395, 20, 300, 100].map((x) => ratioFromX(x, 400));
    expect(path[path.length - 1]).toBe(0.25);
    expect(seekTarget(path[path.length - 1], 37.2)).toBeCloseTo(9.3);
  });

  test("release seeks to ratio * duration, clamped to [0, duration - 0.1]", () => {
    expect(seekTarget(0.5, 30)).toBe(15);
    expect(seekTarget(0, 30)).toBe(0);
    expect(seekTarget(1, 30)).toBeCloseTo(30 - END_GUARD_SEC);
    expect(seekTarget(1.4, 30)).toBeCloseTo(29.9);
    expect(seekTarget(-0.3, 30)).toBe(0);
    expect(seekTarget(0.5, 0)).toBe(0); // duration unknown
    expect(seekTarget(1, 0.05)).toBe(0); // shorter than the guard
    expect(seekTarget(Number.NaN, 30)).toBe(0);
  });

  test("player time maps to a progress ratio", () => {
    expect(progressRatio(9, 36)).toBe(0.25);
    expect(progressRatio(40, 36)).toBe(1);
    expect(progressRatio(-1, 36)).toBe(0);
    expect(progressRatio(5, 0)).toBe(0);
  });

  test("a loop or seek back is a backward jump (no tween); normal ticks are not", () => {
    expect(isBackwardJump(29.8, 0.1)).toBe(true);
    expect(isBackwardJump(10, 10.25)).toBe(false);
    expect(isBackwardJump(10, 10)).toBe(false);
  });
});
