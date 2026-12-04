import { measuredRowsForMarket } from "./dashboard-library";
import { PRODUCT_NAME_ZH } from "./brand";
import { monthStamp, readStoredMonths } from "./dfs/volume-window";
import { MARKET_MAP, marketName } from "./markets";
import type { MarketId, MeasuredKeyword, MeasuredMonth } from "./types";

/**
 * 行情推新只读当前市场已经测过的词。
 * 起步目录不提供主推、趋势、季节或新品。别的市场的词不借过来。
 * 词上没有可靠类目标签时，选了具体类目也不隐藏这些词，类目记为未知 / 未标注。
 * 打开这一页不算搜索量，也不编趋势百分比。
 */

export const UNTAGGED_CATEGORY_LABEL = "未知 / 未标注";

export const RANK_RULE =
  "本周值得发按词库里已经有的搜索量从高到低排。每条词有最近一个有数字的月份，就用那个月的搜索量；没有最近月份，才用整段月均。两个都没有的排在后面，热度记为未知，不补 0。比的是这个数字本身：只有月均、但月均更大的词，可以排在最近月份较小的词前面。数字相同就按词面排序。这是搜索量，不是销量，不是订单，也不是本周出了多少件。";

/**
 * Adjacent calendar months only.
 * 近3个月均 vs 整段月均 is not used: a missing previous month would otherwise
 * still produce a percent, and the two windows are not the same comparison.
 * A missing month stays unknown. It is never treated as 0.
 * Previous month 0 does not yield a percent, because the ratio is undefined.
 * The percent is rounded to an integer. Only a result above 0 is「趋势向上」.
 */
export const TREND_RULE =
  "趋势向上只在按月明细能算完时成立。对比最近一个有数字的月份，和紧挨着的上一个日历月。两个月都在明细里，且上月搜索量大于 0，涨幅 = 四舍五入到整数的 (最近月 − 上月) / 上月 × 100。涨幅大于 0 才列入，并标实测，写明是哪两个月。上月没返回、没有明细、或上月是 0，涨幅都是未知，不补 0，也不改用近 3 个月均或整段月均去编一个百分比。涨幅小于或等于 0 的有实测对比，但不算向上。";

export const SEASON_NOTE =
  "季节窗口：未知。实测词库里没有季节标记。不会用起步目录的节日标签，也不会把某一条词说成当季。";

export const CALENDAR_NOTE =
  "假设，且不针对任何一条词：临近节日或换季时，先问交期还赶不赶得上，再决定要不要主动发。这不是搜索量，也不是测出来的季节窗口。";

export const FRESH_NOTE =
  "新品窗口：未知。实测词库里没有新品标记。不会用目录里的「新品窗口」去填，也不会因为搜索量高就把词说成新品。";

export const TRENDS_CHECK_NOTE =
  "Google Trends 还没有接到这一页。发之前如果要看相对热度，请自行打开 Google Trends。这里不会把没拉到的热度写成百分比。";

export const PAGE_MEASURED_NOTE =
  "有数字的搜索量、CPC 和竞争标为实测。没有的标为未知。这一页不展示示例搜索量、示例 CPC、示例流量或示例趋势百分比。机会指数未知。";

export type HeatBasis = "latest" | "monthly";
export type TrendEmptyReason = "none" | "no-measured";

export interface KeywordHeat {
  value: number | null;
  basis: HeatBasis | null;
  stamp: string | null;
}

export interface MonthChange {
  percent: number | null;
  tag: "measured" | "unknown";
  rising: boolean;
  /** States the comparison, or why the percent stays unknown. */
  detail: string;
  latestStamp: string | null;
  previousStamp: string | null;
}

export interface TrendKeywordCard {
  id: string;
  keyword: string;
  categoryLabel: string;
  categoryTagged: boolean;
  monthlySearches: number | null;
  latest: MeasuredMonth | null;
  recentAverage: number | null;
  recentMissing: Array<{ year: number; month: number }>;
  cpc: number | null;
  competition: string | null;
  heat: KeywordHeat;
  change: MonthChange;
  pitch: string;
  pickHref: string;
  sourceNote: string;
}

