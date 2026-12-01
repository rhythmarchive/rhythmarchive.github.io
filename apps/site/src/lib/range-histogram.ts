import { MAX_RANGE_DECIMALS, rangePosition, rangeValueAt, type NumericInterval, type NumericRange } from "./numeric-range";

export type RangeHistogram = NumericRange & { counts: number[]; binSteps: number };
const NICE_SIZES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 100];
const MAX_BINS = 20;

export function histogramBins(histogram: RangeHistogram) {
  const { step, min, max, binSteps, counts } = histogram;
  return counts.map((count, index) => {
    const low = rangeValueAt(histogram, index * binSteps);
    const high = Math.min(max, rangeValueAt(histogram, (index + 1) * binSteps - 1));
    // Adjacent bins meet halfway between their nearest thumb positions.
    const left = low === min ? 0 : rangePosition(low - step / 2, histogram);
    const right = high === max ? 100 : rangePosition(high + step / 2, histogram);
    return { count, low, high, left, right };
  });
}

export function buildRangeHistogram(items: NumericInterval[][], range: NumericRange, chart = false): RangeHistogram {
  const { min, max, step } = range;
  const steps = Math.round((max - min) / step) + 1;
  const minSize = chart && step < 1 ? .2 : step;
  const maxSize = chart ? 1 : Infinity;
  const size = NICE_SIZES.find((candidate) => candidate >= minSize && candidate <= maxSize && steps / Math.round(candidate / step) <= MAX_BINS)
    ?? (chart ? maxSize : Math.max(minSize, (max - min) / (MAX_BINS - 1)));
  const binSteps = Math.max(1, Math.round(size / step));
  const histogram = { ...range, binSteps, counts: Array<number>(Math.ceil(steps / binSteps)).fill(0) };
  const bins = histogramBins(histogram);
  for (const intervals of items) {
    bins.forEach(({ low, high }, index) => {
      if (intervals.some(([from, to]) => from <= high && to >= low)) histogram.counts[index]!++;
    });
  }
  return histogram;
}

const number = String.raw`\d+(?:\.\d+)?`;
const intervalPattern = new RegExp(`^\\s*(${number})(?:\\s*[-–—~～〜]\\s*(${number}))?\\s*$`, "u");

export function numericIntervals(values: readonly string[]): NumericInterval[] {
  return values.flatMap((value) => {
    const match = intervalPattern.exec(value);
    if (!match) return [];
    const low = Number(match[1]), high = Number(match[2] ?? match[1]);
    if (low <= 0 || high <= 0 || !Number.isFinite(low) || !Number.isFinite(high)) return [];
    // Normalize long native floating-point tails identically for the axis and matching.
    const first = Number(Math.min(low, high).toFixed(MAX_RANGE_DECIMALS));
    const last = Number(Math.max(low, high).toFixed(MAX_RANGE_DECIMALS));
    return first > 0 ? [[first, last]] : [];
  });
}
