import { PRODUCT_NAME_ZH } from "./brand";
import type { CategoryId, MarketId, Settings } from "./types";

/**
 * AnswerThePublic keyword-research languages, from their help article updated 2026-10-23.
 * Arabic is not in that list. Ukrainian `uk` is a language, not the UK market.
 */
const ATP_KEYWORD_LANGUAGES = new Set([
  "en",
  "de",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "pl",
  "sv",
  "da",
  "no",
  "fi",
  "el",
  "cs",
  "sk",
  "ja",
  "zh",
  "hi",
  "ru",
  "ur",
]);

export interface MarketRecord {
  id: MarketId;
  name: string;
  nameEn: string;
  lang: string;
  langCode: string;
  locationCode: number;
  note: string;
  /** Only markets that already had catalog sample ratios. New territories stay unknown. */
  sampled: boolean;
  sv: number;
  cpc: number;
  kd: number;
  intent: number;
  aio: number;
}

function unknownNote(name: string, lang: string, langCode: string, extra = "") {
  const base = `目录没有把${name}列为主推，大盘搜索量、机会指数和竞争结构保持未知，不会用美国示例数字去填。${lang}要按这个国家单独查。`;
  const atp = ATP_KEYWORD_LANGUAGES.has(langCode)
    ? ""
    : `AnswerThePublic 没有${lang}关键词检索，不会改用英语代替。`;
  return `${base}${atp}${extra}`;
}

function bare(seed: {
  id: MarketId;
  name: string;
  nameEn: string;
  lang: string;
  langCode: string;
  locationCode: number;
  extra?: string;
  note?: string;
}): MarketRecord {
  return {
    id: seed.id,
    name: seed.name,
    nameEn: seed.nameEn,
    lang: seed.lang,
    langCode: seed.langCode,
    locationCode: seed.locationCode,
    note: seed.note ?? unknownNote(seed.name, seed.lang, seed.langCode, seed.extra ?? ""),
    sampled: false,
    sv: 0,
    cpc: 0,
    kd: 0,
    intent: 0,
    aio: 0,
  };
}

