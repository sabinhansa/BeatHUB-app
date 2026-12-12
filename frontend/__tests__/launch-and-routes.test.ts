import {
  decideLaunch,
  isColdStart,
  launchDestination,
  launchHandoffReady,
  launchMotion,
  markLaunchPlayed,
  resetLaunchStateForTests,
} from "@/src/launch/launchDecision";
import { homeFor, LEGACY_ROUTES, normalizePath, profileRoute, resolveLegacyRoute, roleHome, roleProfile, ROUTES } from "@/src/navigation/routes";

const demoUser = { id: "producer_kaiyo" };

describe("launch decision", () => {
  test.each([
    [true, false, "spin"],
    [true, true, "fade"],
    [false, false, "none"],
    [false, true, "none"],
  ] as const)("cold=%s reduceMotion=%s → %s", (coldStart, reduceMotion, expected) => {
    expect(launchMotion({ coldStart, reduceMotion })).toBe(expected);
  });

  test("a restored session opens Home whatever role it stored (one profile type)", () => {
    expect(launchDestination({ user: demoUser, role: "artist" })).toBe("/artist/feed");
    expect(launchDestination({ user: demoUser, role: "producer" })).toBe("/artist/feed");
    expect(launchDestination({ user: demoUser, role: null })).toBe("/artist/feed");
  });

  test("no session opens Welcome", () => {
    expect(launchDestination({ user: null, role: null })).toBe("/");
    expect(launchDestination({ user: null, role: "artist" })).toBe("/");
  });

  test("motion and destination are independent", () => {
    expect(decideLaunch({ coldStart: true, reduceMotion: true, user: demoUser, role: "producer" })).toEqual({ motion: "fade", destination: "/artist/feed" });
    expect(decideLaunch({ coldStart: false, reduceMotion: false, user: null, role: null })).toEqual({ motion: "none", destination: "/" });
  });

  test("hand-off waits for the restored user's data, not the signed-out snapshot", () => {
    const base = { sessionReady: true, userId: "producer_kaiyo", dataReady: true, loadedUserId: "producer_kaiyo", dataError: null };
    expect(launchHandoffReady(base)).toBe(true);
    expect(launchHandoffReady({ ...base, sessionReady: false })).toBe(false);
    expect(launchHandoffReady({ ...base, loadedUserId: null })).toBe(false); // stale signed-out "ready"
    expect(launchHandoffReady({ ...base, dataReady: false })).toBe(false);
    expect(launchHandoffReady({ ...base, dataReady: false, dataError: "load failed" })).toBe(true);
    expect(launchHandoffReady({ ...base, userId: null, loadedUserId: null })).toBe(true); // Welcome
  });

  test("the launch plays once per process; later mounts are warm", () => {
    resetLaunchStateForTests();
    expect(isColdStart()).toBe(true);
    expect(isColdStart()).toBe(true); // reading does not consume it (StrictMode-safe)
    markLaunchPlayed();
    expect(isColdStart()).toBe(false);
    expect(launchMotion({ coldStart: isColdStart(), reduceMotion: false })).toBe("none");
    resetLaunchStateForTests();
  });
});

