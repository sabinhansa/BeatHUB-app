// Demo feed content (lane S, Dec 2026). Every post is a social post: media (a session video, or a
// beat over generated artwork), a short caption and, on most posts, one Shop product. The media are
// the owner's real clips and beats (`src/media/catalog.ts`). Captions are plain and short on purpose.
//
// `POST_CONTENT` dresses the existing fixture posts (ids stay stable for tests). `KAIYO_POST_SEEDS`
// are new posts by the demo user that put the owner's beats in the feed, linked to the listings in
// `src/data/ownerListings.ts`. Nothing here imports the fixtures, so the fixtures can import it.
import type { PostMedia } from "@/src/contracts/m1";
import { AUDIO, VIDEO } from "@/src/media/catalog";

export interface PostContent {
  media: PostMedia;
  /** Shop listing id, or null for a post without a product. */
  productId: string | null;
  /** Replaces the fixture caption when set. */
  caption?: string;
}

const video = (asset: { id: string }): PostMedia => ({ kind: "video", assetId: asset.id });
const audio = (asset: { id: string }): PostMedia => ({ kind: "audio", assetId: asset.id });

/** Hand-written content for the first screens of For You, in feed order. Every clip and beat appears here. */
const FEATURED: Record<string, PostContent> = {
  demo_fx_05: { media: video(VIDEO.theyUpset), productId: "beat_fx_23", caption: "They upset. Wrote the hook to Afterglow before the drums were even in." },
  beat_fx_24: { media: video(VIDEO.session0913), productId: "beat_fx_24", caption: "Last Train Out, start to finish in one sitting. Strings first, then the slide." },
  beat_fx_23: { media: video(VIDEO.crankThat), productId: "beat_fx_23", caption: "Afterglow from scratch. Guitar loop, then the 808s." },
  demo_fx_01: { media: audio(AUDIO.contagious), productId: "owner_contagious", caption: "First verse on Contagious by @kaiyo. One take, no edits." },
  beat_fx_22: { media: video(VIDEO.session0521), productId: "preset_omni_pads", caption: "Every pad in this one is from Soft Focus. Patch names are in the bank." },
  beat_fx_21: { media: video(VIDEO.idkItSoundedCool), productId: "beat_fx_21", caption: "idk, it sounded cool at 2am. Still does." },
  demo_fx_12: { media: audio(AUDIO.stepTeam141), productId: "owner_step_team_141", caption: "141 and it still feels laid back. Writing to this tonight." },
  beat_fx_20: { media: video(VIDEO.session0827), productId: "kit_tape_dust", caption: "Drums from Tape Dust, chopped live on the pads." },
  demo_fx_02: { media: audio(AUDIO.doamnaDiriginta), productId: "owner_doamna_diriginta", caption: "This melody has been in my head all week." },
  beat_fx_19: { media: video(VIDEO.swagRespectfully), productId: "beat_fx_19", caption: "Swag, respectfully. Club version is done." },
  beat_fx_18: { media: video(VIDEO.session0521b), productId: "loop_harbor_guitar", caption: "Built the whole thing around the Harbor guitar loop." },
  demo_fx_11: { media: audio(AUDIO.veryMuchBass), productId: null, caption: "Car test. My mirrors are rattling." },
  beat_fx_17: { media: audio(AUDIO.george), productId: "beat_fx_17", caption: "Harbor Lights is in the shop. Golden hour only." },
  beat_fx_16: { media: video(VIDEO.moreBass), productId: "beat_fx_16", caption: "Quiet one tonight. Headphones on." },
  demo_fx_03: { media: video(VIDEO.theyUpset), productId: "vox_hook_pack", caption: "Chopped two of Nadia's hooks into this. Credits in the comments." },
  beat_fx_15: { media: audio(AUDIO.darkForest), productId: "beat_fx_15", caption: "Lazy Sunday loop. Piano is one take." },
  demo_fx_10: { media: audio(AUDIO.swagItOut), productId: "owner_swag_it_out", caption: "Double time on Swag It Out. Who wants the full verse?" },
  beat_fx_14: { media: video(VIDEO.crankThat), productId: "kit_low_end_theory", caption: "Every 808 here is from Low End Theory. Kick is the stock one." },
};