export const MARKETS: MarketRecord[] = [
  {
    id: "US",
    name: "美国",
    nameEn: "United States",
    lang: "英语",
    langCode: "en",
    locationCode: 2840,
    note: "批发商、亚马逊卖家和礼品公司都常见。英语词可先建表，仍要用 Keyword Planner 按美国地域复核，不能把示例倍率当成实测。",
    sampled: true,
    sv: 1,
    cpc: 1,
    kd: 0,
    intent: 0,
    aio: 0,
  },
  {
    id: "UK",
    name: "英国",
    nameEn: "United Kingdom",
    lang: "英语",
    langCode: "en",
    locationCode: 2826,
    note: "英语可复用，但插头、UKCA、VAT 与玩具安全要单独核实。搜索量不能直接搬美国数字。",
    sampled: true,
    sv: 0.38,
    cpc: 0.9,
    kd: -3,
    intent: 1,
    aio: -4,
  },
  {
    id: "DE",
    name: "德国",
    nameEn: "Germany",
    lang: "德语",
    langCode: "de",
    locationCode: 2276,
    note: "德语词必须单独建表。这里的倍率只用于跨市场相对比较，不能当成德文搜索量。包装法与 WEEE 等需核实。",
    sampled: true,
    sv: 0.34,
    cpc: 0.86,
    kd: -1,
    intent: 2,
    aio: -6,
  },
  bare({
    id: "FR",
    name: "法国",
    nameEn: "France",
    lang: "法语",
    langCode: "fr",
    locationCode: 2250,
    note: "目录没有把法国列为主推，大盘搜索量保持未知。法语词单独查。包装与电器规则需核实。",
  }),
  bare({
    id: "ES",
    name: "西班牙",
    nameEn: "Spain",
    lang: "西班牙语",
    langCode: "es",
    locationCode: 2724,
    note: "目录没有把西班牙列为主推，大盘搜索量保持未知，不是 0。西班牙语要到数据工位按西班牙单独查。CE 与玩具、电器规则需核实。",
  }),
  bare({
    id: "IT",
    name: "意大利",
    nameEn: "Italy",
    lang: "意大利语",
    langCode: "it",
    locationCode: 2380,
    note: "目录没有把意大利列为主推，大盘搜索量保持未知。意大利语要单独查，不能搬德国或英语的示例倍率。",
  }),
  bare({
    id: "PT",
    name: "葡萄牙",
    nameEn: "Portugal",
    lang: "葡萄牙语",
    langCode: "pt",
    locationCode: 2620,
    note: "葡萄牙和巴西分开，不合成一个葡语区。目录没有主推，搜索量保持未知。",
  }),
  bare({
    id: "NL",
    name: "荷兰",
    nameEn: "Netherlands",
    lang: "荷兰语",
    langCode: "nl",
    locationCode: 2528,
    note: "目录没有把荷兰列为主推，大盘搜索量保持未知。荷兰语要单独查。",
  }),
  bare({
    id: "PL",
    name: "波兰",
    nameEn: "Poland",
    lang: "波兰语",
    langCode: "pl",
    locationCode: 2616,
    note: "目录没有把波兰列为主推，大盘搜索量保持未知。波兰语要单独查。",
  }),
  bare({ id: "SE", name: "瑞典", nameEn: "Sweden", lang: "瑞典语", langCode: "sv", locationCode: 2752 }),
  bare({ id: "IE", name: "爱尔兰", nameEn: "Ireland", lang: "英语", langCode: "en", locationCode: 2372 }),
  bare({ id: "AT", name: "奥地利", nameEn: "Austria", lang: "德语", langCode: "de", locationCode: 2040 }),
  bare({
    id: "BE",
    name: "比利时",
    nameEn: "Belgium",
    lang: "法语",
    langCode: "fr",
    locationCode: 2056,
    extra: "查询语言按采集系统用法语。",
  }),
  bare({
    id: "CH",
    name: "瑞士",
    nameEn: "Switzerland",
    lang: "德语",
    langCode: "de",
    locationCode: 2756,
    extra: "查询语言按采集系统用德语。",
  }),
  bare({ id: "NO", name: "挪威", nameEn: "Norway", lang: "挪威语", langCode: "no", locationCode: 2578 }),
  bare({ id: "DK", name: "丹麦", nameEn: "Denmark", lang: "丹麦语", langCode: "da", locationCode: 2208 }),
  bare({ id: "FI", name: "芬兰", nameEn: "Finland", lang: "芬兰语", langCode: "fi", locationCode: 2246 }),
  bare({ id: "GR", name: "希腊", nameEn: "Greece", lang: "希腊语", langCode: "el", locationCode: 2300 }),
  bare({ id: "CZ", name: "捷克", nameEn: "Czechia", lang: "捷克语", langCode: "cs", locationCode: 2203 }),
  bare({ id: "RO", name: "罗马尼亚", nameEn: "Romania", lang: "罗马尼亚语", langCode: "ro", locationCode: 2642 }),
  bare({ id: "HU", name: "匈牙利", nameEn: "Hungary", lang: "匈牙利语", langCode: "hu", locationCode: 2348 }),
  bare({ id: "BG", name: "保加利亚", nameEn: "Bulgaria", lang: "保加利亚语", langCode: "bg", locationCode: 2100 }),
  bare({ id: "HR", name: "克罗地亚", nameEn: "Croatia", lang: "克罗地亚语", langCode: "hr", locationCode: 2191 }),
  bare({ id: "SK", name: "斯洛伐克", nameEn: "Slovakia", lang: "斯洛伐克语", langCode: "sk", locationCode: 2703 }),
  bare({ id: "SI", name: "斯洛文尼亚", nameEn: "Slovenia", lang: "斯洛文尼亚语", langCode: "sl", locationCode: 2705 }),
  bare({ id: "LT", name: "立陶宛", nameEn: "Lithuania", lang: "立陶宛语", langCode: "lt", locationCode: 2440 }),
  bare({ id: "LV", name: "拉脱维亚", nameEn: "Latvia", lang: "拉脱维亚语", langCode: "lv", locationCode: 2428 }),
  bare({ id: "EE", name: "爱沙尼亚", nameEn: "Estonia", lang: "爱沙尼亚语", langCode: "et", locationCode: 2233 }),
  bare({
    id: "CY",
    name: "塞浦路斯",
    nameEn: "Cyprus",
    lang: "希腊语",
    langCode: "el",
    locationCode: 2196,
    extra: "查询语言按采集系统用希腊语。",
  }),
  bare({
    id: "MT",
    name: "马耳他",
    nameEn: "Malta",
    lang: "英语",
    langCode: "en",
    locationCode: 2470,
    extra: "查询语言按采集系统用英语。",
  }),
  bare({ id: "LU", name: "卢森堡", nameEn: "Luxembourg", lang: "法语", langCode: "fr", locationCode: 2442 }),
  bare({
    id: "IS",
    name: "冰岛",
    nameEn: "Iceland",
    lang: "英语",
    langCode: "en",
    locationCode: 2352,
    extra: "查询语言按采集系统用英语。",
  }),
  bare({
    id: "UA",
    name: "乌克兰",
    nameEn: "Ukraine",
    lang: "乌克兰语",
    langCode: "uk",
    locationCode: 2804,
    extra: "语言代码 uk 是乌克兰语，不是英国。",
  }),
  bare({ id: "RS", name: "塞尔维亚", nameEn: "Serbia", lang: "塞尔维亚语", langCode: "sr", locationCode: 2688 }),
  bare({ id: "BA", name: "波斯尼亚和黑塞哥维那", nameEn: "Bosnia and Herzegovina", lang: "波斯尼亚语", langCode: "bs", locationCode: 2070 }),
  bare({ id: "AL", name: "阿尔巴尼亚", nameEn: "Albania", lang: "阿尔巴尼亚语", langCode: "sq", locationCode: 2008 }),
  bare({
    id: "MNE",
    name: "黑山",
    nameEn: "Montenegro",
    lang: "塞尔维亚语",
    langCode: "sr",
    locationCode: 2499,
    extra: "编号用 MNE，避免和已经移出的中东 ME 混在一起。",
  }),
  bare({ id: "MK", name: "北马其顿", nameEn: "North Macedonia", lang: "马其顿语", langCode: "mk", locationCode: 2807 }),
  bare({ id: "MD", name: "摩尔多瓦", nameEn: "Moldova", lang: "罗马尼亚语", langCode: "ro", locationCode: 2498 }),
  bare({ id: "AD", name: "安道尔", nameEn: "Andorra", lang: "西班牙语", langCode: "es", locationCode: 2020 }),
  bare({ id: "MC", name: "摩纳哥", nameEn: "Monaco", lang: "法语", langCode: "fr", locationCode: 2492 }),
  bare({ id: "LI", name: "列支敦士登", nameEn: "Liechtenstein", lang: "德语", langCode: "de", locationCode: 2438 }),
  bare({ id: "SM", name: "圣马力诺", nameEn: "San Marino", lang: "意大利语", langCode: "it", locationCode: 2674 }),
  bare({ id: "VA", name: "梵蒂冈", nameEn: "Vatican City", lang: "意大利语", langCode: "it", locationCode: 2336 }),
  bare({ id: "GG", name: "根西", nameEn: "Guernsey", lang: "英语", langCode: "en", locationCode: 2831 }),
  bare({ id: "JE", name: "泽西", nameEn: "Jersey", lang: "英语", langCode: "en", locationCode: 2832 }),
  bare({ id: "IM", name: "马恩岛", nameEn: "Isle of Man", lang: "英语", langCode: "en", locationCode: 2833 }),
  {
    id: "AU",
    name: "澳大利亚",
    nameEn: "Australia",
    lang: "英语",
    langCode: "en",
    locationCode: 2036,
    note: "体量通常小于美国。电器看 RCM、插头与标签，玩具看当地安全规则，全部需核实。",
    sampled: true,
    sv: 0.2,
    cpc: 0.82,
    kd: -6,
    intent: -1,
    aio: -8,
  },
  bare({ id: "CA", name: "加拿大", nameEn: "Canada", lang: "英语", langCode: "en", locationCode: 2124 }),
  bare({
    id: "BR",
    name: "巴西",
    nameEn: "Brazil",
    lang: "葡萄牙语",
    langCode: "pt",
    locationCode: 2076,
    note: "巴西用葡萄牙语，地区是巴西，不是葡萄牙。目录没有主推，搜索量保持未知。INMETRO 一类要求需核实。",
  }),
];

