import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Linking, Platform } from "react-native";

import type { MusicPlatform, ProfileLinks } from "@/src/types";

export interface PlatformSpec {
  key: MusicPlatform;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Hosts a pasted link may use (lowercase, without `www.`). */
  hosts: string[];
  placeholder: string;
  /** Builds a URL from a bare handle (`kaiyo`, `@kaiyo`), where the platform has handle URLs. */
  fromHandle?: (handle: string) => string;
}

/** The four platforms, in the order the Profile shows them. */
export const PLATFORMS: PlatformSpec[] = [
  { key: "spotify", label: "Spotify", icon: "spotify", hosts: ["open.spotify.com", "spotify.com", "spotify.link"], placeholder: "open.spotify.com/artist/…" },
  { key: "appleMusic", label: "Apple Music", icon: "apple", hosts: ["music.apple.com", "itunes.apple.com", "geo.music.apple.com"], placeholder: "music.apple.com/us/artist/…" },
  {
    key: "soundcloud",
    label: "SoundCloud",
    icon: "soundcloud",
    hosts: ["soundcloud.com", "m.soundcloud.com", "on.soundcloud.com"],
    placeholder: "soundcloud.com/yourname",
    fromHandle: (handle) => `https://soundcloud.com/${handle}`,
  },
  {
    key: "youtube",
    label: "YouTube",
    icon: "youtube",
    hosts: ["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"],
    placeholder: "youtube.com/@yourname",
    fromHandle: (handle) => `https://www.youtube.com/@${handle}`,
  },
];

export const platformSpec = (key: MusicPlatform): PlatformSpec => PLATFORMS.find((spec) => spec.key === key)!;

export type LinkResult = { ok: true; url: string | undefined } | { ok: false; message: string };

const URL_RE = /^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/?#\s]+)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i;
const HANDLE_RE = /^@?([a-z0-9][a-z0-9._-]{1,59})$/i;

/**
 * Forgiving link check (Postel): accepts a pasted profile URL with or without https, `www.`,
 * trailing slashes, tracking query strings or surrounding spaces, a Spotify URI
 * (`spotify:artist:<id>`) and, for SoundCloud and YouTube, a bare handle. Returns the link
 * normalised to https with the query dropped (YouTube keeps `v` and `list`), or a short message.
 * An empty field is valid and clears the link.
 */
export function normalizeMusicLink(platform: MusicPlatform, input: string): LinkResult {
  const spec = platformSpec(platform);
  const raw = input.trim().replace(/\s+/g, "");
  if (!raw) return { ok: true, url: undefined };

  if (platform === "spotify") {
    const uri = raw.match(/^spotify:(artist|album|track|playlist|user|show):([A-Za-z0-9._-]+)$/i);
    if (uri) return { ok: true, url: `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}` };
  }

  if (spec.fromHandle && !raw.includes(".") && !raw.includes("/")) {
    const handle = raw.match(HANDLE_RE);
    if (handle) return { ok: true, url: spec.fromHandle(handle[1]) };
  }

  const match = raw.match(URL_RE);
  if (!match) return { ok: false, message: `Paste your ${spec.label} profile link.` };
  const scheme = (match[1] ?? "https").toLowerCase();
  if (scheme !== "https" && scheme !== "http") return { ok: false, message: `Paste your ${spec.label} profile link.` };
  const host = match[2].toLowerCase().replace(/:\d+$/, "");
  const bare = host.replace(/^www\./, "");
  if (!spec.hosts.includes(bare)) return { ok: false, message: `That isn't a ${spec.label} link.` };

  const path = match[3].replace(/\/+$/, "");
  if (!path && bare !== "youtu.be") return { ok: false, message: `Add the link to your ${spec.label} page, not the home page.` };

  let query = "";
  if (platform === "youtube" && match[4]) {
    const keep = match[4].slice(1).split("&").filter((pair) => /^(v|list)=/.test(pair));
    if (keep.length) query = `?${keep.join("&")}`;
  }
  return { ok: true, url: `https://${host}${path}${query}` };
}

/** The platform's app URL for an https link, where the scheme is known, else null. */
export function appUrlFor(platform: MusicPlatform, url: string): string | null {
  const match = url.match(URL_RE);
  if (!match) return null;
  const path = match[3] ?? "";
  if (platform === "spotify") {
    const parts = path.split("/").filter(Boolean).filter((part) => !/^intl-/.test(part));
    if (parts.length >= 2 && ["artist", "album", "track", "playlist", "user", "show"].includes(parts[0])) return `spotify:${parts[0]}:${parts[1]}`;
    return null;
  }
  if (platform === "youtube") return `youtube://${match[2]}${path}${match[4] ?? ""}`;
  if (platform === "soundcloud") return `soundcloud://${path.replace(/^\//, "")}`;
  return null;
}

/**
 * Opens a music link in the platform's app when it is installed (spotify:, youtube:, soundcloud:),
 * else in the browser over https. Never throws; resolves false when nothing could open it.
 */
export async function openMusicLink(platform: MusicPlatform, url: string): Promise<boolean> {
  const app = Platform.OS === "web" ? null : appUrlFor(platform, url);
  if (app) {
    try {
      if (await Linking.canOpenURL(app)) {
        await Linking.openURL(app);
        return true;
      }
    } catch {
      // Fall through to https.
    }
  }
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** The platforms that have a link, in display order. */
export function linkedPlatforms(links: ProfileLinks | undefined): { spec: PlatformSpec; url: string }[] {
  if (!links) return [];
  return PLATFORMS.flatMap((spec) => (links[spec.key] ? [{ spec, url: links[spec.key] as string }] : []));
}

/** 1234 -> "1,234", 12400 -> "12.4K", 1280000 -> "1.3M". */
export function compactCount(value: number): string {
  if (value < 10000) return value.toLocaleString("en-US");
  if (value < 1_000_000) return `${trimZero((value / 1000).toFixed(value < 100000 ? 1 : 0))}K`;
  return `${trimZero((value / 1_000_000).toFixed(1))}M`;
}

const trimZero = (text: string) => text.replace(/\.0$/, "");
