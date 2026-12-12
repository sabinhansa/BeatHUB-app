/**
 * Worklets (useAnimatedStyle, useAnimatedReaction, gesture callbacks…) run on the UI thread on iOS
 * and Android. Calling a plain JS function from one throws there and crashes the app, while web
 * runs worklets as ordinary JS and never shows it. These motion helpers are plain JS, so no worklet
 * may capture them: work their result out on the JS thread and capture the number instead.
 */
import fs from "fs";
import path from "path";

import { transformFileSync } from "@babel/core";

const PLAIN_JS_HELPERS = ["exit", "staggerDelay", "haptic"];

/** The plain JS helpers a file imports from the motion module (a local function of the same name is not one). */
function importedHelpers(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  return [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](?:@\/src\/motion|\.{1,2}\/[^"']*motion)[^"']*["']/g)]
    .flatMap((m) => m[1].split(","))
    .map((name) => name.trim().split(/\s+as\s+/).pop() ?? "")
    .filter((name) => PLAIN_JS_HELPERS.includes(name));
}
const ROOTS = ["src", "app"].map((dir) => path.join(__dirname, "..", dir));

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [full] : [];
  });
}

/** The names each worklet captures, read from the `__closure` objects the worklets plugin emits. */
function capturedNames(file: string): string[][] {
  const code = transformFileSync(file, {
    cwd: path.join(__dirname, ".."),
    babelrc: false,
    configFile: false,
    presets: ["babel-preset-expo"],
    caller: { name: "metro", platform: "ios", isDev: true } as never,
  })?.code ?? "";
  return [...code.matchAll(/\.__closure=\{([^}]*)\}/g)].map((m) => m[1].split(",").map((pair) => pair.split(":")[0].trim()).filter(Boolean));
}

describe("worklets capture no plain JS motion helpers", () => {
  const files = ROOTS.flatMap(sourceFiles);

  it("finds the worklets and helper imports to check", () => {
    const tabBar = path.join(__dirname, "..", "src/components/navigation/TabBar.tsx");
    expect(capturedNames(tabBar).length).toBeGreaterThan(0);
    expect(importedHelpers(tabBar)).toContain("exit");
  });

  it.each(files.map((f) => [path.relative(path.join(__dirname, ".."), f), f]))("%s", (_name, file) => {
    const helpers = importedHelpers(file);
    const offenders = helpers.length ? capturedNames(file).flat().filter((name) => helpers.includes(name)) : [];
    expect(offenders).toEqual([]);
  });
});
