// The app's motion contract on the web. Same numbers as frontend/src/motion/tokens.ts.
import { animate } from "motion/react";

type Bezier = [number, number, number, number];

export const ease: Record<"enter" | "exit" | "move" | "glide", Bezier> = {
  enter: [0.22, 1, 0.36, 1],
  exit: [0.4, 0, 1, 1],
  move: [0.65, 0, 0.35, 1],
  glide: [0.32, 0.72, 0, 1],
};

/** Seconds, because that is what motion takes. */
export const time = {
  instant: 0.1,
  fast: 0.16,
  base: 0.22,
  page: 0.34,
  row: 0.03,
} as const;

/** Exits are 20% shorter than their entrance. */
export const exit = (seconds: number) => seconds * 0.8;

/** iOS-style resistance: the further past the edge, the harder it pulls back. */
export function rubberBand(offset: number, dimension: number): number {
  if (dimension <= 0) return 0;
  const x = Math.abs(offset);
  return Math.sign(offset) * (1 - 1 / ((x * 0.55) / dimension + 1)) * dimension;
}

const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Throws a copy of `node` from one point to an element along an arc, then calls `onLand`.
 * The two axes run on different curves, which is what bends the path.
 */
export function throwTo(
  node: Element,
  from: { x: number; y: number } | Element,
  target: Element,
  onLand: () => void,
) {
  const start = from instanceof Element ? center(from) : from;
  const end = center(target);
  const size = node.getBoundingClientRect();
  const outer = document.createElement("div");
  const inner = document.createElement("div");
  outer.setAttribute("aria-hidden", "true");
  outer.style.cssText = `position:fixed;z-index:60;pointer-events:none;left:${start.x - size.width / 2}px;top:${start.y - size.height / 2}px;width:${size.width}px;height:${size.height}px`;
  const copy = node.cloneNode(true) as HTMLElement;
  copy.style.width = "100%";
  copy.style.height = "100%";
  copy.style.visibility = "visible";
  inner.append(copy);
  outer.append(inner);
  document.body.append(outer);
  const duration = 0.52;
  animate(outer, { x: end.x - start.x }, { duration, ease: "easeIn" });
  animate(
    inner,
    {
      y: [0, Math.min(0, end.y - start.y) - 36, end.y - start.y],
      scale: [1, 1.08, 0.3],
    },
    { duration, times: [0, 0.6, 1], ease: ["easeOut", "easeIn"] },
  ).then(() => {
    outer.remove();
    onLand();
  });
}

/** One thing makes sound at a time. Starting a player stops the one before it. */
let stopCurrent: (() => void) | null = null;
export function claimSound(stop: () => void) {
  if (stopCurrent && stopCurrent !== stop) stopCurrent();
  stopCurrent = stop;
}
