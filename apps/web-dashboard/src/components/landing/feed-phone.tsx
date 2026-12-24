import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { animate, useReducedMotion } from "motion/react";
import { POSTS, type Post } from "./content";
import { CoverArt } from "./cover";
import { Icon, IconSwap } from "./icons";
import { claimSound, ease, rubberBand, throwTo, time } from "./motion";

const LAST = POSTS.length - 1;
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/** A working piece of the app: four posts to swipe, play, like and save. */
export function FeedPhone() {
  const reduce = useReducedMotion();
  const phone = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const media = useRef<(HTMLMediaElement | null)[]>([]);
  const glide = useRef<ReturnType<typeof animate> | null>(null);
  const touched = useRef(false);
  const dragged = useRef(false);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const [sound, setSound] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  // Names and captions trail the picture a little, the way they do in the app.
  const follow = useCallback(() => {
    const el = scroller.current;
    if (!el || !track.current) return;
    const at = el.scrollTop / el.clientHeight;
    Array.from(track.current.children).forEach((post, i) => {
      (post as HTMLElement).style.setProperty(
        "--away",
        clamp(i - at, -1, 1).toFixed(3),
      );
    });
    setActive(clamp(Math.round(at), 0, LAST));
  }, []);

  const goTo = useCallback(
    (index: number) => {
      const el = scroller.current;
      if (!el) return;
      const to = clamp(index, 0, LAST) * el.clientHeight;
      glide.current?.stop();
      el.style.scrollSnapType = "none";
      if (reduce) {
        el.scrollTop = to;
        el.style.scrollSnapType = "";
        return;
      }
      glide.current = animate(el.scrollTop, to, {
        duration: time.page,
        ease: ease.glide,
        onUpdate: (v) => (el.scrollTop = v),
        onComplete: () => (el.style.scrollSnapType = ""),
      });
    },
    [reduce],
  );

  const step = (by: number) => {
    touched.current = true;
    const at = active + by;
    if (at >= 0 && at <= LAST) return goTo(at);
    // Nothing further that way: pull against the edge and let go.
    if (track.current && !reduce)
      animate(
        track.current,
        { y: [0, by * -22, 0] },
        { duration: 0.3, ease: ease.enter },
      );
  };

  useEffect(() => {
    follow();
    const seen = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.35 },
    );
    if (phone.current) seen.observe(phone.current);
    return () => {
      seen.disconnect();
      glide.current?.stop();
    };
  }, [follow]);

  useEffect(() => {
    if (reduce) return;
    setPlaying(true);
    // One small tug shows that the feed moves. It never repeats.
    const hint = setTimeout(() => {
      const el = scroller.current;
      if (!el || touched.current || el.scrollTop > 0) return;
      el.style.scrollSnapType = "none";
      glide.current = animate(0, [0, 70, 0], {
        duration: 1,
        times: [0, 0.4, 1],
        ease: ease.move,
        onUpdate: (v) => (el.scrollTop = v),
        onComplete: () => (el.style.scrollSnapType = ""),
      });
    }, 2600);
    return () => clearTimeout(hint);
  }, [reduce]);

  const running = playing && visible;
  useEffect(() => {
    media.current.forEach((el, i) => {
      if (!el) return;
      if (i === active && running) {
        el.muted = !sound;
        el.play().catch(() => {
          el.muted = true;
          setSound(false);
        });
      } else {
        el.pause();
        if (i !== active) el.currentTime = 0;
      }
    });
  }, [active, running, sound]);

  const mute = useCallback(() => setSound(false), []);
  useEffect(() => {
    if (sound) claimSound(mute);
  }, [sound, mute]);

  // The progress line follows the clip, and artwork breathes with the beat.
  useEffect(() => {
    if (!running) return;
    const el = media.current[active];
    const post = track.current?.children[active] as HTMLElement | undefined;
    if (!el || !post) return;
    const item = POSTS[active].media;
    let frame = 0;
    let level = 0.5;
    const tick = () => {
      const part = el.duration ? el.currentTime / el.duration : 0;
      post.style.setProperty("--played", part.toFixed(4));
      if (item.kind === "beat" && !reduce) {
        const now = item.pulse[Math.floor(part * item.pulse.length)] ?? 50;
        level += (now / 100 - level) * 0.28;
        post.style.setProperty("--level", level.toFixed(3));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, running, reduce]);

  // Fingers use the browser's own paging. A mouse gets the same feel from here.
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    touched.current = true;
    dragged.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = scroller.current!;
    glide.current?.stop();
    const from = el.scrollTop;
    const page = el.clientHeight;
    const startY = e.clientY;
    let last = { y: startY, t: e.timeStamp };
    let speed = 0;
    const move = (ev: globalThis.PointerEvent) => {
      const dy = ev.clientY - startY;
      if (!dragged.current && Math.abs(dy) < 6) return;
      dragged.current = true;
      phone.current?.setAttribute("data-held", "true");
      speed = (ev.clientY - last.y) / Math.max(1, ev.timeStamp - last.t);
      last = { y: ev.clientY, t: ev.timeStamp };
      const wanted = from - dy;
      const max = page * LAST;
      const over = wanted < 0 ? wanted : wanted > max ? wanted - max : 0;
      el.scrollTop = clamp(wanted, 0, max);
      track.current!.style.transform = over
        ? `translateY(${-rubberBand(over, page)}px)`
        : "";
    };
    const up = (ev: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      phone.current?.removeAttribute("data-held");
      if (!dragged.current) return;
      const dy = ev.clientY - startY;
      const start = Math.round(from / page);
      const flick = Math.abs(speed) > 0.6 && Math.sign(speed) === Math.sign(dy);
      goTo(Math.abs(dy) > page * 0.22 || flick ? start - Math.sign(dy) : start);
      const inner = track.current!;
      if (inner.style.transform)
        animate(
          inner,
          { transform: "translateY(0px)" },
          { duration: time.page, ease: ease.glide },
        ).then(() => (inner.style.transform = ""));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target !== scroller.current) return;
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    step(by);
  }

  return (
    <div className="l-demo">
      <div className="l-demo-controls">
        <button
          type="button"
          className="l-btn l-btn-ink"
          onClick={() => {
            touched.current = true;
            setSound((v) => !v);
            setPlaying(true);
          }}
        >
          <IconSwap on={sound} from="mute" to="sound" />
          {sound ? "Sound is on" : "Turn sound on"}
        </button>
        <button
          type="button"
          className="l-round"
          aria-label="Previous post"
          onClick={() => step(-1)}
        >
          <Icon name="up" />
        </button>
        <button
          type="button"
          className="l-round"
          aria-label="Next post"
          onClick={() => step(1)}
        >
          <Icon name="down" />
        </button>
      </div>

      <div className="l-phone" ref={phone}>
        <div className="l-screen">
          <div className="l-feed-top" aria-hidden="true">
            <span className="l-on">Drops</span>
            <span>Following</span>
            <Icon name="search" />
          </div>
          <div
            ref={scroller}
            className="l-feed"
            role="region"
            aria-label="Drops, a sample of the BeatHUB feed. Use the up and down arrow keys to change post."
            tabIndex={0}
            onScroll={follow}
            onPointerDown={onPointerDown}
            onKeyDown={onKeyDown}
          >
            <div ref={track}>
              {POSTS.map((post, i) => (
                <FeedPost
                  key={post.id}
                  post={post}
                  active={i === active}
                  near={Math.abs(i - active) <= 1}
                  playing={playing}
                  liked={!!liked[post.id]}
                  saved={!!saved[post.id]}
                  mediaRef={(el) => {
                    media.current[i] = el;
                  }}
                  wasDragged={() => dragged.current}
                  onToggle={() => setPlaying((v) => !v)}
                  onLike={(v) => setLiked((all) => ({ ...all, [post.id]: v }))}
                  onSave={(v) => setSaved((all) => ({ ...all, [post.id]: v }))}
                />
              ))}
            </div>
          </div>
          <div className="l-tabs" aria-hidden="true">
            <span className="l-on">
              <Icon name="home" filled />
              Home
            </span>
            <span>
              <Icon name="bag" />
              Shop
            </span>
            <span className="l-tab-play">
              <Icon name="play" />
            </span>
            <span>
              <Icon name="comment" />
              Messages
            </span>
            <span>
              <Icon name="user" />
              Profile
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeedPost({
  post,
  active,
  near,
  playing,
  liked,
  saved,
  mediaRef,
  wasDragged,
  onToggle,
  onLike,
  onSave,
}: {
  post: Post;
  active: boolean;
  near: boolean;
  playing: boolean;
  liked: boolean;
  saved: boolean;
  mediaRef: (el: HTMLMediaElement | null) => void;
  wasDragged: () => boolean;
  onToggle: () => void;
  onLike: (v: boolean) => void;
  onSave: (v: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const heart = useRef<HTMLButtonElement>(null);
  const burst = useRef<HTMLSpanElement>(null);
  const tap = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(tap.current), []);

  function onTap(e: MouseEvent) {
    if (wasDragged()) return;
    // detail is 0 when the click came from the keyboard, where there is no second tap to wait for.
    if (e.detail === 0) return onToggle();
    if (tap.current === undefined) {
      tap.current = setTimeout(() => {
        tap.current = undefined;
        onToggle();
      }, 240);
      return;
    }
    clearTimeout(tap.current);
    tap.current = undefined;
    if (reduce || !burst.current || !heart.current) return onLike(true);
    throwTo(burst.current, { x: e.clientX, y: e.clientY }, heart.current, () =>
      onLike(true),
    );
  }

  const { media } = post;
  return (
    <article
      className="l-post"
      aria-label={`${post.product} by ${post.creator}`}
      inert={!active}
    >
      {media.kind === "video" ? (
        <video
          ref={mediaRef}
          className={media.wide ? "l-wide" : undefined}
          src={media.src}
          poster={media.poster}
          preload={near ? "auto" : "none"}
          muted
          loop
          playsInline
        />
      ) : (
        <>
          <CoverArt kind={post.cover} tall />
          <audio
            ref={mediaRef}
            src={media.src}
            preload={near ? "auto" : "none"}
            loop
          />
        </>
      )}
      <button
        type="button"
        className="l-tap"
        onClick={onTap}
        aria-label={playing ? `Pause ${post.product}` : `Play ${post.product}`}
      >
        <span className="l-paused" data-on={!playing}>
          <Icon name="play" />
        </span>
      </button>
      <span className="l-burst" ref={burst} aria-hidden="true">
        <Icon name="heart" filled />
      </span>
      <div className="l-rail">
        <button
          ref={heart}
          type="button"
          aria-pressed={liked}
          onClick={() => onLike(!liked)}
        >
          <IconSwap on={liked} from="heart" to="heart" filled />
          Like
        </button>
        <span aria-hidden="true">
          <Icon name="comment" />
          Comment
        </span>
        <button
          type="button"
          aria-pressed={saved}
          onClick={() => onSave(!saved)}
        >
          <IconSwap on={saved} from="save" to="save" filled />
          Save
        </button>
        <a href="#record" className="l-rail-main">
          <b>
            <Icon name="mic" />
          </b>
          Record
        </a>
      </div>
      <div className="l-meta">
        <p className="l-who">
          <i>{post.creator[0]}</i>
          {post.creator}
        </p>
        <a href="#license" className="l-chip">
          <span className="l-thumb">
            <CoverArt kind={post.cover} />
          </span>
          <span>
            <b>{post.product}</b>
            Beat, {post.price.toLowerCase()}
          </span>
          <Icon name="right" />
        </a>
        <p>{post.caption}</p>
      </div>
      <span className="l-progress" aria-hidden="true" />
    </article>
  );
}