/** The six-market list shipped before the smaller-language countries. */
const LEGACY_MARKETS = ["US", "UK", "DE", "AU", "ME", "JP"];

/** The fifteen-market default that was live before this official list. ME here is Middle East, not Montenegro. */
const PREVIOUS_DEFAULT_MARKETS = ["US", "UK", "DE", "AU", "ME", "JP", "ES", "MX", "IT", "FR", "PT", "BR", "NL", "PL", "KR"];

function sameIds(saved: readonly string[], expected: readonly string[]) {
  return saved.length === expected.length && expected.every((id) => saved.includes(id));
}

export function mergeSavedMarkets(saved: readonly string[] | undefined): MarketId[] {
  const known = new Set<string>(MARKETS.map((item) => item.id));
  if (!saved?.length) return DEFAULT_SETTINGS.markets.slice();
  if (sameIds(saved, PREVIOUS_DEFAULT_MARKETS) || sameIds(saved, LEGACY_MARKETS)) {
    return DEFAULT_SETTINGS.markets.slice();
  }
  const current = saved.filter((id): id is MarketId => known.has(id));
  return current.length ? current : DEFAULT_SETTINGS.markets.slice();
}

export function coerceMarket(id: unknown, enabled: readonly MarketId[]): MarketId {
  if (typeof id === "string" && enabled.includes(id as MarketId)) return id as MarketId;
  return enabled[0] ?? DEFAULT_SETTINGS.defaultMarket;
}

