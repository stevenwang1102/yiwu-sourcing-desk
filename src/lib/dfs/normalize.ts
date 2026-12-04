import { DFS_MODES, IDEAS_ROW_CAP, RELATED_LIMIT, SERP_EXTRA_CAP, SERP_FEATURED_CAP, SERP_ORGANIC_CAP, SERP_PAID_CAP, SERP_PRODUCT_CAP, TRENDS_RISING_CAP, TRENDS_TOP_CAP, pricePath, type DfsMode } from "./constants";
import type { DfsKeywordRow, DfsListedPrice, DfsPriceQuote, DfsSerpItem, DfsSerpProduct } from "./types";
import { emptyVolumeWindow, monthStamp, readMonthlySearches, type DfsVolumeWindow } from "./volume-window";

export interface Envelope {
  topCode: number | null;
  taskCode: number | null;
  result: unknown;
  cost: number | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function codeOf(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function metricOrNull(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function competitionLabel(value: unknown): "低" | "中" | "高" | null {
  if (typeof value !== "string") return null;
  switch (value.trim().toUpperCase()) {
    case "LOW":
      return "低";
    case "MEDIUM":
      return "中";
    case "HIGH":
      return "高";
    default:
      return null;
  }
}

function joinNotes(parts: Array<string | null | undefined>) {
  const text = parts.filter((part): part is string => Boolean(part && part.trim())).join(" · ");
  return text || null;
}

function latestMonthNote(window: DfsVolumeWindow) {
  if (!window.latest) return null;
  return `最近有数据的月份 ${monthStamp(window.latest)} 搜索量 ${window.latest.volume}`;
}

function emptyMetrics(keyword: string, roleLabel: string | null, note: string | null): DfsKeywordRow {
  return {
    keyword,
    monthlySearches: null,
    volumeWindow: emptyVolumeWindow(),
    competition: null,
    competitionIndex: null,
    cpc: null,
    bidLow: null,
    bidHigh: null,
    bidCurrency: null,
    trendIndex: null,
    roleLabel,
    note,
  };
}

function withBids(row: DfsKeywordRow): DfsKeywordRow {
  if (row.bidLow == null && row.bidHigh == null) return row;
  return { ...row, bidCurrency: "USD" };
}

function rowFromMetrics(keyword: string, source: Record<string, unknown> | null, roleLabel: string | null, extraNote: string | null): DfsKeywordRow {
  const info = source ?? {};
  const competition = competitionLabel(info.competition_level) ?? competitionLabel(info.competition);
  const index = metricOrNull(info.competition_index);
  const spell = typeof info.spell === "string" && info.spell.trim() && info.spell.trim().toLowerCase() !== keyword.toLowerCase()
    ? `接口给出的拼写是「${info.spell.trim()}」`
    : null;
  const indexNote = index == null ? null : `竞争指数 ${index}`;
  const volumeWindow = readMonthlySearches(info.monthly_searches);
  return withBids({
    ...emptyMetrics(keyword, roleLabel, joinNotes([spell, indexNote, latestMonthNote(volumeWindow), extraNote])),
    monthlySearches: metricOrNull(info.search_volume),
    volumeWindow,
    competition,
    competitionIndex: index,
    cpc: metricOrNull(info.cpc),
    bidLow: metricOrNull(info.low_top_of_page_bid),
    bidHigh: metricOrNull(info.high_top_of_page_bid),
  });
}

function adsRow(item: unknown): DfsKeywordRow | null {
  const record = asRecord(item);
  if (!record || typeof record.keyword !== "string" || !record.keyword.trim()) return null;
  return rowFromMetrics(record.keyword.trim(), record, null, null);
}

function labsRow(item: unknown): DfsKeywordRow | null {
  const record = asRecord(item);
  if (!record) return null;
  const data = asRecord(record.keyword_data) ?? record;
  if (typeof data.keyword !== "string" || !data.keyword.trim()) return null;
  const info = asRecord(data.keyword_info);
  return rowFromMetrics(data.keyword.trim(), info, null, null);
}

function richness(row: DfsKeywordRow) {
  const months = row.volumeWindow?.months.length ?? 0;
  return (row.monthlySearches != null ? 4 : 0) + (row.cpc != null ? 2 : 0) + (row.bidLow != null || row.bidHigh != null ? 1 : 0) + (row.trendIndex != null ? 1 : 0) + (months ? 1 : 0);
}

function dedupe(rows: DfsKeywordRow[]) {
  const map = new Map<string, DfsKeywordRow>();
  for (const row of rows) {
    const key = row.keyword.toLowerCase();
    const current = map.get(key);
    if (!current || richness(row) > richness(current)) map.set(key, row);
  }
  return [...map.values()];
}

export function readEnvelope(body: unknown): Envelope {
  const root = asRecord(body);
  const task = root && Array.isArray(root.tasks) ? asRecord(root.tasks[0]) : null;
  const taskCost = metricOrNull(task?.cost);
  const topCost = metricOrNull(root?.cost);
  return {
    topCode: codeOf(root?.status_code),
    taskCode: codeOf(task?.status_code),
    result: task?.result ?? null,
    cost: taskCost ?? topCost,
  };
}

export function normalizeVolume(result: unknown, requested: string[]) {
  const returned = Array.isArray(result) ? result.map(adsRow).filter((row): row is DfsKeywordRow => row != null) : [];
  const byKey = new Set(returned.map((row) => row.keyword.toLowerCase()));
  const missing = requested.filter((keyword) => !byKey.has(keyword.toLowerCase()));
  return { rows: dedupe(returned), receivedCount: returned.length, truncated: false, missing };
}

export function normalizeIdeas(result: unknown) {
  const returned = Array.isArray(result) ? result.map(adsRow).filter((row): row is DfsKeywordRow => row != null) : [];
  const sorted = [...returned].sort((a, b) => {
    if (a.monthlySearches == null && b.monthlySearches == null) return a.keyword.localeCompare(b.keyword, "en");
    if (a.monthlySearches == null) return 1;
    if (b.monthlySearches == null) return -1;
    return b.monthlySearches - a.monthlySearches;
  });
  return {
    rows: sorted.slice(0, IDEAS_ROW_CAP),
    receivedCount: returned.length,
    truncated: returned.length > IDEAS_ROW_CAP,
    missing: [] as string[],
  };
}

export function normalizeRelated(result: unknown) {
  const root = Array.isArray(result) ? asRecord(result[0]) : asRecord(result);
  if (!root) return { rows: [] as DfsKeywordRow[], receivedCount: 0, truncated: false, missing: [] as string[] };
  const seeds = Array.isArray(root.seed_keyword_data)
    ? root.seed_keyword_data.map(labsRow)
    : [labsRow(root.seed_keyword_data)];
  const items = Array.isArray(root.items) ? root.items.map(labsRow) : [];
  const clean = [...seeds, ...items].filter((row): row is DfsKeywordRow => row != null);
  const receivedCount = clean.length;
  const rows = dedupe(clean).slice(0, RELATED_LIMIT + 1);
  return { rows, receivedCount, truncated: receivedCount > rows.length, missing: [] as string[] };
}

function trendScore(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100) return value;
  if (typeof value === "string" && /^\d{1,3}$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (parsed >= 0 && parsed <= 100) return parsed;
  }
  return null;
}

function readAverage(value: unknown) {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "number" || !Number.isFinite(candidate) || candidate < 0 || candidate > 100) return null;
  return candidate;
}

function shortLabel(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || text.length > 40) return null;
  return text;
}

