import type { DevicePushToken } from "expo-notifications";
import { Href, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { threadRoute } from "@/src/components/messages/parts";
import { notificationTarget } from "@/src/components/notifications/notificationText";
import { useAppActive } from "@/src/hooks/useAppActive";
import { deservesBanner, loadPush, pushToken, readPushStatus, usePushStatus } from "@/src/notifications/push";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

/** Where a tapped push leads. */
export function pushTarget(data: Record<string, unknown> | null | undefined): Href | null {
  if (!data) return null;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  if (data.type === "message") {
    const id = text(data.conversationId);
    return id ? threadRoute(id) : null;
  }
  return notificationTarget({ kind: text(data.kind) ?? undefined, targetType: text(data.targetType), targetId: text(data.targetId) });
}

/** Ties the phone's push notifications to the signed-in account. Renders nothing and does nothing where push can't work. */
export function PushBridge() {
  const router = useRouter();
  const { user } = useApp();
  const { notifications, unreadCount, loadedUserId } = useData();
  const { registerPush, unread } = notifications;
  const status = usePushStatus();
  const active = useAppActive();
  const [tapped, setTapped] = useState<Href | null>(null);
  const userId = registerPush ? user?.id ?? null : null;

  useEffect(() => { if (active) readPushStatus().catch(() => undefined); }, [active]);

  useEffect(() => {
    const push = loadPush();
    if (!push) return;
    push.setNotificationHandler({
      handleNotification: async ({ request }) => {
        const show = deservesBanner(request.content.data);
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });
    const open = (response: { notification: { request: { content: { data?: Record<string, unknown> } } } } | null) => setTapped(pushTarget(response?.notification.request.content.data));
    // The tap that started the app comes from here, later ones from the listener.
    const first = push.getLastNotificationResponse();
    if (first) {
      open(first);
      push.clearLastNotificationResponse();
    }
    const sub = push.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  // A tap can arrive before the session is restored, so it waits for the signed-in app.
  useEffect(() => {
    if (!tapped || !userId || loadedUserId !== userId) return;
    setTapped(null);
    router.push(tapped, { withAnchor: true });
  }, [loadedUserId, router, tapped, userId]);

  // The server forgets a phone when its session ends. This also covers signing out while offline.
  const registered = useRef(false);
  useEffect(() => {
    const push = loadPush();
    if (!push) return;
    if (!userId || !registerPush) {
      if (registered.current) void push.unregisterForNotificationsAsync().catch(() => undefined);
      registered.current = false;
      return;
    }
    if (status !== "granted") return;
    let current = true;
    // A changed device token is passed on, because asking for it again would fire the listener again.
    const register = (device?: DevicePushToken) => {
      pushToken(push, device).then((token) => (current ? registerPush(token, Platform.OS === "ios" ? "ios" : "android") : undefined)).then(
        () => { if (current) registered.current = true; },
        () => console.warn("[push] This phone could not be registered"),
      );
    };
    register();
    const sub = push.addPushTokenListener(register);
    return () => { current = false; sub.remove(); };
  }, [registerPush, status, userId]);

  const badge = userId ? unreadCount + unread : 0;
  useEffect(() => {
    if (status === "granted") void loadPush()?.setBadgeCountAsync(badge).catch(() => undefined);
  }, [badge, status]);

  return null;
}