export const MARKET_MAP = Object.fromEntries(MARKETS.map((item) => [item.id, item])) as Record<MarketId, MarketRecord>;

export interface CategoryRecord {
  id: CategoryId;
  name: string;
  nameEn: string;
  blurb: string;
  color: string;
}

export const CATEGORIES: CategoryRecord[] = [
  { id: "daily-necessities", name: "日用百货", nameEn: "Daily Necessities", blurb: "Household essentials, storage, tableware and practical daily-use products.", color: "#f59e0b" },
  { id: "crafts-jewelry", name: "工艺饰品", nameEn: "Crafts & Jewelry", blurb: "Jewellery, craft components and decorative gifts for retail collections.", color: "#e11d48" },
  { id: "seasonal", name: "节庆婚礼", nameEn: "Festival & Wedding", blurb: "Products for celebrations, seasonal displays and wedding-related assortments.", color: "#ec4899" },
  { id: "mom-baby", name: "母婴", nameEn: "Mom & Baby", blurb: "Infant care, bathing, feeding, nursery and baby travel products.", color: "#fb7185" },
  { id: "kids", name: "玩具童车", nameEn: "Toys & Strollers", blurb: "Play products, model scenes, plush gifts and children’s wheeled products.", color: "#8b5cf6" },
  { id: "beauty-makeup", name: "美妆", nameEn: "Beauty & Makeup", blurb: "Makeup accessories, grooming tools and beauty equipment.", color: "#d946ef" },
  { id: "personal-home-care", name: "个护家清", nameEn: "Personal & Home Care", blurb: "Cleaning, laundry and personal-care products for everyday routines.", color: "#10b981" },
  { id: "stationery", name: "办公文具", nameEn: "Office Stationery", blurb: "Paper goods, writing instruments, art materials and desk essentials.", color: "#6366f1" },
  { id: "clocks-watches-glasses", name: "钟表眼镜", nameEn: "Clocks, Watches & Glasses", blurb: "Watches, clocks, eyewear and accessories for display and daily use.", color: "#38bdf8" },
  { id: "clothing-underwear", name: "服装内衣", nameEn: "Clothing & Underwear", blurb: "Everyday apparel, nightwear, underwear and children’s clothing.", color: "#f43f5e" },
  { id: "shoes-socks", name: "鞋袜", nameEn: "Shoes & Socks", blurb: "Footwear, socks and seasonal comfort products.", color: "#a16207" },
  { id: "sports-entertainment", name: "文体", nameEn: "Sports & Entertainment", blurb: "Fitness, outdoor recreation, sports and leisure accessories.", color: "#22c55e" },
  { id: "automotive-accessories", name: "汽车用品", nameEn: "Automotive Accessories", blurb: "Car interior accessories, vehicle tools and everyday travel add-ons.", color: "#334155" },
  { id: "knitting-textiles", name: "针织纺织", nameEn: "Knitting & Textiles", blurb: "Bedding, fabrics, towels and decorative household textiles.", color: "#a855f7" },
  { id: "pet-garden", name: "宠物园艺", nameEn: "Pet & Garden", blurb: "Pet accessories, artificial flowers and garden-related products.", color: "#84cc16" },
  { id: "bags-suitcases", name: "箱包", nameEn: "Bags & Suitcases", blurb: "Everyday carry, backpacks, wallets, luggage and travel accessories.", color: "#c026d3" },
  { id: "accessories-packaging", name: "配件包装", nameEn: "Accessories & Packaging", blurb: "Garment fittings, retail packaging, bottles, boxes and craft materials.", color: "#78716c" },
  { id: "consumer-electronics", name: "数码电器", nameEn: "Digital Appliance", blurb: "Consumer electronics, small appliances and device accessories.", color: "#2563eb" },
  { id: "building-materials-home-decor", name: "建材家居", nameEn: "Building Materials & Home Decor", blurb: "Home fittings, decorative lighting, furnishings and building supplies.", color: "#d97706" },
  { id: "hardware-tools", name: "五金工具", nameEn: "Hardware & Tools", blurb: "Hand tools, metal fittings, pumps and industrial supply products.", color: "#57534e" },
  { id: "electrical-electronics", name: "电工电气", nameEn: "Electrical & Electronics", blurb: "Power equipment, cables, electrical components and solar accessories.", color: "#1d4ed8" },
  { id: "kitchen-bath", name: "厨卫", nameEn: "Kitchen & Bath", blurb: "Cookware, food storage, tableware and bathroom products.", color: "#06b6d4" },
  { id: "food-fresh", name: "食品", nameEn: "Food & Fresh", blurb: "Food, beverages, snacks and fresh produce listed in the Yiwu market.", color: "#ea580c" },
  { id: "global-goods", name: "全球商品", nameEn: "Global Goods", blurb: "Imported product listings across the market’s international assortment.", color: "#64748b" },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((item) => [item.id, item])) as Record<
  CategoryId,
  CategoryRecord
