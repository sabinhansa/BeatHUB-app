// Notifications slice of DataContext. Live sessions read them from the server (useLiveInbox); the
// fixture demo shows a few samples so the screen can be tried without an account.
import { useCallback, useEffect, useMemo, useState } from "react";

import type { NotificationPreferences } from "@/src/contracts/messages";
import { seedNotifications } from "@/src/data/notificationFixtures";
import type { LoadStatus } from "@/src/messaging/inboxClient";
import type { SessionUser } from "@/src/types";
import type { AppNotification } from "@/src/types/messages";

export interface NotificationsState {
  status: LoadStatus;
  /** Newest first. */
  items: AppNotification[];
  /** For the badge on the bell. */
  unread: number;
  hasMore: boolean;
  /** Never rejects: a failure shows in `status`. */
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  markAllRead: () => void;
  /** Tells the server this phone can be reached. Null on fixtures. */
  registerPush: ((token: string, platform: "ios" | "android") => Promise<void>) | null;
  /** What also reaches the lock screen. Null on fixtures, which send nothing. */
  preferences: { load: () => Promise<NotificationPreferences>; save: (next: NotificationPreferences) => Promise<NotificationPreferences> } | null;
}

const settled = async () => undefined;

export function useNotificationsState(user: SessionUser | null): NotificationsState {
  const viewerId = user?.id ?? null;
  const [items, setItems] = useState<AppNotification[]>([]);
  useEffect(() => setItems(viewerId ? seedNotifications() : []), [viewerId]);
  const markAllRead = useCallback(() => setItems((current) => (current.some((item) => !item.read) ? current.map((item) => ({ ...item, read: true })) : current)), []);
  return useMemo(() => ({
    status: "ready" as const, items, unread: items.filter((item) => !item.read).length, hasMore: false,
    refresh: settled, loadMore: settled, markAllRead, registerPush: null, preferences: null,
  }), [items, markAllRead]);
}
