// Recorded takes kept on this device until they are posted. On a phone each person has their own
// folder. A browser has no such folder, so there a take lasts until the page is closed.
import { Platform } from "react-native";

const browserTakes = new Map<string, string>();
const files = () => import("expo-file-system/legacy");

const folderOf = (userId: string) => `takes/${encodeURIComponent(userId)}/`;

/**
 * Moves a finished recording out of the cache, which the system may empty. Returns a name rather
 * than a full path, because iOS moves the app's folder on every update.
 */
export async function keepTake(userId: string, takeId: string, uri: string): Promise<string> {
  if (Platform.OS === "web") {
    browserTakes.set(`${userId}/${takeId}`, uri);
    return takeId;
  }
  const { documentDirectory, makeDirectoryAsync, moveAsync } = await files();
  const folder = `${documentDirectory}${folderOf(userId)}`;
  const name = `${takeId}.${uri.split(".").pop()}`;
  await makeDirectoryAsync(folder, { intermediates: true });
  await moveAsync({ from: uri, to: folder + name });
  return name;
}

/** Where a kept take is now, or null when it is no longer on this device. */
export async function takeUri(userId: string, name: string): Promise<string | null> {
  if (Platform.OS === "web") return browserTakes.get(`${userId}/${name}`) ?? null;
  const { documentDirectory, getInfoAsync } = await files();
  const uri = `${documentDirectory}${folderOf(userId)}${name}`;
  return (await getInfoAsync(uri)).exists ? uri : null;
}

/** Account deletion: the recordings go too. */
export async function forgetTakes(userId: string): Promise<void> {
  if (Platform.OS === "web") {
    for (const key of [...browserTakes.keys()]) if (key.startsWith(`${userId}/`)) browserTakes.delete(key);
    return;
  }
  const { deleteAsync, documentDirectory } = await files();
  await deleteAsync(`${documentDirectory}${folderOf(userId)}`, { idempotent: true });
}
