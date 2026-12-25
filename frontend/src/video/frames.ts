// Small still pictures from a video, for the strip people trim on and the cover they pick.
import type { VideoPlayer } from "expo-video";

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
