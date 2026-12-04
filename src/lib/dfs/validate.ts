import {
  DFS_LANGUAGES,
  DFS_MODES,
  SERP_DEPTH,
  SERP_DEVICE,
  VOLUME_KEYWORD_CAP,
  languageLabel,
  marketById,
  modeById,
  type DfsLanguageCode,
  type DfsMode,
} from "./constants";

const LANGUAGE_IDS = new Set<string>(DFS_LANGUAGES.map((item) => item.id));
const MODE_IDS = new Set<string>(DFS_MODES.map((item) => item.id));
const KEYWORD_PATTERN = /^[\p{L}\p{M}\p{N}\s'.&/\-]+$/u;
const SERP_OPERATORS = [
  "allinanchor:",
  "allintext:",
  "allintitle:",
  "allinurl:",
  "cache:",
  "define:",
  "filetype:",
  "id:",
  "inanchor:",
  "info:",
  "intext:",
  "intitle:",
  "inurl:",
  "link:",
  "site:",
];

export interface ParsedSerp {
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: DfsLanguageCode;
  languageLabel: string;
  keyword: string;
  refresh: boolean;
  cacheKey: string;
  device: typeof SERP_DEVICE;
  depth: typeof SERP_DEPTH;
  /** Advanced is the image-capable organic SERP. Regular stays the data-desk default. */
  tier: "regular" | "advanced";
}

export interface ParsedLookup {
  mode: DfsMode;
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: DfsLanguageCode;
  languageLabel: string;
  keywords: string[];
  refresh: boolean;
  cacheKey: string;
}

export function hasCredentials(login: string | undefined, password: string | undefined) {
  const user = typeof login === "string" ? login.trim() : "";
  const pass = typeof password === "string" ? password.trim() : "";
  if (!user || !pass) return null;
  return { login: user, password: pass };
}

export function splitKeywordText(text: string) {
  return text
    .split(/[\n,，;；]+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function lookupKey(mode: DfsMode, locationCode: number, languageCode: string, keywords: string[]) {
  const words = keywords.map((item) => item.toLowerCase()).sort((a, b) => a.localeCompare(b, "en"));
  return [mode, String(locationCode), languageCode, words.join("\n")].join("|");
}

function keywordError(keyword: string, mode: DfsMode) {
  const max = mode === "trends" ? 100 : 80;
  if (keyword.length < 2) return `「${keyword}」太短。关键词至少 2 个字符。这次没有向 DataForSEO 发请求。`;
  if (keyword.length > max) return `「${keyword.slice(0, 24)}…」超过 ${max} 个字符。请缩短后再查。这次没有向 DataForSEO 发请求。`;
  const words = keyword.split(" ").filter(Boolean);
  if (words.length > 10) return `「${keyword}」超过 10 个词。请改短后再查。这次没有向 DataForSEO 发请求。`;
  if (!KEYWORD_PATTERN.test(keyword)) {
    return `「${keyword}」里有 DataForSEO 不便接受的符号。请只保留文字、数字、空格、连字符和撇号。这次没有向 DataForSEO 发请求。`;
  }
  return null;
}

export function parseLookupInput(raw: unknown): { ok: true; value: ParsedLookup } | { ok: false; message: string } {
  const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const modeRaw = typeof body.mode === "string" ? body.mode.trim() : "";
  if (!MODE_IDS.has(modeRaw)) {
    return { ok: false, message: "请选择一种查询：搜索量、关键词建议、相关关键词或趋势热度。一次只会跑你选中的那一种。这次没有向 DataForSEO 发请求。" };
  }
  const mode = modeRaw as DfsMode;
  const spec = modeById(mode);
  if (!spec) return { ok: false, message: "不认识这种查询。这次没有向 DataForSEO 发请求。" };

  const marketId = typeof body.marketId === "string" ? body.marketId.trim() : "";
  const market = marketById(marketId);
  if (!market) {
    const detail = marketId === "ME"
      ? "ME 是以前的中东，不是黑山。黑山请选 MNE。"
      : "请改用数据工位里列出的国家。";
    return { ok: false, message: `市场不在义乌洲凯选品台已映射的范围内。${detail}这次没有向 DataForSEO 发请求。` };
  }

  const languageCode = typeof body.languageCode === "string" ? body.languageCode.trim().toLowerCase() : "";
  if (!LANGUAGE_IDS.has(languageCode)) {
    return { ok: false, message: "语言不在义乌洲凯选品台已映射的范围内。请改用数据工位里列出的语言。这次没有向 DataForSEO 发请求。" };
  }

  const text = typeof body.text === "string" ? body.text : "";
  if (text.length > 4000) return { ok: false, message: "关键词太长。请分成几次查。这次没有向 DataForSEO 发请求。" };
  const pieces = splitKeywordText(text);
  if (!pieces.length) return { ok: false, message: "请先填写关键词。这次没有向 DataForSEO 发请求。" };

  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const piece of pieces) {
    const error = keywordError(piece, mode);
    if (error) return { ok: false, message: error };
    const key = piece.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    keywords.push(piece);
  }

  if (mode === "volume" && keywords.length > VOLUME_KEYWORD_CAP) {
    return { ok: false, message: `搜索量一次最多 ${VOLUME_KEYWORD_CAP} 个词。请删到 ${VOLUME_KEYWORD_CAP} 个以内再查。这次没有向 DataForSEO 发请求。` };
  }
  if (mode !== "volume" && keywords.length !== 1) {
    return { ok: false, message: "这一档一次只查一个词。请只留一个种子词。这次没有向 DataForSEO 发请求。" };
  }

  return {
    ok: true,
    value: {
      mode,
      marketId: market.id,
      locationCode: market.locationCode,
      locationLabel: market.locationLabel,
      languageCode: languageCode as DfsLanguageCode,
      languageLabel: languageLabel(languageCode),
      keywords,
      refresh: body.refresh === true,
      cacheKey: lookupKey(mode, market.locationCode, languageCode, keywords),
    },
  };
}

function serpKeywordError(keyword: string) {
  const operator = SERP_OPERATORS.find((item) => keyword.toLowerCase().includes(item));
  if (operator) {
    return `「${keyword}」里有搜索运算符（${operator}）。这种写法会把这一次的费用乘上去，所以没有向 DataForSEO 发请求。请改成普通关键词。`;
  }
  if (keyword.length < 2) return `「${keyword}」太短。关键词至少 2 个字符。这次没有向 DataForSEO 发请求。`;
  if (keyword.length > 200) return "关键词超过 200 个字符。请缩短后再查。这次没有向 DataForSEO 发请求。";
  const words = keyword.split(" ").filter(Boolean);
  if (words.length > 10) return `「${keyword}」超过 10 个词。请改短后再查。这次没有向 DataForSEO 发请求。`;
  if (!KEYWORD_PATTERN.test(keyword)) {
    return `「${keyword}」里有不便提交的符号。请只保留文字、数字、空格、连字符和撇号。这次没有向 DataForSEO 发请求。`;
  }
  return null;
}

export function serpCacheKey(locationCode: number, languageCode: string, keyword: string, tier: "regular" | "advanced" = "regular") {
  const base = ["serp", String(locationCode), languageCode, keyword.toLowerCase(), SERP_DEVICE, String(SERP_DEPTH)].join("|");
  return tier === "advanced" ? `${base}|advanced` : base;
}

/** One keyword, one market. Device and depth are fixed here so a request cannot ask for a more expensive SERP. */
export function parseSerpInput(raw: unknown): { ok: true; value: ParsedSerp } | { ok: false; message: string } {
  const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const marketId = typeof body.marketId === "string" ? body.marketId.trim() : "";
  const market = marketById(marketId);
  if (!market) {
    const detail = marketId === "ME"
      ? "ME 是以前的中东，不是黑山。黑山请选 MNE。"
      : "请改用数据工位里列出的国家。";
    return { ok: false, message: `市场不在义乌洲凯选品台已映射的范围内。${detail}这次没有向 DataForSEO 发请求。` };
  }

  const languageCode = typeof body.languageCode === "string" ? body.languageCode.trim().toLowerCase() : "";
  if (!LANGUAGE_IDS.has(languageCode)) {
    return { ok: false, message: "语言不在义乌洲凯选品台已映射的范围内。请改用数据工位里列出的语言。这次没有向 DataForSEO 发请求。" };
  }

  const text = typeof body.text === "string" ? body.text : "";
  if (text.length > 4000) return { ok: false, message: "关键词太长。请缩短后再查。这次没有向 DataForSEO 发请求。" };
  const pieces = splitKeywordText(text);
  if (!pieces.length) return { ok: false, message: "请先填写关键词。这次没有向 DataForSEO 发请求。" };
  if (pieces.length !== 1) return { ok: false, message: "搜索结果一次只查一个词。请只留一个关键词。这次没有向 DataForSEO 发请求。" };

  const keyword = pieces[0];
  const error = serpKeywordError(keyword);
  if (error) return { ok: false, message: error };
  const tier = body.images === true ? "advanced" : "regular";

  return {
    ok: true,
    value: {
      marketId: market.id,
      locationCode: market.locationCode,
      locationLabel: market.locationLabel,
      languageCode: languageCode as DfsLanguageCode,
      languageLabel: languageLabel(languageCode),
      keyword,
      refresh: body.refresh === true,
      cacheKey: serpCacheKey(market.locationCode, languageCode, keyword, tier),
      device: SERP_DEVICE,
      depth: SERP_DEPTH,
      tier,
    },
  };
}
