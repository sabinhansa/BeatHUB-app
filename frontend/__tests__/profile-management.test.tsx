// Profile settings (profile management): photo, name, handle, bio, music links and the beta
// caveats (one profile type for everyone; music links are not verified yet).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import React from "react";
import { AccessibilityInfo } from "react-native";

import { ProfileManagementScreen } from "@/src/components/profile/ProfileManagementScreen";
import { ProfileScreen } from "@/src/components/profile/ProfileScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import { mockRepository } from "@/src/repositories/mockRepository";
import { UNIFIED_PROFILE_KEY } from "@/src/repositories/profileRepository";

import { NEW_USER, Providers } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/src/components/FeedbackProvider", () => ({ useFeedback: () => ({ openFeedback: jest.fn() }) }));
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;

function mount() {
  return render(
    <Providers user={NEW_USER}>
      <ToastProvider><ProfileManagementScreen /></ToastProvider>
    </Providers>,
  );
}

async function ready() {
  await waitFor(() => expect(screen.getByTestId("profile-field-name")).toHaveProp("value", "New Tester"));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
});

describe("Profile settings", () => {
  test("opens with the current name and handle, Save off until something changes, and shows the caveats", async () => {
    mount();
    await ready();
    expect(screen.getByTestId("profile-field-handle")).toHaveProp("value", "new_tester");
    expect(screen.getByTestId("profile-save")).toBeDisabled();
    expect(screen.getByTestId("profile-caveat-one-profile")).toHaveProp("accessibilityLabel", expect.stringContaining("One profile for everyone"));
    expect(screen.getByTestId("profile-caveat-links")).toHaveProp("accessibilityLabel", expect.stringContaining("aren't verified yet"));
    expect(screen.getByTestId("profile-management-links-badge")).toHaveTextContent("Not verified");
    expect(screen.queryByText(/switch to (artist|producer)/i)).toBeNull();
  });

  test("picks a photo from the library, edits name, handle and bio, and saves them to the profile", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///photo.jpg", width: 400, height: 400 }] } as ImagePicker.ImagePickerResult);
    mount();
    await ready();

    fireEvent.press(screen.getByTestId("profile-photo-open"));
    await act(async () => { fireEvent.press(screen.getByTestId("profile-photo-library")); });
    await waitFor(() => expect(screen.getByTestId("profile-management-avatar-photo", { includeHiddenElements: true })).toHaveProp("source", { uri: "file:///photo.jpg" }));
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }));

    fireEvent.changeText(screen.getByTestId("profile-field-name"), "Nova Tester");
    fireEvent.changeText(screen.getByTestId("profile-field-handle"), "@Nova Beats");
    expect(screen.getByTestId("profile-field-handle")).toHaveProp("value", "nova_beats");
    fireEvent.changeText(screen.getByTestId("profile-field-bio"), "Melodic trap from Bucharest.");
    expect(screen.getByTestId("profile-field-bio-hint")).toHaveTextContent("28/160");

    await act(async () => { fireEvent.press(screen.getByTestId("profile-save")); });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const stored = await mockRepository.loadProfile(NEW_USER.id, UNIFIED_PROFILE_KEY);
    expect(stored).toMatchObject({ displayName: "Nova Tester", handle: "nova_beats", bio: "Melodic trap from Bucharest.", avatarUri: "file:///photo.jpg" });
  });

  test("blocks a save with an empty name or a short handle and says why", async () => {
    mount();
    await ready();
    fireEvent.changeText(screen.getByTestId("profile-field-name"), "  ");
    fireEvent.changeText(screen.getByTestId("profile-field-handle"), "ab");
    await act(async () => { fireEvent.press(screen.getByTestId("profile-save")); });
    expect(screen.getByTestId("profile-field-name-error")).toHaveTextContent(/Enter a name\./);
    expect(screen.getByTestId("profile-field-handle-error")).toHaveTextContent(/Handle: 3 to 24 letters/);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  test("removes a saved photo", async () => {
    await mockRepository.setProfileDetails(NEW_USER.id, UNIFIED_PROFILE_KEY, { displayName: "New Tester", handle: "new_tester", bio: "", avatarUri: "file:///old.jpg" });
    mount();
    await waitFor(() => expect(screen.getByTestId("profile-management-avatar-photo", { includeHiddenElements: true })).toBeTruthy());
    fireEvent.press(screen.getByTestId("profile-photo-open"));
    await act(async () => { fireEvent.press(screen.getByTestId("profile-photo-remove")); });
    expect(screen.queryByTestId("profile-management-avatar-photo", { includeHiddenElements: true })).toBeNull();
    await act(async () => { fireEvent.press(screen.getByTestId("profile-save")); });
    await waitFor(async () => expect((await mockRepository.loadProfile(NEW_USER.id, UNIFIED_PROFILE_KEY)).avatarUri).toBeUndefined());
  });

  test("a denied camera permission explains itself instead of opening the camera", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as ImagePicker.CameraPermissionResponse);
    mount();
    await ready();
    fireEvent.press(screen.getByTestId("profile-photo-open"));
    await act(async () => { fireEvent.press(screen.getByTestId("profile-photo-camera")); });
    await waitFor(() => expect(screen.getByTestId("profile-photo-error")).toHaveTextContent(/Camera access is off/));
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  test("leaving with unsaved changes asks first; Keep editing stays and Discard goes back", async () => {
    mount();
    await ready();
    fireEvent.changeText(screen.getByTestId("profile-field-bio"), "Draft bio");
    fireEvent.press(screen.getByTestId("profile-management-header-back"));
    expect(screen.getByTestId("profile-discard-sheet")).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByTestId("profile-keep-editing")); });
    expect(mockRouter.back).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId("profile-management-header-back"));
    await act(async () => { fireEvent.press(screen.getByTestId("profile-discard")); });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  test("Profile's Edit profile opens Profile settings and the header shows the saved photo", async () => {
    await mockRepository.setProfileDetails(NEW_USER.id, UNIFIED_PROFILE_KEY, { displayName: "New Tester", handle: "new_tester", bio: "Hi", avatarUri: "file:///me.jpg" });
    render(<Providers user={NEW_USER}><ProfileScreen /></Providers>);
    await waitFor(() => expect(screen.getByTestId("profile-avatar-photo", { includeHiddenElements: true })).toHaveProp("source", { uri: "file:///me.jpg" }));
    fireEvent.press(screen.getByTestId("profile-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith("/profile-settings");
  });
});
