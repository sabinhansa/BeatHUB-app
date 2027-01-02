import type { OverlayInk } from "@/src/contracts/m1";

import { palette } from "./palette";

/** Text on videos. `ink` colours the letters, or the box behind them, where `on` is the letters' colour. */
export const overlayInks: Record<OverlayInk, { ink: string; on: string }> = {
  white: { ink: palette.white, on: palette.black },
  black: { ink: palette.black, on: palette.white },
  blue: { ink: palette.cyan, on: palette.black },
  yellow: { ink: "#FFD84D", on: palette.black },
  pink: { ink: "#FF6FB5", on: palette.black },
  green: { ink: "#4DE39A", on: palette.black },
};
