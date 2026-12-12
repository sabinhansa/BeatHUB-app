import { useLocalSearchParams } from "expo-router";
import React from "react";

import { ConversationScreen } from "@/src/components/messages/ConversationScreen";

export default function Conversation() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <ConversationScreen threadId={String(threadId)} />;
}
