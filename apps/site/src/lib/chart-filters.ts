import type { PublicResource } from "./types";
import { buildRangeHistogram, type RangeHistogram } from "./range-histogram";
import { numericRange, type NumericRange, type NumericInterval } from "./numeric-range";

export type ChartFilterCriteria = {
  difficulties?: readonly string[];
  levels?: readonly string[];
  constants?: readonly string[];
  constantRange?: { min: number; max: number };
  levelRange?: { min: number; max: number };
};

/** Match chart facets against one chart row, preserving chart relationships. */
export function matchesChartFilters(resource: Pick<PublicResource, "charts" | "specialCharts">, criteria: ChartFilterCriteria): boolean {
  const difficulties = criteria.difficulties ?? [];
  const levels = criteria.levels ?? [];
  const constants = criteria.constants ?? [];
  const hasCriteria = difficulties.length > 0 || levels.length > 0 || constants.length > 0 || criteria.constantRange !== undefined || criteria.levelRange !== undefined;
  if (!hasCriteria) return true;

  return [...(resource.charts ?? []), ...(resource.specialCharts ?? [])].some((chart) => {
    if (!isFilterableChart(chart)) return false;
    if (difficulties.length > 0 && !difficulties.includes(chart.difficulty)) return false;
    if (levels.length > 0 && (!chart.level || !levels.includes(chart.level))) return false;
    if (constants.length > 0 && (!chart.constant || !constants.includes(chart.constant))) return false;
    if (criteria.constantRange) {
      if (!chart.constant) return false;
      const constant = chartNumber(chart.constant);
      if (constant === undefined || constant < criteria.constantRange.min || constant > criteria.constantRange.max) return false;
    }
    if (criteria.levelRange) {
      const level = chartNumber(chart.level);
      if (level === undefined || level < criteria.levelRange.min || level > criteria.levelRange.max) return false;
    }
    return true;
  });
}

type ChartResource = Pick<PublicResource, "charts" | "specialCharts">;
type Chart = NonNullable<PublicResource["charts"]>[number];

export function isFilterableChart(chart: Chart): boolean {
  return chart.available !== false && chart.status !== "error" && chart.status !== "legacy";
}

export function chartNumber(raw: string | undefined): number | undefined {
  if (!raw || !/^\d+(?:\.\d+)?$/u.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function chartRange(resources: ChartResource[], key: "constant" | "level"): NumericRange | undefined {
  return numericRange(resources.flatMap((resource) => chartIntervals(resource, key)), key === "constant" ? .1 : 1);
}

function chartIntervals(resource: ChartResource, key: "constant" | "level", difficulties: readonly string[] = []) {
  return [...(resource.charts ?? []), ...(resource.specialCharts ?? [])].flatMap((chart) => {
    if (!isFilterableChart(chart) || (difficulties.length && !difficulties.includes(chart.difficulty))) return [];
    const value = chartNumber(chart[key]);
    return value === undefined ? [] : [[value, value] satisfies NumericInterval];
  });
}

export function chartDifficultyHistogram(resources: ChartResource[], range: NumericRange, key: "constant" | "level", difficulties: readonly string[] = []): RangeHistogram {
  const intervals = resources.map((resource) => chartIntervals(resource, key, difficulties));
  return buildRangeHistogram(intervals, range, true);
}
