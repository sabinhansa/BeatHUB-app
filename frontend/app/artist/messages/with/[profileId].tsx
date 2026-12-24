import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";

import { MESSAGES_HOME, threadRoute } from "@/src/components/messages/parts";
import { EmptyState, LoadingState } from "@/src/components/ui";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

// /artist/messages/with/<profileId>: finds or starts the 1:1 thread with a profile, then replaces
// itself with the conversation. A public profile's Message button pushes this.
export default function MessageWith() {
  const { profileId } = useLocalSearchParams<{ profileId: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { messagesReady, openThreadWith } = useData();
  const done = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!messagesReady || done.current || !profileId) return;
    done.current = true;
    if (profileId === user?.id) {
      router.replace("/artist/messages");
      return;
    }
    void openThreadWith(String(profileId)).then(
      (threadId) => router.replace(threadRoute(threadId)),
      () => setFailed(true),
    );
  }, [failed, messagesReady, openThreadWith, profileId, router, user?.id]);
  if (failed) {
    return (
      <EmptyState
        fill
        icon="chatbubbles-outline"
        title="Couldn't open this chat"
        message="The account may be gone, or you may be offline."
        action={{ label: "Try again", onPress: () => { done.current = false; setFailed(false); } }}
        secondaryAction={{ label: "Back to Messages", onPress: () => router.replace(MESSAGES_HOME) }}
      />
    );
  }
  return <LoadingState label="Opening chat…" />;
}
