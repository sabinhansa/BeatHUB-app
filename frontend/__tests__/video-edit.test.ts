// The rules of a video post: what is cut, where the beat is, and what the caption offers.
import type { LocalFile } from "@/src/media/files";
import { addTag, beatPosition, beatStartFrom, fitEdit, inStep, MAX_CAPTION, newProject, placeOverlay, suggestTags, tagBeat, titleOf, uploadOptions } from "@/src/video/edit";

const file: LocalFile = { uri: "file:///clip.mp4", name: "clip.mp4", mimeType: "video/mp4", bytes: 1 };
const project = (seconds: number, beat: { id: string; startSec: number } | null = null) => newProject(file, seconds, beat);

describe("the cut", () => {
  test("a long video starts as its first minute, a short one whole", () => {
    expect(project(95).edit).toMatchObject({ startSec: 0, lengthSec: 60, beatId: null, voiceVolume: 1, beatVolume: 0 });
    expect(project(12.34).edit.lengthSec).toBe(12.3);
  });

  test("a cut stays inside the file and the cover inside the cut", () => {
    const { edit } = project(20);
    expect(fitEdit({ ...edit, startSec: 18, lengthSec: 5, coverSec: 1 }, 20)).toMatchObject({ startSec: 15, lengthSec: 5, coverSec: 15 });
    expect(fitEdit({ ...edit, startSec: -3, lengthSec: 0.2 }, 20)).toMatchObject({ startSec: 0, lengthSec: 1 });
  });
});

describe("the beat", () => {
  test("tagging one plays it, and taking it off gives the video its own sound back", () => {
    const tagged = tagBeat({ ...project(10).edit, voiceVolume: 0 }, "b1");
    expect(tagged).toMatchObject({ beatId: "b1", beatVolume: 1, voiceVolume: 0 });
    expect(tagBeat(tagged, null)).toMatchObject({ beatId: null, beatVolume: 0, voiceVolume: 1 });
  });

  test("it follows the video and starts over when it runs out", () => {
    const edit = { startSec: 2, beatStartSec: 5 };
    expect(beatPosition(edit, 4, 30)).toBe(7);
    expect(beatPosition(edit, 30, 30)).toBe(3);
    expect(beatPosition(edit, 1, 30)).toBe(5);
    expect(inStep(0.02, 29.98, 30, 0.1)).toBe(true);
    expect(inStep(3, 4, 30, 0.1)).toBe(false);
  });

  test("filming to a beat finds where the beat was when the file begins", () => {
    expect(beatStartFrom(12.4, 12.1, 60)).toBe(0.3);
    // The beat started over while filming.
    expect(beatStartFrom(2, 12, 30)).toBe(20);
    expect(beatStartFrom(2, 12, 0)).toBe(0);
  });

  test("the server hears about a beat only when there is one", () => {
    expect(uploadOptions(project(10).edit)).toEqual({ startSec: 0, lengthSec: 10, coverSec: 0, voiceVolume: 1 });
    expect(uploadOptions(project(10, { id: "b1", startSec: 0.3 }).edit)).toMatchObject({ beatId: "b1", beatStartSec: 0.3, beatVolume: 1 });
  });
});

describe("words", () => {
  test("a tagged video is named after its beat, a promo after its caption", () => {
    expect(titleOf("Anything", "Night Drive")).toBe("Night Drive");
    expect(titleOf("Kit is out #drums\nLink below", undefined)).toBe("Kit is out");
    expect(titleOf("  ", undefined)).toBe("Video");
    expect(titleOf("a".repeat(80), undefined)).toHaveLength(60);
  });

  test("hashtags come from the beat, once each, and never overflow the caption", () => {
    const beat = { genre: "R&B", mood: "Dark, slow", bpm: 139.6, tags: ["808s"] };
    expect(suggestTags(beat, "")).toEqual(["rnb", "dark", "slow", "808s", "140bpm", "typebeat", "producer", "beats"]);
    expect(suggestTags(beat, "New #RnB")).not.toContain("rnb");
    expect(suggestTags(undefined, "")).toEqual(["producer", "beats", "newmusic"]);
    expect(addTag("Hey", "dark")).toBe("Hey #dark ");
    const full = "a".repeat(MAX_CAPTION - 2);
    expect(addTag(full, "dark")).toBe(full);
  });

  test("a text can't leave the picture or cover the buttons", () => {
    expect(placeOverlay(0, 0, 0.5)).toEqual({ x: 0.27, y: 0.14 });
    expect(placeOverlay(2, 2, 0.5)).toEqual({ x: 0.73, y: 0.66 });
    expect(placeOverlay(0.1, 0.5, 1)).toEqual({ x: 0.5, y: 0.5 });
  });
});
