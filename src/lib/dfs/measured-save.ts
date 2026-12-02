/** Same caution the data desk writes when a DataForSEO list is saved into the keyword library. */
export const DFS_MEASURED_CAUTION =
  "来自 DataForSEO。没有数字的记为未知，不是 0。CPC 和页首出价不是广告账户实际花费。趋势热度不是月搜索量。";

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
