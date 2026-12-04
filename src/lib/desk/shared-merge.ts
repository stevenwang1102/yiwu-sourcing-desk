import { DFS_MARKETS } from "../dfs/constants";
import { readStoredMonths } from "../dfs/volume-window";
import { isKeywordOrigin } from "../keyword-origin";
import { normalizeKeyword } from "../parse-metrics";
import type { AppState, KeywordOrigin, MeasuredKeyword, MeasuredMonth, SerpRow } from "../types";

const VOLUME_CHANNEL = "Google Ads 搜索量";

const MARKET_PHRASES = [...DFS_MARKETS]
  .map((item) => ({ id: item.id, phrase: `${item.languageLabel} / ${item.locationLabel}` }))
  .sort((a, b) => b.phrase.length - a.phrase.length);

const LOCATION_MARKERS = [...DFS_MARKETS]
  .map((item) => ({ id: item.id, marker: ` / ${item.locationLabel}` }))
  .sort((a, b) => b.marker.length - a.marker.length);

/**
 * Merge rule for the shared measured batch.
 *
 * A volume row is identified by normalized keyword + market + origin, and only
 * among DataForSEO volume rows. Volume means the source contains 「搜索量」,
 * or the source is no longer mode-specific and the note still has the channel
 * 「Google Ads 搜索量」. A trends, ideas, or related row for the same keyword
 * is a different record: those match on normalized keyword, market, and the
 * exact source string, and they never replace a volume row. Market on a local
 * row is the 「语言 / 地区」 segment the data desk writes into the note, such
 * as 「英语 / 美国」. If the language was changed, 「 / 地区」 still identifies
 * the market, so an English query for Spain stays Spain.
 *
 * A SERP row is identified by normalized keyword + position + the exact URL.
 * Empty ranks are not part of the payload, so they stay unwritten.
 *
 * pastedAt is the query time, not the moment of import. When a local row has
 * the same identity and a strictly later pastedAt, that local row stays and
 * the shared row is not inserted. When the local row is strictly older, its
 * metrics, note, source, and pastedAt are replaced by the shared row; its id
 * and any customer already assigned stay. When pastedAt is the same instant,
 * the local row stays, so a second refresh does not duplicate or rewrite it.
 *
 * Monthly history travels with the volume row. A newer local row keeps its
 * series. An older shared payload that has no monthlySeries key does not wipe
 * a series already saved locally. When the snapshot includes that key, the
 * series replaces the local one; null means those months are unknown.
 *
 * Settings, cases, notes, customers, and rows with a different identity are
 * left as they are. The shared batch does not assign a customer.
 */
export interface SharedMeasured {
  marketId: string;
  keyword: string;
  monthlySearches: number | null;
  /** Omitted on an older payload. Null means this snapshot has no usable months. */
  monthlySeries?: MeasuredMonth[] | null;
  latestMonth?: MeasuredMonth | null;
  recentAverage?: number | null;
  recentMissingMonths?: Array<{ year: number; month: number }> | null;
  competition: string | null;
  bidLow: number | null;
  bidHigh: number | null;
  bidCurrency: string | null;
  trendIndex: number | null;
  cpc: number | null;
  source: string;
  origin: KeywordOrigin;
  pastedAt: string;
  productId: string | null;
  note: string;
}

export interface SharedSerp {
  marketId: string;
  keyword: string;
  position: number;
  title: string;
  url: string;
  domain: string | null;
  type: string;
  source: string;
  pastedAt: string;
  productId: string | null;
}

export interface SharedDeskPayload {
  ok: true;
  measured: SharedMeasured[];
  serp: SharedSerp[];
}

export interface SharedMergeCounts {
  measuredAdded: number;
  measuredUpdated: number;
  measuredKeptLocal: number;
  serpAdded: number;
  serpUpdated: number;
  serpKeptLocal: number;
}

export function marketIdFromNote(note: string) {
  const found = MARKET_PHRASES.find((item) => note.includes(item.phrase));
  if (found) return found.id;
  return LOCATION_MARKERS.find((item) => note.includes(item.marker))?.id ?? null;
}

export function isSharedVolumeRow(row: { origin: string; source: string; note: string }) {
  if (row.origin !== "dataforseo") return false;
  if (row.source.includes("搜索量")) return true;
  if (row.source.includes("·")) return false;
  return row.note.includes(VOLUME_CHANNEL);
}

