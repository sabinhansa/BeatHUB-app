import { useAudioPlayer } from "expo-audio";
import { VideoPlayer, VideoView, useVideoPlayer } from "expo-video";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, ImageSourcePropType, Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { usePostFile } from "@/src/components/feed/usePostFile";
import { AppText, Button } from "@/src/components/ui";
import type { Demo, Post, VideoEdit, VideoRef } from "@/src/contracts/m1";
import { createEmitter, PlaybackClock } from "@/src/feed/clock";
import { loadPostFile, streamPostFile } from "@/src/feed/postFiles";
import { isDevicePost, postAsset, postDuration } from "@/src/feed/postMedia";
import { useSoundFade } from "@/src/feed/soundFade";
import { usePostFileDeps } from "@/src/feed/useLivePreview";
import { isLandscape, MediaAsset } from "@/src/media/catalog";
import { color, spacing, veil } from "@/src/theme";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { useBeatSound } from "@/src/media/useBeatSound";
import { useTakePlayer } from "@/src/media/useTakePlayer";
import { SHARED_SESSION } from "@/src/media/audioSession";
import { duration, easing } from "@/src/motion";
import { useVideoMix } from "@/src/video/useVideoMix";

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
  /**
   * Live posts only: the clock of the shared preview player, or null for a post it is not playing.
   * Leave it out on fixtures.
   */
  liveClock?: PlaybackClock | null;
}

/**
 * The post's media layer: a session video (filling when portrait; when landscape, whole over a
 * dimmed blur of its own poster, so the bars are never dead black), or a beat over its generated artwork. Plays only while `playing`; every player also
 * registers with the global stopper so sign-out, Shop previews and account switches silence it.
 */
export function PostMedia({ post, playing, artId, onClock, liveClock }: PostMediaProps) {
  const asset = postAsset(post);
  if (asset?.kind === "video") return <VideoMedia asset={asset} playing={playing} onClock={onClock} />;
  if (asset?.kind === "audio") return <AudioMedia asset={asset} playing={playing} artId={artId} onClock={onClock} />;
  if (post.kind === "demo" && post.voiceOver) return <DeviceTakeMedia post={post} voiceOver={post.voiceOver} playing={playing} artId={artId} onClock={onClock} />;
  if (post.video && post.edit && isDevicePost(post)) return <DeviceVideoMedia post={post} video={post.video} edit={post.edit} playing={playing} onClock={onClock} />;
  if (liveClock !== undefined && post.video) return <LiveVideoMedia post={post} video={post.video} playing={playing} onClock={onClock} />;
  if (liveClock !== undefined) return <LiveAudioMedia post={post} artId={artId} clock={liveClock} onClock={onClock} />;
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
    p.timeUpdateEventInterval = TICK_SEC;
    // Bundled clips are local: start on the first decoded frames instead of waiting for a deep buffer.
    try { p.bufferOptions = { ...p.bufferOptions, minBufferForPlayback: 0.5, waitsToMinimizeStalling: false }; } catch { /* not supported here */ }
  });
  useSoundFade(player, playing);
  return (
    <VideoStage
      id={asset.id}
      player={player}
      playing={playing}
      durationSec={asset.durationSec}
      landscape={isLandscape(asset)}
      poster={asset.poster}
      onClock={onClock}
    />
  );
}

interface VideoStageProps {
  id: string;
  player: VideoPlayer;
  playing: boolean;
  durationSec: number;
  landscape: boolean;
  poster?: ImageSourcePropType;
  /** Where the shown part begins in the file. */
  startSec?: number;
  onClock?: PostMediaProps["onClock"];
}

