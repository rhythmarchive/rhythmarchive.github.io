export const MAX_RANGE_DECIMALS = 12;

export type NumericRange = { min: number; max: number; step: number };
export type NumericInterval = [number, number];

export function numericRange(intervals: NumericInterval[], preferredStep = 1): NumericRange | undefined {
  let min = Infinity, max = -Infinity;
  let digits = stepDigits(preferredStep);
  for (const interval of intervals) for (const value of interval) {
    min = Math.min(min, value);
    max = Math.max(max, value);
    while (digits < MAX_RANGE_DECIMALS && Number(value.toFixed(digits)) !== value) digits++;
  }
  if (min >= max) return undefined;
  return { min: Number(min.toFixed(digits)), max: Number(max.toFixed(digits)), step: 10 ** -digits };
}

function stepDigits(step: number): number {
  return Math.max(0, Math.round(-Math.log10(step)));
}

export function rangeValueAt(range: NumericRange, offset: number): number {
  return Number((range.min + offset * range.step).toFixed(stepDigits(range.step)));
}

export function snapRangeValue(value: number, range: NumericRange): number {
  if (value <= range.min) return range.min;
  if (value >= range.max) return range.max;
  return rangeValueAt(range, Math.round((value - range.min) / range.step + 1e-8));
}

export function parseRangeValue(raw: string | null | undefined, fallback: number): number {
  const value = raw?.trim() ? Number(raw) : Number.NaN;
  return Number.isFinite(value) ? value : fallback;
}

export function rangeTicks(range: NumericRange): number[] {
  const steps = Math.round((range.max - range.min) / range.step);
  return [...new Set([0, Math.round(steps / 2), steps])].map((offset) => rangeValueAt(range, offset));
}

export function rangePosition(value: number, { min, max }: NumericRange): number {
  return max === min ? 50 : (value - min) / (max - min) * 100;
}

export function formatRangeValue(value: number, minimumDecimals = 0): string {
  return Number.isInteger(value) && minimumDecimals ? value.toFixed(minimumDecimals) : String(value);
}
