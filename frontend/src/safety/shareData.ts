import { File, Paths } from "expo-file-system";
import { Platform, Share } from "react-native";

/** Hands a JSON copy to the system share sheet, so the person can save it or send it on. */
export async function shareData(json: string): Promise<void> {
  // Android's share sheet only takes text from React Native.
  if (Platform.OS !== "ios") {
    await Share.share({ message: json });
    return;
  }
  const file = new File(Paths.cache, "beathub-data.json");
  try {
    file.create({ overwrite: true });
    file.write(json);
    await Share.share({ url: file.uri });
  } finally {
    // The copy holds everything about the person, so it does not stay on the device.
    if (file.exists) file.delete();
  }
}
