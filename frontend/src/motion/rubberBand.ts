import { rubberBandK as defaultK } from "./tokens";

/** iOS-style rubber banding: resistance grows the further past the bound you drag. */
export function rubberBand(offset: number, dimension: number, k: number = defaultK): number {
  "worklet";
  if (dimension <= 0) return 0;
  const sign = offset < 0 ? -1 : 1;
  const x = Math.abs(offset);
  return sign * (1 - 1 / ((x * k) / dimension + 1)) * dimension;
}

/** Clamp `value` to [min, max], rubber-banding anything outside the range. */
export function rubberClamp(value: number, min: number, max: number, dimension: number): number {
  "worklet";
  if (value < min) return min + rubberBand(value - min, dimension);
  if (value > max) return max + rubberBand(value - max, dimension);
  return value;
}
