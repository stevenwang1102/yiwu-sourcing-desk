import { MARKETS } from "../markets";
import type { MarketId } from "../types";

export const ATP_SESSION_KEY = "yixuan.atp.session";

export const ATP_PROVIDERS = [
  { id: "gweb", label: "谷歌网页" },
  { id: "youtube", label: "YouTube" },
  { id: "bing", label: "必应" },
  { id: "amazon", label: "亚马逊" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "gemini", label: "Gemini" },
] as const;

export type AtpProviderId = (typeof ATP_PROVIDERS)[number]["id"];

/** Languages AnswerThePublic keyword search actually offers. Arabic is not one of them. */
const ATP_KEYWORD_LANGUAGE_IDS = ["en", "de", "fr", "es", "it", "pt", "nl", "pl", "sv", "da", "no", "fi", "el", "cs", "sk"] as const;

export const ATP_LANGUAGES = ATP_KEYWORD_LANGUAGE_IDS.map((id) => {
  const found = MARKETS.find((item) => item.langCode === id);
  return { id, label: found?.lang ?? id };
});

export type AtpLanguageId = (typeof ATP_LANGUAGES)[number]["id"];

const ATP_LANGUAGE_SET = new Set<string>(ATP_KEYWORD_LANGUAGE_IDS);

export const ATP_MARKETS = MARKETS.filter((item) => ATP_LANGUAGE_SET.has(item.langCode)).map((item) => ({
  id: item.id,
  label: item.name,
  language: item.langCode,
  region: item.id === "UK" ? "gb" : item.id.toLowerCase(),
  desk: item.id,
}));

export const ATP_REGIONS = ATP_MARKETS.map((item) => ({
  id: item.region,
  label: `${item.label} · ${item.region}`,
}));

export type AtpRegionId = (typeof ATP_REGIONS)[number]["id"];

export type AtpMarketId = (typeof ATP_MARKETS)[number]["id"];

export const ATP_BUCKETS = [
  "questions",
  "prepositions",
  "comparisons",
  "alphabeticals",
  "numbers",
  "related",
  "other",
] as const;

export type AtpBucket = (typeof ATP_BUCKETS)[number];

const BUCKET_LABELS: Record<AtpBucket, string> = {
  questions: "疑问句",
  prepositions: "介词",
  comparisons: "比较",
  alphabeticals: "字母",
  numbers: "数字",
  related: "相关",
  other: "其他",
};

export function bucketLabel(bucket: string) {
  if (bucket in BUCKET_LABELS) return BUCKET_LABELS[bucket as AtpBucket];
  return bucket;
}

export function providerLabel(id: string | null | undefined) {
  if (!id || id === "all") return "全部平台";
  const found = ATP_PROVIDERS.find((item) => item.id === id);
  if (found) return found.label;
  if (id === "google") return "谷歌网页";
  return id;
}

export function languageLabel(id: string) {
  return ATP_LANGUAGES.find((item) => item.id === id)?.label ?? id;
}

export function regionLabel(id: string) {
  return ATP_REGIONS.find((item) => item.id === id)?.label ?? id;
}

export function presetForDesk(market: string) {
  if (market === "ME" || market === "JP" || market === "MX" || market === "KR") return null;
  return ATP_MARKETS.find((item) => item.id === market) ?? null;
}

export function atpMarketNotice(market: string) {
  if (market === "ME") return "以前的中东编号 ME 已经移出选品台。它不是黑山。这里不会改用英语，也不会把 ME 当成黑山。";
  if (market === "JP" || market === "MX" || market === "KR") {
    const names = { JP: "日本", MX: "墨西哥", KR: "韩国" } as const;
    return `${names[market]}已经不在选品台的内置市场里。这里不会改用英语代替。`;
  }
  const desk = MARKETS.find((item) => item.id === market);
  if (!desk || presetForDesk(market)) return null;
  return `义乌洲凯选品台当前市场是${desk.name}。AnswerThePublic 的关键词检索没有${desk.lang}，这里不会改用英语或别的语言代替。${desk.lang}搜索量请用下面的 DataForSEO，地区选${desk.name}，语言选${desk.lang}。`;
}

export function isDeskMarket(value: string): value is MarketId {
  return MARKETS.some((item) => item.id === value);
}

export function statusLabel(status: string) {
  switch (status) {
    case "pending":
      return "排队中";
    case "loading":
      return "收集中";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    default:
      return status || "未知";
  }
}

export function outcomeLabel(outcome: string | null) {
  switch (outcome) {
    case "results":
      return "有结果";
    case "empty":
      return "平台没有给出建议";
    case "partial_failure":
      return "部分请求失败";
    case "failed":
      return "平台没有返回建议";
    default:
      return outcome ? outcome : "尚未结算";
  }
}