function sameInstant(left: string, right: string) {
  const a = Date.parse(left);
  const b = Date.parse(right);
  return !Number.isNaN(a) && a === b;
}

/** True when the local write is strictly newer. An unreadable time stays local. */
function localIsNewer(localPast: string, sharedPast: string) {
  const localTime = Date.parse(localPast);
  const sharedTime = Date.parse(sharedPast);
  if (Number.isNaN(localTime) || Number.isNaN(sharedTime)) return true;
  return localTime > sharedTime;
}

function sameVolumeIdentity(local: MeasuredKeyword, shared: SharedMeasured) {
  if (!isSharedVolumeRow(local) || !isSharedVolumeRow(shared)) return false;
  if (local.origin !== shared.origin) return false;
  if (normalizeKeyword(local.keyword) !== normalizeKeyword(shared.keyword)) return false;
  return marketIdFromNote(local.note) === shared.marketId;
}

/** Volume rows stay on the volume identity. Other DataForSEO modes match their own source. */
function sameMeasuredIdentity(local: MeasuredKeyword, shared: SharedMeasured) {
  if (sameVolumeIdentity(local, shared)) return true;
  if (local.origin !== "dataforseo" || shared.origin !== "dataforseo") return false;
  if (isSharedVolumeRow(local) || isSharedVolumeRow(shared)) return false;
  if (normalizeKeyword(local.keyword) !== normalizeKeyword(shared.keyword)) return false;
  if (marketIdFromNote(local.note) !== shared.marketId) return false;
  return local.source === shared.source;
}

function serpIdentity(row: { keyword: string; position: number; url: string }) {
  return `${normalizeKeyword(row.keyword)}|${row.position}|${row.url}`;
}

function slug(value: string) {
  const text = normalizeKeyword(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return text || "row";
}

function uniqueId(preferred: string, used: Set<string>) {
  if (!used.has(preferred)) {
    used.add(preferred);
    return preferred;
  }
  let n = 2;
  let next = `${preferred}-${n}`;
  while (used.has(next)) {
    n += 1;
    next = `${preferred}-${n}`;
  }
  used.add(next);
  return next;
}

function own(raw: object, key: string) {
  return Object.prototype.hasOwnProperty.call(raw, key);
}

/** Recompute the latest month and the 3-month average from the stored series. A bare average without months is ignored. */
function parseHistory(raw: object): Pick<SharedMeasured, "monthlySeries" | "latestMonth" | "recentAverage" | "recentMissingMonths"> {
  if (!own(raw, "monthlySeries")) return {};
  const history = readStoredMonths((raw as { monthlySeries?: unknown }).monthlySeries);
  return {
    monthlySeries: history.months.length ? history.months : null,
    latestMonth: history.latest,
    recentAverage: history.recentAverage,
    recentMissingMonths: history.missingMonths.length ? history.missingMonths : null,
  };
}

function historyFor(shared: SharedMeasured, local?: MeasuredKeyword) {
  if (shared.monthlySeries === undefined && local) {
    return {
      monthlySeries: local.monthlySeries ?? null,
      latestMonth: local.latestMonth ?? null,
      recentAverage: local.recentAverage ?? null,
      recentMissingMonths: local.recentMissingMonths ?? null,
    };
  }
  return {
    monthlySeries: shared.monthlySeries ?? null,
    latestMonth: shared.latestMonth ?? null,
    recentAverage: shared.recentAverage ?? null,
    recentMissingMonths: shared.recentMissingMonths ?? null,
  };
}

function nullableNumber(value: unknown): number | null | undefined {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function parseMeasured(raw: unknown): SharedMeasured | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<SharedMeasured>;
  const keyword = text(row.keyword);
  const marketId = text(row.marketId);
  const source = text(row.source);
  const note = typeof row.note === "string" ? row.note : "";
  const pastedAt = text(row.pastedAt);
  if (!keyword || !marketId || !source || !pastedAt || Number.isNaN(Date.parse(pastedAt))) return null;
  if (!isKeywordOrigin(row.origin)) return null;
  const monthlySearches = nullableNumber(row.monthlySearches);
  const bidLow = nullableNumber(row.bidLow);
  const bidHigh = nullableNumber(row.bidHigh);
  const trendIndex = nullableNumber(row.trendIndex);
  const cpc = nullableNumber(row.cpc);
  if (monthlySearches === undefined || bidLow === undefined || bidHigh === undefined || trendIndex === undefined || cpc === undefined) {
    return null;
  }
  const competition = text(row.competition);
  const bidCurrency = text(row.bidCurrency);
  const productId = text(row.productId);
  return {
    marketId,
    keyword,
    monthlySearches,
    ...parseHistory(raw as object),
    competition: competition || null,
    bidLow,
    bidHigh,
    bidCurrency: bidCurrency || null,
    trendIndex,
    cpc,
    source,
    origin: row.origin,
    pastedAt,
    productId: productId || null,
    note,
  };
}

function parseSerp(raw: unknown): SharedSerp | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<SharedSerp>;
  const keyword = text(row.keyword);
  const url = typeof row.url === "string" ? row.url : "";
  const marketId = text(row.marketId);
  const source = text(row.source);
  const type = text(row.type);
  const pastedAt = text(row.pastedAt);
  const position = row.position;
  if (!keyword || !url || !marketId || !source || !type || !pastedAt || Number.isNaN(Date.parse(pastedAt))) return null;
  if (typeof position !== "number" || !Number.isInteger(position) || position < 1) return null;
  const title = typeof row.title === "string" ? row.title : "";
  const domain = row.domain == null ? null : text(row.domain) || null;
  const productId = text(row.productId);
  return {
    marketId,
    keyword,
    position,
    title,
    url,
    domain,
    type,
    source,
    pastedAt,
    productId: productId || null,
  };
}

