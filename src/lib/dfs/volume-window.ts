/**
 * Google Ads `monthly_searches` is a list of months the API actually returned.
 * A missing month stays unknown. It is never filled with 0.
 * `search_volume` on the keyword row is a separate period average and is not computed here.
 */

export interface DfsMonthPoint {
  year: number;
  month: number;
  volume: number;
}

export interface DfsVolumeWindow {
  /** Months the API returned, oldest first. */
  months: DfsMonthPoint[];
  /** Most recent year-month that has a numeric volume. */
  latest: DfsMonthPoint | null;
  /**
   * Arithmetic mean of the three consecutive months ending at `latest`,
   * rounded to a whole number. Null when any of those three months is missing,
   * or when there is no latest month.
   */
  recentAverage: number | null;
  /** Months inside that three-month window that were not in the payload, oldest first. */
  missingMonths: Array<{ year: number; month: number }>;
}

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

export function emptyVolumeWindow(): DfsVolumeWindow {
  return { months: [], latest: null, recentAverage: null, missingMonths: [] };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Same rule as other Ads metrics: a finite number >= 0, including a returned 0. */
function finiteVolume(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function calendarMonth(year: unknown, month: unknown) {
  if (typeof year !== "number" || typeof month !== "number") return null;
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return null;
  return { year, month };
}

function shiftMonth(year: number, month: number, delta: number) {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = index - nextYear * 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function windowFromPoints(points: DfsMonthPoint[]): DfsVolumeWindow {
  if (!points.length) return emptyVolumeWindow();
  const byKey = new Map(points.map((point) => [`${point.year}-${point.month}`, point]));
  const months = [...points].sort((a, b) => a.year - b.year || a.month - b.month);
  const latest = months[months.length - 1];
  const span = [0, -1, -2].map((delta) => shiftMonth(latest.year, latest.month, delta));
  const missingMonths = span
    .filter((point) => !byKey.has(`${point.year}-${point.month}`))
    .sort((a, b) => a.year - b.year || a.month - b.month);
  if (missingMonths.length) return { months, latest, recentAverage: null, missingMonths };
  const sum = span.reduce((total, point) => total + byKey.get(`${point.year}-${point.month}`)!.volume, 0);
  return { months, latest, recentAverage: Math.round(sum / 3), missingMonths: [] };
}

function collect(entries: Array<{ year: unknown; month: unknown; volume: unknown }>) {
  const points: DfsMonthPoint[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const stamp = calendarMonth(entry.year, entry.month);
    const volume = finiteVolume(entry.volume);
    if (!stamp || volume == null) continue;
    const key = `${stamp.year}-${stamp.month}`;
    if (seen.has(key)) continue;
    seen.add(key);
    points.push({ year: stamp.year, month: stamp.month, volume });
  }
  return windowFromPoints(points);
}

/** Parse a Google Ads `monthly_searches` array. Entries that are not a finite volume >= 0 are ignored. */
export function readMonthlySearches(monthly: unknown): DfsVolumeWindow {
  if (!Array.isArray(monthly)) return emptyVolumeWindow();
  const entries: Array<{ year: unknown; month: unknown; volume: unknown }> = [];
  for (const item of monthly) {
    const record = asRecord(item);
    if (!record) continue;
    entries.push({ year: record.year, month: record.month, volume: record.search_volume });
  }
  return collect(entries);
}

/**
 * Read a series this desk already stored as `{ year, month, volume }`.
 * Derived latest-month and recent-average values are computed again from that list,
 * so a stored average cannot skip a gap or treat a missing month as 0.
 */
export function readStoredMonths(monthly: unknown): DfsVolumeWindow {
  if (!Array.isArray(monthly)) return emptyVolumeWindow();
  const entries: Array<{ year: unknown; month: unknown; volume: unknown }> = [];
  for (const item of monthly) {
    const record = asRecord(item);
    if (!record) continue;
    entries.push({ year: record.year, month: record.month, volume: record.volume });
  }
  return collect(entries);
}

export function monthStamp(point: { year: number; month: number }) {
  return `${point.year}-${String(point.month).padStart(2, "0")}`;
}

export function missingMonthsCopy(months: Array<{ year: number; month: number }>) {
  if (!months.length) return null;
  return `缺 ${months.map(monthStamp).join("、")}`;
}

export function seriesLine(months: DfsMonthPoint[], format: (volume: number) => string) {
  return months.map((point) => `${monthStamp(point)} ${format(point.volume)}`).join("、");
}

export function volumeWindowOf(value: DfsVolumeWindow | null | undefined): DfsVolumeWindow {
  if (!value || !Array.isArray(value.months)) return emptyVolumeWindow();
  return readStoredMonths(value.months);
}

/** Compact library / product line. Empty history returns null so sample rows stay unchanged. */
export function historyCaption(row: {
  monthlySeries?: DfsMonthPoint[] | null;
  latestMonth?: DfsMonthPoint | null;
  recentAverage?: number | null;
  recentMissingMonths?: Array<{ year: number; month: number }> | null;
}) {
  const series = Array.isArray(row.monthlySeries) ? row.monthlySeries : [];
  const missing = Array.isArray(row.recentMissingMonths) ? row.recentMissingMonths : [];
  if (!series.length && row.latestMonth == null && row.recentAverage == null && !missing.length) return null;
  const count = (volume: number) => volume.toLocaleString("zh-CN");
  const parts: string[] = [];
  if (row.latestMonth) parts.push(`最近 ${monthStamp(row.latestMonth)} ${count(row.latestMonth.volume)}`);
  if (row.recentAverage != null) parts.push(`近3月均 ${count(row.recentAverage)}`);
  else parts.push(missing.length ? `近3月均未知，${missingMonthsCopy(missing)}` : "近3月均未知");
  if (series.length) parts.push(`按月 ${seriesLine(series, count)}`);
  return parts.join(" · ");
}
