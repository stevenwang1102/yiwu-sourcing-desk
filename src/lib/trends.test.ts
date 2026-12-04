import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PRODUCTS } from "./catalog";
import { mergeMeasuredKeywords } from "./desk/shared-merge";
import { marketById } from "./dfs/constants";
import { measuredDraftsFromLookup } from "./dfs/library-write";
import { pickPrefillFromSearch } from "./dfs/pick-prefill";
import type { DfsKeywordRow, DfsLookupResponse } from "./dfs/types";
import { PRODUCT_NAME_ZH } from "./brand";
import type { MeasuredKeyword } from "./types";
import {
  categoryTagOf,
  emptyMarketCopy,
  heatOf,
  keywordsForTrends,
  monthOverMonth,
  pickHref,
  trendBoard,
  trendKeywordCount,
} from "./trends";

const dir = dirname(fileURLToPath(import.meta.url));
const usVolume = JSON.parse(readFileSync(join(dir, "desk/seed/dfs-3c-volume.json"), "utf8")) as DfsLookupResponse;
const bank = PRODUCTS.find((item) => item.id === "mag-power-bank");

function measuredFrom(response: DfsLookupResponse): MeasuredKeyword[] {
  return mergeMeasuredKeywords([], measuredDraftsFromLookup(response), null).rows;
}

function spainLookup(keyword: Partial<DfsKeywordRow> & { keyword: string }): DfsLookupResponse {
  return {
    ok: true,
    mode: "volume",
    modeLabel: "搜索量",
    channel: "Google Ads 搜索量",
    marketId: "ES",
    locationCode: 2724,
    locationLabel: "西班牙",
    languageCode: "es",
    languageLabel: "西班牙语",
    keywords: [keyword.keyword],
    rows: [{
      monthlySearches: 80,
      volumeWindow: { months: [], latest: null, recentAverage: null, missingMonths: [] },
      competition: null,
      competitionIndex: null,
      cpc: null,
      bidLow: null,
      bidHigh: null,
      bidCurrency: null,
      trendIndex: null,
      roleLabel: null,
      note: null,
      ...keyword,
    }],
    truncated: false,
    receivedCount: 1,
    reused: false,
    reuseNote: null,
    cost: null,
    charged: false,
    message: "完成",
    fetchedAt: "2026-12-03T08:00:00.000Z",
    cacheKey: `es-${keyword.keyword}`,
  };
}

function withCategory<T extends MeasuredKeyword>(row: T, categoryId: string) {
  return { ...row, categoryId } as T & { categoryId: string };
}

test("Spain does not show the US shared seed or starter-catalog products", () => {
  assert.ok(bank);
  const usRows = measuredFrom(usVolume);
  const spain = trendBoard(usRows, "ES", "consumer-electronics");
  assert.equal(spain.week.length, 0);
  assert.equal(spain.rising.length, 0);
  assert.equal(spain.seasonal.length, 0);
  assert.equal(spain.fresh.length, 0);
  assert.equal(spain.emptyReason, "no-measured");
  assert.equal(spain.marketKeywordCount, 0);
  assert.equal(spain.sampleBackfill, false);
  assert.equal(spain.catalogMatched, false);
  assert.equal(spain.opportunityIndex, null);
  assert.match(emptyMarketCopy("西班牙", "西班牙语"), /数据工位/);
  assert.match(emptyMarketCopy("西班牙", "西班牙语"), /热度选品/);
  assert.match(emptyMarketCopy("西班牙", "西班牙语"), /不会把别的市场/);
  assert.equal(JSON.stringify(spain).includes(bank.nameZh), false);
  assert.equal(JSON.stringify(spain).includes(bank.nameEn), false);
  assert.equal(spain.week.some((card) => card.keyword === "charging station"), false);

  const united = trendBoard(usRows, "US", "consumer-electronics", { companyName: PRODUCT_NAME_ZH });
  assert.equal(united.emptyReason, "none");
  assert.equal(united.week.length, 6);
  assert.equal(united.rising.length, 0);
  assert.equal(united.seasonal.length, 0);
  assert.equal(united.fresh.length, 0);
  assert.equal(united.sampleBackfill, false);
  assert.equal(united.catalogMatched, false);
  assert.equal(united.opportunityIndex, null);
  assert.deepEqual(united.week.map((card) => card.keyword), [
    "charging station",
    "bluetooth speaker",
    "wireless earbuds",
    "usb-c hub",
    "gan charger",
    "magnetic power bank",
  ]);
  const lead = united.week[0];
  assert.ok(lead);
  assert.equal(lead.heat.basis, "monthly");
  assert.equal(lead.heat.value, 165000);
  assert.equal(lead.monthlySearches, 165000);
  assert.equal(lead.cpc, 1.07);
  assert.equal(lead.competition, "低");
  assert.equal(lead.change.percent, null);
  assert.equal(lead.change.tag, "unknown");
  assert.equal(lead.change.rising, false);
  assert.equal(lead.latest, null);
  assert.equal(lead.categoryTagged, false);
  assert.equal(lead.categoryLabel, "未知 / 未标注");
  assert.match(lead.pitch, /义乌洲凯选品台/);
  assert.match(lead.pitch, /不是销量/);
  assert.match(lead.pitch, /不要说我们是工厂/);
  assert.match(lead.pitch, /看样/);
  assert.equal(lead.pitch.includes("关键字规划师的导出") || lead.sourceNote.includes("不是关键字规划师"), true);
  assert.equal(JSON.stringify(united).includes(bank.nameZh), false);
  assert.equal(JSON.stringify(united).includes(bank.nameEn), false);
  assert.equal(JSON.stringify(united).includes("示例趋势"), false);
  const noted = usRows.find((row) => row.keyword === "charging station");
  assert.match(noted?.note ?? "", /2026-10/);
  assert.equal(monthOverMonth(noted!).percent, null);
});

