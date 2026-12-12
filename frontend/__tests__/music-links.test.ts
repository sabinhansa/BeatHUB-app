// Lane C: forgiving music link input (Postel) and app-first opening.
import { appUrlFor, compactCount, normalizeMusicLink } from "@/src/components/profile/musicLinks";

describe("normalizeMusicLink", () => {
  test.each([
    ["spotify", "open.spotify.com/artist/abc123/", "https://open.spotify.com/artist/abc123"],
    ["spotify", "https://open.spotify.com/artist/abc123?si=xyz", "https://open.spotify.com/artist/abc123"],
    ["spotify", "spotify:artist:abc123", "https://open.spotify.com/artist/abc123"],
    ["appleMusic", "  music.apple.com/us/artist/nova/123  ", "https://music.apple.com/us/artist/nova/123"],
    ["soundcloud", "http://www.soundcloud.com/kaiyo//", "https://www.soundcloud.com/kaiyo"],
    ["soundcloud", "@kaiyo", "https://soundcloud.com/kaiyo"],
    ["youtube", "youtube.com/@kaiyo?feature=share", "https://youtube.com/@kaiyo"],
    ["youtube", "https://www.youtube.com/watch?v=abc&t=4", "https://www.youtube.com/watch?v=abc"],
    ["youtube", "kaiyo", "https://www.youtube.com/@kaiyo"],
  ] as const)("%s accepts %s", (platform, input, url) => {
    expect(normalizeMusicLink(platform, input)).toEqual({ ok: true, url });
  });

  test("an empty field clears the link", () => {
    expect(normalizeMusicLink("spotify", "   ")).toEqual({ ok: true, url: undefined });
  });

  test("rejects other sites, home pages and other schemes with a short message", () => {
    expect(normalizeMusicLink("spotify", "soundcloud.com/kaiyo")).toEqual({ ok: false, message: "That isn't a Spotify link." });
    expect(normalizeMusicLink("soundcloud", "soundcloud.com/")).toMatchObject({ ok: false });
    expect(normalizeMusicLink("appleMusic", "ftp://music.apple.com/x")).toMatchObject({ ok: false });
    expect(normalizeMusicLink("appleMusic", "kaiyo")).toMatchObject({ ok: false });
  });
});

test("app URLs for known schemes", () => {
  expect(appUrlFor("spotify", "https://open.spotify.com/intl-de/artist/abc")).toBe("spotify:artist:abc");
  expect(appUrlFor("youtube", "https://www.youtube.com/@kaiyo")).toBe("youtube://www.youtube.com/@kaiyo");
  expect(appUrlFor("soundcloud", "https://soundcloud.com/kaiyo")).toBe("soundcloud://kaiyo");
  expect(appUrlFor("appleMusic", "https://music.apple.com/us/artist/x/1")).toBeNull();
});

test("compact counts", () => {
  expect(compactCount(318)).toBe("318");
  expect(compactCount(8230)).toBe("8,230");
  expect(compactCount(12400)).toBe("12.4K");
  expect(compactCount(356000)).toBe("356K");
  expect(compactCount(1280000)).toBe("1.3M");
});
