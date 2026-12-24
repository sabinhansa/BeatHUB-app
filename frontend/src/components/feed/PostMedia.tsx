import { useAudioPlayer } from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import type { Post } from "@/src/contracts/m1";
import { createEmitter, PlaybackClock } from "@/src/feed/clock";
import { registerPlaybackStopper } from "@/src/feed/playback";
import { postAsset, postDuration } from "@/src/feed/postMedia";
import { isLandscape, MediaAsset } from "@/src/media/catalog";
import { color, veil } from "@/src/theme";
import { duration, easing } from "@/src/motion";

export { postAsset, postDuration };

/** Player time updates per second (the progress line tweens linearly between them). */
export const TICK_SEC = 0.25;

export interface PostMediaProps {
  post: Post;
  /** True only for the one audible post: the active card, feed focused, app in the foreground, not paused. */
  playing: boolean;
  /** Seed for the generated artwork behind audio posts. */
  artId: string;
  /** Receives the post's playback clock once its player exists. */
  onClock?: (clock: PlaybackClock | null) => void;
}

/**
 * The post's media layer: a session video (filling when portrait; when landscape, whole over a
 * dimmed blur of its own poster, so the bars are never dead black), or a beat over its generated artwork. Plays only while `playing`; every player also
 * registers with the global stopper so sign-out, Shop previews and account switches silence it.
 */
