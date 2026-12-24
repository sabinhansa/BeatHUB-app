import { SHOP_LISTINGS } from "@/src/data/shopFixtures";
import {
  audioFor,
  audioIdFor,
  clampPreviewWindow,
  clampSeek,
  defaultPreviewStart,
  previewWindowFor,
  previewWindowLabel,
  SHOP_AUDIO,
} from "@/src/data/shopPricing";
import { AUDIO } from "@/src/media/catalog";
import {
  fullClip,
  positionOf,
  resetPreviewForTests,
  seekClip,
  setPreviewResolver,
  stopPreview,
  toggleClip,
  togglePreview,
  windowClip,
} from "@/src/components/shop/preview";
import type { Listing } from "@/src/types/shop";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const audioMock = require("expo-audio") as { __players: { play: jest.Mock; pause: jest.Mock; seekTo: jest.Mock; replace: jest.Mock }[] };

const beat = SHOP_LISTINGS.find((l) => l.type === "beat")!;
const service = SHOP_LISTINGS.find((l) => l.type === "service")!;

describe("seek clamp", () => {
  it("keeps seeks inside [0, duration - 0.1]", () => {
    expect(clampSeek(-5, 60)).toBe(0);
    expect(clampSeek(30, 60)).toBe(30);
    expect(clampSeek(60, 60)).toBeCloseTo(59.9);
    expect(clampSeek(500, 60)).toBeCloseTo(59.9);
    expect(clampSeek(Number.NaN, 60)).toBe(0);
    expect(clampSeek(3, 0.05)).toBe(0);
  });
});

describe("preview window math", () => {
  it("clamps the start so the window stays inside the track", () => {
    expect(clampPreviewWindow(80, 30, 96)).toEqual({ startSec: 66, lengthSec: 30 });
    expect(clampPreviewWindow(-4, 15, 96)).toEqual({ startSec: 0, lengthSec: 15 });
    expect(clampPreviewWindow(42, 30, 96)).toEqual({ startSec: 42, lengthSec: 30 });
  });

  it("shortens the window to the track when the track is shorter", () => {
    expect(clampPreviewWindow(10, 60, 29.5)).toEqual({ startSec: 0, lengthSec: 29.5 });
  });

  it("starts a quarter in by default, with room for the window", () => {
    expect(defaultPreviewStart(96, 30)).toBe(24);
    expect(defaultPreviewStart(38.4, 30)).toBe(8);
    expect(defaultPreviewStart(29.5, 29)).toBe(0);
  });

  it("labels the window", () => {
    expect(previewWindowLabel(42, 30)).toBe("Preview 0:42 to 1:12");
  });

  it("gives every fixture with audio a window inside its track", () => {
    for (const l of SHOP_LISTINGS) {
      const w = previewWindowFor(l);
      if (l.type === "service") {
        expect(w).toBeNull();
        continue;
      }
      expect(w).not.toBeNull();
      expect(w!.startSec).toBeGreaterThanOrEqual(0);
      expect(w!.endSec).toBeLessThanOrEqual(w!.durationSec);
      expect(w!.lengthSec).toBeGreaterThan(0);
      expect(l.previewStartSec).toBe(w!.startSec);
    }
  });
});

describe("audio mapping", () => {
  it("maps a listing id to the same owner beat every time", () => {
    expect(audioIdFor("beat_123")).toBe(audioIdFor("beat_123"));
    expect(SHOP_AUDIO.map((a) => a.id)).toContain(audioIdFor("anything"));
  });

  it("uses every owner beat across the catalog", () => {
    const used = new Set(SHOP_LISTINGS.map((l) => l.audioId).filter(Boolean));
    expect(used.size).toBe(Object.keys(AUDIO).length);
  });

  it("gives services no audio and honours an explicit audioId", () => {
    expect(audioFor(service)).toBeUndefined();
    expect(audioFor({ id: "x", type: "beat", audioId: AUDIO.darkForest.id })?.id).toBe(AUDIO.darkForest.id);
    const local: Listing = { ...beat, id: "lst_local", audioId: undefined, previewStartSec: undefined, previewLengthSec: undefined };
    expect(previewWindowFor(local)?.audioId).toBe(audioIdFor("lst_local"));
  });
});

describe("shop player", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetPreviewForTests();
  });
  afterEach(() => {
    stopPreview();
    jest.useRealTimers();
  });

  it("plays only the window and stops at its end", () => {
    const clip = windowClip(beat)!;
    togglePreview(beat);
    const player = audioMock.__players.at(-1)!;
    expect(player.play).toHaveBeenCalled();
    expect(player.seekTo).toHaveBeenLastCalledWith(clip.start);
    jest.advanceTimersByTime((clip.end - clip.start) * 1000 + 10);
    expect(player.pause).toHaveBeenCalled();
    expect(positionOf()).toBe(0);
  });

  it("plays one clip at a time", () => {
    const other = SHOP_LISTINGS.find((l) => l.type !== "service" && l.id !== beat.id)!;
    togglePreview(beat);
    togglePreview(other);
    expect(positionOf()).toBeCloseTo(windowClip(other)!.start);
  });

  it("seeks the full track once, clamped, and resumes when asked", () => {
    const clip = fullClip(beat)!;
    toggleClip(clip);
    const player = audioMock.__players.at(-1)!;
    seekClip(clip, 9999, true);
    expect(player.seekTo).toHaveBeenLastCalledWith(clip.end - 0.1);
    seekClip(clip, -3, false);
    expect(positionOf()).toBe(0);
  });
});

describe("previews on the server", () => {
  const remote: Listing = { ...beat, id: "srv1", preview: { path: "p/a.mp3", url: "/x", contentType: "audio/mpeg", bytes: 10, durationSec: 60 }, previewStartSec: 5, previewLengthSec: 15 };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  beforeEach(() => { resetPreviewForTests(); audioMock.__players.length = 0; });
  afterEach(() => { resetPreviewForTests(); setPreviewResolver(null); });

  it("asks for a link, then plays from the window start", async () => {
    const resolve = jest.fn(async () => ({ uri: "https://api.test/a.mp3", headers: { Authorization: "Bearer t" } }));
    setPreviewResolver(resolve);
    togglePreview(remote);
    expect(audioMock.__players).toHaveLength(0); // no sound before the link is there
    await settle();
    expect(resolve).toHaveBeenCalledWith("srv1");
    expect(audioMock.__players[0].seekTo).toHaveBeenCalledWith(5);
    expect(audioMock.__players[0].play).toHaveBeenCalledTimes(1);
  });

  it("does not start when it was paused before the link arrived", async () => {
    setPreviewResolver(async () => ({ uri: "https://api.test/a.mp3", headers: {} }));
    togglePreview(remote);
    togglePreview(remote);
    await settle();
    expect(audioMock.__players).toHaveLength(0);
  });

  it("goes back to idle when no link can be had", async () => {
    setPreviewResolver(async () => { throw new Error("offline"); });
    togglePreview(remote);
    await settle();
    expect(positionOf()).toBe(0);
    expect(audioMock.__players).toHaveLength(0);
  });
});
