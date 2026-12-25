// TikTok density guard (issue 39). Fails when a shared primitive renders text off the type scale
// (or above the 17 sp screen title), uses a weight other than regular/medium/semibold, shouts in
// caps, or offers a touch target smaller than 44 dp.
import { render } from "@testing-library/react-native";
import fs from "fs";
import path from "path";
import React from "react";
import { StyleSheet, Text, TextStyle, ViewStyle } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ARTIST_TABS, NightVoltTabBar } from "@/src/components/navigation/TabBar";
import {
  ActionRail,
  AppText,
  BrandMark,
  Button,
  Chip,
  ClampedTitle,
  EmptyState,
  ErrorState,
  Header,
  IconButton,
  LoadingState,
  Segmented,
  SheetRow,
} from "@/src/components/ui";
import { brandFont, fontWeight, layout, textStyles, TYPE_SCALE } from "@/src/theme";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), back: jest.fn(), canGoBack: () => false }), Tabs: () => null }));

const MAX_SP = 17;
const WEIGHTS = new Set<string>(Object.values(fontWeight));
const TOUCH_ROLES = new Set(["button", "tab", "radio", "checkbox", "switch", "link"]);
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

describe("token spec", () => {
  test("type scale tops out at the 17 sp screen title", () => {
    expect(Math.max(...TYPE_SCALE)).toBe(MAX_SP);
    expect([...TYPE_SCALE]).toEqual([11, 12, 13, 14, 15, 16, 17]);
  });

  test("every text style is on the scale, in an allowed weight and never uppercase", () => {
    for (const [name, style] of Object.entries(textStyles) as [string, TextStyle][]) {
      expect({ name, onScale: TYPE_SCALE.includes(style.fontSize as number) }).toEqual({ name, onScale: true });
      expect({ name, weight: WEIGHTS.has(String(style.fontWeight)) }).toEqual({ name, weight: true });
      expect(style.textTransform).toBeUndefined();
      expect(style.fontFamily).toBeUndefined(); // one family: the system sans
      expect(style.lineHeight as number).toBeGreaterThanOrEqual(style.fontSize as number);
    }
  });

  test("component sizes match the TikTok density spec", () => {
    expect(layout.minTouch).toBe(44);
    expect(layout.tabBarHeight).toBeGreaterThanOrEqual(48);
    expect(layout.tabBarHeight).toBeLessThanOrEqual(52);
    expect(layout.headerHeight).toBe(44);
    expect(layout.buttonHeight).toBeGreaterThanOrEqual(36);
    expect(layout.buttonHeight).toBeLessThanOrEqual(40);
    expect(layout.iconSize).toBeGreaterThanOrEqual(24);
    expect(layout.iconSize).toBeLessThanOrEqual(28);
    expect(layout.gutter).toBeGreaterThanOrEqual(12);
    expect(layout.gutter).toBeLessThanOrEqual(16);
  });
});

type Slop = number | { top?: number; bottom?: number; left?: number; right?: number } | undefined;
function slop(h: Slop) {
  if (typeof h === "number") return { v: h * 2, x: h * 2 };
  return { v: (h?.top ?? 0) + (h?.bottom ?? 0), x: (h?.left ?? 0) + (h?.right ?? 0) };
}

/** Walks every host node a primitive renders and asserts type and touch-target rules. */
function audit(node: React.ReactElement) {
  const screen = render(<SafeAreaProvider initialMetrics={metrics}>{node}</SafeAreaProvider>);
  const problems: string[] = [];
  let texts = 0;
  let targets = 0;

  for (const t of screen.UNSAFE_queryAllByType(Text)) {
    const style = StyleSheet.flatten(t.props.style) as TextStyle;
    const family = style?.fontFamily;
    if (family === brandFont) continue; // the BeatHUB wordmark logotype
    const children = t.props.children;
    if (children === undefined || children === null || children === "") continue; // icon glyph (mocked in Jest)
    if (family) {
      // Icon fonts: glyphs stay small too.
      if ((style.fontSize ?? 0) > 28) problems.push(`icon ${family} at ${style.fontSize}`);
      continue;
    }
    texts++;
    const label = String(children);
    if (!TYPE_SCALE.includes(style?.fontSize as number)) problems.push(`"${label}" at ${style?.fontSize} sp`);
    if (style?.fontWeight !== undefined && !WEIGHTS.has(String(style.fontWeight))) problems.push(`"${label}" weight ${style.fontWeight}`);
    if (style?.textTransform === "uppercase") problems.push(`"${label}" uppercase`);
  }

  for (const host of screen.root.findAll((n: { type: unknown; props: Record<string, unknown> }) => typeof n.type === "string" && TOUCH_ROLES.has(String(n.props.accessibilityRole)))) {
    targets++;
    const style = (StyleSheet.flatten(host.props.style) ?? {}) as ViewStyle;
    const s = slop(host.props.hitSlop);
    const height = Math.max(Number(style.minHeight ?? 0), Number(style.height ?? 0)) + s.v;
    const width = Math.max(Number(style.minWidth ?? 0), Number(style.width ?? 0)) + s.x;
    const name = host.props.accessibilityLabel ?? host.props.testID;
    if (height < layout.minTouch) problems.push(`${name}: touch height ${height}`);
    if (width < layout.minTouch && !(Number(style.flex) >= 1) && style.alignSelf !== "stretch") problems.push(`${name}: touch width ${width}`);
  }
  return { problems, texts, targets };
}

