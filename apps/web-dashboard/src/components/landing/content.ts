// Sample posts and prices from the app's demo (frontend/src/data). The music is real.

export type Cover = "disc" | "rain" | "slope" | "dots";

export interface Post {
  id: string;
  creator: string;
  caption: string;
  product: string;
  price: string;
  cover: Cover;
  media:
    | { kind: "video"; src: string; poster: string; wide?: boolean }
    | { kind: "beat"; src: string; pulse: readonly number[] };
}

/** Loudness of the Contagious clip in 120 steps, 0 to 100. */
export const CONTAGIOUS_PEAKS = [
  65, 64, 85, 51, 54, 80, 70, 92, 55, 57, 58, 54, 95, 63, 52, 76, 66, 52, 89,
  55, 59, 67, 93, 52, 53, 76, 75, 94, 54, 58, 72, 82, 51, 54, 52, 66, 82, 53,
  86, 54, 56, 68, 88, 53, 58, 56, 91, 95, 62, 56, 51, 67, 95, 56, 53, 51, 41,
  36, 43, 42, 37, 56, 91, 58, 58, 54, 95, 95, 61, 63, 60, 100, 59, 61, 58, 53,
  95, 58, 88, 66, 57, 69, 93, 59, 62, 59, 98, 94, 65, 68, 58, 67, 95, 60, 57,
  53, 91, 57, 78, 80, 62, 72, 94, 61, 62, 57, 92, 91, 64, 62, 59, 97, 61, 56,
  56, 53, 95, 60, 69, 88,
] as const;
export const CONTAGIOUS_SECONDS = 18.46;

/** The George clip is 14 bars at 140 BPM, so its pulse is simply the beat. */
const GEORGE_PULSE = Array.from({ length: 224 }, (_, i) =>
  i % 4 === 0 ? 100 : i % 4 === 1 ? 70 : 50,
);

export const POSTS: readonly Post[] = [
  {
    id: "contagious",
    creator: "Kaiyo",
    caption: "Contagious, mastered. Thanks for all the demos on this one.",
    product: "Contagious",
    price: "From $34.99",
    cover: "disc",
    media: {
      kind: "beat",
      src: "/landing/contagious.mp3",
      pulse: CONTAGIOUS_PEAKS,
    },
  },
  {
    id: "last-train-out",
    creator: "Eli Marlowe",
    caption:
      "Last Train Out, start to finish in one sitting. Strings first, then the slide.",
    product: "Last Train Out",
    price: "From $29.99",
    cover: "dots",
    media: {
      kind: "video",
      src: "/landing/last-train-out.mp4",
      poster: "/landing/last-train-out.jpg",
    },
  },
  {
    id: "george",
    creator: "Kaiyo",
    caption: "George. Been sitting on this one since the summer.",
    product: "George",
    price: "From $34.99",
    cover: "rain",
    media: { kind: "beat", src: "/landing/george.mp3", pulse: GEORGE_PULSE },
  },
  {
    id: "afterglow",
    creator: "Cy Lane",
    caption:
      "They upset. Wrote the hook to Afterglow before the drums were even in.",
    product: "Afterglow",
    price: "From $19.99",
    cover: "slope",
    media: {
      kind: "video",
      src: "/landing/afterglow.mp4",
      poster: "/landing/afterglow.jpg",
      wide: true,
    },
  },
];

export interface Tier {
  id: string;
  name: string;
  files: string;
  price: number;
  terms: readonly { text: string; included: boolean }[];
}

const yes = (text: string) => ({ text, included: true });
const no = (text: string) => ({ text, included: false });

export const TIERS: readonly Tier[] = [
  {
    id: "basic",
    name: "Basic MP3 lease",
    files: "MP3",
    price: 34.99,
    terms: [
      yes("50,000 streams"),
      yes("1 music video"),
      no("No radio"),
      no("No stems"),
    ],
  },
  {
    id: "premium",
    name: "Premium WAV lease",
    files: "MP3, WAV",
    price: 59.99,
    terms: [
      yes("250,000 streams"),
      yes("1 music video"),
      yes("Radio and 10 paid shows"),
      no("No stems"),
    ],
  },
  {
    id: "trackout",
    name: "Trackout with stems",
    files: "MP3, WAV, stems",
    price: 119.99,
    terms: [
      yes("500,000 streams"),
      yes("2 music videos"),
      yes("Radio and 50 paid shows"),
      yes("Every stem"),
    ],
  },
  {
    id: "exclusive",
    name: "Exclusive rights",
    files: "MP3, WAV, stems",
    price: 959.99,
    terms: [
      yes("Unlimited streams and videos"),
      yes("Every stem"),
      yes("Nobody else can buy it after you"),
      yes("No credit needed"),
    ],
  },
];
