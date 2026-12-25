// Files the person chose that stay on this device: posts and photos made without a server. Pickers
// hand over a copy in the cache, which the system may empty at any time.
import { copyAsync, documentDirectory, makeDirectoryAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";

import { uuid } from "@/src/utils/uuid";

const FOLDER = "beathub-files/";

/** Copies a file somewhere safe and returns its new address. A browser keeps the address it has. */
export async function keepFile(uri: string, extension: string): Promise<string> {
  if (Platform.OS === "web") return uri;
  await makeDirectoryAsync(`${documentDirectory}${FOLDER}`, { intermediates: true });
  const target = `${documentDirectory}${FOLDER}${uuid()}.${extension}`;
  await copyAsync({ from: uri, to: target });
  return target;
}

/** iOS moves the app's folder on every update, so a stored address is corrected before use. */
export function currentUri(uri: string): string {
  const at = uri.lastIndexOf(`/${FOLDER}`);
  return at < 0 || Platform.OS === "web" ? uri : `${documentDirectory}${uri.slice(at + 1)}`;
}

/** A file on this device needs no link from the server. */
export const isOnDevice = (url: string | null | undefined): url is string => !!url && /^(file|blob|data):/.test(url);
