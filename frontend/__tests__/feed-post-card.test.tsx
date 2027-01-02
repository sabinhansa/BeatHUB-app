// Issue 33 clamp and copy rules for one feed post, plus the post-text helpers.
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { StyleSheet, TextStyle } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { artworkFor } from "@/src/components/feed/FeedArtwork";
import { FeedPostCard, FeedPostCardProps } from "@/src/components/feed/FeedPostCard";
import type { Beat, Demo } from "@/src/contracts/m1";
import { FIXTURE_BEATS, FIXTURE_DEMOS } from "@/src/data/sandboxFixtures";
import { creatorLine, metadataLine, shareMessage, tagLine } from "@/src/feed/postText";
import { priceLabel } from "@/src/data/shopPricing";
import { SHOP_LISTINGS } from "@/src/data/shopFixtures";
import { fitPostTitle } from "@/src/theme";

const noop = () => undefined;
/** The first card, with the pager at rest on it. */
const AT_REST = { index: 0, scroll: { value: 0 } as SharedValue<number> };
const LONG_BEAT = FIXTURE_BEATS.find((beat) => beat.id === "beat_fx_22")!;
const SHORT_BEAT = FIXTURE_BEATS.find((beat) => beat.id === "beat_fx_24")!;
const LONG_DEMO = FIXTURE_DEMOS.find((demo) => demo.id === "demo_fx_05")!;
const LISTING = SHOP_LISTINGS.find((listing) => listing.id === "kit_low_end_theory")!;

function card(post: Beat | Demo, overrides: Partial<FeedPostCardProps> = {}) {
  return render(
    <FeedPostCard
      post={post}
      {...AT_REST}
      height={760}
      bottomInset={0}
      active
      playing
      reduceMotion={false}
      onTogglePlay={noop}
      onLike={noop}
      onOpenHub={noop}
      onGestureLock={noop}
      registerSurface={noop}
      {...overrides}
    />,
  );
}

const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style) as TextStyle;

