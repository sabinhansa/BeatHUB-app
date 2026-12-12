import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

describe("route files (contract in docs/frontend-architecture.md#route-map)", () => {
  test("one app shell: the tabs live under app/artist and there is no producer shell", () => {
    for (const tab of ["feed", "profile"]) expect(existsSync(join(root, `app/artist/${tab}.tsx`))).toBe(true);
    // Saved and Create are no longer tabs: legacy redirects in src/navigation/routes.ts cover them.
    for (const gone of ["saved", "create"]) expect(existsSync(join(root, `app/artist/${gone}.tsx`))).toBe(false);
    expect(existsSync(join(root, "app/post/[id].tsx"))).toBe(true);
    expect(existsSync(join(root, "app/producer"))).toBe(false);
    expect(existsSync(join(root, "app/beat-editor.tsx"))).toBe(true);
    expect(existsSync(join(root, "app/profile/[id].tsx"))).toBe(true);
    expect(existsSync(join(root, "app/response/[id].tsx"))).toBe(true);
    expect(existsSync(join(root, "app/(artist)/profile.tsx"))).toBe(false);
    expect(existsSync(join(root, "app/(producer)/profile.tsx"))).toBe(false);
  });

  test("retired entry screens and the Submit tab are gone (handled by route recovery)", () => {
    for (const file of ["app/login.tsx", "app/role-select.tsx", "app/onboarding.tsx", "app/producer/dashboard.tsx", "app/producer/submit.tsx"]) {
      expect(existsSync(join(root, file))).toBe(false);
    }
    expect(readFileSync(join(root, "app/+not-found.tsx"), "utf8")).toContain("resolveLegacyRoute");
  });

  test("the shell guards on the session only, never on the stored role", () => {
    const shell = readFileSync(join(root, "app/artist/_layout.tsx"), "utf8");
    expect(shell).toContain("if (!user) return <Redirect href={ROUTES.welcome} />");
    expect(shell).not.toMatch(/role\s*[!=]==/);
  });

  test("no screen or component branches on the artist / producer role", () => {
    const dirs = ["app", "src/components", "src/navigation"];
    const files = dirs.flatMap((dir) =>
      (readdirSync(join(root, dir), { recursive: true }) as string[])
        .map((f) => `${dir}/${f.split("\\").join("/")}`)
        .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("src/components/auth/")),
    );
    const branch = /role\s*[!=]==\s*["'](artist|producer)["']|["'](artist|producer)["']\s*[!=]==\s*role/;
    // Welcome keeps a legacy ?role= link for live auth storage only; it does not change the route.
    const offenders = files.filter((f) => f !== "src/components/welcome/WelcomeScreen.tsx" && branch.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  test("gates admin preview behind a session and the environment flag", () => {
    const admin = readFileSync(join(root, "app/admin.tsx"), "utf8");
    expect(admin).toContain("betaReviewEnabled()");
    expect(admin).toContain("!user");
  });

  test("no screen hard-codes a retired route", () => {
    const files = ["app", "src"].flatMap((dir) =>
      (readdirSync(join(root, dir), { recursive: true }) as string[])
        .map((f) => `${dir}/${f.split("\\").join("/")}`)
        .filter((f) => /\.tsx?$/.test(f)),
    );
    const retired = /["'`]\/(login|role-select|onboarding|producer\/dashboard|producer\/submit|artist\/saved|artist\/create)["'`?]/;
    const offenders = files.filter((f) => f !== "src/navigation/routes.ts" && retired.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});