function queryRows(list: unknown, roleLabel: string, noteFor: (raw: string | null, score: number | null) => string | null, cap: number, asTrend: boolean) {
  if (!Array.isArray(list)) return { rows: [] as DfsKeywordRow[], received: 0 };
  const rows: DfsKeywordRow[] = [];
  for (const item of list) {
    const record = asRecord(item);
    if (!record || typeof record.query !== "string" || !record.query.trim()) continue;
    const raw = shortLabel(record.value);
    const score = asTrend ? trendScore(record.value) : null;
    rows.push({
      ...emptyMetrics(record.query.trim(), roleLabel, noteFor(raw, score)),
      trendIndex: score,
    });
  }
  return { rows: rows.slice(0, cap), received: rows.length };
}

export function normalizeTrends(result: unknown, requested: string[]) {
  const root = Array.isArray(result) ? asRecord(result[0]) : null;
  const items = root && Array.isArray(root.items) ? root.items : [];
  const graph = items.map(asRecord).find((item) => item?.type === "google_trends_graph") ?? null;
  const queries = items.map(asRecord).find((item) => item?.type === "google_trends_queries_list") ?? null;
  const graphKeywords = graph && Array.isArray(graph.keywords) ? graph.keywords.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
  const keyword = graphKeywords[0]?.trim() || requested[0] || "";
  const average = graph ? readAverage(graph.averages) : null;
  const rows: DfsKeywordRow[] = [];
  if (keyword) {
    const zeroNote = average === 0 ? "0 表示这段时间热度数据不足，这是接口返回的 0，不是补的" : null;
    const missingNote = average == null ? "接口没有返回整段平均热度" : null;
    rows.push({
      ...emptyMetrics(keyword, "平均热度", joinNotes(["过去 12 个月网页搜索的平均相对热度，不是月搜索量", zeroNote, missingNote])),
      trendIndex: average,
    });
  }
  const data = asRecord(queries?.data);
  const top = queryRows(
    data?.top,
    "相关查询",
    (raw, score) => joinNotes(["相关查询的相对热度，不是月搜索量", score == null && raw ? `热度标注：${raw}` : null]),
    TRENDS_TOP_CAP,
    true,
  );
  const rising = queryRows(
    data?.rising,
    "上升查询",
    (raw) => joinNotes(["上升幅度不是 0–100 的热度指数，也不是月搜索量", raw ? `上升幅度：${raw}` : "接口没有给出上升幅度"]),
    TRENDS_RISING_CAP,
    false,
  );
  const receivedCount = (keyword ? 1 : 0) + top.received + rising.received;
  const merged = dedupe([...rows, ...top.rows, ...rising.rows]);
  return {
    rows: merged,
    receivedCount,
    truncated: top.received > top.rows.length || rising.received > rising.rows.length,
    missing: [] as string[],
  };
}

