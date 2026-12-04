import { BROWSER_CACHE_TTL_MS, PICK_PRODUCTS_PER_KEYWORD, PICK_SERP_CAP, VOLUME_KEYWORD_CAP } from "./constants";
import type { DfsKeywordRow, DfsListedPrice, DfsLookupResponse, DfsPublicError, DfsSerpItem, DfsSerpResponse } from "./types";
import { parseLookupInput } from "./validate";
import { monthStamp, volumeWindowOf, type DfsMonthPoint } from "./volume-window";

/**
 * Heat used only to choose which measured words get a SERP call, and to sort them.
 *
 * Priority, first number wins. A returned 0 is 0 and does not fall through to a larger figure.
 * A missing figure is unknown and is never filled with 0.
 * 1. 近3月均, when the latest month and the two months before it were all returned.
 * 2. Otherwise the latest returned month.
 * 3. Otherwise the Google Ads period average (月均).
 * 4. Otherwise unknown. That word is not eligible for a SERP call.
 *
 * Search volume is heat, not units sold. A word is "hotter" only when this score is greater than 0.
 */
export type HeatBasis = "近3月均" | "最近月份" | "月均";

export type PickKind = "exact" | "seed";

export const VOLUME_SOURCE = "DataForSEO Google Ads 搜索量 实测";

export const PICK_BROWSE_REJECTION = {
  ok: false as const,
  configured: false,
  code: "method",
  message: "热度选品只能在点「开始选品（会计费）」之后发起。用浏览器打开这个地址不会向 DataForSEO 查词或查搜索结果，也不会扣费。",
  retryAfterSeconds: null,
};

export function serpSource(kind: "shopping" | "popular_products" | "organic") {
  if (kind === "shopping") return "DataForSEO SERP / Shopping 需核实";
  if (kind === "popular_products") return "DataForSEO SERP / 热门商品 需核实";
  return "DataForSEO SERP / 搜索列表 需核实";
}

export function listingLabel(kind: "shopping" | "popular_products" | "organic") {
  if (kind === "shopping") return "购物结果";
  if (kind === "popular_products") return "热门商品";
  return "搜索列表";
}

export interface PickStep {
  id: "ideas" | "volume" | "serp";
  label: string;
  keyword: string | null;
  charged: boolean;
  reused: boolean;
  cost: number | null;
  ok: boolean;
}

export interface PickHeatRow {
  keyword: string;
  monthlySearches: number | null;
  latestMonth: DfsMonthPoint | null;
  recentAverage: number | null;
  missingMonths: Array<{ year: number; month: number }>;
  cpc: number | null;
  competition: DfsKeywordRow["competition"];
  competitionIndex: number | null;
  heat: number | null;
  heatBasis: HeatBasis | null;
  serpCalled: boolean;
  source: typeof VOLUME_SOURCE;
}

export interface PickRecommendation {
  title: string;
  /** API url, unchanged. Null when the API did not return one. */
  url: string | null;
  /** API domain field. Null when the API did not return one. */
  domain: string | null;
  keyword: string;
  listingKind: "shopping" | "popular_products" | "organic";
  listingLabel: string;
  monthlySearches: number | null;
  latestMonth: DfsMonthPoint | null;
  recentAverage: number | null;
  missingMonths: Array<{ year: number; month: number }>;
  cpc: number | null;
  competition: DfsKeywordRow["competition"];
  competitionIndex: number | null;
  /** This desk does not receive units sold. Always null, shown as 未知. */
  sales: null;
  /** Displayable image from the SERP item. Null means 无图, not a substitute photo. */
  imageUrl: string | null;
  /** Search-result list price. Null means 未知, not 0 and not a price copied from another row. */
  listedPrice: DfsListedPrice | null;
  sources: [string, string];
}

export interface PickSuccess {
  ok: true;
  kind: PickKind;
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: string;
  languageLabel: string;
  keywords: string[];
  seed: string | null;
  /** Ideas words that were measured with the seed. Empty for an exact run. */
  expandedKeywords: string[];
  volumeKeywords: string[];
  ideasRowCount: number | null;
  serpKeywords: string[];
  heat: PickHeatRow[];
  recommendations: PickRecommendation[];
  steps: PickStep[];
  chargedSteps: number;
  reusedSteps: number;
  maxSteps: number;
  /** Search results for this run came from the image-capable organic SERP. Older saved runs omit this. */
  serpTier: "advanced";
  volume: DfsLookupResponse;
  message: string;
  fetchedAt: string;
  cacheKey: string;
}

