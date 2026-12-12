import { ALL_MEDIA, AUDIO, VIDEO, isLandscape, mediaById } from "@/src/media/catalog";

test("catalog resolves every owner asset", () => {
  expect(ALL_MEDIA).toHaveLength(Object.keys(AUDIO).length + Object.keys(VIDEO).length);
  for (const m of ALL_MEDIA) expect(m.source).toBeDefined();
  expect(mediaById("v_crank_that")).toBe(VIDEO.crankThat);
  expect(isLandscape(VIDEO.crankThat)).toBe(true);
  expect(isLandscape(VIDEO.moreBass)).toBe(false);
});