export function normalizeByMode(mode: DfsMode, result: unknown, requested: string[]) {
  switch (mode) {
    case "volume":
      return normalizeVolume(result, requested);
    case "ideas":
      return normalizeIdeas(result);
    case "related":
      return normalizeRelated(result);
    case "trends":
      return normalizeTrends(result, requested);
  }
}

function dig(root: unknown, path: string[]) {
  let current = root;
  for (const key of path) {
    const record = asRecord(current);
    if (!record || !(key in record)) return null;
    current = record[key];
  }
  return current;
}

function readLiveCost(node: unknown) {
  const record = asRecord(node);
  if (!record) return null;
  const normal = asRecord(record.priority_normal);
  if (normal && typeof normal.cost === "number" && Number.isFinite(normal.cost) && normal.cost >= 0) {
    return { cost: normal.cost, costType: typeof normal.cost_type === "string" ? normal.cost_type : null };
  }
  if (typeof record.cost === "number" && Number.isFinite(record.cost) && record.cost >= 0) {
    return { cost: record.cost, costType: typeof record.cost_type === "string" ? record.cost_type : null };
  }
  return null;
}

export function readSerpPrice(priceRoot: unknown) {
  const live = asRecord(dig(priceRoot, ["serp", "google", "organic", "live"]));
  if (!live) return null;
  if (live.regular != null) return readLiveCost(live.regular);
  return readLiveCost(live);
}

function cleanSerpText(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.length > max ? text.slice(0, max) : text;
}

function httpUrl(value: unknown) {
  const text = cleanSerpText(value, 2000);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } catch {
    return null;
  }
  return text;
}