test("an untagged word stays visible for a category, and a real tag is the only category filter", () => {
  const usRows = measuredFrom(usVolume);
  assert.equal(keywordsForTrends(usRows, "US", "consumer-electronics").length, 6);
  assert.equal(keywordsForTrends(usRows, "US", "kids").length, 6);
  assert.equal(keywordsForTrends(usRows, "ES", "all").length, 0);
  assert.equal(usRows.some((row) => row.productId), true);
  assert.equal(usRows.every((row) => categoryTagOf(row) == null), true);

  const loose = measuredFrom(spainLookup({ keyword: "auriculares", monthlySearches: 40, cpc: 0.4, competition: "低" }));
  const kids = withCategory(loose[0]!, "kids");
  const plain = measuredFrom(spainLookup({ keyword: "funda", monthlySearches: 10 }));
  const rows = [...usRows, kids, ...plain];
  const electronics = trendBoard(rows, "ES", "consumer-electronics", { categoryName: "数码电器" });
  assert.equal(electronics.week.length, 1);
  assert.equal(electronics.week[0]?.keyword, "funda");
  assert.equal(electronics.week[0]?.categoryLabel, "未知 / 未标注");
  assert.equal(electronics.week[0]?.categoryTagged, false);
  assert.match(electronics.categoryNote, /未知 \/ 未标注/);
  assert.match(electronics.categoryNote, /数码电器/);
  assert.equal(electronics.emptyReason, "none");
  assert.equal(electronics.marketKeywordCount, 2);
  assert.equal(JSON.stringify(electronics).includes(bank?.nameZh ?? "磁吸"), false);

  const kidsBoard = trendBoard(rows, "ES", "kids", {
    categoryName: "玩具童车",
    categoryLabelFor: (id) => (id === "kids" ? "玩具童车" : id),
  });
  assert.deepEqual(kidsBoard.week.map((card) => card.keyword).sort(), ["auriculares", "funda"]);
  const tagged = kidsBoard.week.find((card) => card.keyword === "auriculares");
  assert.equal(tagged?.categoryTagged, true);
  assert.equal(tagged?.categoryLabel, "玩具童车");

  const all = keywordsForTrends(rows, "ES", "all", ["consumer-electronics"]);
  assert.deepEqual(all.map((row) => row.keyword), ["funda"]);
  assert.equal(trendKeywordCount(rows, "US", "consumer-electronics"), 6);
  assert.equal(trendKeywordCount(rows, "ES", "consumer-electronics"), 1);
});

