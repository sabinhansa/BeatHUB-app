import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { IconButton } from "@/src/components/ui";
import { useData } from "@/src/store/DataContext";
import { color, layout, textStyles, weight } from "@/src/theme";
import { NOTIFICATIONS } from "./notificationText";

/** Opens the notifications list. The badge counts the ones you have not seen. */
export function NotificationBell() {
  const router = useRouter();
  const { unread } = useData().notifications;
  return (
    <View>
      <IconButton icon="notifications-outline" size={layout.headerIcon} label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"} onPress={() => router.push(NOTIFICATIONS)} testID="notifications-open" />
      {unread > 0 ? (
        <View style={styles.badge} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="notifications-badge">
          <Text style={styles.count} maxFontSizeMultiplier={1.2}>{unread > 99 ? "99+" : unread}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: "absolute", top: 4, right: 2, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: color.primary },
  count: { ...textStyles.count, ...weight.semibold, lineHeight: 12, color: color.onPrimary },
});