export interface PickFailure extends DfsPublicError {
  stage: "input" | "ideas" | "volume";
  steps: PickStep[];
}

export function measuredHeat(row: DfsKeywordRow): { score: number; basis: HeatBasis } | null {
  const history = volumeWindowOf(row.volumeWindow);
  if (history.recentAverage != null) return { score: history.recentAverage, basis: "近3月均" };
  if (history.latest) return { score: history.latest.volume, basis: "最近月份" };
  if (typeof row.monthlySearches === "number" && Number.isFinite(row.monthlySearches)) {
    return { score: row.monthlySearches, basis: "月均" };
  }
  return null;
}

/**
 * Seed is always measured. Expanded words qualify only when keyword ideas returned a 月均 greater than 0.
 * A returned 0 is not "stronger". A missing 月均 is not treated as 0 and is not sent to the volume call.
 * The batch never exceeds the existing 20-keyword volume limit.
 */
export function selectVolumeKeywords(
  seed: string,
  ideas: DfsKeywordRow[],
  accept: (keyword: string) => boolean = () => true,
) {
  const chosen: string[] = [];
  const seen = new Set<string>();
  const add = (word: string) => {
    const trimmed = word.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key) || chosen.length >= VOLUME_KEYWORD_CAP) return;
    seen.add(key);
    chosen.push(trimmed);
  };
  add(seed);
  const stronger = ideas
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => typeof row.monthlySearches === "number" && row.monthlySearches > 0)
    .sort((a, b) => (b.row.monthlySearches ?? 0) - (a.row.monthlySearches ?? 0) || a.index - b.index);
  for (const item of stronger) {
    if (chosen.length >= VOLUME_KEYWORD_CAP) break;
    if (!accept(item.row.keyword)) continue;
    add(item.row.keyword);
  }
  return chosen;
}

/** How many measured rows have heat greater than 0, before the SERP cap. */
export function countHotKeywords(rows: DfsKeywordRow[]) {
  return rows.reduce((total, row) => {
    const heat = measuredHeat(row);
    return heat != null && heat.score > 0 ? total + 1 : total;
  }, 0);
}

/** Words with heat greater than 0, hottest first. At most PICK_SERP_CAP, so a run cannot fan out into unbounded SERP calls. */
export function selectSerpKeywords(rows: DfsKeywordRow[]) {
  return rows
    .map((row, index) => ({ row, index, heat: measuredHeat(row) }))
    .filter((item): item is typeof item & { heat: { score: number; basis: HeatBasis } } => item.heat != null && item.heat.score > 0)
    .sort((a, b) => b.heat.score - a.heat.score || a.index - b.index)
    .slice(0, PICK_SERP_CAP)
    .map((item) => item.row.keyword);
}

export function pickBillPreview(kind: PickKind) {
  const serp = `最多 ${PICK_SERP_CAP} 次带商品图的 Google 桌面搜索（深度 10，完整结果）。普通搜索结果没有图片，所以这里用这一档。只查实测热度大于 0 的词，按近 3 个月均、否则最近一个月、否则月均，从高到低。热度是 0 或未知的词不查。有图片的热门商品优先；否则用该条结果自带的图片。`;
  const cache = "相同条件如果服务器刚查过，或本浏览器 24 小时内查过，会复用，不再次扣费。点「重新请求（会计费）」才会绕过缓存再查。";
  const free = "打开本页只核对账户，不创建关键字任务，也不查搜索结果。";
  if (kind === "exact") {
    return {
      maxSteps: 1 + PICK_SERP_CAP,
      lines: [
        "1 次 Google Ads 搜索量。一次最多 20 个精确词，不会先做关键词建议。",
        serp,
        free,
        cache,
      ],
    };
  }
  return {
    maxSteps: 2 + PICK_SERP_CAP,
    lines: [
      "1 次 Google Ads 关键词建议。只提交这一个泛词。趋势热度不当成搜索量，也不另查相关关键词。",
      "1 次 Google Ads 搜索量。包含这个泛词，以及建议里月均搜索大于 0 的词，合计最多 20 个。",
      serp,
      free,
      cache,
    ],
  };
}