export function parseSharedDesk(raw: unknown): SharedDeskPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as { ok?: unknown; measured?: unknown; serp?: unknown };
  if (body.ok !== true || !Array.isArray(body.measured) || !Array.isArray(body.serp)) return null;
  const measured: SharedMeasured[] = [];
  for (const item of body.measured.slice(0, 200)) {
    const row = parseMeasured(item);
    if (row) measured.push(row);
  }
  const serp: SharedSerp[] = [];
  for (const item of body.serp.slice(0, 200)) {
    const row = parseSerp(item);
    if (row) serp.push(row);
  }
  return { ok: true, measured, serp };
}

export interface MeasuredWriteCounts {
  added: number;
  updated: number;
  kept: number;
}

/**
 * Insert or update measured rows.
 * A new row may take `customerId` when the desk already has that buyer selected.
 * An update keeps the customer already on the local row. Passing null leaves it unset.
 */
export function mergeMeasuredKeywords(
  local: MeasuredKeyword[],
  incoming: SharedMeasured[],
  customerId: string | null = null,
) {
  const applied = applyMeasured(local, incoming, customerId);
  const counts: MeasuredWriteCounts = { added: applied.added, updated: applied.updated, kept: applied.kept };
  return {
    rows: applied.rows,
    counts,
    changed: counts.added + counts.updated > 0,
  };
}

function applyMeasured(local: MeasuredKeyword[], incoming: SharedMeasured[], customerId: string | null = null) {
  const next = local.slice();
  const added: MeasuredKeyword[] = [];
  const used = new Set(local.map((row) => row.id));
  const counts = { added: 0, updated: 0, kept: 0 };
  for (const shared of incoming) {
    const pool: { where: "added" | "local"; index: number; row: MeasuredKeyword }[] = [];
    added.forEach((row, index) => {
      if (sameMeasuredIdentity(row, shared)) pool.push({ where: "added", index, row });
    });
    next.forEach((row, index) => {
      if (sameMeasuredIdentity(row, shared)) pool.push({ where: "local", index, row });
    });
    if (!pool.length) {
      const id = uniqueId(`kw-shared-${shared.marketId.toLowerCase()}-${slug(shared.keyword)}`, used);
      added.push({
        id,
        keyword: shared.keyword,
        monthlySearches: shared.monthlySearches,
        ...historyFor(shared),
        competition: shared.competition,
        bidLow: shared.bidLow,
        bidHigh: shared.bidHigh,
        bidCurrency: shared.bidCurrency,
        trendIndex: shared.trendIndex,
        cpc: shared.cpc,
        atpBucket: null,
        source: shared.source,
        origin: shared.origin,
        customerId,
        pastedAt: shared.pastedAt,
        productId: shared.productId,
        note: shared.note,
      });
      counts.added += 1;
      continue;
    }
    if (pool.some((item) => localIsNewer(item.row.pastedAt, shared.pastedAt))) {
      counts.kept += 1;
      continue;
    }
    const target = pool.find((item) => !sameInstant(item.row.pastedAt, shared.pastedAt));
    if (!target) continue;
    const replacement: MeasuredKeyword = {
      ...target.row,
      keyword: shared.keyword,
      monthlySearches: shared.monthlySearches,
      ...historyFor(shared, target.row),
      competition: shared.competition,
      bidLow: shared.bidLow,
      bidHigh: shared.bidHigh,
      bidCurrency: shared.bidCurrency,
      trendIndex: shared.trendIndex,
      cpc: shared.cpc,
      source: shared.source,
      origin: shared.origin,
      pastedAt: shared.pastedAt,
      productId: shared.productId,
      note: shared.note,
      customerId: target.row.customerId,
    };
    if (target.where === "added") added[target.index] = replacement;
    else next[target.index] = replacement;
    counts.updated += 1;
  }
  return { rows: [...added, ...next], ...counts };
}