describe("post copy: creator, product, caption (lane S social post model)", () => {
  test("title fit helper still steps by length (detail screens use it)", () => {
    expect(fitPostTitle("Last Train Out")).toEqual({ fontSize: 16, lineHeight: 21, numberOfLines: 2 });
    expect(fitPostTitle(LONG_BEAT.title)).toEqual({ fontSize: 14, lineHeight: 18, numberOfLines: 2 });
  });

  test("no Beat or Demo framing: no type label, BPM chips, source pill or Use this beat", () => {
    card(LONG_DEMO, { product: LISTING });
    const copy = screen.getByTestId(`feed-copy-${LONG_DEMO.id}`);
    expect(copy).not.toHaveTextContent(/^(Beat|Demo)$/);
    expect(screen.queryByText("Demo")).toBeNull();
    expect(screen.queryByText("Use this beat")).toBeNull();
    expect(screen.queryByTestId(`feed-source-${LONG_DEMO.id}`)).toBeNull();
    screen.unmount();
    card(LONG_BEAT);
    expect(screen.queryByText("Beat")).toBeNull();
    expect(screen.queryByTestId(`feed-chips-${LONG_BEAT.id}`)).toBeNull();
  });

  test("creator is one 14 sp line; the caption is the post's text, two lines, at 14 sp", () => {
    card(LONG_BEAT);
    expect(screen.getByTestId(`feed-creator-${LONG_BEAT.id}`)).toHaveProp("numberOfLines", 1);
    expect(style(`feed-creator-${LONG_BEAT.id}`).fontSize).toBe(14);
    expect(screen.getByTestId(`feed-caption-${LONG_BEAT.id}`)).toHaveTextContent(LONG_BEAT.caption!);
    expect(screen.getByTestId(`feed-caption-${LONG_BEAT.id}`)).toHaveProp("numberOfLines", 2);
    expect(style(`feed-caption-${LONG_BEAT.id}`).fontSize).toBe(14);
    const open = screen.getByTestId(`feed-open-${LONG_BEAT.id}`);
    expect(open.props.accessibilityLabel).toContain(LONG_BEAT.caption!);
    expect(open.props.accessibilityLabel).toContain(LONG_BEAT.author.displayName);
  });

  test("a post without a caption falls back to its title", () => {
    card({ ...SHORT_BEAT, caption: null });
    expect(screen.getByTestId(`feed-caption-${SHORT_BEAT.id}`)).toHaveTextContent(SHORT_BEAT.title);
  });

  test("a long caption expands with more and collapses with less", () => {
    const long = { ...SHORT_BEAT, caption: "A long caption on purpose. ".repeat(5).trim() };
    card(long);
    fireEvent.press(screen.getByTestId(`feed-caption-more-${long.id}`));
    expect(screen.getByTestId(`feed-caption-${long.id}`)).toHaveProp("numberOfLines", 6);
    fireEvent.press(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByTestId(`feed-caption-${long.id}`)).toHaveProp("numberOfLines", 2);
  });

  test("an attached product shows as one chip above the caption that opens the listing; the rail does not repeat it", () => {
    const onOpenProduct = jest.fn();
    card(SHORT_BEAT, { product: LISTING, onOpenProduct });
    const chip = screen.getByTestId(`feed-product-${SHORT_BEAT.id}`);
    expect(chip).toHaveProp("accessibilityLabel", `${LISTING.title}, Drum kit, ${priceLabel(LISTING)}`);
    expect(chip).toHaveTextContent(new RegExp(`${LISTING.title}.*Drum kit`));
    fireEvent.press(chip);
    expect(onOpenProduct).toHaveBeenLastCalledWith(LISTING.id);
    expect(screen.queryByRole("button", { name: "Shop" })).toBeNull();
    screen.unmount();
    card(SHORT_BEAT, { product: null });
    expect(screen.queryByTestId(`feed-product-${SHORT_BEAT.id}`)).toBeNull();
  });

  test("Record sits on the rail of every post, with or without a product", () => {
    const onRecord = jest.fn();
    card(LONG_DEMO, { product: null, onRecord });
    fireEvent.press(screen.getByRole("button", { name: "Record" }));
    expect(onRecord).toHaveBeenCalledWith(LONG_DEMO);
  });

  test("Follow confirms in place, can be undone, and is gone for people you follow and on your own posts", () => {
    const onFollow = jest.fn();
    const props = { onFollow, onTogglePlay: noop, onLike: noop, onOpenHub: noop, onGestureLock: noop, registerSurface: noop, ...AT_REST, height: 760, bottomInset: 0, playing: true, reduceMotion: false };
    const view = render(<FeedPostCard post={SHORT_BEAT} active following={false} {...props} />);
    fireEvent.press(screen.getByRole("button", { name: `Follow ${SHORT_BEAT.author.displayName}` }));
    expect(onFollow).toHaveBeenLastCalledWith(SHORT_BEAT.author.id, true);
    view.rerender(<FeedPostCard post={SHORT_BEAT} active following {...props} />);
    fireEvent.press(screen.getByRole("button", { name: `Following ${SHORT_BEAT.author.displayName}` }));
    expect(onFollow).toHaveBeenLastCalledWith(SHORT_BEAT.author.id, false);
    view.unmount();
    render(<FeedPostCard post={SHORT_BEAT} active following {...props} />);
    expect(screen.queryByTestId(`feed-follow-${SHORT_BEAT.id}`)).toBeNull();
    screen.unmount();
    render(<FeedPostCard post={SHORT_BEAT} active following={undefined} {...props} />);
    expect(screen.queryByTestId(`feed-follow-${SHORT_BEAT.id}`)).toBeNull();
  });

  test("video posts render the player with its poster; audio posts render artwork", () => {
    card(SHORT_BEAT); // session video (portrait)
    expect(screen.getByTestId("feed-video-v_0913", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("feed-poster-v_0913", { includeHiddenElements: true })).toHaveProp("resizeMode", "cover");
    screen.unmount();
    card(LONG_DEMO); // landscape clip: whole, over a blur of its own poster
    expect(screen.getByTestId("feed-poster-v_they_upset", { includeHiddenElements: true })).toHaveProp("resizeMode", "contain");
    expect(screen.getByTestId("feed-backdrop-v_they_upset", { includeHiddenElements: true })).toHaveProp("resizeMode", "cover");
  });

  test("text scales with the system setting: no copy disables font scaling", () => {
    card(LONG_DEMO);
    for (const id of ["caption", "creator"]) {
      const node = screen.getByTestId(`feed-${id}-${LONG_DEMO.id}`);
      expect(node.props.allowFontScaling).not.toBe(false);
    }
  });

  test("a post that is silent because another screen is on top shows no icon", () => {
    card(SHORT_BEAT, { playing: false, paused: false });
    expect(screen.queryByTestId(`feed-paused-${SHORT_BEAT.id}`, { includeHiddenElements: true })).toBeNull();
  });

  test("the paused indicator only appears on the active post while paused", () => {
    card(SHORT_BEAT, { playing: false });
    expect(screen.getByTestId(`feed-paused-${SHORT_BEAT.id}`, { includeHiddenElements: true })).toBeTruthy();
    screen.unmount();
    card(SHORT_BEAT, { playing: false, active: false });
    expect(screen.queryByTestId(`feed-paused-${SHORT_BEAT.id}`, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId(`feed-progress-${SHORT_BEAT.id}`, { includeHiddenElements: true })).toBeNull();
  });
});

describe("post text helpers", () => {
  const parent = FIXTURE_BEATS.find((beat) => beat.id === LONG_DEMO.beatId)!;

  test("creator line names a demo's source beat", () => {
    expect(creatorLine(SHORT_BEAT, null)).toBe(SHORT_BEAT.author.displayName);
    expect(creatorLine(LONG_DEMO, parent)).toBe(`${LONG_DEMO.author.displayName} · on ${parent.title}`);
    expect(creatorLine(LONG_DEMO, null)).toBe(LONG_DEMO.author.displayName);
  });

  test("metadata and tags", () => {
    expect(metadataLine(SHORT_BEAT, null)).toMatch(/^146 BPM · D♯ minor · Drill · Dark · \d:\d\d$/);
    expect(metadataLine(LONG_DEMO, parent)).toMatch(new RegExp(`^Demo on ${parent.title} by ${parent.author.displayName} · \\d:\\d\\d$`));
    expect(tagLine(SHORT_BEAT)).toBe("#strings #hard #slide");
    expect(tagLine(LONG_DEMO)).toBeNull();
  });

  test("share text attributes the creator and, for demos, the source beat", () => {
    expect(shareMessage(SHORT_BEAT, null)).toBe(`"Last Train Out" by ${SHORT_BEAT.author.displayName} (@${SHORT_BEAT.author.handle}), a beat on BeatHUB.`);
    expect(shareMessage(LONG_DEMO, parent)).toBe(
      `"${LONG_DEMO.title}" by ${LONG_DEMO.author.displayName} (@${LONG_DEMO.author.handle}), a demo on "${parent.title}" by ${parent.author.displayName} (@${parent.author.handle}) on BeatHUB.`,
    );
  });
});

describe("fixtures (issue 33)", () => {
  test("at least 12 posts across beats and demos, with very long titles", () => {
    expect(FIXTURE_BEATS.length + FIXTURE_DEMOS.length).toBeGreaterThanOrEqual(12);
    const long = [...FIXTURE_BEATS, ...FIXTURE_DEMOS].filter((post) => post.title.length > 60);
    expect(long.length).toBeGreaterThanOrEqual(3);
    expect(long.some((post) => post.kind === "demo")).toBe(true);
  });

  test("artwork covers both bright and dark looks", () => {
    const tones = FIXTURE_BEATS.map((beat) => artworkFor(beat.id).tone);
    expect(tones.filter((tone) => tone === "bright").length).toBeGreaterThanOrEqual(4);
    expect(tones.filter((tone) => tone === "dark").length).toBeGreaterThanOrEqual(4);
  });
});

describe("creator (lane U)", () => {
  test("the creator's name and avatar open their profile; the caption opens details", () => {
    const onOpenProfile = jest.fn();
    const onOpenDetails = jest.fn();
    card(SHORT_BEAT, { onOpenProfile, onOpenDetails });
    const creator = screen.getByTestId(`feed-profile-${SHORT_BEAT.id}`);
    expect(creator).toHaveProp("accessibilityLabel", `${SHORT_BEAT.author.displayName}, open profile`);
    fireEvent.press(creator);
    expect(onOpenProfile).toHaveBeenCalledWith(SHORT_BEAT.author.id);
    expect(onOpenDetails).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(`feed-open-${SHORT_BEAT.id}`));
    expect(onOpenDetails).toHaveBeenCalledTimes(1);
  });
});

describe("videos: the tagged beat, text on the picture, and videos without a beat", () => {
  const FILE = { path: "p", url: "https://example.test/v", contentType: "video/mp4", bytes: 1, durationSec: 12 };
  const VIDEO: Demo = { ...LONG_DEMO, id: "video_1", media: undefined, productId: null, caption: "Cook up", video: { ...FILE, width: 720, height: 1280 }, overlays: [{ text: "FREE today", x: 0.5, y: 0.3, ink: "yellow", filled: true }] };

  test("the beat is one line that opens it, unless the product already is that beat", () => {
    const onOpenBeat = jest.fn();
    card(VIDEO, { parentBeat: SHORT_BEAT, onOpenBeat });
    fireEvent.press(screen.getByRole("button", { name: `Beat: ${SHORT_BEAT.title} by ${SHORT_BEAT.author.displayName}` }));
    expect(onOpenBeat).toHaveBeenCalledWith(SHORT_BEAT.id);
    screen.unmount();
    // Another kind of product sits next to the beat.
    card(VIDEO, { parentBeat: { ...SHORT_BEAT, productId: LISTING.id }, product: LISTING });
    expect(screen.getByTestId("feed-beat-video_1")).toBeTruthy();
    screen.unmount();
    card(VIDEO, { parentBeat: { ...SHORT_BEAT, productId: LISTING.id }, product: { ...LISTING, type: "beat" } });
    expect(screen.queryByTestId("feed-beat-video_1")).toBeNull();
  });

  test("text on the video is read out with the caption", () => {
    card(VIDEO);
    expect(screen.getByTestId("feed-overlays-video_1")).toHaveTextContent("FREE today");
    expect(screen.getByTestId("feed-open-video_1").props.accessibilityLabel).toContain("FREE today");
  });

  test("a video without a beat has nothing to save or record on", () => {
    card({ ...VIDEO, beatId: null }, { onRecord: noop });
    expect(screen.queryByTestId("feed-save-video_1")).toBeNull();
    expect(screen.queryByTestId("feed-record-video_1")).toBeNull();
    expect(screen.getByTestId("feed-share-video_1")).toBeTruthy();
    expect(metadataLine({ ...VIDEO, beatId: null }, null)).toMatch(/^Video · /);
  });
});