export interface ParsedPick {
  kind: PickKind;
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: string;
  languageLabel: string;
  keywords: string[];
  refresh: boolean;
  cacheKey: string;
}

export function parsePickRequest(raw: unknown): { ok: true; value: ParsedPick } | { ok: false; message: string } {
  const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const kind = body.kind === "exact" || body.kind === "seed" ? body.kind : null;
  if (!kind) {
    return { ok: false, message: "请选择精确词或泛词。这次没有向 DataForSEO 发请求。" };
  }
  if (typeof body.languageCode !== "string" || !body.languageCode.trim()) {
    return { ok: false, message: "请先选择语言。语言跟着市场，不会自动改成英语。这次没有向 DataForSEO 发请求。" };
  }
  const parsed = parseLookupInput({
    mode: kind === "exact" ? "volume" : "ideas",
    marketId: body.marketId,
    languageCode: body.languageCode,
    text: body.text,
    refresh: body.refresh === true,
  });
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    value: {
      kind,
      marketId: parsed.value.marketId,
      locationCode: parsed.value.locationCode,
      locationLabel: parsed.value.locationLabel,
      languageCode: parsed.value.languageCode,
      languageLabel: parsed.value.languageLabel,
      keywords: parsed.value.keywords,
      refresh: parsed.value.refresh,
      cacheKey: pickInputKey(kind, parsed.value.locationCode, parsed.value.languageCode, parsed.value.keywords),
    },
  };
}

export const PICK_CACHE_VERSION = "2";

export function pickInputKey(kind: PickKind, locationCode: number, languageCode: string, keywords: string[]) {
  const words = keywords.map((item) => item.toLowerCase()).sort((a, b) => a.localeCompare(b, "en"));
  return ["pick", PICK_CACHE_VERSION, kind, String(locationCode), languageCode, words.join("\n")].join("|");
}

export function canReusePickBrowser(session: { savedAt: string; cacheKey: string } | null, cacheKey: string, now = Date.now()) {
  if (!session || session.cacheKey !== cacheKey) return false;
  const savedAt = Date.parse(session.savedAt);
  return Number.isFinite(savedAt) && now - savedAt < BROWSER_CACHE_TTL_MS;
}

export function knownOrUnknown(value: number | null) {
  if (value == null) return "未知";
  return value.toLocaleString("zh-CN");
}

/** Units sold are not in this response. A null stays 未知 and is never shown as 0. */
export function salesLabel(sales: null) {
  return sales == null ? "未知" : "未知";
}

/** Visible reference price. Prefers the API's own price string. Does not convert currency. */
export function listedPriceText(price: DfsListedPrice | null | undefined) {
  if (!price) return "未知";
  if (price.displayed) return price.displayed;
  if (price.amount == null) return "未知";
  const amount = String(price.amount);
  return price.currency ? `${amount} ${price.currency}` : amount;
}

export function latestMonthText(point: DfsMonthPoint | null) {
  if (!point) return "未知";
  return `${monthStamp(point)} ${knownOrUnknown(point.volume)}`;
}

export function competitionText(competition: DfsKeywordRow["competition"], index: number | null) {
  if (competition == null && index == null) return "未知";
  return [competition, index == null ? null : `指数 ${index}`].filter(Boolean).join(" · ");
}

function rowMetrics(row: DfsKeywordRow | undefined) {
  const history = volumeWindowOf(row?.volumeWindow);
  return {
    monthlySearches: row?.monthlySearches ?? null,
    latestMonth: history.latest,
    recentAverage: history.recentAverage,
    missingMonths: history.missingMonths,
    cpc: row?.cpc ?? null,
    competition: row?.competition ?? null,
    competitionIndex: row?.competitionIndex ?? null,
  };
}

export function buildHeat(rows: DfsKeywordRow[], serpKeywords: string[]): PickHeatRow[] {
  const called = new Set(serpKeywords.map((item) => item.toLowerCase()));
  return rows
    .map((row, index) => ({ row, index, heat: measuredHeat(row) }))
    .sort((a, b) => {
      const aScore = a.heat?.score ?? Number.NEGATIVE_INFINITY;
      const bScore = b.heat?.score ?? Number.NEGATIVE_INFINITY;
      if (a.heat == null && b.heat == null) return a.index - b.index;
      if (a.heat == null) return 1;
      if (b.heat == null) return -1;
      return bScore - aScore || a.index - b.index;
    })
    .map(({ row, heat }) => ({
      keyword: row.keyword,
      ...rowMetrics(row),
      heat: heat?.score ?? null,
      heatBasis: heat?.basis ?? null,
      serpCalled: called.has(row.keyword.toLowerCase()),
      source: VOLUME_SOURCE,
    }));
}

