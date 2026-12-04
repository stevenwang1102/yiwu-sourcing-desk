import { MARKETS } from "../markets";

export const DFS_SESSION_KEY = "yixuan.dfs.session";
export const DFS_SERP_SESSION_KEY = "yixuan.dfs.serp";
export const DFS_PICK_SESSION_KEY = "yixuan.dfs.pick";

/**
 * Google Ads geotarget criterion IDs. DataForSEO uses them as location_code.
 * Codes come from the keyword-collection planner list. Not search volumes.
 * Desk id ME was Middle East and is not reused for Montenegro (MNE, 2499).
 */
export const DFS_MARKETS = MARKETS.map((item) => ({
  id: item.id,
  label: item.name,
  languageCode: item.langCode,
  languageLabel: item.lang,
  locationCode: item.locationCode,
  locationLabel: item.name,
  desk: item.id,
})) as ReadonlyArray<{
  id: (typeof MARKETS)[number]["id"];
  label: string;
  languageCode: string;
  languageLabel: string;
  locationCode: number;
  locationLabel: string;
  desk: (typeof MARKETS)[number]["id"];
}>;

export type DfsMarketId = (typeof DFS_MARKETS)[number]["id"];

/** ISO 639-1 codes used by the official markets. `uk` is Ukrainian, not the UK market. */
export const DFS_LANGUAGES = [...new Map(MARKETS.map((item) => [item.langCode, { id: item.langCode, label: item.lang }])).values()] as ReadonlyArray<{
  id: string;
  label: string;
}>;

export type DfsLanguageCode = (typeof DFS_LANGUAGES)[number]["id"];

export const DFS_MODES = [
  {
    id: "volume",
    label: "搜索量",
    channel: "Google Ads 搜索量",
    detail: "一次实时请求，只查你填的这些词：整段月均搜索量、最近一个月、近 3 个月均、按月明细、CPC、竞争和页首出价。最多 20 个词，不含搜索合作伙伴网络，也不会顺带查建议词或趋势。月均是整段平均，不是最近一个月。",
  },
  {
    id: "ideas",
    label: "关键词建议",
    channel: "Google Ads 关键词建议",
    detail: "一次实时请求，只提交一个种子词。Google Ads 可能返回很多建议；这里按月均搜索从高到低只保留 80 条。建议词如果带了按月搜索量，会和搜索量查询一样列出；没返回的月份保持未知。不会同时查趋势或相关词。",
  },
  {
    id: "related",
    label: "相关关键词",
    channel: "Labs 相关关键词",
    detail: "一次实时请求，取「相关搜索」的一层，最多 20 条。不打开 SERP 和点击流这类附加项。相关词如果带了按月搜索量，会列出来；没有就保持未知。",
  },
  {
    id: "trends",
    label: "趋势热度",
    channel: "Google Trends",
    detail: "一次实时请求，网页搜索、过去 12 个月。得到的是 0–100 的相对热度，不是月搜索量。不会同时查搜索量。",
  },
] as const;

export type DfsMode = (typeof DFS_MODES)[number]["id"];

export const VOLUME_KEYWORD_CAP = 20;
export const IDEAS_ROW_CAP = 80;
export const RELATED_LIMIT = 20;
export const RELATED_DEPTH = 1;
export const TRENDS_TOP_CAP = 20;
export const TRENDS_RISING_CAP = 10;
export const SERVER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const BROWSER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Live regular Google SERP. Depth 10 is one billed page; do not raise it. Regular items have no product images. */
export const SERP_ENDPOINT = "/v3/serp/google/organic/live/regular";
/** Same organic SERP, advanced tier. This is what returns popular-product and per-result images. Depth stays 10. */
export const SERP_ADVANCED_ENDPOINT = "/v3/serp/google/organic/live/advanced";
export const SERP_DEVICE = "desktop" as const;
export const SERP_DEPTH = 10;
export const SERP_ORGANIC_CAP = 10;
export const SERP_PAID_CAP = 30;
export const SERP_FEATURED_CAP = 5;
export const SERP_EXTRA_CAP = 10;
/** Product-like rows kept from one organic SERP. Extra rows are omitted, not treated as zero sales. */
export const SERP_PRODUCT_CAP = 20;
/** Hotter measured words that may receive a SERP call in one 热度选品 run. */
export const PICK_SERP_CAP = 5;
/** Named listings kept per keyword. Further rows are omitted, not treated as zero sales. */
export const PICK_PRODUCTS_PER_KEYWORD = 8;

/** Labels for SERP item types we do not turn into organic or ad rows. Unknown types stay as the API string. */
export const SERP_TYPE_LABELS: Record<string, string> = {
  people_also_ask: "大家还问",
  related_searches: "相关搜索",
  people_also_search: "大家还在搜",
  images: "图片",
  video: "视频",
  short_videos: "短视频",
  shopping: "购物",
  popular_products: "热门商品",
  local_pack: "本地结果",
  knowledge_graph: "知识面板",
  top_stories: "头条",
  ai_overview: "AI 概览",
  answer_box: "回答框",
  discussions_and_forums: "讨论",
};

export function serpTypeLabel(type: string) {
  return SERP_TYPE_LABELS[type] ?? type;
}

const MODE_PRICE_PATHS: Record<DfsMode, string[]> = {
  volume: ["keywords_data", "google_ads", "search_volume", "live"],
  ideas: ["keywords_data", "google_ads", "keywords_for_keywords", "live"],
  related: ["dataforseo_labs", "google", "related_keywords", "live"],
  trends: ["keywords_data", "google_trends", "explore", "live"],
};

export function modeById(mode: string) {
  return DFS_MODES.find((item) => item.id === mode) ?? null;
}

export function pricePath(mode: DfsMode) {
  return MODE_PRICE_PATHS[mode];
}

export function endpointPath(mode: DfsMode) {
  switch (mode) {
    case "volume":
      return "/v3/keywords_data/google_ads/search_volume/live";
    case "ideas":
      return "/v3/keywords_data/google_ads/keywords_for_keywords/live";
    case "related":
      return "/v3/dataforseo_labs/google/related_keywords/live";
    case "trends":
      return "/v3/keywords_data/google_trends/explore/live";
  }
}

export function presetForDesk(market: string) {
  return DFS_MARKETS.find((item) => item.id === market) ?? null;
}

export function dfsMarketNotice(market: string) {
  if (presetForDesk(market)) return null;
  if (market === "ME") return "以前的中东编号 ME 已经移出。它不是黑山。请另选国家，不会自动改成美国或英语。黑山的编号是 MNE。";
  if (market === "JP" || market === "MX" || market === "KR") return "这个市场已经不在选品台的内置名单里。请另选国家，不会自动改成美国或英语。";
  return "请选择一个已列出的国家。不会自动改成美国或英语。";
}

export function marketById(id: string) {
  return DFS_MARKETS.find((item) => item.id === id) ?? null;
}

export function languageLabel(code: string) {
  return DFS_LANGUAGES.find((item) => item.id === code)?.label ?? code;
}
