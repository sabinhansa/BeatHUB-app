// One unfinished video per person, kept on this device. In a browser it lasts until the page closes,
// because the browser forgets the file.
import { copyAsync, deleteAsync, documentDirectory, getInfoAsync, makeDirectoryAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";
import type { VideoProject } from "@/src/video/edit";

const browserDrafts = new Map<string, VideoProject>();
const keyOf = (userId: string) => `bh.v2.video-draft.${userId}`;
// iOS moves the app's folder on every update, so only the file's name is stored.
const folderOf = (userId: string) => `${documentDirectory}video-drafts/${encodeURIComponent(userId)}/`;
const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "mp4";

export async function saveVideoDraft(userId: string, project: VideoProject): Promise<void> {
  if (Platform.OS === "web") {
    browserDrafts.set(userId, project);
    return;
  }
  const folder = folderOf(userId);
  let name = project.file.uri.startsWith(folder) ? project.file.uri.slice(folder.length) : null;
  const old = await storage.getItem<VideoProject | null>(keyOf(userId), null);
  if (name === null) {
    name = `${Date.now()}.${extensionOf(project.file.name)}`;
    await makeDirectoryAsync(folder, { intermediates: true });
    await copyAsync({ from: project.file.uri, to: folder + name });
  }
  if (!(await storage.setItem(keyOf(userId), { ...project, file: { ...project.file, uri: name } }))) throw new Error("The draft was not stored");
  if (old && old.file.uri !== name) await deleteAsync(folder + old.file.uri, { idempotent: true });
}

/** The unfinished video, or null when there is none or its file is gone. */
export async function loadVideoDraft(userId: string): Promise<VideoProject | null> {
  if (Platform.OS === "web") return browserDrafts.get(userId) ?? null;
  const stored = await storage.getItem<VideoProject | null>(keyOf(userId), null);
  if (!stored) return null;
  const uri = folderOf(userId) + stored.file.uri;
  return (await getInfoAsync(uri)).exists ? { ...stored, file: { ...stored.file, uri } } : null;
}

/** After posting or discarding, and on account deletion. */
export async function dropVideoDraft(userId: string): Promise<void> {
  if (Platform.OS === "web") {
    browserDrafts.delete(userId);
    return;
  }
  await storage.removeItem(keyOf(userId));
  await deleteAsync(folderOf(userId), { idempotent: true });
}
