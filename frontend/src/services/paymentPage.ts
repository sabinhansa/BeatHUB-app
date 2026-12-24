// Opens Stripe's pages outside the app and brings people back.
import { Linking, Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";

const web = Platform.OS === "web";

/** This app's own address. The payments function only returns to addresses on its list. */
export const appReturnUrl = () => (web ? `${window.location.origin}/` : "beathub://");

/**
 * Shows a Stripe page. On a phone it resolves when the person comes back, with whether they finished.
 * On the web the page replaces the app, which starts again on the way back.
 */
export async function openPaymentPage(url: string): Promise<"finished" | "left" | "redirected"> {
  if (web) {
    window.location.assign(url);
    return "redirected";
  }
  const result = await WebBrowser.openAuthSessionAsync(url, appReturnUrl());
  return result.type === "success" && /[?&]result=(paid|done)\b/.test(result.url) ? "finished" : "left";
}

/** Hands a download link to the browser, which saves the file where the person expects downloads. */
export async function openDownload(url: string): Promise<void> {
  if (web) window.location.assign(url);
  else await Linking.openURL(url);
}