function findVolumeRow(rows: DfsKeywordRow[], keyword: string) {
  const key = keyword.toLowerCase();
  return rows.find((row) => row.keyword.toLowerCase() === key);
}

interface NamedListing {
  title: string;
  url: string | null;
  domain: string | null;
  imageUrl: string | null;
  listedPrice: DfsListedPrice | null;
  kind: "shopping" | "popular_products" | "organic";
}

function namedOrganic(items: Array<DfsSerpItem | null>): NamedListing[] {
  const listings: NamedListing[] = [];
  for (const item of items) {
    if (!item?.title) continue;
    listings.push({
      title: item.title,
      url: item.url,
      domain: item.domain,
      imageUrl: item.imageUrl ?? null,
      listedPrice: item.listedPrice ?? null,
      kind: "organic",
    });
  }
  return listings;
}

/**
 * Product cards that already have a picture come first.
 * A shopping card with no image must not hide an organic result that brought its own thumbnail.
 * Paid ads are not recommendations. Redirect listing URLs are copied, not unwrapped.
 */
export function listingsForSerp(serp: DfsSerpResponse): { listings: NamedListing[]; truncated: boolean; fromProducts: boolean } {
  const products = Array.isArray(serp.products) ? serp.products : [];
  const namedProducts: NamedListing[] = [];
  for (const item of products) {
    if (!item.title) continue;
    namedProducts.push({
      title: item.title,
      url: item.url,
      domain: item.domain,
      imageUrl: item.imageUrl ?? null,
      listedPrice: item.listedPrice ?? null,
      kind: item.kind,
    });
  }
  const organic = namedOrganic([
    ...serp.organicSlots,
    ...serp.extraOrganic,
    ...serp.unrankedOrganic,
  ]);
  const picturedProducts = namedProducts.filter((item) => item.imageUrl);
  const picturedOrganic = organic.filter((item) => item.imageUrl);
  const chosen = picturedProducts.length
    ? { listings: picturedProducts, fromProducts: true }
    : picturedOrganic.length
      ? { listings: picturedOrganic, fromProducts: false }
      : namedProducts.length
        ? { listings: namedProducts, fromProducts: true }
        : { listings: organic, fromProducts: false };
  return {
    listings: chosen.listings.slice(0, PICK_PRODUCTS_PER_KEYWORD),
    truncated: chosen.listings.length > PICK_PRODUCTS_PER_KEYWORD,
    fromProducts: chosen.fromProducts,
  };
}

export function buildRecommendations(volume: DfsLookupResponse, serps: DfsSerpResponse[]) {
  const recommendations: PickRecommendation[] = [];
  const notes: string[] = [];
  for (const serp of serps) {
    const metrics = rowMetrics(findVolumeRow(volume.rows, serp.keyword));
    const picked = listingsForSerp(serp);
    if (!picked.listings.length) {
      notes.push(`「${serp.keyword}」这次搜索结果里没有可展示的商品或搜索列表。没有用目录补款。`);
      continue;
    }
    if (picked.truncated) {
      const label = picked.fromProducts ? "商品" : "搜索列表";
      notes.push(`「${serp.keyword}」的${label}超过 ${PICK_PRODUCTS_PER_KEYWORD} 条，这里只列 ${PICK_PRODUCTS_PER_KEYWORD} 条。没列出来的不是销量 0。`);
    }
    for (const listing of picked.listings) {
      recommendations.push({
        title: listing.title,
        url: listing.url,
        domain: listing.domain,
        imageUrl: listing.imageUrl,
        listedPrice: listing.listedPrice,
        keyword: serp.keyword,
        listingKind: listing.kind,
        listingLabel: listingLabel(listing.kind),
        ...metrics,
        sales: null,
        sources: [VOLUME_SOURCE, serpSource(listing.kind)],
      });
    }
  }
  return { recommendations, notes };
}

export function stepCounts(steps: PickStep[]) {
  return {
    chargedSteps: steps.filter((step) => step.charged).length,
    reusedSteps: steps.filter((step) => step.reused).length,
  };
}
