import { Href, useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";

import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { shareInChatRoute } from "@/src/components/messages/parts";
import { SHOP_ROUTES } from "@/src/components/shop/routes";
import { demoRoute, newVideoRoute, postRoute, profileRoute, recordRoute, ROUTES } from "@/src/navigation/routes";

// Home. The tab bar owns the bottom safe area, so the feed adds none of its own.
export default function Feed() {
  const router = useRouter();
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const openDetails = useCallback((id: string) => router.push(postRoute(id) as Href), [router]);
  const openProfile = useCallback((id: string, arrived?: boolean) => router.push(profileRoute(id, arrived) as Href), [router]);
  const openDemo = useCallback((id: string) => router.push(demoRoute(id) as Href), [router]);
  const openProduct = useCallback((listingId: string) => router.push(SHOP_ROUTES.listing(listingId)), [router]);
  const record = useCallback((beatId: string) => router.push(recordRoute(beatId) as Href), [router]);
  const makeVideo = useCallback((beatId: string) => router.push(newVideoRoute(beatId) as Href), [router]);
  const shareInChat = useCallback((post: { id: string; kind: "beat" | "demo" }) => router.push(shareInChatRoute(post.kind, post.id)), [router]);
  const openSearch = useCallback(() => router.push(ROUTES.search as Href), [router]);
  return (
    <FeedScreen
      onSearch={openSearch}
      focused={focused}
      bottomInset={0}
      onOpenDetails={openDetails}
      onOpenProfile={openProfile}
      onOpenDemo={openDemo}
      onOpenProduct={openProduct}
      onRecord={record}
      onMakeVideo={makeVideo}
      onShareInChat={shareInChat}
    />
  );
}
