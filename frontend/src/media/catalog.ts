// Real demo media supplied by the owner (Dec 2026). Bundled with the app so the demo works offline.
// Audio: owner beats, MP3 128k. Video: owner session clips (mostly beats being built in the DAW), H.264 30 fps at 540x960 (portrait)
// or 960x604 (landscape), 2 s keyframes, AAC 112k, faststart: light enough to start fast on a tab switch.
// Landscape clips must be shown letterboxed (contain-fit on black) inside the portrait feed card.

export type MediaKind = "audio" | "video";

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  /** Metro asset module, or a file the person picked (pass to expo-audio `useAudioPlayer` / expo-video `useVideoPlayer`). */
  source: number | { uri: string };
  /** Poster frame for video (first second). */
  poster?: number;
  durationSec: number;
  /** Set when the file is on the server: the id to ask for a playable link. `source` is unused then. */
  remoteId?: string;
  /** Pixel size of video; audio has none. */
  width?: number;
  height?: number;
  /** Owner's original file name, for reference only. */
  original: string;
}

export const AUDIO = {
  george: { id: "a_george", kind: "audio", source: require("../../assets/media/audio/george.mp3"), durationSec: 96.0, original: "GEORGE 1.wav" },
  darkForest: { id: "a_dark_forest", kind: "audio", source: require("../../assets/media/audio/dark-forest.mp3"), durationSec: 59.2, original: "dark forest.wav" },
  contagious: { id: "a_contagious", kind: "audio", source: require("../../assets/media/audio/contagious.mp3"), durationSec: 38.4, original: "wa contagious master.wav" },
  veryMuchBass: { id: "a_very_much_bass", kind: "audio", source: require("../../assets/media/audio/very-much-bass.mp3"), durationSec: 29.5, original: "VERY MUCH BASS more bass.wav" },
  stepTeam141: { id: "a_step_team_141", kind: "audio", source: require("../../assets/media/audio/step-team-141.mp3"), durationSec: 26.8, original: "sstep team shit 141 tt.wav" },
  doamnaDiriginta: { id: "a_doamna_diriginta", kind: "audio", source: require("../../assets/media/audio/doamna-diriginta.mp3"), durationSec: 64.5, original: "doamna diriginta.wav" },
  swagItOut: { id: "a_swag_it_out", kind: "audio", source: require("../../assets/media/audio/swag-it-out.mp3"), durationSec: 42.2, original: "swag it out.wav" },
} satisfies Record<string, MediaAsset>;

const v = (id: string, file: string, durationSec: number, width: number, height: number, original: string): MediaAsset => ({
  id, kind: "video", durationSec, width, height, original,
  source: VIDEO_SOURCES[file], poster: POSTER_SOURCES[file],
});

// Static requires (Metro needs literal paths).
const VIDEO_SOURCES: Record<string, number> = {
  "crank-that": require("../../assets/media/video/crank-that.mp4"),
  "idk-it-sounded-cool": require("../../assets/media/video/idk-it-sounded-cool.mp4"),
  "more-bass": require("../../assets/media/video/more-bass.mp4"),
  "session-0521": require("../../assets/media/video/session-0521.mp4"),
  "session-0521b": require("../../assets/media/video/session-0521b.mp4"),
  "session-0827": require("../../assets/media/video/session-0827.mp4"),
  "session-0913": require("../../assets/media/video/session-0913.mp4"),
  "swag-respectfully": require("../../assets/media/video/swag-respectfully.mp4"),
  "they-upset": require("../../assets/media/video/they-upset.mp4"),
};
const POSTER_SOURCES: Record<string, number> = {
  "crank-that": require("../../assets/media/poster/crank-that.jpg"),
  "idk-it-sounded-cool": require("../../assets/media/poster/idk-it-sounded-cool.jpg"),
  "more-bass": require("../../assets/media/poster/more-bass.jpg"),
  "session-0521": require("../../assets/media/poster/session-0521.jpg"),
  "session-0521b": require("../../assets/media/poster/session-0521b.jpg"),
  "session-0827": require("../../assets/media/poster/session-0827.jpg"),
  "session-0913": require("../../assets/media/poster/session-0913.jpg"),
  "swag-respectfully": require("../../assets/media/poster/swag-respectfully.jpg"),
  "they-upset": require("../../assets/media/poster/they-upset.jpg"),
};

/** Landscape clips (960x604) are DAW screen recordings; portrait clips are phone captures. */
export const VIDEO = {
  crankThat: v("v_crank_that", "crank-that", 23.2, 960, 604, "crank that.mp4"),
  idkItSoundedCool: v("v_idk", "idk-it-sounded-cool", 38.4, 960, 604, "idk it sounded cool.mov"),
  moreBass: v("v_more_bass", "more-bass", 31.0, 540, 960, "more bass?.mov"),
  session0521: v("v_0521", "session-0521", 37.1, 540, 960, "0521.mp4"),
  session0521b: v("v_0521b", "session-0521b", 37.1, 540, 960, "0521(3).mp4"),
  session0827: v("v_0827", "session-0827", 26.5, 540, 960, "0827(3).mp4"),
  session0913: v("v_0913", "session-0913", 51.2, 540, 960, "0913.mp4"),
  swagRespectfully: v("v_swag_respectfully", "swag-respectfully", 39.4, 960, 604, "swag respectfully.mov"),
  theyUpset: v("v_they_upset", "they-upset", 37.2, 960, 604, "they upset.mov"),
} satisfies Record<string, MediaAsset>;

export const ALL_MEDIA: MediaAsset[] = [...Object.values(AUDIO), ...Object.values(VIDEO)];
export const mediaById = (id: string | null | undefined): MediaAsset | undefined => ALL_MEDIA.find((m) => m.id === id);
export const isLandscape = (m: MediaAsset) => !!m.width && !!m.height && m.width > m.height;
