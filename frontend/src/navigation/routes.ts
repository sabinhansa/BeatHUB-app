// The frozen route contract for the Night Volt redesign (issue 32). Screens navigate with these
// helpers instead of string literals so later tasks can move a screen without breaking links.
// The full table, including who owns each route, is in docs/frontend-architecture.md#route-map.

import type { LegalPageName } from "@/src/legal/content";
import type { Role } from "@/src/types";

export const ROUTES = {
  welcome: "/",
  /** Artist Home (the feed). */
  artistFeed: "/artist/feed",
  /** Your Profile. Holds Posts, Shop, Saved, Purchases, drafts and settings. */
  artistProfile: "/artist/profile",
  /** Profile settings: photo, name, handle, bio, music links. Pushed over the tabs. */
  profileSettings: "/profile-settings",
  /** Beat Editor, pushed over the tabs from the Create menu or a beat draft. */
  beatEditor: "/beat-editor",
  /** Pick a beat to record over: the first step of Create > Record a demo. */
  pickBeat: "/record",
  /** Film or pick a video, finish it and post it. Opens over the tabs from the Create menu or a beat. */
  newVideo: "/new-video",
  /** Likes, comments, offers and sales. Pushed over the tabs from the bell in Messages. */
  notifications: "/notifications",
  /** Search posts and people, or browse what is trending. Opened from the feed. */
  search: "/search",
  betaReview: "/admin",
  /** Live mode only (issue 42): email, code and first-time profile. Fixture mode never opens them. */
  signIn: "/sign-in",
  code: "/code",
  createProfile: "/create-profile",
  /** Live mode only: sign-in details, sign out everywhere and account deletion. */
  account: "/account",
  deleteAccount: "/delete-account",
  /** Blocked people, decisions about the viewer, their data, and the legal pages. */
  safety: "/safety",
  blockedPeople: "/blocked",
  /** Live mode only: moderation decisions about the viewer, and appeals. */
  decisions: "/decisions",
  /** Live mode only: payout setup and sales. Stripe returns to this path. */
  payouts: "/payouts",
} as const;

export type AppPath = (typeof ROUTES)[keyof typeof ROUTES] | `/beat/${string}` | `/record/${string}` | `/demo/${string}` | `/post/${string}` | `/response/${string}` | `/profile/${string}` | `/legal/${string}`;

export interface RouteTarget {
  pathname: string;
  params?: Record<string, string>;
}

export const beatRoute = (id: string): RouteTarget => ({ pathname: "/beat/[id]", params: { id } });
export const recordRoute = (id: string): RouteTarget => ({ pathname: "/record/[id]", params: { id } });
export const demoRoute = (id: string): RouteTarget => ({ pathname: "/demo/[id]", params: { id } });
/** Post details for a feed post (beat or demo), opened from the post hub or Profile > Saved. */
export const postRoute = (id: string): RouteTarget => ({ pathname: "/post/[id]", params: { id } });
/** Beat Editor. Without an id it creates a new draft; with one it edits that beat. */
export const beatEditorRoute = (id?: string): RouteTarget => ({ pathname: ROUTES.beatEditor, params: id ? { id } : {} });

/** A new video, on this beat when one is given. */
export const newVideoRoute = (beatId?: string): RouteTarget => ({ pathname: ROUTES.newVideo, params: beatId ? { beatId } : {} });

/** One response (demo) on one of your beats. */
export const responseRoute = (id: string): RouteTarget => ({ pathname: "/response/[id]", params: { id } });
/** Anyone's public Profile, read-only, with Follow and Message. `arrived`: a swipe already brought it on screen. */
export const profileRoute = (id: string, arrived = false): RouteTarget => ({ pathname: "/profile/[id]", params: arrived ? { id, arrived: "1" } : { id } });
/** One of the legal texts. Open to everyone, also before sign-in. */
export const legalRoute = (page: LegalPageName): RouteTarget => ({ pathname: "/legal/[page]", params: { page } });
/** A conversation with one profile (the Messages tab owns the screen). */
export const messagesWithPath = (profileId: string) => `/artist/messages/with/${encodeURIComponent(profileId)}`;

/**
 * Everybody has the same kind of profile and the same app shell, so every signed-in user lands on
 * Home. The stored role is kept only for live auth; it no longer picks a shell. The argument is
 * accepted for older callers and ignored.
 */
export function roleHome(_role?: Role | null): typeof ROUTES.artistFeed {
  return ROUTES.artistFeed;
}

/** Your own Profile, whatever the stored role. */
export function roleProfile(_role?: Role | null): typeof ROUTES.artistProfile {
  return ROUTES.artistProfile;
}

