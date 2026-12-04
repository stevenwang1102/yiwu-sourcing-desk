export type CategoryId =
  | "daily-necessities"
  | "crafts-jewelry"
  | "seasonal"
  | "mom-baby"
  | "kids"
  | "beauty-makeup"
  | "personal-home-care"
  | "stationery"
  | "clocks-watches-glasses"
  | "clothing-underwear"
  | "shoes-socks"
  | "sports-entertainment"
  | "automotive-accessories"
  | "knitting-textiles"
  | "pet-garden"
  | "bags-suitcases"
  | "accessories-packaging"
  | "consumer-electronics"
  | "building-materials-home-decor"
  | "hardware-tools"
  | "electrical-electronics"
  | "kitchen-bath"
  | "food-fresh"
  | "global-goods";

/** A category the user added in Settings. It has no starter catalog. */
export interface CustomCategory {
  id: string;
  name: string;
}

export type MarketId =
  | "US"
  | "UK"
  | "DE"
  | "FR"
  | "ES"
  | "IT"
  | "PT"
  | "NL"
  | "PL"
  | "SE"
  | "IE"
  | "AT"
  | "BE"
  | "CH"
  | "NO"
  | "DK"
  | "FI"
  | "GR"
  | "CZ"
  | "RO"
  | "HU"
  | "BG"
  | "HR"
  | "SK"
  | "SI"
  | "LT"
  | "LV"
  | "EE"
  | "CY"
  | "MT"
  | "LU"
  | "IS"
  | "UA"
  | "RS"
  | "BA"
  | "AL"
  | "MNE"
  | "MK"
  | "MD"
  | "AD"
  | "MC"
  | "LI"
  | "SM"
  | "VA"
  | "GG"
  | "JE"
  | "IM"
  | "AU"
  | "CA"
  | "BR";

export type Provenance = "sample" | "measured" | "unknown" | "assumption";

/** 词库里一条词的实际来源。只包含本工作台真正会写入的途径。 */
export type KeywordOrigin =
  | "answerthepublic"
  | "dataforseo"
  | "keyword-planner"
  | "google-trends"
  | "manual"
  | "custom";

/** 海外买家。只存名字，不是客户管理系统。 */
export interface Customer {
  id: string;
  name: string;
  createdAt: string;
}

export type IntentId =
  | "survey"
  | "wholesale"
  | "spec"
  | "scene"
  | "info"
  | "compliance";

export type LabelEase = "容易" | "一般" | "难";

export type Newness = "常青" | "上升" | "季节" | "新品窗口";

export interface Product {
  id: string;
  category: CategoryId;
  nameZh: string;
  nameEn: string;
  summary: string;
  specs: string[];
  /** 示例起订，不是报价。 */
  moq: number;
  /** 示例 FOB 单价美元区间。 */
  priceUsd: [number, number];
  packing: string;
  leadDays: [number, number];
  buyers: string[];
  markets: MarketId[];
  tags: string[];
  aliases: string[];
  seasons: string[];
  seasonNote: string;
  /** 示意税号，口径可能宽于本品，需核实。 */
  hs: string;
  /** 常见需核对项，不是已获证，也不是确定的准入要求。 */
  compliance: string[];
  sourcing: string;
  pitch: string;
  risks: string[];
  unknowns: string[];
  /** 美国英语词的示例月搜索量，仅作相对比较。 */
  sv: number;
  kd: number;
  cpc: number;
  trend: number;
  intent: number;
  aio: number;
  labelEase: LabelEase;
  newness: Newness;
  /** 示例分区，不是真实档口号。 */
  zone: string;
}

export interface Settings {
  companyName: string;
  defaultMarket: MarketId;
  markets: MarketId[];
  /** Enabled category ids. Built-in ids plus any custom ids left on. At least one. */
  categories: string[];
  /** User-added categories. Empty catalog; no invented search metrics. */
  customCategories: CustomCategory[];
  /** Display names for built-in categories. The id and its catalog stay put. */
  categoryNames: Partial<Record<CategoryId, string>>;
  currency: "USD" | "CNY";
  /** 1 美元兑人民币。假设汇率，不是牌价。 */
  fxUsdCny: number;
  /** 假设询盘率，默认 2%。 */
  inquiryRate: number;
  /** 假设自然点击份额，默认 8%。 */
  clickShare: number;
  /** 验证点击次数，用于粗算预算门槛。 */
  testClicks: number;
}