test("trend-up uses adjacent months only, and a missing month stays unknown", () => {
  const risingMonths = [
    { year: 2026, month: 8, volume: 10 },
    { year: 2026, month: 9, volume: 20 },
    { year: 2026, month: 10, volume: 30 },
  ];
  const downMonths = [
    { year: 2026, month: 9, volume: 40 },
    { year: 2026, month: 10, volume: 30 },
  ];
  const flatMonths = [
    { year: 2026, month: 9, volume: 20 },
    { year: 2026, month: 10, volume: 20 },
  ];
  const gapMonths = [
    { year: 2026, month: 8, volume: 10 },
    { year: 2026, month: 10, volume: 40 },
  ];
  const zeroPrior = [
    { year: 2026, month: 9, volume: 0 },
    { year: 2026, month: 10, volume: 30 },
  ];
  const rows = [
    ...measuredFrom(spainLookup({
      keyword: "sube",
      monthlySearches: 15,
      cpc: 0.2,
      volumeWindow: { months: risingMonths, latest: risingMonths[2], recentAverage: 20, missingMonths: [] },
    })),
    ...measuredFrom(spainLookup({
      keyword: "baja",
      monthlySearches: 35,
      volumeWindow: { months: downMonths, latest: downMonths[1], recentAverage: null, missingMonths: [] },
    })),
    ...measuredFrom(spainLookup({
      keyword: "plana",
      monthlySearches: 20,
      volumeWindow: { months: flatMonths, latest: flatMonths[1], recentAverage: null, missingMonths: [] },
    })),
    ...measuredFrom(spainLookup({
      keyword: "hueco",
      monthlySearches: 25,
      volumeWindow: {
        months: gapMonths,
        latest: gapMonths[1],
        recentAverage: null,
        missingMonths: [{ year: 2026, month: 9 }],
      },
    })),
    ...measuredFrom(spainLookup({
      keyword: "cero",
      monthlySearches: 15,
      volumeWindow: { months: zeroPrior, latest: zeroPrior[1], recentAverage: null, missingMonths: [] },
    })),
    ...measuredFrom(spainLookup({ keyword: "solo media", monthlySearches: 100 })),
  ];
  const tampered = {
    ...rows[0]!,
    latestMonth: { year: 2026, month: 10, volume: 999 },
    recentAverage: 999,
  };
  const view = trendBoard([tampered, ...rows.slice(1)], "ES", "all");
  const byName = Object.fromEntries(view.week.map((card) => [card.keyword, card]));
  assert.equal(byName.sube?.heat.value, 30);
  assert.equal(byName.sube?.heat.basis, "latest");
  assert.equal(byName.sube?.recentAverage, 20);
  assert.equal(byName.sube?.change.percent, 50);
  assert.equal(byName.sube?.change.tag, "measured");
  assert.equal(byName.sube?.change.rising, true);
  assert.match(byName.sube?.change.detail ?? "", /2026-09/);
  assert.match(byName.sube?.change.detail ?? "", /2026-10/);
  assert.match(byName.sube?.change.detail ?? "", /\+50%/);
  assert.notEqual(byName.sube?.change.percent, 999);

  assert.equal(byName.baja?.change.percent, -25);
  assert.equal(byName.baja?.change.tag, "measured");
  assert.equal(byName.baja?.change.rising, false);
  assert.equal(byName.plana?.change.percent, 0);
  assert.equal(byName.plana?.change.rising, false);
  assert.equal(byName.hueco?.change.percent, null);
  assert.equal(byName.hueco?.change.tag, "unknown");
  assert.equal(byName.hueco?.recentAverage, null);
  assert.match(byName.hueco?.change.detail ?? "", /不把缺月当成 0/);
  assert.notEqual(byName.hueco?.change.percent, 300);
  assert.equal(byName.cero?.change.percent, null);
  assert.match(byName.cero?.change.detail ?? "", /未知/);
  assert.equal(byName["solo media"]?.change.percent, null);
  assert.equal(byName["solo media"]?.heat.basis, "monthly");
  assert.equal(byName["solo media"]?.heat.value, 100);

  assert.deepEqual(view.rising.map((card) => card.keyword), ["sube"]);
  assert.equal(view.seasonal.length, 0);
  assert.equal(view.fresh.length, 0);
  assert.equal(view.seasonNote.includes("sube"), false);
  assert.equal(view.freshNote.includes("sube"), false);
  assert.match(view.calendarNote, /假设/);
  assert.equal(view.calendarNote.includes("sube"), false);
  assert.equal(view.opportunityIndex, null);

  const smallLatest = measuredFrom(spainLookup({
    keyword: "latest small",
    monthlySearches: 1000,
    volumeWindow: {
      months: [{ year: 2026, month: 10, volume: 30 }],
      latest: { year: 2026, month: 10, volume: 30 },
      recentAverage: null,
      missingMonths: [],
    },
  }));
  const bigAverage = measuredFrom(spainLookup({ keyword: "average big", monthlySearches: 100 }));
  const zeroLatest = measuredFrom(spainLookup({
    keyword: "latest zero",
    monthlySearches: null,
    volumeWindow: {
      months: [{ year: 2026, month: 10, volume: 0 }],
      latest: { year: 2026, month: 10, volume: 0 },
      recentAverage: null,
      missingMonths: [],
    },
  }));
  const blank = measuredFrom(spainLookup({ keyword: "blank", monthlySearches: null }));
  const ranked = trendBoard([...smallLatest, ...bigAverage, ...zeroLatest, ...blank], "ES", "all");
  assert.deepEqual(ranked.week.map((card) => card.keyword), ["average big", "latest small", "latest zero", "blank"]);
  assert.equal(ranked.week[2]?.heat.value, 0);
  assert.equal(ranked.week[2]?.heat.basis, "latest");
  assert.equal(heatOf(blank[0]!).value, null);
  assert.equal(ranked.rising.length, 0);

  const rounded = measuredFrom(spainLookup({
    keyword: "round",
    monthlySearches: 4,
    volumeWindow: {
      months: [
        { year: 2026, month: 9, volume: 3 },
        { year: 2026, month: 10, volume: 4 },
      ],
      latest: { year: 2026, month: 10, volume: 4 },
      recentAverage: null,
      missingMonths: [],
    },
  }));
  assert.equal(monthOverMonth(rounded[0]!).percent, 33);

  const trendHeat = {
    ...rows[0]!,
    id: "trend-heat",
    keyword: "trend heat",
    origin: "google-trends" as const,
    source: "Google Trends",
    monthlySearches: 99999,
  };
  const withoutTrend = trendBoard([...rows, trendHeat], "ES", "all");
  assert.equal(withoutTrend.week.some((card) => card.keyword === "trend heat"), false);
});

