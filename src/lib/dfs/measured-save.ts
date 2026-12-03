import type { MeasuredMonth } from "../types";
import { readStoredMonths, type DfsVolumeWindow } from "./volume-window";

/** Same caution the data desk writes when a DataForSEO list is saved into the keyword library. */
export const DFS_MEASURED_CAUTION =
  "来自 DataForSEO。没有数字的记为未知，不是 0。月均搜索是整段平均，不是最近一个月。近 3 个月均只在连续三个月都有数字时才算，缺的月份不补 0。CPC 和页首出价不是广告账户实际花费。趋势热度不是月搜索量。";

export interface MeasuredVolumeHistory {
  monthlySeries: MeasuredMonth[] | null;
  latestMonth: MeasuredMonth | null;
  recentAverage: number | null;
  recentMissingMonths: Array<{ year: number; month: number }> | null;
}

const UNKNOWN_HISTORY: MeasuredVolumeHistory = {
  monthlySeries: null,
  latestMonth: null,
  recentAverage: null,
  recentMissingMonths: null,
};

/** Persist the monthly series and the figures derived from it. Empty stays unknown, not 0. */
export function measuredVolumeHistory(window: DfsVolumeWindow | null | undefined): MeasuredVolumeHistory {
  if (!window || !Array.isArray(window.months) || !window.months.length) return { ...UNKNOWN_HISTORY };
  const checked = readStoredMonths(window.months);
  if (!checked.months.length) return { ...UNKNOWN_HISTORY };
  return {
    monthlySeries: checked.months,
    latestMonth: checked.latest,
    recentAverage: checked.recentAverage,
    recentMissingMonths: checked.missingMonths.length ? checked.missingMonths : null,
  };
}

export function dfsMeasuredSource(modeLabel: string) {
  return `DataForSEO · ${modeLabel}`;
}

/** Note shape used by DfsPanel.saveRows. Missing pieces stay out; nothing is filled with 0. */
export function measuredNote(input: {
  channel: string;
  roleLabel: string | null;
  languageLabel: string;
  locationLabel: string;
  competitionIndex: number | null;
  rowNote: string | null;
}) {
  return [
    input.channel,
    input.roleLabel,
    `${input.languageLabel} / ${input.locationLabel}`,
    input.competitionIndex == null ? null : `竞争指数 ${input.competitionIndex}`,
    input.rowNote,
    DFS_MEASURED_CAUTION,
  ]
    .filter((part) => part != null && part !== "")
    .join(" · ");
}