const noop = () => undefined;

const PRIMITIVES: [string, React.ReactElement, { texts?: boolean; targets?: boolean }][] = [
  ["AppText (every variant)", <>{Object.keys(textStyles).map((v) => <AppText key={v} variant={v as keyof typeof textStyles}>{v}</AppText>)}</>, { texts: true }],
  ["ClampedTitle", <><ClampedTitle title="Night Drive" /><ClampedTitle title={"A very long title that keeps going well past the fit".repeat(3)} /></>, { texts: true }],
  ["Button (every variant and size)", <>{(["primary", "secondary", "ghost", "link", "danger"] as const).flatMap((v) => (["sm", "md", "lg"] as const).map((s) => <Button key={v + s} label={`${v} ${s}`} variant={v} size={s} icon="add" onPress={noop} />))}</>, { texts: true, targets: true }],
  ["Chip", <><Chip label="Trap" onPress={noop} /><Chip label="Drill" selected role="radio" onPress={noop} /></>, { texts: true, targets: true }],
  ["Segmented", <Segmented key="segmented" label="Show" options={[{ value: "a", label: "Beats" }, { value: "p", label: "Demos" }]} value="a" onChange={noop} />, { texts: true, targets: true }],
  ["IconButton", <><IconButton icon="heart-outline" label="Like" count="151" active onPress={noop} /><IconButton icon="close" size={24} label="Close" onPress={noop} /></>, { texts: true, targets: true }],
  ["ActionRail", <ActionRail key="rail" actions={[
    { key: "like", icon: "heart-outline", activeIcon: "heart", label: "Like, 151", count: "151", onPress: noop },
    { key: "save", icon: "bookmark-outline", label: "Save beat, 12", count: "12", onPress: noop },
    { key: "share", icon: "arrow-redo-outline", label: "Share", onPress: noop },
    { key: "more", icon: "ellipsis-horizontal", label: "More actions", onPress: noop },
  ]} />, { texts: true, targets: true }],
  ["SheetRow", <><SheetRow icon="share-outline" label="Share" onPress={noop} /><SheetRow icon="flag" label="Reported" active tone="danger" onPress={noop} /></>, { texts: true, targets: true }],
  ["IconButton (feed rail, 48 dp)", <IconButton key="rail-like" icon="heart-outline" label="Like" count="151" tone="art" size={24} targetSize={48} onPress={noop} />, { texts: true, targets: true }],
  ["Header", <Header key="header" title="Shop" onBack={noop} right={<Button label="Edit" variant="ghost" size="sm" onPress={noop} />} />, { texts: true, targets: true }],
  ["EmptyState / ErrorState", <><EmptyState title="Nothing yet" message="Save a beat." action={{ label: "Open feed", onPress: noop }} secondaryAction={{ label: "Later", onPress: noop }} /><ErrorState title="Failed" message="Try again." action={{ label: "Retry", onPress: noop }} /></>, { texts: true, targets: true }],
  ["LoadingState", <LoadingState key="loading" />, { texts: true }],
  ["BrandMark", <BrandMark key="brand" size={32} showWordmark />, {}],
];

describe("primitives stay on the type scale and keep 44 dp targets", () => {
  test.each(PRIMITIVES)("%s", (_, node, expectSome) => {
    const { problems, texts, targets } = audit(node);
    expect(problems).toEqual([]);
    if (expectSome.texts) expect(texts).toBeGreaterThan(0);
    if (expectSome.targets) expect(targets).toBeGreaterThan(0);
  });

  test("tab bar", () => {
    const routes = ARTIST_TABS.map((t) => ({ key: `${t.name}-key`, name: t.name, params: undefined }));
    const props = {
      state: { index: 0, routes },
      descriptors: Object.fromEntries(routes.map((r) => [r.key, { options: {} }])),
      navigation: { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() },
      insets: { top: 0, right: 0, bottom: 34, left: 0 },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { problems, texts, targets } = audit(<NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} />);
    expect(problems).toEqual([]);
    // One label each, plus the monogram that stands in for a missing profile photo.
    expect(texts).toBe(ARTIST_TABS.length + 1);
    expect(targets).toBe(ARTIST_TABS.length);
  });
});

describe("primitive sources", () => {
  // Catches hard-coded sizes that a render might not reach (alternate branches, props).
  const dirs = ["src/components/ui", "src/components/navigation", "src/components/welcome", "src/components/profile", "src/components/feed", "src/components/beat", "src/components/record", "src/components/demo"];
  const files = dirs.flatMap((d) => fs.readdirSync(path.join(__dirname, "..", d)).filter((f) => f.endsWith(".tsx")).map((f) => path.join(d, f)));

  test.each(files)("%s uses no off-scale font size, caps or oversized glyph", (file) => {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    for (const m of src.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)) expect({ file, size: Number(m[1]), ok: TYPE_SCALE.includes(Number(m[1])) }).toMatchObject({ ok: true });
    for (const m of src.matchAll(/<Ionicons[^>]*size=\{(\d+)\}/g)) expect({ file, glyph: Number(m[1]), ok: Number(m[1]) <= 28 }).toMatchObject({ ok: true });
    expect(src).not.toMatch(/textTransform:\s*"uppercase"/);
    expect(src).not.toMatch(/fontFamily:\s*fonts\./);
  });
});