const IMAGE_FIELDS = ["image_url", "product_image_url", "thumbnail_url", "thumbnail", "main_image"] as const;
const CLICK_HOST = /\.(?:googleadservices|doubleclick)\.[a-z.]+$|^(?:googleadservices|doubleclick)\.[a-z.]+$/i;
const GOOGLE_PAGE_HOST = /^(?:www\.)?google\./i;
const CLICK_PATH = /^\/(goto|aclk|url|imgres|search|pagead)(\/|$)/i;

/**
 * An image src the browser can request.
 * Google click and redirect URLs are not used as the picture.
 * An image field that is itself a Google `/imgres` link may carry `imgurl=`; that address is already in the payload, so it can be shown.
 * Listing links are never passed here, so a `google.com/goto` result link is not turned into a photo.
 * A protocol-relative image URL is given an https scheme so it can be shown.
 */
export function displayableImageUrl(value: unknown, unpack = true) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4000) return null;
  const absolute = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  let parsed: URL;
  try {
    parsed = new URL(absolute);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (CLICK_HOST.test(host)) return null;
  if (GOOGLE_PAGE_HOST.test(host) && (CLICK_PATH.test(parsed.pathname) || parsed.searchParams.has("adurl"))) {
    if (unpack && /^\/imgres(\/|$)/i.test(parsed.pathname)) {
      const inner = parsed.searchParams.get("imgurl");
      if (inner) return displayableImageUrl(inner, false);
    }
    return null;
  }
  return absolute;
}

/**
 * Price already on this SERP item.
 * `displayed_price` is kept as written. `current` is kept only when it is a finite number above 0.
 * `regular` is not used in place of a missing current. Nothing is converted.
 */
export function readListedPrice(record: Record<string, unknown> | null): DfsListedPrice | null {
  if (!record) return null;
  const price = asRecord(record.price);
  if (!price) return null;
  const displayedRaw = typeof price.displayed_price === "string" ? price.displayed_price.trim() : "";
  const displayed = displayedRaw || null;
  const current = price.current;
  const amount = typeof current === "number" && Number.isFinite(current) && current > 0 ? current : null;
  const currencyRaw = typeof price.currency === "string" ? price.currency.trim() : "";
  const currency = currencyRaw || null;
  if (!displayed && amount == null) return null;
  return { displayed, amount, currency };
}

