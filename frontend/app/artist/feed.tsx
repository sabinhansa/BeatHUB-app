import { Href, useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";

import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { shareInChatRoute } from "@/src/components/messages/parts";
import { listingRoute } from "@/src/components/shop/routes";
import { demoRoute, postRoute, profileRoute, ROUTES } from "@/src/navigation/routes";

// Home. The tab bar owns the bottom safe area, so the feed adds none of its own.
export default function Feed() {
  const router = useRouter();
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const openDetails = useCallback((id: string) => router.push(postRoute(id) as Href), [router]);
  const openProfile = useCallback((id: string) => router.push(profileRoute(id) as Href), [router]);
  const openDemo = useCallback((id: string) => router.push(demoRoute(id) as Href), [router]);
  const openProduct = useCallback((listingId: string) => router.push(listingRoute(listingId)), [router]);
  // A left swipe from the right edge goes to your Profile, the tab to the right of Home.
  const swipeToProfile = useCallback(() => router.navigate(ROUTES.artistProfile), [router]);
  const shareInChat = useCallback((post: { id: string; kind: "beat" | "demo" }) => router.push(shareInChatRoute(post.kind, post.id)), [router]);
  return (
    <FeedScreen
      focused={focused}
      bottomInset={0}
      onOpenDetails={openDetails}
      onOpenProfile={openProfile}
      onOpenDemo={openDemo}
      onOpenProduct={openProduct}
      onShareInChat={shareInChat}
      onSwipeToProfile={swipeToProfile}
    />
  );
}
