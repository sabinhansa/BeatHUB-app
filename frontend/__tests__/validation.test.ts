import { BeatDraftInput } from "@/src/types";
import { firstBeatValidationMessage, validateBeatDraft } from "@/src/validation/beat";

const valid: BeatDraftInput = {
  title: "Night Shift", genre: "Trap", mood: "Dark", bpm: "142", key: "F# minor", tags: "#808 #dark",
  description: "A local test beat.", price: "39", licenseType: "Premium Lease",
  coverAdded: true, audioAdded: true, rightsConfirmed: true,
};

describe("beat validation", () => {
  test("allows a partial draft once it has a title", () => {
    expect(validateBeatDraft({ ...valid, genre: "", bpm: "", coverAdded: false }, false)).toEqual({});
  });

  test("requires complete, valid metadata for review", () => {
    const errors = validateBeatDraft({ ...valid, bpm: "999", audioAdded: false, rightsConfirmed: false }, true);
    expect(errors.bpm).toContain("40 and 260");
    expect(errors.audioAdded).toBeDefined();
    expect(errors.rightsConfirmed).toBeDefined();
    expect(firstBeatValidationMessage(errors)).toBeTruthy();
  });

  test("accepts a complete submission", () => {
    expect(validateBeatDraft(valid, true)).toEqual({});
  });
});

describe("draft validation (issue 35)", () => {
  const base = { title: "T", genre: "", mood: "", bpm: "", key: "", tags: "", description: "", price: "", licenseType: "Premium Lease" as const, coverAdded: false, audioAdded: false, rightsConfirmed: false };
  test("a draft may leave BPM empty but not out of range", () => {
    expect(validateBeatDraft(base, false)).toEqual({});
    expect(validateBeatDraft({ ...base, bpm: "30" }, false).bpm).toBeTruthy();
    expect(validateBeatDraft({ ...base, bpm: "140" }, false)).toEqual({});
  });
  test("a draft title is required and capped at 80 characters", () => {
    expect(validateBeatDraft({ ...base, title: " " }, false).title).toBe("Add a beat title.");
    expect(validateBeatDraft({ ...base, title: "x".repeat(81) }, false).title).toBeTruthy();
  });
});
