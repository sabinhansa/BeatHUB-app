import { Stack } from "expo-router";
import React from "react";

import { DEEPER, TASK } from "@/src/navigation/transitions";
import { color } from "@/src/theme";

// Messages stack (lane M): inbox, conversation, the "with" opener and the share picker. The inbox
// is the initial route, so a conversation opened from elsewhere still has the inbox behind it.
export const unstable_settings = { initialRouteName: "index" };

export default function MessagesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, ...DEEPER }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[threadId]" />
      <Stack.Screen name="with/[profileId]" options={{ animation: "none" }} />
      <Stack.Screen name="share" options={TASK} />
    </Stack>
  );
}
