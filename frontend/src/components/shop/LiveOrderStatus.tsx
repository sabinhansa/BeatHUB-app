import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { useShopRoutes } from "@/src/components/shop/routes";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/ui";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { color } from "@/src/theme";

const CHECKS = 8;
const EVERY_MS = 2500;

/** Shown after the payment page until the server says the order is paid, canceled or unknown. */
export function LiveOrderStatus({ orderId, leave }: { orderId: string; leave: boolean }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const { confirmOrder } = useData();
  const [state, setState] = useState<"checking" | "waiting" | "canceled" | "missing" | "failed">("checking");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (left: number) => {
      try {
        // A paid order moves into the purchases, and the screen above shows it.
        const { status } = await confirmOrder(orderId, leave);
        if (!active || status === "paid") return;
        if (status === "canceled") setState("canceled");
        else if (left > 1) timer = setTimeout(() => void check(left - 1), EVERY_MS);
        else setState("waiting");
      } catch (cause) {
        if (active) setState(toRepoError(cause).code === "not_found" ? "missing" : "failed");
      }
    };
    setState("checking");
    void check(CHECKS);
    return () => { active = false; clearTimeout(timer); };
  }, [confirmOrder, leave, orderId, round]);

  const again = useCallback(() => setRound((n) => n + 1), []);
  const shop = { label: "Back to the Shop", onPress: () => router.replace(routes.home) };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.canvas }} testID="shop-order-status">
      {state === "checking" ? <LoadingState label="Confirming your payment…" /> : null}
      {state === "waiting" ? (
        <EmptyState fill icon="time-outline" title="Your payment is still processing" message="Some banks take a while. It shows up in Purchases as soon as it's done, so don't pay again." action={{ label: "Check again", onPress: again }} secondaryAction={shop} />
      ) : null}
      {state === "canceled" ? (
        <EmptyState fill icon="card-outline" title="Nothing was bought" message="The payment was canceled and you weren't charged." action={shop} />
      ) : null}
      {state === "missing" ? (
        <EmptyState fill icon="receipt-outline" title="Order not found" message="Your purchases are always in your library." action={{ label: "Open purchases", onPress: () => router.replace(routes.purchases) }} />
      ) : null}
      {state === "failed" ? (
        <ErrorState title="Couldn't check your payment" message="If you paid, your order is safe. Check your connection and try again." action={{ label: "Try again", onPress: again }} />
      ) : null}
    </SafeAreaView>
  );
}