function applySerp(local: SerpRow[], incoming: SharedSerp[]) {
  const next = local.slice();
  const added: SerpRow[] = [];
  const used = new Set(local.map((row) => row.id));
  const counts = { added: 0, updated: 0, kept: 0 };
  for (const shared of incoming) {
    const key = serpIdentity(shared);
    const pool: { where: "added" | "local"; index: number; row: SerpRow }[] = [];
    added.forEach((row, index) => {
      if (serpIdentity(row) === key) pool.push({ where: "added", index, row });
    });
    next.forEach((row, index) => {
      if (serpIdentity(row) === key) pool.push({ where: "local", index, row });
    });
    if (!pool.length) {
      const id = uniqueId(`serp-shared-${slug(shared.keyword)}-${shared.position}`, used);
      added.push({
        id,
        keyword: shared.keyword,
        position: shared.position,
        title: shared.title,
        url: shared.url,
        domain: shared.domain,
        type: shared.type,
        source: shared.source,
        pastedAt: shared.pastedAt,
        productId: shared.productId,
      });
      counts.added += 1;
      continue;
    }
    if (pool.some((item) => localIsNewer(item.row.pastedAt, shared.pastedAt))) {
      counts.kept += 1;
      continue;
    }
    const target = pool.find((item) => !sameInstant(item.row.pastedAt, shared.pastedAt));
    if (!target) continue;
    const replacement: SerpRow = {
      ...target.row,
      keyword: shared.keyword,
      position: shared.position,
      title: shared.title,
      url: shared.url,
      domain: shared.domain,
      type: shared.type,
      source: shared.source,
      pastedAt: shared.pastedAt,
      productId: shared.productId,
    };
    if (target.where === "added") added[target.index] = replacement;
    else next[target.index] = replacement;
    counts.updated += 1;
  }
  return { rows: [...added, ...next], ...counts };
}

export function mergeSharedDesk(state: AppState, payload: SharedDeskPayload) {
  const measured = applyMeasured(state.measured, payload.measured);
  const serp = applySerp(state.serp, payload.serp);
  const counts: SharedMergeCounts = {
    measuredAdded: measured.added,
    measuredUpdated: measured.updated,
    measuredKeptLocal: measured.kept,
    serpAdded: serp.added,
    serpUpdated: serp.updated,
    serpKeptLocal: serp.kept,
  };
  const changed = counts.measuredAdded + counts.measuredUpdated + counts.serpAdded + counts.serpUpdated > 0;
  return {
    state: changed ? { ...state, measured: measured.rows, serp: serp.rows } : state,
    counts,
    changed,
  };
}

export function sharedSyncLine(counts: SharedMergeCounts) {
  const parts: string[] = [];
  if (counts.measuredAdded || counts.serpAdded) {
    parts.push(`已并入共享实测 ${counts.measuredAdded} 条、搜索观察 ${counts.serpAdded} 条。`);
  }
  if (counts.measuredUpdated || counts.serpUpdated) {
    parts.push(`${counts.measuredUpdated + counts.serpUpdated} 条更早的本地记录已换成共享结果。`);
  }
  if (counts.measuredKeptLocal || counts.serpKeptLocal) {
    parts.push(`${counts.measuredKeptLocal + counts.serpKeptLocal} 条本地记录比共享结果新，没有覆盖。`);
  }
  if (!parts.length) return "共享实测已在词库里。";
  return parts.join("");
}
