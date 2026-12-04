import type { DfsMode, SERP_DEPTH, SERP_DEVICE } from "./constants";
import type { DfsVolumeWindow } from "./volume-window";

export type { DfsMonthPoint, DfsVolumeWindow } from "./volume-window";

export interface DfsKeywordRow {
  keyword: string;
  /** Period average from Google Ads `search_volume`. Not the latest month and not the 3-month average. */
  monthlySearches: number | null;
  /** Ads monthly history. Empty when this mode did not return `monthly_searches`. */
  volumeWindow: DfsVolumeWindow;
  competition: "低" | "中" | "高" | null;
  competitionIndex: number | null;
  cpc: number | null;
  bidLow: number | null;
  bidHigh: number | null;
  bidCurrency: "USD" | null;
  trendIndex: number | null;
  roleLabel: string | null;
  note: string | null;
}

export interface DfsPriceQuote {
  mode: DfsMode;
  label: string;
  channel: string;
  cost: number | null;
  costType: string | null;
}

export interface DfsPublicError {
  ok: false;
  configured: boolean;
  code: string;
  message: string;
  retryAfterSeconds: number | null;
}

export interface DfsSerpQuote {
  available: true;
  label: string;
  channel: string;
  cost: number | null;
  costType: string | null;
  device: typeof SERP_DEVICE;
  depth: typeof SERP_DEPTH;
}

export interface DfsAccountResponse {
  ok: true;
  configured: true;
  keywordTask: false;
  serpTask: false;
  balance: number | null;
  prices: DfsPriceQuote[];
  serp: DfsSerpQuote;
  note: string;
}

/** A price already present on a SERP item. Amounts are not converted. */
export interface DfsListedPrice {
  /** `price.displayed_price` exactly as returned. Null when that string was absent. */
  displayed: string | null;
  /** `price.current` when it is a finite number greater than 0. A missing or 0 current is not filled in. */
  amount: number | null;
  /** `price.currency` as returned, usually an ISO code. Null when the API did not send one. */
  currency: string | null;
}

export interface DfsSerpItem {
  kind: "organic" | "paid" | "featured_snippet";
  /** rank_group from the API. Null when the API did not give a rank. */
  position: number | null;
  rankAbsolute: number | null;
  title: string | null;
  url: string | null;
  domain: string | null;
  description: string | null;
  /** Image URL from an image field on this result. Null when the API did not give a displayable image. */
  imageUrl: string | null;
  /** Listed price from this result's `price` object. Null when the API did not give one. */
  listedPrice: DfsListedPrice | null;
}

/** A shopping or popular-product element from the organic SERP. URLs are not rewritten. */
export interface DfsSerpProduct {
  kind: "shopping" | "popular_products";
  title: string | null;
  /** HTTP URL exactly as returned. A google.com/goto link stays that link. */
  url: string | null;
  /** The API `domain` field only. Not derived from the URL. */
  domain: string | null;
  /** Image URL from an image field on this product. Null when none can be shown. */
  imageUrl: string | null;
  /** Listed price from this product's `price` object. Null when the API did not give one. */
  listedPrice: DfsListedPrice | null;
}

export interface DfsSerpResponse {
  ok: true;
  keyword: string;
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: string;
  languageLabel: string;
  device: typeof SERP_DEVICE;
  depth: typeof SERP_DEPTH;
  /** Slots 1–10. Null means that rank was not in the response. */
  organicSlots: Array<DfsSerpItem | null>;
  extraOrganic: DfsSerpItem[];
  unrankedOrganic: DfsSerpItem[];
  paid: DfsSerpItem[];
  featured: DfsSerpItem[];
  /** Shopping and popular-product elements when the organic SERP actually returned them. */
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
  reused: boolean;
  reuseNote: string | null;
  cost: number | null;
  charged: boolean;
  message: string;
  fetchedAt: string;
  cacheKey: string;
}

export interface DfsLookupResponse {
  ok: true;
  mode: DfsMode;
  modeLabel: string;
  channel: string;
  marketId: string;
  locationCode: number;
  locationLabel: string;
  languageCode: string;
  languageLabel: string;
  keywords: string[];
  rows: DfsKeywordRow[];
  truncated: boolean;
  receivedCount: number;
  reused: boolean;
  reuseNote: string | null;
  cost: number | null;
  charged: boolean;
  message: string;
  fetchedAt: string;
  cacheKey: string;
}
