import type { DfsMode, SERP_DEPTH, SERP_DEVICE } from "./constants";

export interface DfsKeywordRow {
  keyword: string;
  monthlySearches: number | null;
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

export interface DfsSerpItem {
  kind: "organic" | "paid" | "featured_snippet";
  /** rank_group from the API. Null when the API did not give a rank. */
  position: number | null;
  rankAbsolute: number | null;
  title: string | null;
  url: string | null;
  domain: string | null;
  description: string | null;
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
