import { setAudioModeAsync } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { Post } from "@/src/contracts/m1";
import type { ListenSource } from "@/src/contracts/social";
import { createListenTracker, Listen } from "@/src/feed/listening";
import { audiblePost, feedPlayer } from "@/src/feed/playback";
import { isDevicePost } from "@/src/feed/postMedia";
import { useLivePreview } from "@/src/feed/useLivePreview";

/** Keeps the app's foreground state, so the feed pauses when the app goes to the background. */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setActive(next === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * `onListen` reports how long each post was really heard, once per visit (live sessions only), with
 * the `source` it was opened from: by then the viewer may already be on the other tab.
 */
export function useFeedPlayback(posts: Post[], byId: Map<string, Post>, focused: boolean, live: boolean, source: ListenSource, onListen?: (listen: Listen & { source: ListenSource }) => void) {
  const appActive = useAppActive();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pausedId, setPausedId] = useState<string | null>(null);
  // Bundled media play even with the ring/silent switch on, like any social feed.
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined); }, []);

  const currentActive = activeId && byId.has(activeId) ? activeId : posts[0]?.id ?? null;
  const audible = audiblePost(currentActive, pausedId, focused && appActive);

  // One player for the feed: a new active post stops the previous one before it starts.
  useEffect(() => {
    if (audible) feedPlayer.play(audible);
    else feedPlayer.stop();
  }, [audible]);
  useEffect(() => () => feedPlayer.stop(), []);

  // Live sessions play the private preview (its link is renewed once); fixtures play bundled media.
  const uploads = live || posts.some(isDevicePost);
  const next = uploads && currentActive ? posts[posts.findIndex((post) => post.id === currentActive) + 1] ?? null : null;
  const livePreview = useLivePreview(uploads, audible ? byId.get(audible) ?? null : null, { next });

  const report = useRef(onListen);
  report.current = onListen;
  const visit = useRef<{ postId: string | null; source: ListenSource }>({ postId: null, source });
  const [tracker] = useState(() => createListenTracker((listen) => report.current?.({ ...listen, source: visit.current.source })));
  const onScreen = focused && appActive ? currentActive : null;
  useEffect(() => {
    tracker.show(onScreen);
    if (visit.current.postId !== onScreen) visit.current = { postId: onScreen, source };
  }, [onScreen, source, tracker]);
  useEffect(() => () => tracker.show(null), [tracker]);

  const activeRef = useRef<string | null>(null);
  const onActiveChange = useCallback((post: Post | null) => {
    const id = post?.id ?? null;
    if (id === activeRef.current) return; // viewability can repeat the same post; only a new one counts
    activeRef.current = id;
    setActiveId(id);
    setPausedId(null); // a newly reached post always starts playing
  }, []);

  const onTogglePlay = useCallback((post: Post) => {
    setPausedId((current) => (current === post.id ? null : post.id));
  }, []);

  /** Moves to the post another tab rests on, or to its first post. */
  const resumeAt = useCallback((postId: string | null) => {
    activeRef.current = postId;
    setActiveId(postId);
    setPausedId(null);
  }, []);

  return { currentActive, pausedId, audible, livePreview, onPlayed: live ? tracker.tick : undefined, onActiveChange, onTogglePlay, resumeAt };
}
