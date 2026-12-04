import { marketIdFromNote } from "./desk/shared-merge";
import { monthStamp } from "./dfs/volume-window";
import { MARKET_MAP } from "./markets";
import { normalizeKeyword } from "./parse-metrics";
import { inquiryEstimate, median } from "./scoring";
import type { MarketId, MeasuredKeyword, MeasuredMonth, Product, Settings } from "./types";

export interface LibraryKeywordView {
  id: string;
  keyword: string;
  monthlySearches: number | null;
  latest: MeasuredMonth | null;
  recentAverage: number | null;
  recentMissing: Array<{ year: number; month: number }>;
  cpc: number | null;
  competition: string | null;
}

export interface LibraryProductView {
  id: string;
  nameZh: string;
  nameEn: string;
  category: string;
  moq: number;
  priceUsd: [number, number];
  keyword: string;
  monthlySearches: number | null;
  latest: MeasuredMonth | null;
  recentAverage: number | null;
  cpc: number | null;
  competition: string | null;
}

export interface MarketLibraryRow {
  marketId: MarketId;
  name: string;
  lang: string;
  keywordCount: number;
  monthlyMedian: number | null;
  recentMedian: number | null;
}

export interface LibraryDashboard {
  active: boolean;
  keywordCount: number;
  keywords: LibraryKeywordView[];
  /** Median of returned period averages. Null when no row has a number. 0 stays 0. */
  monthlyMedian: number | null;
  /** Median of 近3个月均. Null when no row has three consecutive months. */
  recentMedian: number | null;
  /** Median of the latest returned month's volume. Null when no row has a latest month. */
  latestMedian: number | null;
  /** Set when every row that has a latest month shares that year-month. */
  latestStamp: string | null;
  latestCount: number;
  recentCount: number;
  /** Sum of the assumed inquiry formula over measured volumes. The formula stays an assumption. */
  inquiry: number | null;
  inquiryTag: "assumption" | "unknown";
  promoted: LibraryProductView[];
  competition: { low: number; mid: number; high: number };
  /** Never invented from sample demand, KD, or intent. */
  opportunityIndex: null;
  /** Catalog sample multipliers are not applied to this view. */
  sampleBackfill: false;
  markets: MarketLibraryRow[];
}

function isTrendRow(row: MeasuredKeyword) {
  if (row.origin === "google-trends") return true;
  return row.source.includes("趋势");
}

/** Search-volume style library rows for one lookup market. Trend heat is left out. */
export function measuredRowsForMarket(rows: MeasuredKeyword[], marketId: string) {
  return rows.filter((row) => !isTrendRow(row) && marketIdFromNote(row.note) === marketId);
}

/** Exact name or alias. A shorter word contained inside a longer keyword does not count. */
export function exactProductForKeyword(keyword: string, products: Product[]) {
  const key = normalizeKeyword(keyword);
  if (!key) return null;
  for (const product of products) {
    const terms = [product.nameEn, ...product.aliases];
    if (terms.some((term) => normalizeKeyword(term) === key)) return product;
  }
  return null;
}

function scopeProducts(products: Product[], category: string) {
  if (category === "all") return products;
  return products.filter((product) => product.category === category);
}

export function keywordsForDashboard(
  measured: MeasuredKeyword[],
  marketId: string,
  category: string,
  products: Product[],
) {
  const inMarket = measuredRowsForMarket(measured, marketId);
  if (category === "all") return inMarket;
  const pool = scopeProducts(products, category);
  return inMarket.filter((row) => exactProductForKeyword(row.keyword, pool));
}

function numbers(values: Array<number | null | undefined>) {
  return values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
}

function toKeyword(row: MeasuredKeyword): LibraryKeywordView {
  return {
    id: row.id,
    keyword: row.keyword,
    monthlySearches: row.monthlySearches,
    latest: row.latestMonth ?? null,
    recentAverage: row.recentAverage ?? null,
    recentMissing: row.recentMissingMonths ?? [],
    cpc: row.cpc ?? null,
    competition: row.competition,
  };
}

function latestStamp(rows: LibraryKeywordView[]) {
  const stamps = rows.filter((row) => row.latest).map((row) => monthStamp(row.latest!));
  if (!stamps.length) return null;
  return stamps.every((stamp) => stamp === stamps[0]) ? stamps[0] : null;
}

function summarize(rows: MeasuredKeyword[], products: Product[], settings: Settings) {
  const keywords = rows.map(toKeyword);
  const monthly = numbers(keywords.map((row) => row.monthlySearches));
  const recent = numbers(keywords.map((row) => row.recentAverage));
  const latest = numbers(keywords.map((row) => row.latest?.volume));
  let inquiry: number | null = null;
  for (const value of monthly) {
    const part = inquiryEstimate(value, settings);
    if (part == null) continue;
    inquiry = (inquiry ?? 0) + part;
  }
  const promoted: LibraryProductView[] = [];
  const seen = new Set<string>();
  for (const row of keywords) {
    const product = exactProductForKeyword(row.keyword, products);
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    promoted.push({
      id: product.id,
      nameZh: product.nameZh,
      nameEn: product.nameEn,
      category: product.category,
      moq: product.moq,
      priceUsd: product.priceUsd,
      keyword: row.keyword,
      monthlySearches: row.monthlySearches,
      latest: row.latest,
      recentAverage: row.recentAverage,
      cpc: row.cpc,
      competition: row.competition,
    });
  }
  const competition = { low: 0, mid: 0, high: 0 };
  for (const row of keywords) {
    if (row.competition === "低") competition.low += 1;
    else if (row.competition === "中") competition.mid += 1;
    else if (row.competition === "高") competition.high += 1;
  }
  return { keywords, monthly, recent, latest, inquiry, promoted, competition };
}

export function libraryDashboard(input: {
  measured: MeasuredKeyword[];
  market: MarketId;
  category: string;
  products: Product[];
  settings: Settings;
  markets?: readonly MarketId[];
}): LibraryDashboard {
  const marketIds = input.markets ?? input.settings.markets;
  const scopedProducts = scopeProducts(input.products, input.category);
  const rows = keywordsForDashboard(input.measured, input.market, input.category, input.products);
  const summary = summarize(rows, scopedProducts, input.settings);
  const markets = marketIds.map((marketId) => {
    const marketRows = keywordsForDashboard(input.measured, marketId, input.category, input.products);
    const part = summarize(marketRows, scopedProducts, input.settings);
    const record = MARKET_MAP[marketId];
    return {
      marketId,
      name: record?.name ?? marketId,
      lang: record?.lang ?? "",
      keywordCount: part.keywords.length,
      monthlyMedian: median(part.monthly),
      recentMedian: median(part.recent),
    };
  });
  return {
    active: summary.keywords.length > 0,
    keywordCount: summary.keywords.length,
    keywords: summary.keywords,
    monthlyMedian: median(summary.monthly),
    recentMedian: median(summary.recent),
    latestMedian: median(summary.latest),
    latestStamp: latestStamp(summary.keywords),
    latestCount: summary.latest.length,
    recentCount: summary.recent.length,
    inquiry: summary.inquiry,
    inquiryTag: summary.inquiry == null ? "unknown" : "assumption",
    promoted: summary.promoted,
    competition: summary.competition,
    opportunityIndex: null,
    sampleBackfill: false,
    markets,
  };
}