function imageHost(url: string) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** A file name the browser can treat as a picture. A product page is not one. */
function looksLikeImageFile(url: string) {
  try {
    return /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * Google shopping thumbs and DataForSEO's compressed CDN copy are small.
 * Stretching one of those to fill the frame is what makes the product look soft.
 */
function isCompressedThumb(url: string) {
  const host = imageHost(url);
  if (/^encrypted-tbn\d*\.gstatic\.com$/.test(host)) return true;
  if (host === "api.dataforseo.com" && url.includes("/cdn/")) return true;
  if (!/googleusercontent\.com$|ggpht\.com$/.test(host)) return false;
  const size = url.match(/(?:[=/&-])[swh](\d{1,4})(?!\d)/i);
  return Boolean(size && Number(size[1]) > 0 && Number(size[1]) < 480);
}

function imageSharpness(url: string) {
  if (isCompressedThumb(url)) return 1;
  if (looksLikeImageFile(url)) return 3;
  if (/googleusercontent\.com$|ggpht\.com$/.test(imageHost(url))) return 3;
  return 2;
}

function rememberImage(candidates: string[], value: unknown) {
  const url = displayableImageUrl(value);
  if (url && !candidates.includes(url)) candidates.push(url);
}

/**
 * One picture from this same item.
 * A full image file or a large Google-hosted image beats a compressed thumbnail.
 * A product-page URL is not a picture. Another item's image is never consulted.
 */
export function readItemImageUrl(record: Record<string, unknown> | null) {
  if (!record) return null;
  const candidates: string[] = [];
  for (const field of ["original_image_url", "original_image", ...IMAGE_FIELDS]) {
    rememberImage(candidates, record[field]);
  }
  const direct = displayableImageUrl(record.image);
  if (direct) rememberImage(candidates, direct);
  const imageRecord = asRecord(record.image);
  if (imageRecord) {
    rememberImage(candidates, imageRecord.image_url);
    rememberImage(candidates, imageRecord.src);
    const nestedUrl = displayableImageUrl(imageRecord.url);
    if (nestedUrl && (looksLikeImageFile(nestedUrl) || !isCompressedThumb(nestedUrl) && /googleusercontent\.com$|ggpht\.com$/.test(imageHost(nestedUrl)))) {
      rememberImage(candidates, nestedUrl);
    }
  }
  if (Array.isArray(record.images)) {
    for (const item of record.images) {
      const entry = asRecord(item);
      if (!entry) {
        rememberImage(candidates, item);
        continue;
      }
      rememberImage(candidates, entry.image_url);
      rememberImage(candidates, entry.thumbnail);
      rememberImage(candidates, entry.src);
      const original = displayableImageUrl(entry.url);
      if (original && (looksLikeImageFile(original) || /googleusercontent\.com$|ggpht\.com$/.test(imageHost(original)) && !isCompressedThumb(original))) {
        rememberImage(candidates, original);
      }
    }
  }
  if (!candidates.length) return null;
  return candidates.reduce((best, url) => imageSharpness(url) > imageSharpness(best) ? url : best);
}

/**
 * Keep the API url as written. `marketplace_url` is used only when `url` is absent.
 * `domain` is copied from the API field and is never parsed out of a redirect.
 */
function pushSerpProduct(products: DfsSerpProduct[], value: unknown, kind: DfsSerpProduct["kind"]) {
  const record = asRecord(value);
  if (!record) return;
  const title = cleanSerpText(record.title, 500);
  const primary = httpUrl(record.url);
  const url = primary ?? httpUrl(record.marketplace_url);
  const domain = cleanSerpText(record.domain, 200);
  if (!title && !url) return;
  products.push({ kind, title, url, domain, imageUrl: readItemImageUrl(record), listedPrice: readListedPrice(record) });
}

function positiveRank(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  return value;
}

function readSerpItem(value: unknown, kind: DfsSerpItem["kind"]): DfsSerpItem | null {
  const record = asRecord(value);
  if (!record) return null;
  const title = cleanSerpText(record.title, 500);
  const url = httpUrl(record.url);
  const domain = cleanSerpText(record.domain, 200);
  const description = cleanSerpText(record.description, 800);
  if (!title && !url && !domain) return null;
  return {
    kind,
    position: positiveRank(record.rank_group),
    rankAbsolute: positiveRank(record.rank_absolute),
    title,
    url,
    domain,
    description,
    imageUrl: readItemImageUrl(record),
    listedPrice: readListedPrice(record),
  };
}

function takeCap<T>(items: T[], cap: number) {
  return { rows: items.slice(0, cap), truncated: items.length > cap };
}

export interface NormalizedSerp {
  organicSlots: Array<DfsSerpItem | null>;
  extraOrganic: DfsSerpItem[];
  unrankedOrganic: DfsSerpItem[];
  paid: DfsSerpItem[];
  featured: DfsSerpItem[];
  products: DfsSerpProduct[];
  paidTruncated: boolean;
  itemTypes: string[];
  ignoredTypes: string[];
  seResultsCount: number | null;
  checkUrl: string | null;
  observedAt: string | null;
  returnedKeyword: string | null;
  returnedLocationCode: number | null;
  spell: { keyword: string; type: string | null } | null;
}

export function emptySerp(): NormalizedSerp {
  return {
    organicSlots: Array.from({ length: SERP_ORGANIC_CAP }, () => null),
    extraOrganic: [],
    unrankedOrganic: [],
    paid: [],
    featured: [],
    products: [],
    paidTruncated: false,
    itemTypes: [],
    ignoredTypes: [],
    seResultsCount: null,
    checkUrl: null,
    observedAt: null,
    returnedKeyword: null,
    returnedLocationCode: null,
    spell: null,
  };
}

export function normalizeSerp(result: unknown): NormalizedSerp {
  const root = Array.isArray(result) ? asRecord(result[0]) : asRecord(result);
  if (!root) return emptySerp();
  const slots: Array<DfsSerpItem | null> = Array.from({ length: SERP_ORGANIC_CAP }, () => null);
  const extraOrganic: DfsSerpItem[] = [];
  const unrankedOrganic: DfsSerpItem[] = [];
  const paid: DfsSerpItem[] = [];
  const featured: DfsSerpItem[] = [];
  const products: DfsSerpProduct[] = [];
  const ignored = new Set<string>();
  const items = Array.isArray(root.items) ? root.items : [];
  for (const item of items) {
    const record = asRecord(item);
    const type = typeof record?.type === "string" ? record.type.trim() : "";
    if (type === "shopping" || type === "popular_products") {
      const kind = type === "shopping" ? "shopping" : "popular_products";
      const nested = Array.isArray(record?.items) ? record.items : [];
      for (const child of nested) {
        if (products.length >= SERP_PRODUCT_CAP) break;
        pushSerpProduct(products, child, kind);
      }
      ignored.add(type);
      continue;
    }
    if (type === "shopping_element" || type === "popular_products_element") {
      const kind = type === "shopping_element" ? "shopping" : "popular_products";
      if (products.length < SERP_PRODUCT_CAP) pushSerpProduct(products, record, kind);
      ignored.add(type);
      continue;
    }
    if (type === "organic") {
      const row = readSerpItem(record, "organic");
      if (!row) continue;
      if (row.position == null) {
        unrankedOrganic.push(row);
        continue;
      }
      if (row.position > SERP_ORGANIC_CAP) {
        extraOrganic.push(row);
        continue;
      }
      const index = row.position - 1;
      if (slots[index]) {
        extraOrganic.push(row);
        continue;
      }
      slots[index] = row;
      continue;
    }
    if (type === "paid") {
      const row = readSerpItem(record, "paid");
      if (row) paid.push(row);
      continue;
    }
    if (type === "featured_snippet") {
      const row = readSerpItem(record, "featured_snippet");
      if (row) featured.push(row);
      continue;
    }
    if (type) ignored.add(type);
  }
  const itemTypes = Array.isArray(root.item_types)
    ? root.item_types.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
    : [];
  for (const type of itemTypes) {
    if (type !== "organic" && type !== "paid" && type !== "featured_snippet") ignored.add(type);
  }
  const spellRecord = asRecord(root.spell);
  const spellKeyword = cleanSerpText(spellRecord?.keyword, 500);
  const returnedLocation = root.location_code;
  return {
    organicSlots: slots,
    extraOrganic: takeCap(extraOrganic, SERP_EXTRA_CAP).rows,
    unrankedOrganic: takeCap(unrankedOrganic, SERP_EXTRA_CAP).rows,
    paid: takeCap(paid, SERP_PAID_CAP).rows,
    featured: takeCap(featured, SERP_FEATURED_CAP).rows,
    products,
    paidTruncated: paid.length > SERP_PAID_CAP,
    itemTypes: [...new Set(itemTypes)].slice(0, 40),
    ignoredTypes: [...ignored].slice(0, 40),
    seResultsCount: metricOrNull(root.se_results_count),
    checkUrl: httpUrl(root.check_url),
    observedAt: cleanSerpText(root.datetime, 40),
    returnedKeyword: cleanSerpText(root.keyword, 500),
    returnedLocationCode: typeof returnedLocation === "number" && Number.isInteger(returnedLocation) ? returnedLocation : null,
    spell: spellKeyword ? { keyword: spellKeyword, type: cleanSerpText(spellRecord?.type, 80) } : null,
  };
}

export function parseAccount(body: unknown) {
  const envelope = readEnvelope(body);
  const result = Array.isArray(envelope.result) ? asRecord(envelope.result[0]) : asRecord(envelope.result);
  if (!result) return null;
  const money = asRecord(result.money);
  const prices: DfsPriceQuote[] = DFS_MODES.map((mode) => {
    const quote = readLiveCost(dig(result.price, pricePath(mode.id)));
    return { mode: mode.id, label: mode.label, channel: mode.channel, cost: quote?.cost ?? null, costType: quote?.costType ?? null };
  });
  return { balance: metricOrNull(money?.balance), prices, serpPrice: readSerpPrice(result.price) };
}