const VIDEO_CYCLE = Object.values(VIDEO);
const AUDIO_CYCLE = Object.values(AUDIO);

/**
 * Content for a fixture post. Featured posts are hand-written; the rest alternate a clip and a beat
 * and link their own listing (a beat) or their source beat (a demo), leaving every fourth bare.
 */
export function contentForFixturePost(id: string, index: number, ownListingId: string): PostContent {
  const featured = FEATURED[id];
  if (featured) return featured;
  const media = index % 2 === 0 ? video(VIDEO_CYCLE[(index / 2) % VIDEO_CYCLE.length]) : audio(AUDIO_CYCLE[((index - 1) / 2) % AUDIO_CYCLE.length]);
  return { media, productId: index % 4 === 3 ? null : ownListingId };
}

export interface KaiyoPostSeed {
  id: string;
  /** Minute and second after 12:00 on Nov 1 2026, placing the post between the fixture posts. */
  at: [number, number];
  title: string;
  caption: string;
  content: PostContent;
  genre: string;
  mood: string;
  bpm: number;
  musicalKey: string | null;
  likes: number;
  saves: number;
}

/** The demo user's own posts. Spread through For You, never in the first three posts. */
export const KAIYO_POST_SEEDS: KaiyoPostSeed[] = [
  { id: "post_kaiyo_01", at: [22, 45], title: "George", caption: "George. Been sitting on this one since the summer.", content: { media: audio(AUDIO.george), productId: "owner_george" }, genre: "Trap", mood: "Dark", bpm: 140, musicalKey: "C# minor", likes: 2310, saves: 402 },
  { id: "post_kaiyo_02", at: [20, 15], title: "More bass", caption: "More bass? More bass.", content: { media: video(VIDEO.moreBass), productId: "owner_very_much_bass" }, genre: "Trap", mood: "Hype", bpm: 150, musicalKey: "F minor", likes: 1874, saves: 296 },
  { id: "post_kaiyo_03", at: [18, 30], title: "Swag It Out", caption: "Swag It Out is up in the shop. Stems come with the trackout.", content: { media: audio(AUDIO.swagItOut), productId: "owner_swag_it_out" }, genre: "Trap", mood: "Hype", bpm: 145, musicalKey: "G minor", likes: 964, saves: 141 },
  { id: "post_kaiyo_04", at: [17, 15], title: "Dark Forest", caption: "Dark Forest. Slow, cold and lots of room for a vocal.", content: { media: audio(AUDIO.darkForest), productId: "owner_dark_forest" }, genre: "Ambient", mood: "Dark", bpm: 72, musicalKey: "D minor", likes: 712, saves: 98 },
  { id: "post_kaiyo_05", at: [15, 15], title: "Custom beats", caption: "Taking two custom beat orders this month. Send me a reference.", content: { media: video(VIDEO.session0913), productId: "svc_custom_beat" }, genre: "Trap", mood: "Dark", bpm: 140, musicalKey: null, likes: 388, saves: 40 },
  { id: "post_kaiyo_06", at: [12, 15], title: "Step Team 141", caption: "Every texture on this one came out of Night Market.", content: { media: audio(AUDIO.stepTeam141), productId: "pack_night_market" }, genre: "Drill", mood: "Gritty", bpm: 141, musicalKey: "A minor", likes: 1203, saves: 187 },
  { id: "post_kaiyo_07", at: [9, 45], title: "Contagious", caption: "Contagious, mastered. Thanks for all the demos on this one.", content: { media: audio(AUDIO.contagious), productId: "owner_contagious" }, genre: "Afrobeat", mood: "Euphoric", bpm: 104, musicalKey: "B♭ major", likes: 845, saves: 120 },
  { id: "post_kaiyo_08", at: [6, 45], title: "Doamna Diriginta", caption: "Doamna Diriginta. Named after my old form teacher.", content: { media: audio(AUDIO.doamnaDiriginta), productId: "owner_doamna_diriginta" }, genre: "Drill", mood: "Melancholy", bpm: 142, musicalKey: "E minor", likes: 530, saves: 77 },
];

/** Profiles the demo user follows out of the box, so Following is not empty. */
export const SEED_FOLLOWING: readonly string[] = ["profile_eli", "profile_bo", "profile_dee"];