>;

export const BUYER_TYPES = [
  "进口批发商",
  "亚马逊卖家",
  "独立站卖家",
  "礼品公司",
  "商超渠道",
  "区域分销商",
];

export const CERT_OPTIONS = [
  "CE",
  "FCC",
  "UKCA",
  "RoHS",
  "REACH",
  "PSE",
  "RCM",
  "CPSIA",
  "ASTM F963",
  "EN71",
  "FDA",
  "LFGB",
];

export const DEFAULT_SETTINGS: Settings = {
  companyName: PRODUCT_NAME_ZH,
  defaultMarket: "US",
  markets: MARKETS.map((item) => item.id),
  categories: CATEGORIES.map((item) => item.id),
  customCategories: [],
  categoryNames: {},
  currency: "USD",
  fxUsdCny: 7.2,
  inquiryRate: 0.02,
  clickShare: 0.08,
  testClicks: 200,
};

export function marketName(id: string) {
  if (Object.prototype.hasOwnProperty.call(MARKET_MAP, id)) return MARKET_MAP[id as MarketId].name;
  return "已移除的市场";
}

export function categoryName(id: CategoryId, names?: Partial<Record<CategoryId, string>>) {
  const override = names?.[id]?.trim();
  return override || CATEGORY_MAP[id].name;
}