test("opening links do not bill, and the page copy does not fall back to the catalog", () => {
  const href = pickHref("ES", "auriculares bluetooth");
  const prefill = pickPrefillFromSearch(href);
  assert.equal(prefill.marketId, "ES");
  assert.equal(prefill.keyword, "auriculares bluetooth");
  assert.equal(marketById("ES")?.languageCode, "es");
  assert.equal(pickPrefillFromSearch("?market=ZZ&keyword=earbuds").marketId, null);
  assert.notEqual(pickPrefillFromSearch("?market=ZZ&keyword=earbuds").marketId, "US");
  assert.equal(pickPrefillFromSearch("/pick?market=US").keyword, "");

  const trends = readFileSync(join(dir, "trends.ts"), "utf8");
  const screen = readFileSync(join(dir, "../components/trends-screen.tsx"), "utf8");
  const shell = readFileSync(join(dir, "../components/shell.tsx"), "utf8");
  const pickScreen = readFileSync(join(dir, "../components/pick-screen.tsx"), "utf8");
  assert.equal(trends.includes('from "./catalog"'), false);
  assert.equal(trends.includes("scoreProduct"), false);
  assert.equal(trends.includes("PRODUCTS"), false);
  assert.equal(trends.includes("黑方"), false);
  assert.equal(trends.includes("HEIFANG"), false);
  assert.equal(screen.includes("/api/dataforseo"), false);
  assert.equal(screen.includes("fetch("), false);
  assert.equal(screen.includes("示例趋势向上"), false);
  assert.equal(screen.includes('kind="sample"'), false);
  assert.equal(screen.includes("setReportProducts"), false);
  assert.equal(screen.includes("/products/"), false);
  assert.match(screen, /趋势向上/);
  assert.match(screen, /数据工位/);
  assert.match(screen, /热度选品/);
  assert.match(shell, /行情推新只展示实测词库里已经有的搜索量/);
  assert.match(shell, /不使用示例搜索量、示例 CPC、示例流量或示例趋势百分比/);
  assert.match(shell, /trendKeywordCount/);
  const prefillStart = pickScreen.indexOf("const prefill = pickPrefillFromSearch");
  const prefillEnd = pickScreen.indexOf("useEffect(() => {", prefillStart);
  assert.ok(prefillStart > 0);
  assert.ok(prefillEnd > prefillStart);
  const prefillBlock = pickScreen.slice(prefillStart, prefillEnd);
  assert.equal(prefillBlock.includes("runPick"), false);
  assert.equal(prefillBlock.includes("/api/dataforseo"), false);
  assert.match(prefillBlock, /linked\?\.languageCode/);
  const statusEffect = pickScreen.slice(pickScreen.indexOf("useEffect(() => {"), pickScreen.indexOf("}, []);"));
  assert.match(statusEffect, /\/api\/dataforseo\/status/);
  assert.equal(statusEffect.includes("/api/dataforseo/pick"), false);
});