export interface Workspace {
  market: MarketId;
  /** "all", a built-in category id, or a custom category id. */
  category: string;
  compareIds: string[];
  reportProductIds: string[];
  reportCaseId: string | null;
}

export interface Inquiry {
  id: string;
  title: string;
  customer: string;
  market: MarketId;
  /** "all", a built-in category id, or a custom category id. */
  category: string;
  requirements: string;
  priceMin: number | null;
  priceMax: number | null;
  moq: number | null;
  certs: string[];
  buyerType: string;
  notes: string;
  createdAt: string;
  /** 预置示例询盘，不是客户真单。 */
  sampleCase: boolean;
}

export interface StoredRecommendation {
  productId: string;
  score: number;
  reasons: string[];
  risks: string[];
  unknowns: string[];
  pitchZh: string;
  pitchEn: string;
}

export interface SavedCase {
  id: string;
  createdAt: string;
  inquiry: Inquiry;
  results: StoredRecommendation[];
  selectedProductIds: string[];
  note: string;
}

export interface MeasuredMonth {
  year: number;
  month: number;
  volume: number;
}

export interface MeasuredKeyword {
  id: string;
  keyword: string;
  /** 整段月均，通常约 12 个月。不是最近一个月，也不是近 3 个月均。 */
  monthlySearches: number | null;
  /**
   * Google Ads 按月搜索量，只含接口返回的月份。
   * 旧记录没有这份数据时是未知，不是 0，也不会补出没返回的月份。
   */
  monthlySeries?: MeasuredMonth[] | null;
  /** 最近一个有数字的月份。 */
  latestMonth?: MeasuredMonth | null;
  /** 以最近月份为终点、连续三个月都有数字时的算术平均，四舍五入到整数。缺月则为空。 */
  recentAverage?: number | null;
  /** 近三个月窗口里接口没有返回的月份。平均算得出来时为空。 */
  recentMissingMonths?: Array<{ year: number; month: number }> | null;
  competition: string | null;
  bidLow: number | null;
  bidHigh: number | null;
  bidCurrency: string | null;
  /** Google Trends 相对热度 0–100，不是搜索量。 */
  trendIndex: number | null;
  /** AnswerThePublic 的 cost_per_click。没有就不要填 0。不是页首出价。 */
  cpc?: number | null;
  /** questions / prepositions / comparisons 等来源桶。 */
  atpBucket?: string | null;
  /** 给人看的来源说明，例如「DataForSEO · 搜索量」。筛选以 origin 为准。 */
  source: string;
  /** 这条词从哪来。写入工具结果时自动带上，之后可以改。 */
  origin: KeywordOrigin;
  /** 归到哪位海外买家。空表示还没指定。 */
  customerId: string | null;
  pastedAt: string;
  productId: string | null;
  note: string;
}

export interface SerpRow {
  id: string;
  keyword: string;
  position: number;
  title: string;
  url: string;
  /** 接口返回的域名。没有就空着，不要用标题编一个广告主。 */
  domain?: string | null;
  type: string;
  source: string;
  pastedAt: string;
  productId: string | null;
}

export interface CheckState {
  marked: boolean;
  note: string;
}

export interface AppState {
  version: 1;
  settings: Settings;
  workspace: Workspace;
  inquiries: Inquiry[];
  cases: SavedCase[];
  /** 词库里可选的海外买家。 */
  customers: Customer[];
  /** 之后写入词库时默认归到的客户。 */
  assignCustomerId: string | null;
  measured: MeasuredKeyword[];
  serp: SerpRow[];
  notes: Record<string, string>;
  checks: Record<string, Record<string, CheckState>>;
}
