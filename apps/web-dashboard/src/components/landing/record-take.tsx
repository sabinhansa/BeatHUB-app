import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { animate, useReducedMotion } from "motion/react";
import { CONTAGIOUS_PEAKS, CONTAGIOUS_SECONDS } from "./content";
import { Icon, IconSwap } from "./icons";
import { claimSound, ease, rubberBand, time } from "./motion";

/** A sample vocal: four phrases with a breath between them. */
const TAKE = CONTAGIOUS_PEAKS.map((_, i) => {
  const phrase = (i % 30) / 24;
  if (phrase >= 1) return 3;
  const swell = Math.sin(Math.PI * phrase) ** 0.6;
  const syllable =
    0.55 + 0.45 * Math.abs(Math.sin(i * 1.9) * Math.cos(i * 0.7));
  return Math.round(swell * syllable * 92) + 4;
});

const WAITING = TAKE.map(() => 4);

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Bars({ values, down }: { values: readonly number[]; down?: boolean }) {
  return (
    <svg
      viewBox={`0 0 ${values.length * 10} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {values.map((v, i) => (
        <rect
          key={i}
          x={i * 10 + 1.5}
          y={down ? 0 : 100 - v}
          width="7"
          height={v}
        />
      ))}
    </svg>
  );
}

type Phase = "idle" | "playing" | "recording";

export function RecordTake() {
  const reduce = useReducedMotion();
  const wave = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const at = useRef(0);
  const range = useRef<[number, number] | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [kept, setKept] = useState(false);
  const [second, setSecond] = useState(0);

  /** Paints a position, 0 to 1, without going through React. */
  const paint = useCallback((part: number) => {
    at.current = part;
    const el = wave.current;
    if (!el) return;
    el.style.setProperty("--at", `${part * 100}%`);
    const take = range.current;
    el.style.setProperty("--take-from", `${(take?.[0] ?? 0) * 100}%`);
    el.style.setProperty("--take-to", `${(take?.[1] ?? 0) * 100}%`);
    setSecond(Math.floor(part * CONTAGIOUS_SECONDS));
  }, []);

  const stop = useCallback(() => {
    audio.current?.pause();
    setPhase((now) => {
      if (now === "recording") setKept(true);
      return "idle";
    });
  }, []);

  const start = (next: "playing" | "recording") => {
    const el = audio.current;
    if (!el) return;
    if (at.current > 0.97) paint(0);
    if (next === "recording") {
      range.current = [at.current, at.current];
      setKept(false);
      paint(at.current);
    }
    el.currentTime = at.current * CONTAGIOUS_SECONDS;
    claimSound(stop);
    setPhase(next);
    // If the browser refuses to play, stopping is more honest than a silent take.
    el.play().catch(stop);
  };

  useEffect(() => {
    if (phase === "idle") return;
    let frame = 0;
    const tick = () => {
      const el = audio.current;
      if (!el) return;
      const part = Math.min(1, el.currentTime / CONTAGIOUS_SECONDS);
      if (phase === "recording" && range.current) range.current[1] = part;
      paint(part);
      if (part >= 0.995 || el.ended) return stop();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, paint, stop]);

  useEffect(() => {
    const el = audio.current;
    return () => el?.pause();
  }, []);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const el = wave.current!;
    const box = el.getBoundingClientRect();
    if (phase !== "idle") stop();
    el.setPointerCapture(e.pointerId);
    el.dataset.held = "true";
    const place = (x: number) => {
      const wanted = (x - box.left) / box.width;
      const part = Math.min(1, Math.max(0, wanted));
      paint(part);
      const over = (wanted - part) * box.width;
      if (knob.current)
        knob.current.style.translate = `${rubberBand(over, 60)}px 0`;
    };
    place(e.clientX);
    const move = (ev: globalThis.PointerEvent) => place(ev.clientX);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      delete el.dataset.held;
      if (audio.current)
        audio.current.currentTime = at.current * CONTAGIOUS_SECONDS;
      if (knob.current)
        animate(
          knob.current,
          { translate: "0px 0" },
          { duration: reduce ? 0 : time.base, ease: ease.enter },
        );
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  function onKeyDown(e: KeyboardEvent) {
    const jump = 1 / CONTAGIOUS_SECONDS;
    const to = {
      ArrowRight: at.current + jump,
      ArrowUp: at.current + jump,
      ArrowLeft: at.current - jump,
      ArrowDown: at.current - jump,
      Home: 0,
      End: 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (phase !== "idle") stop();
    paint(Math.min(1, Math.max(0, to)));
  }

  const recording = phase === "recording";
  const line = recording
    ? "Recording over Contagious."
    : kept
      ? "Take kept. In the app it waits in your drafts until you post it."
      : "Press record. The beat starts and your take draws under it.";

  return (
    <div className="l-record">
      <audio
        ref={audio}
        src="/landing/contagious.mp3"
        preload="none"
        onEnded={stop}
      />
      <div
        ref={wave}
        className="l-wave"
        role="slider"
        tabIndex={0}
        aria-label="Position in the beat"
        aria-valuemin={0}
        aria-valuemax={Math.floor(CONTAGIOUS_SECONDS)}
        aria-valuenow={second}
        aria-valuetext={clock(second)}
        data-phase={phase}
        data-kept={kept}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      >
        <div className="l-wave-beat">
          <Bars values={CONTAGIOUS_PEAKS} />
          <div className="l-wave-done">
            <Bars values={CONTAGIOUS_PEAKS} />
          </div>
        </div>
        <div className="l-wave-wait">
          <Bars values={WAITING} down />
        </div>
        <div className="l-wave-take">
          <Bars values={TAKE} down />
        </div>
        <span className="l-playhead" aria-hidden="true">
          <span ref={knob}>
            <i />
          </span>
        </span>
      </div>

      <div className="l-record-bar">
        <button
          type="button"
          className="l-round l-round-lg"
          aria-label={phase === "playing" ? "Pause the beat" : "Play the beat"}
          disabled={recording}
          onClick={() => (phase === "playing" ? stop() : start("playing"))}
        >
          <IconSwap on={phase === "playing"} from="play" to="pause" />
        </button>
        <button
          type="button"
          className="l-rec"
          data-on={recording}
          aria-label={recording ? "Stop recording" : "Record a take"}
          onClick={() => (recording ? stop() : start("recording"))}
        >
          <i />
        </button>
        <button
          type="button"
          className="l-round l-round-lg"
          aria-label="Start over"
          onClick={() => {
            stop();
            range.current = null;
            setKept(false);
            paint(0);
          }}
        >
          <Icon name="restart" />
        </button>
        <p className="l-clock">
          {clock(second)} / {clock(CONTAGIOUS_SECONDS)}
        </p>
        <p className="l-record-line" role="status">
          {line}
        </p>
      </div>
      <p className="l-note">
        The beat is real. The take is a sample, and this page never turns on
        your microphone.
      </p>
    </div>
  );
}
