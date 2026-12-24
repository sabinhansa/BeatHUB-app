// Private media fetched for this session. A link to a private object needs the session header and
// expires after a minute, so covers and sounds are fetched once and then played from the device:
// looping, seeking and scrolling back never need a new link. Everything is dropped on sign-out.
import { Platform } from "react-native";

import type { MediaRequest } from "@/src/repositories/sandboxRepository";

/** `refused` means the link expired or access ended. `unreachable` means no useful answer came back. */
export class MediaFetchError extends Error {
  constructor(readonly reason: "refused" | "unreachable") {
    super(`media fetch failed: ${reason}`);
    this.name = "MediaFetchError";
  }
}

const MAX_FILES = 60;
const FOLDER = "beathub-media/";

interface Entry {
  file: Promise<string>;
  /** Set once the file is on the device. */
  uri?: string;
}

/** Object paths are unique and never change, so they are safe keys. Oldest first. */
const entries = new Map<string, Entry>();
let session = 0;
let serial = 0;
/** Files a closed app left behind are removed before the first download. */
let emptied: Promise<void> | null = null;

const files = () => import("expo-file-system/legacy");

/** Storage answers a bad, expired or revoked link with a 4xx. Throttling and timeouts are not a refusal. */
function check(status: number) {
  if (status >= 200 && status < 300) return;
  const refused = status >= 400 && status < 500 && status !== 408 && status !== 429;
  throw new MediaFetchError(refused ? "refused" : "unreachable");
}

async function fetchFile(path: string, { uri, headers }: MediaRequest): Promise<string> {
  try {
    if (Platform.OS === "web") {
      const response = await fetch(uri, { headers });
      check(response.status);
      return URL.createObjectURL(await response.blob());
    }
    const { cacheDirectory, deleteAsync, downloadAsync, makeDirectoryAsync } = await files();
    emptied ??= deleteAsync(`${cacheDirectory}${FOLDER}`, { idempotent: true }).catch(() => undefined);
    await emptied;
    const folder = `${cacheDirectory}${FOLDER}${session}/`;
    await makeDirectoryAsync(folder, { intermediates: true });
    serial += 1;
    // Players pick a decoder from the extension.
    const target = `${folder}${serial}.${path.split(".").pop()}`;
    const { status } = await downloadAsync(uri, target, { headers });
    if (status < 200 || status >= 300) await deleteAsync(target, { idempotent: true });
    check(status);
    return target;
  } catch (cause) {
    throw cause instanceof MediaFetchError ? cause : new MediaFetchError("unreachable");
  }
}

function discard(entry: Entry) {
  void entry.file.then(async (uri) => {
    if (Platform.OS === "web") URL.revokeObjectURL(uri);
    else await (await files()).deleteAsync(uri, { idempotent: true });
  }).catch(() => undefined);
}

/** The file on this device, or undefined while it is not here yet. */
export const cachedMedia = (path: string): string | undefined => entries.get(path)?.uri;

/** Fetches a private object once. Callers that ask at the same time share the request. */
export function loadMedia(path: string, request: MediaRequest): Promise<string> {
  const known = entries.get(path);
  if (known) {
    entries.delete(path);
    entries.set(path, known); // most recently used
    return known.file;
  }
  const entry: Entry = { file: fetchFile(path, request) };
  entries.set(path, entry);
  entry.file.then(
    (uri) => { entry.uri = uri; },
    () => { if (entries.get(path) === entry) entries.delete(path); },
  );
  for (const [oldest, old] of entries) {
    if (entries.size <= MAX_FILES) break;
    entries.delete(oldest);
    discard(old);
  }
  return entry.file;
}

/** Sign-out, denial and account switch: nothing private stays on the device. */
export function clearMediaCache(): void {
  if (entries.size === 0) return;
  const ended = session;
  session += 1;
  const old = [...entries.values()];
  entries.clear();
  if (Platform.OS === "web") {
    old.forEach(discard);
    return;
  }
  void files()
    .then(({ cacheDirectory, deleteAsync }) => deleteAsync(`${cacheDirectory}${FOLDER}${ended}/`, { idempotent: true }))
    .catch(() => undefined);
}