/** Draws one video player, with its poster on top until the first frame, and gives it a clock. The caller starts and stops it. */
function VideoStage({ id, player, playing, durationSec, landscape, poster: posterSource, startSec, onClock }: VideoStageProps) {
  const latestPlaying = useLatest(playing);
  const [frame, setFrame] = useState(false);

  const emitter = useMemo(() => createEmitter(), []);
  useEffect(() => {
    const sub = player.addListener("timeUpdate", ({ currentTime }) => emitter.emit(Math.max(0, currentTime - (startSec ?? 0))));
    return () => sub.remove();
  }, [emitter, player, startSec]);

  const clock = useMemo<PlaybackClock>(() => {
    return {
      getDuration: () => (player.duration > 0 && startSec === undefined ? player.duration : durationSec),
      getTime: () => Math.max(0, (player.currentTime ?? 0) - (startSec ?? 0)),
      subscribe: emitter.subscribe,
      hold: () => { try { player.pause(); } catch { /* released */ } },
      seek: (timeSec) => {
        try {
          player.currentTime = timeSec + (startSec ?? 0);
          if (latestPlaying.current) player.play();
          emitter.emit(timeSec);
        } catch { /* released */ }
      },
    };
  }, [durationSec, emitter, latestPlaying, player, startSec]);
  useEffect(() => {
    onClock?.(clock);
    return () => onClock?.(null);
  }, [clock, onClock]);

  const fit = landscape ? "contain" : "cover";
  const poster = useSharedValue(1);
  useEffect(() => {
    poster.value = withTiming(frame ? 0 : 1, { duration: duration.fast, easing: frame ? easing.exit : easing.enter });
  }, [frame, poster]);
  const posterStyle = useAnimatedStyle(() => ({ opacity: poster.value }));

  return (
    <View style={styles.video} testID={`feed-video-${id}`} accessible={false} importantForAccessibility="no-hide-descendants">
      {landscape && posterSource ? (
        <>
          <Image source={posterSource} style={styles.fill} resizeMode="cover" blurRadius={BACKDROP_BLUR} testID={`feed-backdrop-${id}`} />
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
        testID={`feed-video-view-${id}`}
      />
      {/* Poster until the first frame draws, with the same fit, so letterboxing never jumps. */}
      {posterSource ? (
        <Animated.View style={[StyleSheet.absoluteFill, posterStyle, { pointerEvents: "none" }]}>
          <Image source={posterSource} style={styles.fill} resizeMode={fit} testID={`feed-poster-${id}`} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** An uploaded video. Phones stream it. A browser can't send the session header, so there it is fetched first. */
function LiveVideoMedia({ post, video, playing, onClock }: { post: Post; video: VideoRef; playing: boolean; onClock?: PostMediaProps["onClock"] }) {
  const deps = usePostFileDeps();
  const poster = usePostFile(post, "poster");
  const player = useVideoPlayer(null, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = TICK_SEC;
    // The posts above and below load too. A short buffer is enough for them to start at once.
    try { p.bufferOptions = { ...p.bufferOptions, preferredForwardBufferDuration: 6 }; } catch { /* not supported here */ }
  });
  useSoundFade(player, playing);
  const latest = useLatest({ post, playing });
  const [failed, setFailed] = useState(false);
  const resumeAt = useRef(0);
  const renewed = useRef(false);
  const turn = useRef(0);

  const load = useCallback(async () => {
    turn.current += 1;
    const mine = turn.current;
    setFailed(false);
    try {
      const source = Platform.OS === "web" ? { uri: await loadPostFile(latest.current.post, "video", deps) } : await streamPostFile(latest.current.post, "video", deps);
      if (mine !== turn.current) return;
      await player.replaceAsync(source);
      if (mine !== turn.current) return;
      if (resumeAt.current > 0) player.currentTime = resumeAt.current;
      if (latest.current.playing) player.play();
    } catch {
      if (mine === turn.current) setFailed(true);
    }
  }, [deps, latest, player]);

  useEffect(() => {
    renewed.current = false;
    resumeAt.current = 0;
    void load();
    return () => { turn.current += 1; };
  }, [load, video.path]);

  useEffect(() => {
    const status = player.addListener("statusChange", ({ status: next }) => {
      if (next === "readyToPlay") renewed.current = false;
      if (next !== "error") return;
      // A long pause outlives the link. Renew it once and continue where the video stopped.
      if (renewed.current) return setFailed(true);
      renewed.current = true;
      void load();
    });
    const time = player.addListener("timeUpdate", ({ currentTime }) => { if (currentTime > 0) resumeAt.current = currentTime; });
    return () => { status.remove(); time.remove(); };
  }, [load, player]);

  return (
    <>
      <VideoStage
        id={post.id}
        player={player}
        playing={playing}
        durationSec={video.durationSec ?? postDuration(post)}
        landscape={video.width > video.height}
        poster={poster ? { uri: poster } : undefined}
        onClock={onClock}
      />
      {failed && playing ? (
        <View style={styles.issue} testID={`feed-video-issue-${post.id}`}>
          <AppText variant="meta" tone="secondary" accessibilityLiveRegion="polite">Can&apos;t load the video.</AppText>
          <Button label="Retry" variant="link" size="sm" onPress={() => { renewed.current = false; void load(); }} testID={`feed-video-retry-${post.id}`} />
        </View>
      ) : null}
    </>
  );
}

/** A video kept on this device. Nothing converted the file, so its cut and its beat are played here. */
function DeviceVideoMedia({ post, video, edit, playing, onClock }: { post: Post; video: VideoRef; edit: VideoEdit; playing: boolean; onClock?: PostMediaProps["onClock"] }) {
  const { load } = useBeatInfo(edit.beatVolume > 0 ? edit.beatId : null);
  const { sound } = useBeatSound(load.status === "ready" ? load.beat : undefined);
  const beat = useMemo(() => (sound.status === "ready" ? { source: sound.source, durationSec: sound.durationSec } : null), [sound]);
  const player = useVideoPlayer({ uri: video.url! }, (made) => { made.timeUpdateEventInterval = TICK_SEC; });
  useVideoMix({ player, edit, beat, playing });
  return (
    <VideoStage
      id={post.id}
      player={player}
      playing={playing}
      durationSec={edit.lengthSec}
      startSec={edit.startSec}
      landscape={video.width > video.height}
      poster={post.poster?.url ? { uri: post.poster.url } : undefined}
      onClock={onClock}
    />
  );
}

/** A live beat or demo: its cover, or generated artwork. The sound comes from the shared preview player. */
function LiveAudioMedia({ post, artId, clock, onClock }: { post: Post; artId: string; clock: PlaybackClock | null; onClock?: PostMediaProps["onClock"] }) {
  const cover = usePostFile(post, "cover");
  const length = postDuration(post);
  // The player does not know the length until it has loaded.
  const shown = useMemo<PlaybackClock | null>(() => clock && { ...clock, getDuration: () => clock.getDuration() || length }, [clock, length]);
  useEffect(() => {
    onClock?.(shown);
    return () => onClock?.(null);
  }, [onClock, shown]);
  return (
    <>
      <FeedArtwork id={artId} />
      {cover ? (
        <View style={styles.video} accessible={false} importantForAccessibility="no-hide-descendants">
          <Image source={{ uri: cover }} style={styles.fill} resizeMode="cover" blurRadius={BACKDROP_BLUR} />
          <View style={[styles.fill, styles.backdropDim]} />
          <Image source={{ uri: cover }} style={styles.fill} resizeMode="contain" testID={`feed-cover-${post.id}`} />
        </View>
      ) : null}
    </>
  );
}

/** A take kept on this device: the voice and its beat play together here, the way the server would mix them. */
function DeviceTakeMedia({ post, voiceOver, playing, artId, onClock }: { post: Demo; voiceOver: NonNullable<Demo["voiceOver"]>; playing: boolean; artId: string; onClock?: PostMediaProps["onClock"] }) {
  const { load } = useBeatInfo(post.beatId);
  const { sound } = useBeatSound(voiceOver.withBeat && load.status === "ready" ? load.beat : undefined);
  const { url, durationSec } = post.audio;
  const voice = useCallback(async () => url, [url]);
  const lead = Math.max(0, voiceOver.leadMs) / 1000;
  const waiting = voiceOver.withBeat && (load.status === "loading" || sound.status === "loading");
  const take = useTakePlayer({ voice, beat: sound.status === "ready" ? sound.source : null, leadMs: voiceOver.leadMs, durationSec: (durationSec ?? postDuration(post)) + lead });
  const { elapsed, issue, playFrom, stop, total } = take;

  const wanted = playing && !waiting && issue === null;
  // It starts over at its end, like every other post. `elapsed` is back at zero only then.
  const ended = wanted && !take.playing && elapsed === 0;
  const at = useLatest(elapsed);
  const sounding = useLatest(take.playing);
  useEffect(() => {
    if (!wanted) stop();
    else if (!sounding.current) void playFrom(at.current);
  }, [at, ended, playFrom, sounding, stop, wanted]);

  const emitter = useMemo(() => createEmitter(), []);
  useEffect(() => { emitter.emit(elapsed); }, [elapsed, emitter]);
  const latest = useLatest({ wanted, playFrom });
  const clock = useMemo<PlaybackClock>(() => ({
    getDuration: () => total,
    getTime: () => at.current,
    subscribe: emitter.subscribe,
    hold: stop,
    seek: (timeSec) => {
      emitter.emit(timeSec);
      if (latest.current.wanted) void latest.current.playFrom(timeSec);
    },
  }), [at, emitter, latest, stop, total]);
  useEffect(() => {
    onClock?.(clock);
    return () => onClock?.(null);
  }, [clock, onClock]);
  return <FeedArtwork id={artId} />;
}

function AudioMedia({ asset, playing, artId, onClock }: { asset: MediaAsset; playing: boolean; artId: string; onClock?: PostMediaProps["onClock"] }) {
  const player = useAudioPlayer(asset.source, { updateInterval: TICK_SEC * 1000, ...SHARED_SESSION });
  const latestPlaying = useLatest(playing);

  useEffect(() => { player.loop = true; }, [player]);
  useSoundFade(player, playing);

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

/** Fixture posts without bundled media: artwork and a local clock. */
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
/** Clears the play control in the middle. */
const ISSUE_OFFSET = 56;

const styles = StyleSheet.create({
  // Explicit size: with only edge offsets, a <video> on web and an Image of a bundled asset (which
  // gets the file's pixel size as its default width and height, on native and web) keep their
  // intrinsic size. The poster then drew at 640x402 or 360x640 from the top-left corner.
  fill: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  backdropDim: { backgroundColor: veil },
  issue: { position: "absolute", top: "50%", alignSelf: "center", marginTop: ISSUE_OFFSET, zIndex: 2, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  video: { ...StyleSheet.absoluteFillObject, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" },
});