export interface TrendBoardOptions {
  /** When「全部类目」, a real category tag outside this list is left out. Untagged words stay. */
  enabled?: readonly string[];
  companyName?: string;
  /** Display name of the selected category filter. */
  categoryName?: string;
  categoryLabelFor?: (id: string) => string;
}

export interface TrendBoard {
  week: TrendKeywordCard[];
  rising: TrendKeywordCard[];
  /** No measured seasonal flag exists. Always empty. */
  seasonal: TrendKeywordCard[];
  /** No measured new-product flag exists. Always empty. */
  fresh: TrendKeywordCard[];
  marketKeywordCount: number;
  emptyReason: TrendEmptyReason;
  sampleBackfill: false;
  catalogMatched: false;
  opportunityIndex: null;
  /** True when any in-market row carries a real category tag. */
  categoryTaggedLibrary: boolean;
  /** Untagged words are kept when a category is selected. */
  untaggedKept: true;
  categoryNote: string;
  seasonNote: string;
  calendarNote: string;
  freshNote: string;
}

interface ResolvedVolume {
  seriesMonths: MeasuredMonth[];
  latest: MeasuredMonth | null;
  recentAverage: number | null;
  recentMissing: Array<{ year: number; month: number }>;
}

function finiteNumber(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function previousCalendarMonth(year: number, month: number) {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function countText(value: number) {
  return Math.round(value).toLocaleString("zh-CN");
}

function signedPercent(percent: number) {
  if (percent > 0) return `+${percent}%`;
  return `${percent}%`;
}

/**
 * A category tag is only an explicit non-empty categoryId on the row.
 * productId points at the starter catalog and is not a category.
 * Nothing in the measured library writes categoryId today.
 */
export function categoryTagOf(row: MeasuredKeyword) {
  const tagged = (row as MeasuredKeyword & { categoryId?: unknown }).categoryId;
  if (typeof tagged !== "string") return null;
  const tag = tagged.trim();
  if (!tag || tag === "all") return null;
  return tag;
}

function includeForCategory(row: MeasuredKeyword, category: string, enabled?: readonly string[]) {
  const tag = categoryTagOf(row);
  if (!tag) return true;
  if (category !== "all") return tag === category;
  if (enabled && !enabled.includes(tag)) return false;
  return true;
}

/** Measured volume rows for this market. Untagged words stay when a category is selected. */
export function keywordsForTrends(
  measured: MeasuredKeyword[],
  marketId: string,
  category: string,
  enabled?: readonly string[],
) {
  return measuredRowsForMarket(measured, marketId).filter((row) => includeForCategory(row, category, enabled));
}

export function trendKeywordCount(
  measured: MeasuredKeyword[],
  marketId: string,
  category: string,
  enabled?: readonly string[],
) {
  return keywordsForTrends(measured, marketId, category, enabled).length;
}

function resolvedVolume(row: MeasuredKeyword): ResolvedVolume {
  const series = readStoredMonths(row.monthlySeries ?? []);
  if (series.months.length) {
    return {
      seriesMonths: series.months,
      latest: series.latest,
      recentAverage: series.recentAverage,
      recentMissing: series.missingMonths,
    };
  }
  const stored = row.latestMonth;
  const latest = stored
    && Number.isInteger(stored.year)
    && Number.isInteger(stored.month)
    && stored.month >= 1
    && stored.month <= 12
    && finiteNumber(stored.volume) != null
    && stored.volume >= 0
    ? { year: stored.year, month: stored.month, volume: stored.volume }
    : null;
  return {
    seriesMonths: [],
    latest,
    recentAverage: finiteNumber(row.recentAverage),
    recentMissing: Array.isArray(row.recentMissingMonths) ? row.recentMissingMonths : [],
  };
}

export function heatOf(row: MeasuredKeyword): KeywordHeat {
  const { latest } = resolvedVolume(row);
  if (latest) return { value: latest.volume, basis: "latest", stamp: monthStamp(latest) };
  const monthly = finiteNumber(row.monthlySearches);
  if (monthly != null) return { value: monthly, basis: "monthly", stamp: null };
  return { value: null, basis: null, stamp: null };
}

export function monthOverMonth(row: MeasuredKeyword): MonthChange {
  const { seriesMonths, latest } = resolvedVolume(row);
  if (!latest) {
    return {
      percent: null,
      tag: "unknown",
      rising: false,
      detail: "没有最近月份，相邻月涨幅未知。缺的月份不补 0。",
      latestStamp: null,
      previousStamp: null,
    };
  }
  const latestStamp = monthStamp(latest);
  const previous = previousCalendarMonth(latest.year, latest.month);
  const previousStamp = monthStamp(previous);
  const prior = seriesMonths.find((point) => point.year === previous.year && point.month === previous.month) ?? null;
  if (!prior) {
    return {
      percent: null,
      tag: "unknown",
      rising: false,
      detail: `最近月份是 ${latestStamp}（${countText(latest.volume)}）。上一个月 ${previousStamp} 没有返回，涨幅未知，不把缺月当成 0。`,
      latestStamp,
      previousStamp,
    };
  }
  if (prior.volume === 0) {
    return {
      percent: null,
      tag: "unknown",
      rising: false,
      detail: `最近月份是 ${latestStamp}（${countText(latest.volume)}），上一个月 ${previousStamp} 的搜索量是 0。除数是 0，涨幅百分比未知，不另编一个数。`,
      latestStamp,
      previousStamp,
    };
  }
  const percent = Math.round(((latest.volume - prior.volume) / prior.volume) * 100);
  return {
    percent,
    tag: "measured",
    rising: percent > 0,
    detail: `对比 ${previousStamp} 的 ${countText(prior.volume)} 和 ${latestStamp} 的 ${countText(latest.volume)}。涨幅 ${signedPercent(percent)}。这是相邻两个月的搜索量，不是销量。`,
    latestStamp,
    previousStamp,
  };
}

export function emptyMarketCopy(name: string, lang: string) {
  return `${name} · ${lang} 还没有实测词。不会把别的市场的词借过来，也不会用起步目录的单品来填趋势、季节或新品。到数据工位或热度选品，按这个国家的语言查词。查完会进这台浏览器的词库，再回到这里看。`;
}

export function categoryScopeCopy(category: string, categoryLabelText: string, taggedInMarket: number) {
  if (category === "all" && taggedInMarket === 0) {
    return "这些词没有类目标签，类目记为未知 / 未标注。";
  }
  if (category === "all") {
    return "全部类目。带类目标签的词按标签归类；没有标签的记为未知 / 未标注。";
  }
  if (taggedInMarket === 0) {
    return `类目选了「${categoryLabelText}」。实测词上没有类目标签，所以这些词的类目记为未知 / 未标注，仍然留在这个市场的清单里。不会把词猜进这个类目，也不会因此藏起来。`;
  }
  return `类目选了「${categoryLabelText}」。有类目标签且对不上的词不在这张清单里。没有标签的词仍然列出，类目记为未知 / 未标注。`;
}

export function pickHref(marketId: string, keyword?: string) {
  const params = new URLSearchParams({ market: marketId });
  if (keyword) params.set("keyword", keyword);
  return `/pick?${params.toString()}`;
}

function sourceNote(row: MeasuredKeyword) {
  if (row.origin === "dataforseo") {
    return "来源是词库里的 DataForSEO（Google Ads 搜索量）。这是时段平均或单月搜索量，不是关键字规划师的导出，也不是销量。";
  }
  if (row.origin === "keyword-planner") {
    return "这条搜索量是贴进词库的关键字规划师数字。这一页没有重新查询。没有的格子仍是未知，也不是销量。";
  }
  if (row.origin === "answerthepublic") {
    return "这条来自 AnswerThePublic 写入的词库。有数字才标实测。不是销量。";
  }
  return "这条已经在实测词库里。有数字才标实测，没有的保持未知。不是销量。";
}

function pitchFor(
  row: MeasuredKeyword,
  market: MarketId,
  company: string,
  categoryLabelText: string,
  tagged: boolean,
  heat: KeywordHeat,
  change: MonthChange,
) {
  const marketRecord = MARKET_MAP[market];
  const place = marketRecord ? `${marketRecord.name}（${marketRecord.lang}）` : marketName(market);
  const heatLine = heat.value == null
    ? "这条词还没有可用的搜索量，热度未知，不要补 0，也不要说成有销量。"
    : heat.basis === "latest"
      ? `最近月份 ${heat.stamp} 的搜索量是 ${countText(heat.value)}。这是搜索量，不是销量，也不是本周订单。`
      : `整段月均搜索是 ${countText(heat.value)}。没有最近月份，所以不拿别的月份冒充。这是搜索量，不是销量，也不是本周订单。`;
  const categoryLine = tagged
    ? `类目标签是「${categoryLabelText}」。不要据此编造认证、价格或销量。`
    : "这个词没有类目标签，不要把它说成某个类目里的具体款。";
  return [
    `市场：${place}。客户可能在搜「${row.keyword}」。`,
    sourceNote(row),
    heatLine,
    change.detail,
    "请不要写成市场已经验证，也不要说我们是工厂。",
    `建议说法：我们是${company}，在义乌可以对接类似方向，想确认您要不要看样。`,
    categoryLine,
    "规格、认证和交期都要另行核实。发之前可以用 Google Trends 看相对热度。这一页没有拉取 Google Trends。",
  ].join("\n");
}

function compareHeat(a: TrendKeywordCard, b: TrendKeywordCard) {
  if (a.heat.value != null && b.heat.value == null) return -1;
  if (a.heat.value == null && b.heat.value != null) return 1;
  if (a.heat.value != null && b.heat.value != null && a.heat.value !== b.heat.value) return b.heat.value - a.heat.value;
  return a.keyword.localeCompare(b.keyword, "zh-CN");
}

function toCard(row: MeasuredKeyword, market: MarketId, company: string, categoryLabelFor?: (id: string) => string): TrendKeywordCard {
  const tag = categoryTagOf(row);
  const categoryLabelText = tag ? (categoryLabelFor?.(tag) ?? tag) : UNTAGGED_CATEGORY_LABEL;
  const volume = resolvedVolume(row);
  const heat = heatOf(row);
  const change = monthOverMonth(row);
  const competition = row.competition?.trim() || null;
  return {
    id: row.id,
    keyword: row.keyword,
    categoryLabel: categoryLabelText,
    categoryTagged: Boolean(tag),
    monthlySearches: finiteNumber(row.monthlySearches),
    latest: volume.latest,
    recentAverage: volume.recentAverage,
    recentMissing: volume.recentMissing,
    cpc: finiteNumber(row.cpc),
    competition,
    heat,
    change,
    pitch: pitchFor(row, market, company, categoryLabelText, Boolean(tag), heat, change),
    pickHref: pickHref(market, row.keyword),
    sourceNote: sourceNote(row),
  };
}

export function trendBoard(
  measured: MeasuredKeyword[],
  market: MarketId,
  category: string,
  options?: TrendBoardOptions,
): TrendBoard {
  const company = options?.companyName?.trim() || PRODUCT_NAME_ZH;
  const inMarket = measuredRowsForMarket(measured, market);
  const rows = keywordsForTrends(measured, market, category, options?.enabled);
  const taggedInMarket = inMarket.filter((row) => categoryTagOf(row)).length;
  const week = rows
    .map((row) => toCard(row, market, company, options?.categoryLabelFor))
    .sort(compareHeat);
  const rising = week.filter((card) => card.change.rising).sort((a, b) => {
    const delta = (b.change.percent ?? 0) - (a.change.percent ?? 0);
    if (delta !== 0) return delta;
    return compareHeat(a, b);
  });
  const categoryLabelText = category === "all" ? "全部类目" : (options?.categoryName?.trim() || category);
  return {
    week,
    rising,
    seasonal: [],
    fresh: [],
    marketKeywordCount: inMarket.length,
    emptyReason: inMarket.length ? "none" : "no-measured",
    sampleBackfill: false,
    catalogMatched: false,
    opportunityIndex: null,
    categoryTaggedLibrary: taggedInMarket > 0,
    untaggedKept: true,
    categoryNote: categoryScopeCopy(category, categoryLabelText, taggedInMarket),
    seasonNote: SEASON_NOTE,
    calendarNote: CALENDAR_NOTE,
    freshNote: FRESH_NOTE,
  };
}
