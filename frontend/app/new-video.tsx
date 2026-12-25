import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { LoadingState } from "@/src/components/ui";
import { VideoFlow } from "@/src/components/video/VideoFlow";
import { demoRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Create > Post a video, and "Make a video with this beat" in the feed, which brings the beat along.
export default function NewVideo() {
  const router = useRouter();
  const { beatId } = useLocalSearchParams<{ beatId?: string }>();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <VideoFlow
      userId={user.id}
      beatId={beatId || undefined}
      onClose={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onPosted={(postId) => router.replace(demoRoute(postId) as Href)}
    />
  );
}
