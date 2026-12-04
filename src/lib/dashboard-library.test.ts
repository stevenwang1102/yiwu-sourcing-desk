import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PRODUCTS } from "./catalog";
import { mergeMeasuredKeywords } from "./desk/shared-merge";
import { measuredDraftsFromLookup } from "./dfs/library-write";
import type { DfsKeywordRow, DfsLookupResponse } from "./dfs/types";
import { DEFAULT_SETTINGS } from "./markets";
import { matchProductId } from "./match-product";
import { marketSignal, scoreProduct } from "./scoring";
import type { MeasuredKeyword, Settings } from "./types";
import { exactProductForKeyword, libraryDashboard } from "./dashboard-library";

const dir = dirname(fileURLToPath(import.meta.url));
const usVolume = JSON.parse(readFileSync(join(dir, "desk/seed/dfs-3c-volume.json"), "utf8")) as DfsLookupResponse;

const settings: Settings = { ...DEFAULT_SETTINGS, fxUsdCny: 7.2 };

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

test("United States measured words do not drive a Spain dashboard, and Spain is not filled from sample multipliers", () => {
  const usRows = measuredFrom(usVolume);
  const spain = libraryDashboard({
    measured: usRows,
    market: "ES",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  const bank = PRODUCTS.find((item) => item.id === "mag-power-bank");
  assert.ok(bank);
  assert.equal(spain.active, false);
  assert.equal(spain.keywordCount, 0);
  assert.equal(spain.monthlyMedian, null);
  assert.equal(spain.recentMedian, null);
  assert.equal(spain.latestMedian, null);
  assert.equal(spain.inquiry, null);
  assert.equal(spain.promoted.length, 0);
  assert.equal(spain.opportunityIndex, null);
  assert.equal(spain.sampleBackfill, false);
  assert.equal(marketSignal(bank, "ES").monthlySearches, null);
  assert.equal(scoreProduct(bank, "ES"), null);
  const usSample = scoreProduct(bank, "US")?.signal.monthlySearches;
  assert.equal(usSample, bank.sv);
  assert.notEqual(spain.monthlyMedian, usSample);

  const united = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  assert.equal(united.active, true);
  assert.equal(united.keywordCount, 6);
  assert.equal(united.promoted.length, 6);
  assert.equal(united.markets.find((item) => item.marketId === "ES")?.keywordCount, 0);
});

test("a Spain volume is shown as measured, a missing month stays unknown, and inquiry stays an assumption", () => {
  const months = [
    { year: 2026, month: 8, volume: 0 },
    { year: 2026, month: 10, volume: 30 },
  ];
  const rows = measuredFrom(spainLookup({
    keyword: "auriculares",
    monthlySearches: 120,
    volumeWindow: { months, latest: months[1], recentAverage: 0, missingMonths: [] },
    cpc: 0.4,
    competition: "低",
  }));
  const view = libraryDashboard({
    measured: rows,
    market: "ES",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  assert.equal(view.keywordCount, 1);
  assert.equal(view.monthlyMedian, 120);
  assert.equal(view.recentMedian, null);
  assert.equal(view.latestMedian, 30);
  assert.equal(view.latestStamp, "2026-10");
  assert.equal(view.inquiry, Math.round(120 * settings.clickShare * settings.inquiryRate));
  assert.equal(view.inquiryTag, "assumption");
  assert.equal(view.promoted.length, 0);
  assert.equal(view.opportunityIndex, null);
  assert.notEqual(view.inquiryTag, "measured");

  const zero = libraryDashboard({
    measured: measuredFrom(spainLookup({ keyword: "funda", monthlySearches: 0 })),
    market: "ES",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  assert.equal(zero.monthlyMedian, 0);
  assert.equal(zero.recentMedian, null);
  assert.equal(zero.inquiryTag, "assumption");

  const blank = libraryDashboard({
    measured: measuredFrom(spainLookup({ keyword: "cargador", monthlySearches: null })),
    market: "ES",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  assert.equal(blank.keywordCount, 1);
  assert.equal(blank.monthlyMedian, null);
  assert.equal(blank.inquiry, null);
  assert.equal(blank.inquiryTag, "unknown");
});

test("category filter and exact name match keep unrelated catalog products out", () => {
  const usRows = measuredFrom(usVolume);
  const kids = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "kids",
    products: PRODUCTS,
    settings,
  });
  assert.equal(kids.active, false);
  assert.equal(kids.keywordCount, 0);

  const electronics = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "consumer-electronics",
    products: PRODUCTS,
    settings,
  });
  assert.equal(electronics.keywordCount, 6);
  assert.equal(electronics.promoted.length, 6);

  const loose = "usb-c hub extra";
  assert.equal(matchProductId(loose), "usbc-hub");
  assert.equal(exactProductForKeyword(loose, PRODUCTS), null);
  const withLoose = [
    ...usRows,
    ...measuredFrom(spainLookup({ keyword: loose, monthlySearches: 9 })),
  ];
  const spain = libraryDashboard({
    measured: withLoose,
    market: "ES",
    category: "all",
    products: PRODUCTS,
    settings,
  });
  assert.equal(spain.keywordCount, 1);
  assert.equal(spain.monthlyMedian, 9);
  assert.equal(spain.promoted.length, 0);
  assert.equal(spain.markets.find((item) => item.marketId === "US")?.keywordCount, 6);
});

test("an exact alias match can count as a promoted product without using the sample index", () => {
  const view = libraryDashboard({
    measured: measuredFrom(spainLookup({
      keyword: "magnetic power bank",
      monthlySearches: 12,
      cpc: 0.9,
      competition: "高",
    })),
    market: "ES",
    category: "consumer-electronics",
    products: PRODUCTS,
    settings,
  });
  assert.equal(view.promoted.length, 1);
  assert.equal(view.promoted[0]?.id, "mag-power-bank");
  assert.equal(view.promoted[0]?.monthlySearches, 12);
  assert.equal(view.monthlyMedian, 12);
  assert.equal(view.opportunityIndex, null);
  const sample = scoreProduct(PRODUCTS.find((item) => item.id === "mag-power-bank")!, "US");
  assert.notEqual(view.monthlyMedian, sample?.signal.monthlySearches);
  assert.ok((sample?.index ?? 0) > 0);
});
