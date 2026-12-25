// The browser has no thumbnail generator, so a hidden video is drawn on a canvas.
const once = (target: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    target.addEventListener(event, () => resolve(), { once: true });
    target.addEventListener("error", () => reject(new Error("The video can't be read")), { once: true });
  });

export async function grabFrames(_player: unknown, uri: string, times: number[], height: number): Promise<string[]> {
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.preload = "auto";
    video.src = uri;
    await once(video, "loadeddata");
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
