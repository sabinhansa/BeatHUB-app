// Public profile details for the fictional creators in the fixtures (lane U). Everybody has the same
// kind of profile: anyone can post beats and demos and sell in the Shop. Names and handles come from
// the feed and Shop fixtures; this adds the header details. Links are plausible examples only.
import type { ProfileDetails } from "@/src/types";

export const PROFILE_DETAILS: Record<string, ProfileDetails> = {
  profile_ada: {
    handle: "@adanightshift",
    bio: "Berlin. Trap, ambient and house at night, toplines in the morning. Stems on request.",
    followers: 3100,
    following: 221,
    plays: 184000,
    links: { spotify: "https://open.spotify.com/artist/0adaNightshiftDemo", soundcloud: "https://soundcloud.com/adanightshift" },
  },
  profile_bo: {
    handle: "@boriley",
    bio: "Rapper from Leeds. Writing every day, recording over whatever hits.",
    followers: 1840,
    following: 402,
    plays: 61200,
    links: { spotify: "https://open.spotify.com/artist/0boRileyDemo", youtube: "https://www.youtube.com/@boriley" },
  },
  profile_cy: {
    handle: "@cylane",
    bio: "Singer. Soft R&B, harmonies stacked to the ceiling.",
    followers: 2650,
    following: 310,
    plays: 97400,
    links: { appleMusic: "https://music.apple.com/us/artist/cy-lane/1600000002" },
  },
  profile_dex: {
    handle: "@dexkairo",
    bio: "Toronto. Lo-fi and boom bap, recorded to tape first.",
    followers: 2400,
    following: 156,
    plays: 143000,
    links: { soundcloud: "https://soundcloud.com/dexkairo" },
  },
  profile_eli: {
    handle: "@elimarlowe",
    bio: "Lagos. Ambient, afrobeat and phonk. Bulk deals all year.",
    followers: 4800,
    following: 280,
    plays: 226000,
    links: { spotify: "https://open.spotify.com/artist/0eliMarloweDemo", youtube: "https://www.youtube.com/@elimarlowe" },
  },
  profile_dee: {
    handle: "@deeokafor",
    bio: "Singer and songwriter. Afro R&B, mostly first takes.",
    followers: 3920,
    following: 512,
    plays: 128000,
    links: { spotify: "https://open.spotify.com/artist/0deeOkaforDemo", appleMusic: "https://music.apple.com/us/artist/dee-okafor/1600000003" },
  },
  producer_veyra: { bio: "Rage and boom bap from a basement in Detroit.", followers: 9200, following: 188, plays: 402000, links: { soundcloud: "https://soundcloud.com/veyra-beats" } },
  producer_lumen: { bio: "London. Bright pop, pluggnb and afro grooves. Every kit is tested in real sessions.", followers: 26100, following: 340, plays: 1910000, links: { spotify: "https://open.spotify.com/artist/0lumenDemo", youtube: "https://www.youtube.com/@lumenbeats" } },
  producer_mojo: { bio: "Long Beach. West coast bounce and late night R&B.", followers: 7400, following: 97, plays: 288000, links: { soundcloud: "https://soundcloud.com/mojo-bounce" } },
  producer_nadia: { bio: "Nashville session singer. Clean, dry vocals ready to chop.", followers: 5600, following: 233, plays: 174000, links: { appleMusic: "https://music.apple.com/us/artist/nadia-rae/1600000004" } },
  producer_hollis: { bio: "New York mix and master engineer. 400+ released records.", followers: 11200, following: 120, plays: 0, links: {} },
  producer_lowfield: { bio: "Melbourne sound designer. Drum kits, presets and MIDI for fast sessions.", followers: 21300, following: 64, plays: 655000, links: { youtube: "https://www.youtube.com/@lowfield" } },
};
