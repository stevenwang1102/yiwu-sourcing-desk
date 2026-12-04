import type { SharedMeasured } from "../desk/shared-merge";
import { matchProductId } from "../match-product";
import type { DfsLookupResponse } from "./types";
import { dfsMeasuredSource, measuredNote, measuredVolumeHistory } from "./measured-save";

const METRIC_MODES = new Set(["volume", "ideas", "related"]);

export interface AutoWriteSignal {
  ok: boolean;
  mode: string;
  rowCount: number;
}

/**
 * Auto-write only after a search the user just ran.
 * Opening /data and showing the leftover browser table is `page-open` and never writes.
 * Trends stay out: relative heat is not Google Ads search volume.
 * An error or a result with no keyword rows does not write.
 */
export function shouldAutoWriteLookup(trigger: "search" | "page-open", response: AutoWriteSignal | null) {
  if (trigger !== "search" || !response?.ok) return false;
  if (!METRIC_MODES.has(response.mode)) return false;
  return response.rowCount > 0;
}

function keepNumber(value: number | null | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

/**
 * Same fields the manual 「写入当前列表到实测词表」 button stores.
 * Trend heat is never copied into monthlySearches. A returned 0 stays 0. A blank stays null.
 */
export function measuredDraftsFromLookup(response: DfsLookupResponse): SharedMeasured[] {
  const trends = response.mode === "trends";
  const rows: SharedMeasured[] = [];
  for (const row of response.rows) {
    const keyword = row.keyword.trim();
    if (!keyword) continue;
    const history = trends ? null : measuredVolumeHistory(row.volumeWindow);
    rows.push({
      marketId: response.marketId,
      keyword,
      monthlySearches: trends ? null : keepNumber(row.monthlySearches),
      monthlySeries: history?.monthlySeries ?? null,
      latestMonth: history?.latestMonth ?? null,
      recentAverage: history?.recentAverage ?? null,
      recentMissingMonths: history?.recentMissingMonths ?? null,
      competition: trends ? null : row.competition,
      bidLow: trends ? null : keepNumber(row.bidLow),
      bidHigh: trends ? null : keepNumber(row.bidHigh),
      bidCurrency: trends ? null : row.bidCurrency,
      trendIndex: keepNumber(row.trendIndex),
      cpc: trends ? null : keepNumber(row.cpc),
      source: dfsMeasuredSource(response.modeLabel),
      origin: "dataforseo",
      pastedAt: response.fetchedAt,
      productId: matchProductId(keyword),
      note: measuredNote({
        channel: response.channel,
        roleLabel: row.roleLabel,
        languageLabel: response.languageLabel,
        locationLabel: response.locationLabel,
        competitionIndex: trends ? null : row.competitionIndex,
        rowNote: row.note,
      }),
    });
    if (rows.length >= 200) break;
  }
  return rows;
}

export function autoWriteConfirmation(
  counts: { added: number; updated: number },
  submitted: number,
) {
  if (!submitted) return null;
  if (counts.added === 0 && counts.updated === 0) {
    return `这 ${submitted} 条已在实测词表，没有重复写入。`;
  }
  const parts: string[] = [];
  if (counts.added) parts.push(`写入 ${counts.added} 条`);
  if (counts.updated) parts.push(`更新 ${counts.updated} 条`);
  return `已自动${parts.join("，")}，并放进实测词表。`;
}
