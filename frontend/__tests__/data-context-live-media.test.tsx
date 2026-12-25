// Uploads on a live session: profile photos, posting a take, and posting a beat, each safe to repeat.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { createFakeLive } from "@/__tests__/support/fakeLive";
import type { BeatFiles } from "@/src/components/producer/BeatMediaFields";
import { usePostBeat } from "@/src/components/producer/usePostBeat";
import type { Post } from "@/src/contracts/m1";
import type { RightsDeclaration } from "@/src/contracts/safety";
import { MediaUploadError, SandboxMedia } from "@/src/repositories/mediaUploads";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { TakeMissingError } from "@/src/store/useMediaState";
import type { BeatDraftInput, Demo } from "@/src/types";

let mockTake: string | null = "file:///takes/one.m4a";
jest.mock("@/src/media/takes", () => ({ ...jest.requireActual("@/src/media/takes"), takeUri: jest.fn(async () => mockTake) }));

const ref = (path: string) => ({ path, url: null, contentType: "audio/mp4", bytes: 1, durationSec: 5 });
const FILES = { master: ref("m/full.wav"), preview: ref("m/preview.m4a"), audio: ref("t/audio.m4a"), avatar: ref("a/photo.jpg"), cover: ref("c/cover.jpg"), video: ref("v/video.mp4"), poster: ref("v/poster.jpg") };
const posted = (id: string) => ({ id, kind: "demo", author: { id: "profile_cy" } }) as unknown as Post;

async function signedIn() {
  const fake = createFakeLive({ "cy@example.com": { profileId: "profile_cy" } }, { startSignedInAs: "cy@example.com" });
  const upload = jest.fn(async (_request: { id: string; kind: string }) => FILES);
  const media = {
    upload,
    postBeat: jest.fn(async (input: { id: string }) => posted(input.id)),
    postDemo: jest.fn(async (input: { id: string }) => posted(input.id)),
  };
  const updateProfile = jest.spyOn(fake.repository.auth!, "updateProfile").mockImplementation(async (input) => ({ id: "profile_cy", ...input }) as Awaited<ReturnType<NonNullable<typeof fake.repository.auth>["updateProfile"]>>);
  const repository = { ...fake.repository, media: media as unknown as SandboxMedia };
  const wrapper = ({ children }: { children: React.ReactNode }) => <AppProvider><DataProvider sandbox={repository}>{children}</DataProvider></AppProvider>;
  const view = renderHook(() => ({ data: useData(), app: useApp(), beat: usePostBeat() }), { wrapper });
  await waitFor(() => expect(view.result.current.data.sandboxSession?.status).toBe("signed_in"));
  await act(async () => { view.result.current.app.loginAs({ id: "profile_cy", email: "", name: "Cy", handle: "@cy" }, "producer"); });
  await waitFor(() => expect(view.result.current.data.media).not.toBeNull());
  await waitFor(() => expect(view.result.current.data.loadedUserId).toBe("profile_cy"));
  return { view, media, updateProfile };
}

function profileOf(view: Awaited<ReturnType<typeof signedIn>>["view"]) {
  const session = view.result.current.data.sandboxSession;
  if (session?.status !== "signed_in" || !session.profile) throw new Error("not signed in");
  return session.profile;
}

const demo: Demo = {
  id: "d1", beatId: "beat_1", beatTitle: "Blue Hour", producerName: "Paper Kick", notes: " Hook idea ", durationLabel: "0:05", status: "draft", createdAt: "2026-12-01T00:00:00Z",
  take: { file: "one.m4a", extension: "m4a", durationSec: 5, leadMs: 40, withBeat: true },
};

beforeEach(async () => { mockTake = "file:///takes/one.m4a"; await AsyncStorage.clear(); });

test("a new profile photo is uploaded and saved by its path; other edits upload nothing", async () => {
  const { view, media, updateProfile } = await signedIn();
  const { displayName, handle } = profileOf(view);
  const edit = { displayName, handle, bio: "", avatarUri: "file:///photo.heic" as string | null };
  await act(async () => { await view.result.current.data.saveProfileDetails(edit); });
  expect(media.upload).toHaveBeenCalledWith(expect.objectContaining({ kind: "avatar", file: expect.objectContaining({ uri: "file:///photo.heic" }) }));
  expect(updateProfile).toHaveBeenLastCalledWith(expect.objectContaining({ avatar: FILES.avatar }));
});

