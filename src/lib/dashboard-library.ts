import { marketIdFromNote } from "./desk/shared-merge";
import { monthStamp } from "./dfs/volume-window";
import { MARKET_MAP } from "./markets";
import { inquiryEstimate, median } from "./scoring";
import type { MarketId, MeasuredKeyword, MeasuredMonth, Settings } from "./types";

/**
 * 选品大盘只读当前市场的实测词。
 * 不对照目录品名，不算示例机会指数，也不把别的市场的词借过来。
 * 词库上没有类目字段。具体类目因此不收录未标注的词；全部类目看该市场的全部实测词。
 */
export const LIBRARY_HAS_CATEGORY_TAG = false;

export const LEAD_RULE =
  "主推词是当前这些实测词里搜索量最靠前的词。先比近3个月均；没有近3个月均的不补 0，再比最近一个有数字的月份；两个都没有，才比整段月均。数字相同的并列。这不是机会指数，也不看目录单品。";

export const MATRIX_RULE =
  "图上每个点是一条实测词。纵轴只在实测字段里选：能画上的词更多的那一项优先；一样多时，先用近3个月均，再用 CPC，再用竞争程度（低、中、高）。缺的不补 0。这不是机会指数，也不用别的市场的示例难度。";

export type LeadBasis = "recent" | "latest" | "monthly";
export type MatrixAxis = "recent" | "cpc" | "competition";
export type DashboardEmptyReason = "none" | "no-measured" | "no-category-tag";

export interface LibraryKeywordView {
  id: string;
  keyword: string;
  monthlySearches: number | null;
  latest: MeasuredMonth | null;
  recentAverage: number | null;
  recentMissing: Array<{ year: number; month: number }>;
  cpc: number | null;
  competition: string | null;
  /** True when this word shares the strongest measured volume under LEAD_RULE. */
  lead: boolean;
}

export interface MatrixPoint {
  id: string;
  keyword: string;
  /** Period average, including a returned 0. */
  monthlySearches: number;
  /**
   * Measured vertical value.
   * Competition uses a plot slot only: 低 0、中 1、高 2. That slot is not an opportunity index.
   */
  y: number;
}

export interface KeywordMatrix {
  axis: MatrixAxis | null;
  points: MatrixPoint[];
  /** Filtered words that are not on the chart because one axis is missing. */
  omitted: number;
  opportunityIndex: null;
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
  /** Sum of the assumed inquiry formula over measured period averages. The rate stays an assumption. */
  inquiry: number | null;
  inquiryTag: "assumption" | "unknown";
  leadBasis: LeadBasis | null;
  leadCount: number;
  matrix: KeywordMatrix;
  competition: { low: number; mid: number; high: number };
  /** Never invented from sample demand, KD, CPC, or intent. */
  opportunityIndex: null;
  /** No intent field is stored on a measured keyword. */
  highIntentShare: null;
  /** An empty filter does not switch back to the sample catalog. */
  sampleBackfill: false;
  /** Catalog name and alias matches are not used. */
  catalogMatched: false;
  emptyReason: DashboardEmptyReason;
  /** Measured rows for this market before the category filter. */
  marketKeywordCount: number;
  /** Measured keywords do not carry a category tag yet. */
  categoryTagged: false;
  markets: MarketLibraryRow[];
}

const COMPETITION_SLOT: Record<string, number> = { 低: 0, 中: 1, 高: 2 };
const AXIS_ORDER: MatrixAxis[] = ["recent", "cpc", "competition"];

function isTrendRow(row: MeasuredKeyword) {
  if (row.origin === "google-trends") return true;
  return row.source.includes("趋势");
}

/** Search-volume style library rows for one lookup market. Trend heat is left out. */
export function measuredRowsForMarket(rows: MeasuredKeyword[], marketId: string) {
  return rows.filter((row) => !isTrendRow(row) && marketIdFromNote(row.note) === marketId);
}