export function PostMedia({ post, playing, artId, onClock }: PostMediaProps) {
  const asset = postAsset(post);
  if (asset?.kind === "video") return <VideoMedia asset={asset} playing={playing} onClock={onClock} />;
  if (asset?.kind === "audio") return <AudioMedia asset={asset} playing={playing} artId={artId} onClock={onClock} />;
  return <SimulatedMedia durationSec={postDuration(post)} playing={playing} artId={artId} onClock={onClock} />;
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

function VideoMedia({ asset, playing, onClock }: { asset: MediaAsset; playing: boolean; onClock?: PostMediaProps["onClock"] }) {
  const player = useVideoPlayer(asset.source, (p) => {
    p.loop = true;
    p.muted = false;
    p.timeUpdateEventInterval = TICK_SEC;
    // Bundled clips are local: start on the first decoded frames instead of waiting for a deep buffer.
    try { p.bufferOptions = { ...p.bufferOptions, minBufferForPlayback: 0.5, waitsToMinimizeStalling: false }; } catch { /* not supported here */ }
  });
  const latestPlaying = useLatest(playing);
  const [frame, setFrame] = useState(false);

  useEffect(() => {
    try {
      if (playing) player.play();
      else player.pause();
    } catch { /* released */ }
  }, [playing, player]);
  useEffect(() => registerPlaybackStopper(() => { try { player.pause(); } catch { /* released */ } }), [player]);

  const emitter = useMemo(() => createEmitter(), []);
  useEffect(() => {
    const sub = player.addListener("timeUpdate", ({ currentTime }) => emitter.emit(currentTime));
    return () => sub.remove();
  }, [emitter, player]);

  const clock = useMemo<PlaybackClock>(() => {
    return {
      getDuration: () => (player.duration > 0 ? player.duration : asset.durationSec),
      getTime: () => player.currentTime ?? 0,
      subscribe: emitter.subscribe,
      hold: () => { try { player.pause(); } catch { /* released */ } },
      seek: (timeSec) => {
        try {
          player.currentTime = timeSec;
          if (latestPlaying.current) player.play();
          emitter.emit(timeSec);
        } catch { /* released */ }
      },
    };
  }, [asset.durationSec, emitter, latestPlaying, player]);
  useEffect(() => {
    onClock?.(clock);
    return () => onClock?.(null);
  }, [clock, onClock]);

  const landscape = isLandscape(asset);
  const fit = landscape ? "contain" : "cover";
  const poster = useSharedValue(1);
  useEffect(() => {
    poster.value = withTiming(frame ? 0 : 1, { duration: duration.fast, easing: frame ? easing.exit : easing.enter });
  }, [frame, poster]);
  const posterStyle = useAnimatedStyle(() => ({ opacity: poster.value }));

  return (
    <View style={styles.video} testID={`feed-video-${asset.id}`} accessible={false} importantForAccessibility="no-hide-descendants">
      {landscape && asset.poster ? (
        <>
          <Image source={asset.poster} style={styles.fill} resizeMode="cover" blurRadius={BACKDROP_BLUR} testID={`feed-backdrop-${asset.id}`} />
          <View style={[styles.fill, styles.backdropDim]} />
        </>
      ) : null}
      <VideoView
        player={player}
        style={styles.fill}
        contentFit={fit}
        nativeControls={false}
        allowsPictureInPicture={false}
        playsInline
        onFirstFrameRender={() => setFrame(true)}
        testID={`feed-video-view-${asset.id}`}
      />
      {/* Poster until the first frame draws, with the same fit, so letterboxing never jumps. */}
      {asset.poster ? (
        <Animated.View style={[StyleSheet.absoluteFill, posterStyle, { pointerEvents: "none" }]}>
          <Image source={asset.poster} style={styles.fill} resizeMode={fit} testID={`feed-poster-${asset.id}`} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function AudioMedia({ asset, playing, artId, onClock }: { asset: MediaAsset; playing: boolean; artId: string; onClock?: PostMediaProps["onClock"] }) {
  const player = useAudioPlayer(asset.source, { updateInterval: TICK_SEC * 1000 });
  const latestPlaying = useLatest(playing);

  useEffect(() => { player.loop = true; }, [player]);
  useEffect(() => {
    try {
      if (playing) player.play();
      else player.pause();
    } catch { /* released */ }
  }, [playing, player]);
  useEffect(() => registerPlaybackStopper(() => { try { player.pause(); } catch { /* released */ } }), [player]);

  const emitter = useMemo(() => createEmitter(), []);
  useEffect(() => {
    const sub = player.addListener("playbackStatusUpdate", (status) => emitter.emit(status.currentTime));
    return () => sub.remove();
  }, [emitter, player]);

  const clock = useMemo<PlaybackClock>(() => {
    return {
      getDuration: () => (player.duration > 0 ? player.duration : asset.durationSec),
      getTime: () => player.currentTime ?? 0,
      subscribe: emitter.subscribe,
      hold: () => { try { player.pause(); } catch { /* released */ } },
      seek: (timeSec) => {
        emitter.emit(timeSec);
        void player.seekTo(timeSec).then(
          () => { if (latestPlaying.current) player.play(); },
          () => undefined,
        );
      },
    };
  }, [asset.durationSec, emitter, latestPlaying, player]);
  useEffect(() => {
    onClock?.(clock);
    return () => onClock?.(null);
  }, [clock, onClock]);

  return <FeedArtwork id={artId} />;
}

/** Posts without bundled media (live adapter posts): artwork and a local clock, as before. */
function SimulatedMedia({ durationSec, playing, artId, onClock }: { durationSec: number; playing: boolean; artId: string; onClock?: PostMediaProps["onClock"] }) {
  const state = useRef({ time: 0, held: false });
  const emitter = useMemo(() => createEmitter(), []);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (state.current.held) return;
      const next = state.current.time + TICK_SEC;
      state.current.time = next >= durationSec ? 0 : next;
      emitter.emit(state.current.time);
    }, TICK_SEC * 1000);
    return () => clearInterval(timer);
  }, [durationSec, emitter, playing]);

  const clock = useMemo<PlaybackClock>(() => ({
    getDuration: () => durationSec,
    getTime: () => state.current.time,
    subscribe: emitter.subscribe,
    hold: () => { state.current.held = true; },
    seek: (timeSec) => {
      state.current = { time: timeSec, held: false };
      emitter.emit(timeSec);
    },
  }), [durationSec, emitter]);
  useEffect(() => {
    onClock?.(clock);
    return () => onClock?.(null);
  }, [clock, onClock]);

  return <FeedArtwork id={artId} />;
}

/** Strong enough that the backdrop reads as colour and light, never as a second picture. */
const BACKDROP_BLUR = 28;

const styles = StyleSheet.create({
  // Explicit size: with only edge offsets, a <video> on web and an Image of a bundled asset (which
  // gets the file's pixel size as its default width and height, on native and web) keep their
  // intrinsic size. The poster then drew at 640x402 or 360x640 from the top-left corner.
  fill: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  backdropDim: { backgroundColor: veil },
  video: { ...StyleSheet.absoluteFillObject, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" },
});
