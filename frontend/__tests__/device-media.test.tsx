// Posting without a server: the offline demo keeps real files and posts on the device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { usePostBeat } from "@/src/components/producer/usePostBeat";
import type { Demo as DemoPost } from "@/src/contracts/m1";
import { audioFor } from "@/src/data/shopPricing";
import { postAsset } from "@/src/feed/postMedia";
import { loadPostFile, streamPostFile } from "@/src/feed/postFiles";
import { useFeedLane } from "@/src/hooks/useFeedLane";
import type { LocalFile } from "@/src/media/files";
import { createDeviceMedia } from "@/src/repositories/deviceMedia";
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import type { NewDemoPost } from "@/src/repositories/mediaUploads";
import { AppProvider, DEMO_USER, useApp } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import type { BeatDraftInput, Demo } from "@/src/types";

jest.mock("@/src/media/takes", () => ({ ...jest.requireActual("@/src/media/takes"), takeUri: jest.fn(async () => "file:///takes/one.m4a") }));

const ME = { id: "producer_kaiyo", handle: "kaiyo", displayName: "Kaiyo", avatar: null };
const sound: LocalFile = { uri: "file:///cache/Night drive.wav", name: "Night drive.wav", mimeType: "audio/wav", bytes: 10, durationSec: 90 };
const NOTHING = { getPost: jest.fn(), mediaRequest: jest.fn() };
const RIGHTS = { samples: "none", details: null } as const;

async function signedIn() {
  const sandbox = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_ada" }, device: createDeviceMedia() });
  const wrapper = ({ children }: { children: React.ReactNode }) => <AppProvider><DataProvider sandbox={sandbox}>{children}</DataProvider></AppProvider>;
  const view = renderHook(() => ({ data: useData(), app: useApp(), beat: usePostBeat(), drops: useFeedLane("drops") }), { wrapper });
  await act(async () => { view.result.current.app.loginAs(DEMO_USER, "producer"); });
  await waitFor(() => expect(view.result.current.data.loadedUserId).toBe(DEMO_USER.id));
  await waitFor(() => expect(view.result.current.drops.status).toBe("ready"));
  return view;
}

beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); });

test("a beat posts the picked file, tops Drops at once, and sells in the Shop with the same sound", async () => {
  const view = await signedIn();
  const form = { title: "Night drive", genre: "Trap", mood: "Dark", bpm: "140", key: "F minor", tags: "808", description: "", price: "", licenseType: "Premium Lease", coverAdded: true, audioAdded: true, rightsConfirmed: true } as BeatDraftInput;
  const files = { sound: { file: sound, track: null }, cover: null, video: null, previewStartSec: 20, previewLengthSec: 30 };
  const options = { freeDownload: false, offersEnabled: false, bulkDeal: false, exclusiveAvailable: false };
  await act(async () => { await view.result.current.beat.post(form, files, { licenses: [], options }, RIGHTS); });
  expect(view.result.current.beat.error).toBeNull();

  const top = view.result.current.drops.posts[0];
  expect(top).toMatchObject({ kind: "beat", title: "Night drive", author: { id: DEMO_USER.id } });
  expect(top.audio.url).toMatch(/^file:\/\/\/documents\/beathub-files\/.+\.wav$/);
  expect(postAsset(top)).toBeUndefined();
  expect(await loadPostFile(top, "audio", NOTHING)).toBe(top.audio.url);
  expect(view.result.current.data.profilePosts(DEMO_USER.id)[0].id).toBe(top.id);

  const listing = view.result.current.data.listingsByProducer(DEMO_USER.id).find((item) => item.title === "Night drive")!;
  expect(top.productId).toBe(listing.id);
  expect(listing.previewStartSec).toBe(20);
  expect(audioFor(listing)).toMatchObject({ source: { uri: top.audio.url }, durationSec: 90 });
});

test("a take keeps its timing, so voice and beat play together, and it is posted once", async () => {
  const view = await signedIn();
  const demo: Demo = {
    id: "d1", beatId: "beat_fx_01", beatTitle: "Blue Hour", producerName: "Ada", notes: "", durationLabel: "0:05", status: "draft", createdAt: "2026-12-01T00:00:00Z",
    take: { file: "one.m4a", extension: "m4a", durationSec: 5, leadMs: 400, withBeat: true },
  };
  await act(async () => { await view.result.current.data.media!.postTake(demo); });
  const saved = view.result.current.data.demos.find((item) => item.id === "d1")!;
  expect(saved.status).toBe("posted");
  const post = view.result.current.drops.posts[0] as DemoPost;
  expect(post).toMatchObject({ id: saved.postId, kind: "demo", voiceOver: { leadMs: 400, withBeat: true } });
  expect(post.audio.durationSec).toBeCloseTo(4.6);
  await act(async () => { await view.result.current.data.media!.postTake(saved); });
  expect(view.result.current.drops.posts.filter((item) => item.id === post.id)).toHaveLength(1);
});

test("posts survive a restart, even when iOS has moved the app's folder", async () => {
  const first = createDeviceMedia();
  const { audio, video, poster } = await first.upload({ id: "u", kind: "video", file: { ...sound, name: "clip.mov", mimeType: "video/quicktime", width: 1080, height: 1920 }, options: {} });
  const input = { id: "p1", title: "Clip", caption: null, beatId: "beat_fx_01", audio, video: { video, poster }, rights: RIGHTS, productId: "lst_1", overlays: [{ text: "hi" }], edit: { startSec: 1 } };
  await first.postDemo(input as unknown as NewDemoPost, ME);
  const stored = (await AsyncStorage.getItem("beathub:device-posts:v1"))!;
  await AsyncStorage.setItem("beathub:device-posts:v1", stored.replaceAll("file:///documents/", "file:///old/Application/123/Documents/"));

  const [post] = await createDeviceMedia().posts();
  expect(post).toMatchObject({ id: "p1", productId: "lst_1", overlays: [{ text: "hi" }], edit: { startSec: 1 }, video: { width: 1080, height: 1920 } });
  expect(post.video!.url).toMatch(/^file:\/\/\/documents\/beathub-files\/.+\.mov$/);
  expect(await streamPostFile(post, "video", NOTHING)).toEqual({ uri: post.video!.url, headers: {} });
  expect(post).not.toHaveProperty("rights");
});

test("a kit has no preview, and nobody can post without being signed in", async () => {
  const media = createDeviceMedia();
  const files = await media.upload({ id: "u", kind: "master", file: { ...sound, name: "kit.zip", mimeType: "application/zip" }, options: { previewStartSec: 0, previewLengthSec: 30 } });
  expect(files.preview).toBeUndefined();
  await expect(media.postDemo({ id: "p", title: "x", caption: null, beatId: "b", audio: files.master, rights: RIGHTS })).rejects.toMatchObject({ code: "forbidden" });
});