describe("route map", () => {
  test("one home and one profile for everybody", () => {
    for (const role of ["artist", "producer", null, undefined] as const) {
      expect(roleHome(role)).toBe(ROUTES.artistFeed);
      expect(roleProfile(role)).toBe(ROUTES.artistProfile);
    }
    expect(homeFor(true)).toBe(ROUTES.artistFeed);
    expect(homeFor(false)).toBe(ROUTES.welcome);
    expect(profileRoute("profile_ada")).toEqual({ pathname: "/profile/[id]", params: { id: "profile_ada" } });
    expect(ROUTES.beatEditor).toBe("/beat-editor");
  });

  test("retired entry screens fold into Welcome and keep a valid preselected role", () => {
    expect(resolveLegacyRoute("/login")).toEqual({ pathname: "/", params: {} });
    expect(resolveLegacyRoute("/login", { role: "producer" })).toEqual({ pathname: "/", params: { role: "producer" } });
    expect(resolveLegacyRoute("/role-select", { role: "admin" })).toEqual({ pathname: "/", params: {} });
    expect(resolveLegacyRoute("/onboarding", { role: "artist" })).toEqual({ pathname: "/", params: {} });
  });

  test("producer Dashboard and Submit map to Profile and the Beat Editor, keeping edit deep links", () => {
    expect(resolveLegacyRoute("/producer/dashboard")).toEqual({ pathname: "/artist/profile", params: {} });
    expect(resolveLegacyRoute("/producer/submit", { id: "beat_42" })).toEqual({ pathname: "/beat-editor", params: { id: "beat_42" } });
    expect(resolveLegacyRoute("/producer/submit", { id: ["beat_7", "x"] })).toEqual({ pathname: "/beat-editor", params: { id: "beat_7" } });
    expect(resolveLegacyRoute("/submit")).toEqual({ pathname: "/beat-editor", params: {} });
  });

  test("the removed producer shell redirects into the one shell, keeping ids and params", () => {
    expect(resolveLegacyRoute("/producer/studio", {}, "producer")).toEqual({ pathname: "/artist/profile", params: {} });
    expect(resolveLegacyRoute("/producer/profile", {}, "producer")).toEqual({ pathname: "/artist/profile", params: {} });
    expect(resolveLegacyRoute("/producer/beat-editor", { id: "beat_01" })).toEqual({ pathname: "/beat-editor", params: { id: "beat_01" } });
    expect(resolveLegacyRoute("/producer/shop")).toEqual({ pathname: "/artist/shop", params: {} });
    expect(resolveLegacyRoute("/producer/shop/listing/Beat_01")).toEqual({ pathname: "/artist/shop/listing/Beat_01", params: {} });
    expect(resolveLegacyRoute("/producer/shop/checkout", { listingId: "pack_x", optionId: "mp3" })).toEqual({ pathname: "/artist/shop/checkout", params: { listingId: "pack_x", optionId: "mp3" } });
    expect(resolveLegacyRoute("/producer/response/resp_01")).toEqual({ pathname: "/response/resp_01", params: {} });
    expect(resolveLegacyRoute("/producer/shopping")).toBeNull();
  });

  test("old unprefixed tab paths map to the namespaced tabs", () => {
    expect(resolveLegacyRoute("/feed")?.pathname).toBe("/artist/feed");
    expect(resolveLegacyRoute("/saved", {}, "artist")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/create", {}, "artist")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/dashboard")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/responses")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/producer/responses")?.pathname).toBe("/artist/profile");
  });

  test("the removed Saved, Create and role-select routes redirect (PM TikTok review)", () => {
    expect(resolveLegacyRoute("/artist/saved")).toEqual({ pathname: "/artist/profile", params: {} });
    expect(resolveLegacyRoute("/artist/create")).toEqual({ pathname: "/artist/profile", params: {} });
    expect(resolveLegacyRoute("/saved", {}, "producer")?.pathname).toBe("/artist/profile");
    // There is no role to pick any more: signed in, role-select opens Profile...
    expect(resolveLegacyRoute("/role-select", { role: "producer" }, "artist")).toEqual({ pathname: "/artist/profile", params: {} });
    // ...signed out, Welcome still honours a valid preselected role.
    expect(resolveLegacyRoute("/role-select", { role: "producer" }, null)).toEqual({ pathname: "/", params: { role: "producer" } });
    expect(resolveLegacyRoute("/post", {}, "artist")?.pathname).toBe("/artist/feed");
  });

  test("legacy paths no longer depend on the stored role", () => {
    expect(resolveLegacyRoute("/profile", {}, "artist")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/profile", {}, "producer")?.pathname).toBe("/artist/profile");
    expect(resolveLegacyRoute("/home", {}, "producer")?.pathname).toBe("/artist/feed");
    // A bare /beat without an id has no item; go home rather than to a broken detail page.
    expect(resolveLegacyRoute("/beat", {}, "artist")?.pathname).toBe("/artist/feed");
  });

  test("paths are normalised (case, trailing slash, query, doubled slashes)", () => {
    expect(normalizePath("/Producer/Dashboard/")).toBe("/producer/dashboard");
    expect(normalizePath("//login?x=1")).toBe("/login");
    expect(normalizePath("feed")).toBe("/feed");
    expect(resolveLegacyRoute("/Login/")?.pathname).toBe("/");
  });

  test("unknown paths are not guessed: route recovery handles them", () => {
    expect(resolveLegacyRoute("/nope")).toBeNull();
    expect(resolveLegacyRoute("/artist/unknown")).toBeNull();
  });

  test("every legacy rule lands on a live route", () => {
    const live = new Set<string>(Object.values(ROUTES));
    for (const path of Object.keys(LEGACY_ROUTES)) {
      for (const role of ["artist", "producer", null] as const) {
        const target = resolveLegacyRoute(path, {}, role);
        expect({ path, role, live: target ? live.has(target.pathname) : false }).toEqual({ path, role, live: true });
      }
    }
  });
});
