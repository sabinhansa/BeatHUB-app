// Opens Stripe's pages outside the app and brings people back.
//
// On the web the session lives in memory only (secureSessionStorage.ts), so leaving the page would
// sign people out. Stripe opens in a second tab there, and this one keeps checking with the server.
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef } from "react";
import { Linking, Platform } from "react-native";

const web = Platform.OS === "web";

/** This app's own address. The payments function only returns to addresses on its list. */
export const appReturnUrl = () => (web ? `${window.location.origin}/` : "beathub://");

export class PageBlockedError extends Error {
  constructor() {
    super("the browser blocked the new tab");
    this.name = "PageBlockedError";
  }
}

export interface PaymentPage {
  /**
   * Shows a Stripe page. On a phone it resolves when the person comes back, with whether they
   * finished. On the web it resolves at once with `opened`: nothing reports what happens there.
   */
  open: (url: string) => Promise<"finished" | "left" | "opened">;
  /** Closes a page that was not needed after all. */
  discard: () => void;
}

/** Call it directly in a press handler: browsers block a tab that is opened after waiting for the server. */
export function reservePaymentPage(): PaymentPage {
  if (web) {
    const tab = window.open("", "_blank");
    if (!tab) throw new PageBlockedError();
    return {
      open: async (url) => { tab.location.href = url; return "opened"; },
      discard: () => tab.close(),
    };
  }
  return {
    open: async (url) => {
      const result = await WebBrowser.openAuthSessionAsync(url, appReturnUrl());
      return result.type === "success" && /[?&]result=(paid|done)\b/.test(result.url) ? "finished" : "left";
    },
    discard: () => undefined,
  };
}

/** What Stripe's tab came back with (web only), or null when this is a normal page load. */
export function paymentTabResult(): string | null {
  return web && typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("result") : null;
}

/** Runs when somebody comes back to this browser tab. Phones report that through `open` instead. */
export function useTabReturn(run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!web) return;
    const onFocus = () => latest.current();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
}

/** Hands a download link to the browser, which saves the file where the person expects downloads. */
export async function openDownload(url: string): Promise<void> {
  if (web) window.location.assign(url);
  else await Linking.openURL(url);
}
