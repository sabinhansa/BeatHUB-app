import { readFileSync } from "node:fs";
import { join } from "node:path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const icons = require("../scripts/generate-app-icons.js") as {
  OUTPUTS: { file: string; size: number; ground: boolean }[];
  OUT_DIR: string;
  renderOutput: (output: unknown) => Buffer;
  parsePath: (d: string) => unknown;
};

function header(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png[25] };
}

describe("app icon assets (scripts/generate-app-icons.js)", () => {
  test.each(icons.OUTPUTS.map((o) => [o.file, o] as const))("%s is a fresh, byte-identical render of the approved SVG", (_, output) => {
    const committed = readFileSync(join(icons.OUT_DIR, output.file));
    const fresh = icons.renderOutput(output);
    expect(header(committed)).toEqual({ width: output.size, height: output.size, colorType: output.ground ? 2 : 6 });
    expect(fresh.equals(committed)).toBe(true);
  });

  test("app.json points at the generated assets on the Night Volt canvas", () => {
    const app = JSON.parse(readFileSync(join(process.cwd(), "app.json"), "utf8")).expo;
    expect(app.icon).toBe("./assets/images/icon.png");
    expect(app.backgroundColor).toBe("#0F0A1A");
    expect(app.userInterfaceStyle).toBe("dark");
    expect(app.android.adaptiveIcon).toEqual({ foregroundImage: "./assets/images/adaptive-icon.png", backgroundColor: "#0F0A1A" });
    expect(app.web.favicon).toBe("./assets/images/favicon.png");
    const splash = app.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-splash-screen")[1];
    expect(splash).toMatchObject({ image: "./assets/images/splash-image.png", imageWidth: 280, backgroundColor: "#0F0A1A" });
  });

  test("the rasterizer refuses curves instead of rendering them wrong", () => {
    expect(() => icons.parsePath("M0 0 C 1 1 2 2 3 3")).toThrow(/Unsupported path command/);
  });
});
