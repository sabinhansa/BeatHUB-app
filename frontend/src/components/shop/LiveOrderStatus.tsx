import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { useShopRoutes } from "@/src/components/shop/routes";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/ui";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useTabReturn } from "@/src/services/paymentPage";
import { useData } from "@/src/store/DataContext";
import { color } from "@/src/theme";

const EVERY_MS = 2500;
/** About 20 seconds after coming back from Stripe, and ten minutes while it is open in another tab. */
const CHECKS = { returned: 8, opened: 240 };

/**
 * Follows a payment until the server says the order is paid, canceled or unknown. `opened` means
 * Stripe is still open in another tab (web).
 */
export function LiveOrderStatus({ orderId, opened }: { orderId: string; opened: boolean }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const { confirmOrder } = useData();
  const [state, setState] = useState<"checking" | "waiting" | "canceled" | "missing" | "failed">("checking");
  // `leave` closes the payment page for good, so it is only sent when the person asks for that.
  const [round, setRound] = useState({ id: 0, leave: false });
  const lastCheck = useRef(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (left: number) => {
      lastCheck.current = Date.now();
      try {
        // A paid order moves into the purchases, and the screen above shows it.
        const { status } = await confirmOrder(orderId, round.leave);
        if (!active || status === "paid") return;
        if (status === "canceled") setState("canceled");
        else if (left > 1) timer = setTimeout(() => void check(left - 1), EVERY_MS);
        else setState("waiting");
      } catch (cause) {
        if (active) setState(toRepoError(cause).code === "not_found" ? "missing" : "failed");
      }
    };
    setState("checking");
    void check(opened ? CHECKS.opened : CHECKS.returned);
    return () => { active = false; clearTimeout(timer); };
  }, [confirmOrder, opened, orderId, round]);

  const again = () => setRound(({ id }) => ({ id: id + 1, leave: false }));
  const cancel = () => setRound(({ id }) => ({ id: id + 1, leave: true }));
  useTabReturn(() => { if ((state === "checking" || state === "waiting") && Date.now() - lastCheck.current > 1000) again(); });

  const shop = { label: "Back to the Shop", onPress: () => router.dismissTo(routes.home) };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.canvas }} testID="shop-order-status">
      {state === "checking" ? (
        opened && !round.leave ? (
          <EmptyState fill icon="open-outline" title="Finish paying in the other tab" message="Your order shows up here as soon as the payment goes through." action={{ label: "I've paid, check now", onPress: again, testID: "order-check" }} secondaryAction={{ label: "Cancel payment", onPress: cancel, testID: "order-cancel" }} />
        ) : <LoadingState label={round.leave ? "Canceling your payment…" : "Confirming your payment…"} />
      ) : null}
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
