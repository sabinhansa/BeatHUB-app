// The browser has no thumbnail generator, so a hidden video is drawn on a canvas.
const once = (target: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    target.addEventListener(event, () => resolve(), { once: true });
    target.addEventListener("error", () => reject(new Error("The video can't be read")), { once: true });
  });

export async function videoLength(uri: string): Promise<number> {
  const video = document.createElement("video");
  video.preload = "metadata";
  const ready = once(video, "loadedmetadata");
  video.src = uri;
  await ready;
  const { duration } = video;
  video.removeAttribute("src");
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("The video can't be read");
  return duration;
}

export async function grabFrames(_player: unknown, uri: string, times: number[], height: number): Promise<string[]> {
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.preload = "auto";
    const ready = once(video, "loadeddata");
    video.src = uri;
    await ready;
    const canvas = document.createElement("canvas");
    canvas.height = Math.min(height, video.videoHeight);
    canvas.width = Math.round((canvas.height * video.videoWidth) / video.videoHeight);
    const frames: string[] = [];
    for (const time of times) {
      const sought = once(video, "seeked");
      // A seek to where the video already is reports nothing.
      video.currentTime = Math.max(0.001, Math.min(time, video.duration - 0.05));
      await sought;
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL("image/jpeg", 0.7));
    }
    return frames;
  } catch {
    return [];
  } finally {
    video.removeAttribute("src");
  }
}

export const stillAt = async (uri: string, sec: number, height: number): Promise<string | null> => (await grabFrames(null, uri, [sec], height))[0] ?? null;
