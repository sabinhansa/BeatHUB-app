// The one Profile screen everybody has (issue 34, lane U): identity, stats, Posts, Shop, Saved and
// Purchases, drafts, the public read-only view with Follow and Message, empty and error states.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React, { useEffect } from "react";
import { Linking } from "react-native";

import { ProfileScreen } from "@/src/components/profile/ProfileScreen";
import { mockRepository } from "@/src/repositories/mockRepository";
import { UNIFIED_PROFILE_KEY } from "@/src/repositories/profileRepository";
import { DEMO_USER } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import type { Demo } from "@/src/types";

import { NEW_USER, Providers } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/src/components/FeedbackProvider", () => ({ useFeedback: () => ({ openFeedback: jest.fn() }) }));

/** Saves like the hub does: a beat, then a demo (which saves its source beat), then the beat again. */
function HubSaves() {
  const { listPosts, saveFromPost, saveDemo, loadedUserId } = useData();
  useEffect(() => {
    if (loadedUserId !== NEW_USER.id) return;
    void listPosts("for_you", { limit: 50 }).then(() => {
      saveFromPost("beat_fx_24");
      saveFromPost("demo_fx_05");
      saveFromPost("beat_fx_24");
    });
    const base: Demo = { id: "d_posted", beatId: "beat_fx_23", beatTitle: "Afterglow", producerName: "Pro", notes: "", durationLabel: "0:20", status: "posted", createdAt: "2026-01-01T00:00:00Z" };
    void saveDemo(base).then(() => saveDemo({ ...base, id: "d_draft", status: "draft", durationLabel: "0:12" }));
  }, [listPosts, loadedUserId, saveDemo, saveFromPost]);
  return null;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Profile", () => {
  test("a fresh profile has a creator header with no role label, zero counts, an Add links entry and empty states that lead forward", async () => {
    render(<Providers user={NEW_USER}><ProfileScreen /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-posts-empty")).toBeTruthy());
    expect(screen.getByTestId("profile-handle")).toHaveTextContent("@new_tester");
    expect(screen.getByTestId("profile-name")).toHaveTextContent("New Tester");
    expect(screen.queryByTestId("profile-role")).toBeNull();
    expect(screen.queryByText(/^(Artist|Producer)$/)).toBeNull();
    expect(screen.getByTestId("profile-followers")).toHaveProp("accessibilityLabel", "0 followers");
    expect(screen.getByRole("button", { name: "Add your music links" })).toBeTruthy();
    expect(screen.queryByText("Listen on")).toBeNull();
    fireEvent.press(screen.getByTestId("profile-posts-empty-home"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/artist/feed");

    fireEvent.press(screen.getByRole("tab", { name: "Saved" }));
    expect(screen.getByText("Nothing saved yet")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Open Home" }));
    expect(mockRouter.navigate).toHaveBeenLastCalledWith("/artist/feed");
  });

  test("everybody gets the same tabs, whatever role the session stored", async () => {
    for (const role of ["artist", "producer"] as const) {
      const view = render(<Providers user={NEW_USER} role={role}><ProfileScreen /></Providers>);
      await waitFor(() => expect(screen.getByTestId("profile-posts-empty")).toBeTruthy());
      expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["Posts", "Shop", "Saved", "Purchases"]);
      view.unmount();
    }
  });

  test("Saved is one tap from Profile: hub saves appear once each, newest first, and open Beat detail", async () => {
    render(<Providers user={NEW_USER}><ProfileScreen /><HubSaves /></Providers>);
    fireEvent.press(await screen.findByRole("tab", { name: "Saved" }));
    await waitFor(() => expect(screen.getByTestId("profile-saved-beat_fx_23")).toBeTruthy());
    const tiles = screen.getAllByTestId(/^profile-saved-beat_fx_/);
    expect(tiles.map((tile) => tile.props.testID)).toEqual(["profile-saved-beat_fx_23", "profile-saved-beat_fx_24"]);
    expect(screen.getByRole("tab", { name: "Saved" })).toHaveProp("accessibilityState", { selected: true });
    fireEvent.press(tiles[1]);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/beat/[id]", params: { id: "beat_fx_24" } });
  });

  test("Posts lists posted demos; the Drafts row resumes a draft and starts a beat", async () => {
    render(<Providers user={NEW_USER}><ProfileScreen /><HubSaves /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-draft-d_draft")).toBeTruthy());
    fireEvent.press(screen.getByTestId("profile-draft-d_draft"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/demo/[id]", params: { id: "d_draft" } });
    fireEvent.press(screen.getByTestId("profile-post-d_posted"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/demo/[id]", params: { id: "d_posted" } });
    expect(screen.queryByTestId("profile-post-d_draft")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Post a beat" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/beat-editor", params: {} });
  });

  test("the demo user is one persona who posts beats and demos together, newest first", async () => {
    render(<Providers><ProfileScreen /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-handle")).toHaveTextContent("@kaiyo"));
    await waitFor(() => expect(screen.getByTestId("profile-post-beat_01")).toBeTruthy());
    expect(screen.getByTestId("profile-name")).toHaveTextContent("Kaiyo");
    expect(screen.getByTestId("profile-followers")).toHaveTextContent(/12\.4K/);
    expect(screen.getByTestId("profile-plays")).toHaveTextContent(/1\.3M|1\.28M/);
    const posts = screen.getAllByTestId(/^profile-post-/).map((tile) => tile.props.testID);
    // Demos recorded this week sit above the older catalogue beats; both kinds share the grid.
    expect(posts.slice(0, 2)).toEqual(["profile-post-draft_seed_3", "profile-post-draft_seed_1"]);
    expect(posts).toEqual(expect.arrayContaining(["profile-post-draft_seed_4", "profile-post-beat_01", "profile-post-beat_03", "profile-post-beat_08"]));
    expect(screen.getByTestId("profile-draft-draft_seed_2")).toBeTruthy();
    expect(screen.getByText("Listen on")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Listen on Spotify" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Listen on SoundCloud" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Listen on YouTube" })).toBeTruthy();
  });

  test("a music link opens the platform app when it can, else the https page", async () => {
    const canOpen = jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    render(<Providers><ProfileScreen /></Providers>);
    fireEvent.press(await screen.findByRole("link", { name: "Listen on Spotify" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("spotify:artist:4kaiyoBeatHubDemo01"));
    canOpen.mockResolvedValue(false);
    fireEvent.press(screen.getByRole("link", { name: "Listen on Spotify" }));
    await waitFor(() => expect(open).toHaveBeenLastCalledWith("https://open.spotify.com/artist/4kaiyoBeatHubDemo01"));
    canOpen.mockRejectedValue(new Error("no scheme"));
    fireEvent.press(screen.getByRole("link", { name: "Listen on SoundCloud" }));
    await waitFor(() => expect(open).toHaveBeenLastCalledWith("https://soundcloud.com/kaiyo-beats"));
    canOpen.mockRestore();
    open.mockRestore();
  });

  test("Edit links stores forgiving input through the profile and shows it on the header", async () => {
    render(<Providers user={NEW_USER}><ProfileScreen /></Providers>);
    fireEvent.press(await screen.findByRole("button", { name: "Add your music links" }));
    expect(screen.getByTestId("links-sheet")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("SoundCloud link"), "  soundcloud.com/new-tester/?utm_source=clipboard ");
    fireEvent.changeText(screen.getByLabelText("Spotify link"), "youtube.com/@nope");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save links" })); });
    expect(screen.getByTestId("links-spotify-error")).toHaveTextContent(/That isn't a Spotify link\./);
    fireEvent.changeText(screen.getByLabelText("Spotify link"), "spotify:artist:abc123");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save links" })); });
    await waitFor(() => expect(screen.getByRole("link", { name: "Listen on SoundCloud" })).toBeTruthy());
    expect(screen.getByRole("link", { name: "Listen on Spotify" })).toBeTruthy();
    // One stored profile per user, whatever role the session holds.
    const stored = await mockRepository.loadProfile(NEW_USER.id, UNIFIED_PROFILE_KEY);
    expect(stored.links).toEqual({ spotify: "https://open.spotify.com/artist/abc123", soundcloud: "https://soundcloud.com/new-tester" });
  });

  test("opens on Saved when asked to, and older tab names still land", async () => {
    const view = render(<Providers user={NEW_USER}><ProfileScreen initialTab="saved" /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-saved-empty")).toBeTruthy());
    view.unmount();
    render(<Providers user={NEW_USER}><ProfileScreen initialTab="kits" /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-shop-empty")).toBeTruthy());
  });

  test("Shop lists your listings with Your shop above them", async () => {
    render(<Providers><ProfileScreen /></Providers>);
    fireEvent.press(await screen.findByRole("tab", { name: "Shop" }));
    expect(screen.getByRole("tab", { name: "Shop" })).toHaveProp("accessibilityState", { selected: true });
    fireEvent.press(await screen.findByRole("button", { name: "Night Market Sample Pack, in your Shop" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/artist/shop/listing/[id]", params: { id: "pack_night_market" } });
    expect(screen.getByRole("button", { name: "Custom beat made for you, in your Shop" })).toBeTruthy();
    fireEvent.press(screen.getByTestId("profile-store"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/artist/shop/store/[producerId]", params: { producerId: "producer_kaiyo" } });
  });

  test("an empty Shop leads to Post to Shop; no purchases leads to the Shop", async () => {
    render(<Providers user={NEW_USER}><ProfileScreen /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-posts-empty")).toBeTruthy());
    fireEvent.press(screen.getByRole("tab", { name: "Shop" }));
    fireEvent.press(await screen.findByRole("button", { name: "Post to Shop" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/artist/shop/new");
    fireEvent.press(screen.getByRole("tab", { name: "Purchases" }));
    expect(screen.getByTestId("profile-purchases-empty")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Browse the Shop" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith("/artist/shop");
  });

  test("a load failure shows one message and Try again recovers", async () => {
    const load = jest.spyOn(mockRepository, "load").mockRejectedValue(new Error("boom"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    render(<Providers user={NEW_USER}><ProfileScreen /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-error")).toBeTruthy());
    load.mockRestore();
    await act(async () => { fireEvent.press(screen.getByTestId("profile-retry")); });
    await waitFor(() => expect(screen.getByTestId("profile-posts-empty")).toBeTruthy());
  });

  test("Settings is the only header action and opens the settings sheet without a role switch", async () => {
    render(<Providers><ProfileScreen /></Providers>);
    await screen.findByTestId("profile-stats");
    expect(screen.getByRole("button", { name: "Share profile" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByTestId("profile-settings")).toBeTruthy();
    expect(screen.queryByTestId("settings-role")).toBeNull();
  });
});

describe("public profile", () => {
  test("anyone's profile is read-only: Posts and Shop, Follow and Message, no edit, drafts or settings", async () => {
    render(<Providers><ProfileScreen profileId="profile_ada" /></Providers>);
    await waitFor(() => expect(screen.getByTestId("public-profile")).toBeTruthy());
    expect(screen.getByTestId("profile-name")).toHaveTextContent("Ada Nightshift");
    expect(screen.getByTestId("profile-handle")).toHaveTextContent("@adanightshift");
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["Posts", "Shop"]);
    expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add your music links" })).toBeNull();
    expect(screen.queryByTestId("profile-drafts")).toBeNull();
    expect(screen.getByRole("link", { name: "Listen on Spotify" })).toBeTruthy();
    // Their feed beats, newest first, open Beat detail.
    const first = await screen.findByTestId("profile-post-beat_fx_22");
    expect(screen.queryByTestId(/profile-post-demo_fx_/)).toBeNull(); // Ada's posts are beats
    fireEvent.press(first);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/beat/[id]", params: { id: "beat_fx_22" } });
  });

  test("Follow is optimistic and counts at once; Message opens the conversation", async () => {
    render(<Providers><ProfileScreen profileId="profile_ada" /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-followers")).toHaveProp("accessibilityLabel", "3,100 followers"));
    fireEvent.press(screen.getByRole("button", { name: "Follow" }));
    expect(screen.getByRole("button", { name: "Following" })).toBeTruthy();
    expect(screen.getByTestId("profile-followers")).toHaveProp("accessibilityLabel", "3,101 followers");
    fireEvent.press(screen.getByRole("button", { name: "Following" }));
    expect(screen.getByRole("button", { name: "Follow" })).toBeTruthy();
    expect(screen.getByTestId("profile-followers")).toHaveProp("accessibilityLabel", "3,100 followers");
    fireEvent.press(screen.getByRole("button", { name: "Message" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/artist/messages/with/profile_ada");
  });

  test("a creator's Shop tab lists what they sell and opens their store", async () => {
    render(<Providers><ProfileScreen profileId="producer_lowfield" /></Providers>);
    fireEvent.press(await screen.findByRole("tab", { name: "Shop" }));
    expect(screen.getAllByTestId(/^profile-listing-/).length).toBeGreaterThan(0);
    fireEvent.press(screen.getByTestId("profile-store"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/artist/shop/store/[producerId]", params: { producerId: "producer_lowfield" } });
  });

  test("an unknown id shows one recoverable message", async () => {
    render(<Providers><ProfileScreen profileId="nobody_here" /></Providers>);
    await waitFor(() => expect(screen.getByTestId("public-profile-missing")).toBeTruthy());
    expect(screen.getByText("Profile not found")).toBeTruthy();
  });

  test("your own id shows your profile", async () => {
    render(<Providers><ProfileScreen profileId={DEMO_USER.id} /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Edit profile" })).toBeTruthy();
  });
});
