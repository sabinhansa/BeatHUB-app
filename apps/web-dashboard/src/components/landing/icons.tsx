import type { ReactNode } from "react";

const PATHS = {
  heart: "M12 20.4 4.2 12.7a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1Z",
  save: "M6 3.5h12a1 1 0 0 1 1 1v16l-7-5-7 5v-16a1 1 0 0 1 1-1Z",
  share: "M13.5 5 21 11.5 13.5 18v-4C8.5 14 5 15.5 3 19c.5-5.5 4-9.5 10.5-10Z",
  comment:
    "M12 3.5a8.5 8.5 0 1 1-4.2 15.9L3.5 20.5l1.1-4.3A8.5 8.5 0 0 1 12 3.5Z",
  home: "M3.5 11.5 12 4l8.5 7.5M6 10v10h4.5v-5.5h3V20H18V10",
  bag: "M5 8h14l1 12.5H4L5 8Zm3.5 2.5V7a3.5 3.5 0 0 1 7 0v3.5",
  user: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-4 3.7-6 7.5-6s6.9 2 7.5 6Z",
  search: "M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 5 5",
  mic: "M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm-6-3.5a6 6 0 0 0 12 0M12 17v3.5",
  up: "m5 15 7-7 7 7",
  down: "m5 9 7 7 7-7",
  right: "m9 5 7 7-7 7",
  check: "m5 12.5 4.5 4.5L19 7.5",
  dash: "M6 12h12",
  plus: "M12 5v14M5 12h14",
  restart: "M5 12a7 7 0 1 0 2.3-5.2L5 9M5 4.5V9h4.5",
  sound:
    "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
  mute: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM16 9.5l5 5m0-5-5 5",
} as const;

const SOLID = {
  play: "M7.5 4.7c0-.9 1-1.5 1.8-1L20 10.9c.8.5.8 1.7 0 2.2L9.3 20.3c-.8.5-1.8-.1-1.8-1Z",
  pause: "M7 4.5h3.2v15H7Zm6.8 0H17v15h-3.2Z",
  note: "M9.5 5.5 19 3.5v11.7a3.2 3.2 0 1 1-2-3V8l-5.5 1.2v8.3a3.2 3.2 0 1 1-2-3Z",
} as const;

export type IconName = keyof typeof PATHS | keyof typeof SOLID;

export function Icon({
  name,
  filled = false,
}: {
  name: IconName;
  filled?: boolean;
}): ReactNode {
  const solid = name in SOLID;
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      fill={solid || filled ? "currentColor" : "none"}
      stroke={solid ? "none" : "currentColor"}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={
          solid
            ? SOLID[name as keyof typeof SOLID]
            : PATHS[name as keyof typeof PATHS]
        }
      />
    </svg>
  );
}

/** Two glyphs in one spot. The old one shrinks and blurs out while the new one grows in. */
export function IconSwap({
  on,
  from,
  to,
  filled,
}: {
  on: boolean;
  from: IconName;
  to: IconName;
  filled?: boolean;
}) {
  return (
    <span className="l-swap" data-on={on}>
      <span>
        <Icon name={from} />
      </span>
      <span>
        <Icon name={to} filled={filled} />
      </span>
    </span>
  );
}