/** Home when signed in, Welcome when not. */
export function homeFor(signedIn: boolean): typeof ROUTES.artistFeed | typeof ROUTES.welcome {
  return signedIn ? ROUTES.artistFeed : ROUTES.welcome;
}

type LegacyRule = {
  /** Fixed replacement, or one that depends on whether someone is signed in. */
  to: string | ((role: Role | null) => string);
  /** Query params carried over to the replacement (deep-link ids, preselected role). */
  keep?: readonly string[];
};

/**
 * Retired routes and where they now lead. Covers the pre-#32 entry screens, the producer
 * Dashboard and Submit tab, and the unprefixed paths the old `(artist)`/`(producer)` groups served.
 */
export const LEGACY_ROUTES: Readonly<Record<string, LegacyRule>> = {
  "/login": { to: ROUTES.welcome, keep: ["role"] },
  // There is one profile type now; role-select only means something to Welcome when signed out.
  "/role-select": { to: (role) => (role ? ROUTES.artistProfile : ROUTES.welcome), keep: ["role"] },
  "/onboarding": { to: ROUTES.welcome },
  "/welcome": { to: ROUTES.welcome, keep: ["role"] },
  "/home": { to: ROUTES.artistFeed },
  // The producer shell is gone: Studio folded into Profile (drafts, Your store, Post a beat).
  "/producer": { to: ROUTES.artistProfile },
  "/producer/studio": { to: ROUTES.artistProfile },
  "/producer/profile": { to: ROUTES.artistProfile },
  "/producer/beat-editor": { to: ROUTES.beatEditor, keep: ["id"] },
  "/producer/dashboard": { to: ROUTES.artistProfile },
  "/producer/submit": { to: ROUTES.beatEditor, keep: ["id"] },
  "/dashboard": { to: ROUTES.artistProfile },
  "/studio": { to: ROUTES.artistProfile },
  "/submit": { to: ROUTES.beatEditor, keep: ["id"] },
  "/responses": { to: ROUTES.artistProfile },
  "/producer/responses": { to: ROUTES.artistProfile },
  "/feed": { to: ROUTES.artistFeed },
  // Saved and Create are no longer tabs (PM TikTok review): both live in Profile.
  "/artist/saved": { to: ROUTES.artistProfile },
  "/artist/create": { to: ROUTES.artistProfile },
  "/saved": { to: ROUTES.artistProfile },
  "/create": { to: ROUTES.artistProfile },
  "/profile": { to: ROUTES.artistProfile },
  "/beat": { to: ROUTES.artistFeed },
  "/demo": { to: ROUTES.artistFeed },
  "/post": { to: ROUTES.artistFeed },
};

/**
 * Retired path prefixes whose remainder carries over (an id, a nested Shop path). Old producer
 * links into the Shop and responses keep working in the one shell.
 */
const LEGACY_PREFIXES: readonly (readonly [string, string])[] = [
  ["/producer/shop", "/artist/shop"],
  ["/producer/response/", "/response/"],
];

export function normalizePath(pathname: string): string {
  const path = (pathname.split(/[?#]/)[0] || "/").toLowerCase().replace(/\/{2,}/g, "/");
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

/**
 * Maps a retired path to its replacement, keeping the params listed for it. Returns null when the
 * path is not a known legacy route, in which case the caller shows route recovery.
 */
export function resolveLegacyRoute(
  pathname: string,
  params: Record<string, string | string[] | undefined> = {},
  role: Role | null = null,
): RouteTarget | null {
  const normalized = normalizePath(pathname);
  const rule = LEGACY_ROUTES[normalized];
  if (!rule) {
    const prefix = LEGACY_PREFIXES.find(([from]) => normalized === from || normalized.startsWith(from.endsWith("/") ? from : `${from}/`));
    if (!prefix) return null;
    // Keep the original casing of ids in the remainder.
    const raw = (pathname.split(/[?#]/)[0] || "/").replace(/\/{2,}/g, "/").replace(/\/+$/, "");
    const rest = raw.slice(prefix[0].length);
    const kept: Record<string, string> = {};
    for (const [key, value] of Object.entries(params)) {
      const single = Array.isArray(value) ? value[0] : value;
      if (typeof single === "string" && single.length > 0) kept[key] = single;
    }
    return { pathname: `${prefix[1]}${rest}`, params: kept };
  }
  const target = typeof rule.to === "function" ? rule.to(role) : rule.to;
  const kept: Record<string, string> = {};
  for (const key of rule.keep ?? []) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    // A preselected role only means something to Welcome.
    if (key === "role" && (target !== ROUTES.welcome || (value !== "artist" && value !== "producer"))) continue;
    if (typeof value === "string" && value.length > 0) kept[key] = value;
  }
  return { pathname: target, params: kept };
}