/**
 * Category comes only from a category tag on the row.
 * There is no such tag today, so a specific category stays empty.
 * Untagged words still show under 全部类目. productId is a catalog link and is ignored.
 */
export function keywordsForDashboard(measured: MeasuredKeyword[], marketId: string, category: string) {
  const inMarket = measuredRowsForMarket(measured, marketId);
  if (category === "all") return inMarket;
  return [];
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
    competition: row.competition?.trim() || null,
    lead: false,
  };
}

function latestStamp(rows: LibraryKeywordView[]) {
  const stamps = rows.filter((row) => row.latest).map((row) => monthStamp(row.latest!));
  if (!stamps.length) return null;
  return stamps.every((stamp) => stamp === stamps[0]) ? stamps[0] : null;
}

/** Higher tier is a more recent measured volume. A missing tier is not treated as 0. */
function strength(row: LibraryKeywordView): { tier: number; value: number; basis: LeadBasis } | null {
  if (row.recentAverage != null) return { tier: 3, value: row.recentAverage, basis: "recent" };
  if (row.latest) return { tier: 2, value: row.latest.volume, basis: "latest" };
  if (row.monthlySearches != null) return { tier: 1, value: row.monthlySearches, basis: "monthly" };
  return null;
}

function compareKeywords(a: LibraryKeywordView, b: LibraryKeywordView) {
  const left = strength(a);
  const right = strength(b);
  if (left && !right) return -1;
  if (!left && right) return 1;
  if (left && right) {
    if (left.tier !== right.tier) return right.tier - left.tier;
    if (left.value !== right.value) return right.value - left.value;
  }
  return a.keyword.localeCompare(b.keyword, "zh-CN");
}

function rankKeywords(rows: LibraryKeywordView[]) {
  const ranked = [...rows].sort(compareKeywords);
  let best: { tier: number; value: number; basis: LeadBasis } | null = null;
  for (const row of ranked) {
    const item = strength(row);
    if (!item) continue;
    if (!best || item.tier > best.tier || (item.tier === best.tier && item.value > best.value)) best = item;
  }
  const keywords = ranked.map((row) => {
    const item = strength(row);
    const lead = Boolean(best && item && item.tier === best.tier && item.value === best.value);
    return { ...row, lead };
  });
  return { keywords, leadBasis: best?.basis ?? null, leadCount: keywords.filter((row) => row.lead).length };
}

function axisValue(row: LibraryKeywordView, axis: MatrixAxis) {
  if (row.monthlySearches == null) return null;
  if (axis === "recent") return row.recentAverage;
  if (axis === "cpc") return row.cpc;
  if (!row.competition) return null;
  const slot = COMPETITION_SLOT[row.competition];
  return slot === undefined ? null : slot;
}

function chooseAxis(rows: LibraryKeywordView[]): MatrixAxis | null {
  let best: { axis: MatrixAxis; count: number } | null = null;
  for (const axis of AXIS_ORDER) {
    const count = rows.filter((row) => axisValue(row, axis) != null).length;
    if (!count) continue;
    if (!best || count > best.count) best = { axis, count };
  }
  return best?.axis ?? null;
}

function buildMatrix(rows: LibraryKeywordView[]): KeywordMatrix {
  const axis = chooseAxis(rows);
  if (!axis) return { axis: null, points: [], omitted: rows.length, opportunityIndex: null };
  const points: MatrixPoint[] = [];
  for (const row of rows) {
    const y = axisValue(row, axis);
    if (y == null || row.monthlySearches == null) continue;
    points.push({ id: row.id, keyword: row.keyword, monthlySearches: row.monthlySearches, y });
  }
  return { axis, points, omitted: rows.length - points.length, opportunityIndex: null };
}

function competitionCounts(rows: LibraryKeywordView[]) {
  const competition = { low: 0, mid: 0, high: 0 };
  for (const row of rows) {
    if (row.competition === "低") competition.low += 1;
    else if (row.competition === "中") competition.mid += 1;
    else if (row.competition === "高") competition.high += 1;
  }
  return competition;
}

