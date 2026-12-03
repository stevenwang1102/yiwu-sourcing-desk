import { dfsMeasuredSource, measuredNote, measuredVolumeHistory } from "../dfs/measured-save";
import { observationsFromSerp } from "../dfs/serp-save";
import type { DfsLookupResponse, DfsSerpResponse } from "../dfs/types";
import { matchProductId } from "../match-product";
import type { SharedDeskPayload, SharedMeasured, SharedSerp } from "./shared-merge";

function keepNumber(value: number | null | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

/** Query time for a SERP observation. Falls back to fetchedAt when observedAt cannot be read. */
export function observationInstant(observedAt: string | null, fetchedAt: string) {
  if (observedAt) {
    const parsed = Date.parse(observedAt);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return fetchedAt;
}

/** Map a volume lookup the same way DfsPanel.saveRows writes the keyword library. */
export function measuredFromVolume(response: DfsLookupResponse): SharedMeasured[] {
  if (response.mode !== "volume") return [];
  const rows: SharedMeasured[] = [];
  for (const row of response.rows) {
    const keyword = row.keyword.trim();
    if (!keyword) continue;
    const history = measuredVolumeHistory(row.volumeWindow);
    rows.push({
      marketId: response.marketId,
      keyword,
      monthlySearches: keepNumber(row.monthlySearches),
      monthlySeries: history.monthlySeries,
      latestMonth: history.latestMonth,
      recentAverage: history.recentAverage,
      recentMissingMonths: history.recentMissingMonths,
      competition: row.competition,
      bidLow: keepNumber(row.bidLow),
      bidHigh: keepNumber(row.bidHigh),
      bidCurrency: row.bidCurrency,
      trendIndex: keepNumber(row.trendIndex),
      cpc: keepNumber(row.cpc),
      source: dfsMeasuredSource(response.modeLabel),
      origin: "dataforseo",
      pastedAt: response.fetchedAt,
      productId: matchProductId(keyword),
      note: measuredNote({
        channel: response.channel,
        roleLabel: row.roleLabel,
        languageLabel: response.languageLabel,
        locationLabel: response.locationLabel,
        competitionIndex: row.competitionIndex,
        rowNote: row.note,
      }),
    });
  }
  return rows;
}

/** Map organic, paid, and featured rows the same way SerpPanel.saveRows does. Null slots are omitted. */
export function serpFromResponse(response: DfsSerpResponse): SharedSerp[] {
  const pastedAt = observationInstant(response.observedAt, response.fetchedAt);
  return observationsFromSerp(response).map((row) => ({
    marketId: response.marketId,
    keyword: row.keyword,
    position: row.position,
    title: row.title,
    url: row.url,
    domain: row.domain,
    type: row.type,
    source: row.source,
    pastedAt,
    productId: matchProductId(row.keyword),
  }));
}

export function buildSharedDesk(volume: DfsLookupResponse, serp: DfsSerpResponse): SharedDeskPayload {
  return {
    ok: true,
    measured: measuredFromVolume(volume),
    serp: serpFromResponse(serp),
  };
}
