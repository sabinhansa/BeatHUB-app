import React, { useEffect } from "react";
import { View } from "react-native";

import { EmptyState } from "@/src/components/ui";
import { color } from "@/src/theme";

const TEXT: Record<string, { title: string; message: string }> = {
  paid: { title: "Payment sent", message: "Go back to the BeatHUB tab to see your order. You can close this one." },
  canceled: { title: "Payment canceled", message: "Go back to the BeatHUB tab. You can close this one." },
  done: { title: "Details sent to Stripe", message: "Go back to the BeatHUB tab. You can close this one." },
  again: { title: "That link expired", message: "Go back to the BeatHUB tab and open Stripe again." },
};

/** Web only: what the second tab shows after Stripe. The app itself is still open in the first one. */
export function PaymentTabDone({ result }: { result: string }) {
  useEffect(() => { window.close(); }, []);
  const { title, message } = TEXT[result] ?? TEXT.done;
  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }} testID="payment-tab-done">
      <EmptyState fill icon={result === "paid" || result === "done" ? "checkmark-circle-outline" : "arrow-undo-outline"} title={title} message={message} />
    </View>
  );
}