test("a photo that fails to upload changes nothing on the profile", async () => {
  const { view, media, updateProfile } = await signedIn();
  const { displayName, handle } = profileOf(view);
  media.upload.mockRejectedValueOnce(new MediaUploadError("offline"));
  await act(async () => {
    await expect(view.result.current.data.saveProfileDetails({ displayName, handle, bio: "", avatarUri: "file:///p.jpg" })).rejects.toThrow();
  });
  expect(updateProfile).not.toHaveBeenCalled();
});

test("posting a take sends its timing, and a repeat keeps the post id and the upload", async () => {
  const { view, media } = await signedIn();
  media.postDemo.mockRejectedValueOnce(new Error("lost reply"));
  await act(async () => { await expect(view.result.current.data.media!.postTake(demo)).rejects.toThrow(); });
  const saved = view.result.current.data.demos.find((item) => item.id === "d1")!;
  expect(saved.status).toBe("draft");
  expect(saved.postId).toBeTruthy();
  await act(async () => { await view.result.current.data.media!.postTake(saved); });
  expect(media.upload).toHaveBeenCalledTimes(1);
  expect(media.upload).toHaveBeenCalledWith(expect.objectContaining({ kind: "take", options: { beatId: "beat_1", leadMs: 40, withBeat: true } }));
  expect(media.postDemo.mock.calls.map(([input]) => input.id)).toEqual([saved.postId, saved.postId]);
  expect(media.postDemo).toHaveBeenLastCalledWith(expect.objectContaining({ beatId: "beat_1", caption: "Hook idea", audio: FILES.audio }), expect.anything());
  expect(view.result.current.data.demos.find((item) => item.id === "d1")!.status).toBe("posted");
});

test("a take whose recording is gone is refused before anything is sent", async () => {
  const { view, media } = await signedIn();
  mockTake = null;
  await act(async () => { await expect(view.result.current.data.media!.postTake(demo)).rejects.toBeInstanceOf(TakeMissingError); });
  expect(media.upload).not.toHaveBeenCalled();
});

const RIGHTS: RightsDeclaration = { samples: "royalty_free", details: "Pack X" };

test("a beat posts its preview, never its full file, and Try again reuses the upload and post id", async () => {
  const { view, media } = await signedIn();
  const local = (name: string) => ({ uri: `file:///${name}`, name, mimeType: "audio/wav", bytes: 1 });
  const files: BeatFiles = { sound: { file: local("beat.wav") } as BeatFiles["sound"], cover: local("cover.jpg"), video: null, previewStartSec: 3, previewLengthSec: 30 };
  const form = { title: " Blue Hour ", genre: "Trap", mood: "Dark", bpm: "120", key: "F minor", tags: "808 #night, 808", description: "", price: "", licenseType: "Premium Lease", coverAdded: true, audioAdded: true, rightsConfirmed: true } as BeatDraftInput;
  media.postBeat.mockRejectedValueOnce(new Error("lost reply"));
  await act(async () => { expect(await view.result.current.beat.post(form, files, null, RIGHTS)).toBeNull(); });
  expect(view.result.current.beat.error).toBeTruthy();
  await act(async () => { expect(await view.result.current.beat.post(form, files, null, RIGHTS)).not.toBeNull(); });
  expect(view.result.current.beat.error).toBeNull();
  expect(media.upload.mock.calls.map(([request]) => request.kind)).toEqual(["master", "cover"]);
  const [first, second] = media.postBeat.mock.calls.map(([input]) => input);
  expect(second.id).toBe(first.id);
  expect(second).toMatchObject({ rights: RIGHTS, title: "Blue Hour", audio: FILES.preview, cover: FILES.cover, bpm: 120, tags: ["808", "night"] });
  expect(JSON.stringify(second)).not.toContain(FILES.master.path);
});
