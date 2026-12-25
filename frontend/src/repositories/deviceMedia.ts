// Posting without a server: the offline demo keeps files and posts on this device. It answers like
// the real thing (`SandboxMedia`), but converts nothing: a post plays the file as it was picked.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import type { Beat, Demo, MediaRef, Post } from "@/src/contracts/m1";
import { currentUri, keepFile } from "@/src/media/deviceFiles";
import type { LocalFile } from "@/src/media/files";
import type { NewBeatPost, NewDemoPost, SandboxMedia, UploadedFiles, UploadKind, UploadOptions } from "@/src/repositories/mediaUploads";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { stillAt } from "@/src/video/frames";

/** The height of the picture shown before a video plays. */
const COVER_PIXELS = 1280;
const KEY = "beathub:device-posts:v1";

export interface DeviceMedia extends SandboxMedia {
  /** Every post made on this device, newest first. */
  posts(): Promise<Post[]>;
}

const extensionOf = ({ name, mimeType }: LocalFile) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? mimeType.split("/").pop() ?? "bin";

function relocate<Item extends Post>(post: Item): Item {
  const fix = <Ref extends MediaRef>(ref: Ref): Ref => ({ ...ref, url: ref.url && currentUri(ref.url) });
  return {
    ...post,
    audio: fix(post.audio),
    cover: post.cover && fix(post.cover),
    ...(post.video ? { video: fix(post.video) } : {}),
    ...(post.poster ? { poster: fix(post.poster) } : {}),
  };
}

export function createDeviceMedia(): DeviceMedia {
  /** How each take was recorded, by the path of its file. It is mixed while playing. */
  const takes = new Map<string, NonNullable<Demo["voiceOver"]>>();
  let loaded: Promise<Post[]> | null = null;
  const all = () => (loaded ??= AsyncStorage.getItem(KEY).then(
    (text) => (text ? (JSON.parse(text) as Post[]).map(relocate) : []),
  ).catch(() => []));

  const store = async (posts: Post[]) => {
    // A browser's file addresses end with the page, so there the posts do too.
    if (Platform.OS !== "web") await AsyncStorage.setItem(KEY, JSON.stringify(posts));
    loaded = Promise.resolve(posts);
  };

  const add = async (post: Post): Promise<Post> => {
    const posts = await all();
    const known = posts.find((item) => item.id === post.id);
    if (known) return known;
    await store([post, ...posts]);
    return post;
  };

  const base = ({ rights: _rights, ...input }: NewBeatPost | NewDemoPost, author: Post["author"] | undefined) => {
    if (!author) throw new SandboxRepositoryError("forbidden");
    const { video, cover, ...rest } = input;
    return {
      ...rest,
      author,
      createdAt: new Date().toISOString(),
      cover: cover ?? null,
      counts: { likes: 0, saves: 0, demos: 0, comments: 0 },
      viewer: { liked: false, saved: false },
      // The picture's size travels with the file, see `upload`.
      ...(video ? { video: video.video as Post["video"], poster: video.poster } : {}),
    };
  };

  return {
    posts: all,
    async upload<Kind extends UploadKind>({ kind, file, options, onProgress }: { kind: Kind; file: LocalFile; options: UploadOptions<Kind>; onProgress?: (fraction: number) => void }) {
      const url = await keepFile(file.uri, extensionOf(file));
      const still = kind === "video" ? await stillAt(url, (options as UploadOptions<"video">).coverSec ?? 0, COVER_PIXELS).catch(() => null) : null;
      const cover = still && (await keepFile(still, "jpg"));
      onProgress?.(1);
      const ref: MediaRef = { path: url, url, contentType: file.mimeType, bytes: file.bytes ?? 0, durationSec: file.durationSec ?? null };
      const files = (): UploadedFiles<UploadKind> => {
        switch (kind) {
          case "master": {
            const { previewLengthSec } = options as UploadOptions<"master">;
            return { master: ref, ...(file.mimeType === "application/zip" ? {} : { preview: { ...ref, durationSec: file.durationSec ?? previewLengthSec } }) };
          }
          case "take": {
            const { leadMs, withBeat } = options as UploadOptions<"take">;
            takes.set(ref.path, { leadMs, withBeat });
            return { audio: ref };
          }
          case "video": {
            const cut = { ...ref, durationSec: (options as UploadOptions<"video">).lengthSec ?? ref.durationSec };
            return {
              video: { ...cut, width: file.width ?? 9, height: file.height ?? 16 } as MediaRef,
              poster: { ...ref, path: `${ref.path}#poster`, url: cover, contentType: "image/jpeg", durationSec: null },
              audio: cut,
            };
          }
          case "avatar": return { avatar: ref };
          default: return { cover: ref };
        }
      };
      return files() as UploadedFiles<Kind>;
    },
    async linkListing(postId, listingId) {
      const posts = await all();
      const post = posts.find((item) => item.id === postId);
      if (!post) throw new SandboxRepositoryError("not_found");
      const linked = { ...post, productId: listingId };
      await store(posts.map((item) => (item.id === postId ? linked : item)));
      return linked;
    },
    postBeat: async (input, author) => add({ ...base(input, author), kind: "beat" } as Beat),
    postDemo: async (input, author) => {
      const voiceOver = takes.get(input.audio.path);
      return add({ ...base(input, author), kind: "demo", ...(voiceOver ? { voiceOver } : {}) } as Demo);
    },
  };
}
