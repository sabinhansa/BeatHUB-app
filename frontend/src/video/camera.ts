import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type CameraModule = typeof import("expo-camera");

/** The camera, or null where there is none: in a browser, and in an app built before it was added. */
export function cameraModule(): CameraModule | null {
  if (Platform.OS === "web" || !requireOptionalNativeModule("ExpoCamera")) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-camera") as CameraModule;
}
