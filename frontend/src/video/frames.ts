// Small still pictures from a video, for the strip people trim on and the cover they pick.
import { createVideoPlayer, VideoPlayer } from "expo-video";

const LOAD_TIMEOUT_MS = 6000;
const POLL_MS = 50;

/** How long a video is, in seconds. Rejects when it can't be read. */
export async function videoLength(uri: string): Promise<number> {
  const player = createVideoPlayer({ uri });
  try {
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    while (!(player.duration > 0)) {
      if (Date.now() > deadline || player.status === "error") throw new Error("The video can't be read");
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    return player.duration;
  } finally {
    player.release();
  }
}

/** Resolves with picture addresses, in order. Empty when this build can't make them: the strip then shows plain blocks. */
export async function grabFrames(player: VideoPlayer, _uri: string, times: number[], height: number): Promise<string[]> {
  try {
    // Loaded here, so an app built before this module was added still opens the editor.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ImageManipulator, SaveFormat } = require("expo-image-manipulator") as typeof import("expo-image-manipulator");
    const stills = await player.generateThumbnailsAsync(times, { maxHeight: height });
    return await Promise.all(stills.map(async (still) => {
      const image = await ImageManipulator.manipulate(still).renderAsync();
      return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 })).uri;
    }));
  } catch {
    return [];
  }
}

/** One still from a file nothing is playing. Null when this build can't make it. */
export async function stillAt(uri: string, sec: number, height: number): Promise<string | null> {
  const player = createVideoPlayer({ uri });
  try {
    return (await grabFrames(player, uri, [sec], height))[0] ?? null;
  } finally {
    player.release();
  }
}