function summarize(rows: MeasuredKeyword[], settings: Settings) {
  const drafted = rows.map(toKeyword);
  const ranked = rankKeywords(drafted);
  const monthly = numbers(ranked.keywords.map((row) => row.monthlySearches));
  const recent = numbers(ranked.keywords.map((row) => row.recentAverage));
  const latest = numbers(ranked.keywords.map((row) => row.latest?.volume));
  let inquiry: number | null = null;
  for (const value of monthly) {
    const part = inquiryEstimate(value, settings);
    if (part == null) continue;
    inquiry = (inquiry ?? 0) + part;
  }
  return {
    keywords: ranked.keywords,
    monthly,
    recent,
    latest,
    inquiry,
    leadBasis: ranked.leadBasis,
    leadCount: ranked.leadCount,
    matrix: buildMatrix(ranked.keywords),
    competition: competitionCounts(ranked.keywords),
  };
}

export function leadBasisCopy(basis: LeadBasis | null) {
  if (basis === "recent") return "这次的主推词是近3个月均最高的词。";
  if (basis === "latest") return "这些词没有近3个月均，缺月没有补 0。这次的主推词改按最近一个有数字的月份，取最高的。";
  if (basis === "monthly") return "这些词没有近3个月均，也没有最近月份。这次的主推词改按整段月均，取最高的。";
  return "没有可用的搜索量，主推词保持未知。";
}

export function matrixAxisCopy(axis: MatrixAxis | null) {
  if (axis === "recent") return "横轴是月均搜索，纵轴是近3个月均。两个都是实测。没有近3个月均的词不补 0，所以不画进图。";
  if (axis === "cpc") return "横轴是月均搜索，纵轴是实测 CPC。近3个月均没能画上更多词时才改用 CPC。没有 CPC 的词不补 0。";
  if (axis === "competition") return "横轴是月均搜索，纵轴是实测竞争程度（低、中、高）。位置只表示档位，不是机会指数。";
  return "这些词没有两条都能用的实测轴，所以图是空的。缺的数字保持未知，不补 0，也不画示例难度。";
}

export function dashboardEmptyCopy(reason: Exclude<DashboardEmptyReason, "none">, marketKeywordCount: number) {
  if (reason === "no-category-tag") {
    return `词库里的实测词还没有类目标签。选了具体类目时，没标类目的词不会出现在这里，也不会用目录单品去对。这个市场在全部类目下有 ${marketKeywordCount} 条实测词。切回全部类目可以看。要查新词，去数据工位。`;
  }
  return "这个市场还没有实测词。搜索量、近3个月均、CPC 和竞争都是未知，不会改用目录里的示例单品来填。到数据工位查词，查完会写进这个市场的词库。";
}

export function libraryDashboard(input: {
  measured: MeasuredKeyword[];
  market: MarketId;
  category: string;
  settings: Settings;
  markets?: readonly MarketId[];
}): LibraryDashboard {
  const marketIds = input.markets ?? input.settings.markets;
  const marketRows = measuredRowsForMarket(input.measured, input.market);
  const rows = keywordsForDashboard(input.measured, input.market, input.category);
  const summary = summarize(rows, input.settings);
  const markets = marketIds.map((marketId) => {
    const scoped = keywordsForDashboard(input.measured, marketId, input.category);
    const part = summarize(scoped, input.settings);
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
  const emptyReason: DashboardEmptyReason = summary.keywords.length
    ? "none"
    : marketRows.length > 0 && input.category !== "all"
      ? "no-category-tag"
      : "no-measured";
  return {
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
    leadBasis: summary.leadBasis,
    leadCount: summary.leadCount,
    matrix: summary.matrix,
    competition: summary.competition,
    opportunityIndex: null,
    highIntentShare: null,
    sampleBackfill: false,
    catalogMatched: false,
    emptyReason,
    marketKeywordCount: marketRows.length,
    categoryTagged: LIBRARY_HAS_CATEGORY_TAG,
    markets,
  };
}
