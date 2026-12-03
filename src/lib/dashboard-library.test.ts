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
import { demandScore, inquiryEstimate, marketSignal, scoreProduct } from "./scoring";
import type { MeasuredKeyword, Settings } from "./types";
import {
  LIBRARY_HAS_CATEGORY_TAG,
  dashboardEmptyCopy,
  keywordsForDashboard,
  libraryDashboard,
  matrixAxisCopy,
} from "./dashboard-library";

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

test("United States measured words do not drive a Spain dashboard, and Spain is not filled from the sample catalog", () => {
  const usRows = measuredFrom(usVolume);
  const spain = libraryDashboard({
    measured: usRows,
    market: "ES",
    category: "all",
    settings,
  });
  const bank = PRODUCTS.find((item) => item.id === "mag-power-bank");
  assert.ok(bank);
  assert.equal(spain.keywordCount, 0);
  assert.equal(spain.emptyReason, "no-measured");
  assert.equal(spain.monthlyMedian, null);
  assert.equal(spain.recentMedian, null);
  assert.equal(spain.latestMedian, null);
  assert.equal(spain.inquiry, null);
  assert.equal(spain.inquiryTag, "unknown");
  assert.equal(spain.leadCount, 0);
  assert.equal(spain.matrix.points.length, 0);
  assert.equal(spain.matrix.axis, null);
  assert.equal(spain.matrix.opportunityIndex, null);
  assert.equal(spain.opportunityIndex, null);
  assert.equal(spain.highIntentShare, null);
  assert.equal(spain.sampleBackfill, false);
  assert.equal(spain.catalogMatched, false);
  assert.equal(spain.categoryTagged, false);
  assert.equal(spain.emptyReason, "no-measured");
  assert.match(dashboardEmptyCopy("no-measured", spain.marketKeywordCount), /数据工位/);
  assert.match(dashboardEmptyCopy("no-measured", spain.marketKeywordCount), /不会改用目录/);
  assert.equal(marketSignal(bank, "ES").monthlySearches, null);
  assert.equal(scoreProduct(bank, "ES"), null);
  const usSample = scoreProduct(bank, "US")?.signal.monthlySearches;
  assert.equal(usSample, bank.sv);
  assert.notEqual(spain.monthlyMedian, usSample);

  const united = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "all",
    settings,
  });
  assert.equal(united.keywordCount, 6);
  assert.equal(united.emptyReason, "none");
  assert.equal(united.catalogMatched, false);
  assert.equal(united.sampleBackfill, false);
  assert.equal(united.opportunityIndex, null);
  assert.equal(united.highIntentShare, null);
  assert.equal(united.matrix.axis, "cpc");
  assert.equal(united.matrix.points.length, 6);
  assert.equal(united.matrix.opportunityIndex, null);
  assert.equal(united.leadBasis, "monthly");
  assert.equal(united.leadCount, 1);
  assert.equal(united.keywords.find((row) => row.lead)?.keyword, "charging station");
  assert.equal(united.markets.find((item) => item.marketId === "ES")?.keywordCount, 0);
  const expectedInquiry = usRows.reduce((sum, row) => sum + (inquiryEstimate(row.monthlySearches, settings) ?? 0), 0);
  assert.equal(united.inquiry, expectedInquiry);
  assert.equal(united.inquiryTag, "assumption");
  for (const point of united.matrix.points) {
    const row = usRows.find((item) => item.keyword === point.keyword);
    assert.ok(row);
    assert.equal(point.monthlySearches, row.monthlySearches);
    assert.equal(point.y, row.cpc);
    assert.notEqual(point.y, demandScore(point.monthlySearches));
    assert.notEqual(point.y, scoreProduct(bank, "US")?.index);
  }
  assert.equal(united.keywords.some((row) => row.keyword === "magnetic power bank"), true);
  assert.equal(JSON.stringify(united).includes("磁吸无线充电宝"), false);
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
    settings,
  });
  assert.equal(view.keywordCount, 1);
  assert.equal(view.keywords[0]?.keyword, "auriculares");
  assert.equal(view.monthlyMedian, 120);
  assert.equal(view.recentMedian, null);
  assert.equal(view.keywords[0]?.recentAverage, null);
  assert.equal(view.latestMedian, 30);
  assert.equal(view.latestStamp, "2026-10");
  assert.equal(view.inquiry, Math.round(120 * settings.clickShare * settings.inquiryRate));
  assert.equal(view.inquiryTag, "assumption");
  assert.equal(view.leadBasis, "latest");
  assert.equal(view.leadCount, 1);
  assert.equal(view.matrix.axis, "cpc");
  assert.equal(view.matrix.points[0]?.y, 0.4);
  assert.notEqual(view.matrix.points[0]?.y, 0);
  assert.equal(view.opportunityIndex, null);
  assert.equal(view.highIntentShare, null);
  assert.notEqual(view.inquiryTag, "measured");
  assert.equal(view.catalogMatched, false);

  const zero = libraryDashboard({
    measured: measuredFrom(spainLookup({
      keyword: "funda",
      monthlySearches: 0,
      volumeWindow: {
        months: [
          { year: 2026, month: 8, volume: 0 },
          { year: 2026, month: 9, volume: 0 },
          { year: 2026, month: 10, volume: 0 },
        ],
        latest: { year: 2026, month: 10, volume: 0 },
        recentAverage: 0,
        missingMonths: [],
      },
    })),
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(zero.monthlyMedian, 0);
  assert.equal(zero.recentMedian, 0);
  assert.equal(zero.matrix.axis, "recent");
  assert.equal(zero.matrix.points[0]?.y, 0);
  assert.equal(zero.inquiry, 0);
  assert.equal(zero.inquiryTag, "assumption");

  const blank = libraryDashboard({
    measured: measuredFrom(spainLookup({ keyword: "cargador", monthlySearches: null })),
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(blank.keywordCount, 1);
  assert.equal(blank.emptyReason, "none");
  assert.equal(blank.monthlyMedian, null);
  assert.equal(blank.inquiry, null);
  assert.equal(blank.inquiryTag, "unknown");
  assert.equal(blank.leadBasis, null);
  assert.equal(blank.matrix.points.length, 0);
  assert.equal(blank.matrix.axis, null);

  const gap = libraryDashboard({
    measured: measuredFrom(spainLookup({
      keyword: "funda rota",
      monthlySearches: 40,
      volumeWindow: {
        months,
        latest: months[1],
        recentAverage: 0,
        missingMonths: [{ year: 2026, month: 9 }],
      },
      cpc: null,
      competition: null,
    })),
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(gap.recentMedian, null);
  assert.equal(gap.keywords[0]?.recentAverage, null);
  assert.notEqual(gap.keywords[0]?.recentAverage, 0);
  assert.equal(gap.monthlyMedian, 40);
  assert.equal(gap.matrix.axis, null);
  assert.equal(gap.matrix.points.length, 0);
  assert.match(matrixAxisCopy(null), /不补 0/);
});

test("category filter drops untagged words, and a catalog name match is not required", () => {
  const usRows = measuredFrom(usVolume);
  assert.equal(LIBRARY_HAS_CATEGORY_TAG, false);
  assert.ok(usRows.some((row) => row.productId));
  assert.equal(keywordsForDashboard(usRows, "US", "all").length, 6);
  assert.equal(keywordsForDashboard(usRows, "US", "kids").length, 0);
  assert.equal(keywordsForDashboard(usRows, "US", "consumer-electronics").length, 0);
  assert.equal(keywordsForDashboard(usRows, "ES", "all").length, 0);

  const kids = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "kids",
    settings,
  });
  assert.equal(kids.keywordCount, 0);
  assert.equal(kids.emptyReason, "no-category-tag");
  assert.equal(kids.marketKeywordCount, 6);
  assert.equal(kids.matrix.points.length, 0);
  assert.equal(kids.sampleBackfill, false);
  assert.match(dashboardEmptyCopy("no-category-tag", kids.marketKeywordCount), /类目标签/);
  assert.match(dashboardEmptyCopy("no-category-tag", kids.marketKeywordCount), /全部类目/);
  assert.equal(kids.markets.every((item) => item.keywordCount === 0), true);

  const electronics = libraryDashboard({
    measured: usRows,
    market: "US",
    category: "consumer-electronics",
    settings,
  });
  assert.equal(electronics.keywordCount, 0);
  assert.equal(electronics.emptyReason, "no-category-tag");
  assert.equal(electronics.monthlyMedian, null);
  assert.equal(electronics.inquiry, null);

  const loose = "usb-c hub extra";
  const withLoose = [
    ...usRows,
    ...measuredFrom(spainLookup({ keyword: loose, monthlySearches: 9, cpc: 0.2 })),
  ];
  const spain = libraryDashboard({
    measured: withLoose,
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(spain.keywordCount, 1);
  assert.equal(spain.keywords[0]?.keyword, loose);
  assert.equal(spain.monthlyMedian, 9);
  assert.equal(spain.catalogMatched, false);
  assert.equal(spain.matrix.axis, "cpc");
  assert.equal(spain.matrix.points[0]?.y, 0.2);
  assert.equal(spain.markets.find((item) => item.marketId === "US")?.keywordCount, 6);

  const spainCategory = libraryDashboard({
    measured: withLoose,
    market: "ES",
    category: "consumer-electronics",
    settings,
  });
  assert.equal(spainCategory.keywordCount, 0);
  assert.equal(spainCategory.emptyReason, "no-category-tag");
  assert.equal(spainCategory.marketKeywordCount, 1);

  const named = libraryDashboard({
    measured: measuredFrom(spainLookup({
      keyword: "magnetic power bank",
      monthlySearches: 12,
      cpc: 0.9,
      competition: "高",
    })),
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(named.keywordCount, 1);
  assert.equal(named.keywords[0]?.keyword, "magnetic power bank");
  assert.equal(named.monthlyMedian, 12);
  assert.equal(named.catalogMatched, false);
  assert.equal(named.opportunityIndex, null);
  const sample = scoreProduct(PRODUCTS.find((item) => item.id === "mag-power-bank")!, "US");
  assert.notEqual(named.monthlyMedian, sample?.signal.monthlySearches);
  assert.notEqual(named.matrix.points[0]?.y, sample?.index);
  assert.ok((sample?.index ?? 0) > 0);

  const namedCategory = libraryDashboard({
    measured: measuredFrom(spainLookup({ keyword: "magnetic power bank", monthlySearches: 12 })),
    market: "ES",
    category: "consumer-electronics",
    settings,
  });
  assert.equal(namedCategory.keywordCount, 0);
});

test("recent volume outranks a period average, a returned zero stays zero, and trend heat is left out", () => {
  const recentMonths = [
    { year: 2026, month: 8, volume: 10 },
    { year: 2026, month: 9, volume: 20 },
    { year: 2026, month: 10, volume: 30 },
  ];
  const rows = [
    ...measuredFrom(spainLookup({
      keyword: "recent low",
      monthlySearches: 100,
      cpc: 1.5,
      volumeWindow: {
        months: recentMonths,
        latest: recentMonths[2],
        recentAverage: 20,
        missingMonths: [],
      },
    })),
    ...measuredFrom(spainLookup({
      keyword: "recent zero",
      monthlySearches: 80,
      cpc: null,
      volumeWindow: {
        months: [
          { year: 2026, month: 8, volume: 0 },
          { year: 2026, month: 9, volume: 0 },
          { year: 2026, month: 10, volume: 0 },
        ],
        latest: { year: 2026, month: 10, volume: 0 },
        recentAverage: 0,
        missingMonths: [],
      },
    })),
    ...measuredFrom(spainLookup({
      keyword: "period only",
      monthlySearches: 5000,
      cpc: null,
    })),
  ];
  const trend = {
    ...rows[0],
    id: "trend-heat",
    keyword: "trend heat",
    origin: "google-trends" as const,
    source: "Google Trends",
    monthlySearches: 99999,
  };
  const view = libraryDashboard({
    measured: [...rows, trend],
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(view.keywordCount, 3);
  assert.deepEqual(view.keywords.map((row) => row.keyword), ["recent low", "recent zero", "period only"]);
  assert.equal(view.keywords[0]?.lead, true);
  assert.equal(view.keywords[1]?.lead, false);
  assert.equal(view.keywords[1]?.recentAverage, 0);
  assert.equal(view.keywords[2]?.recentAverage, null);
  assert.equal(view.leadBasis, "recent");
  assert.equal(view.recentMedian, 10);
  assert.equal(view.matrix.axis, "recent");
  assert.equal(view.matrix.points.find((point) => point.keyword === "recent low")?.y, 20);
  assert.equal(view.matrix.points.find((point) => point.keyword === "period only"), undefined);
  assert.equal(view.matrix.omitted, 1);
  assert.equal(view.opportunityIndex, null);
  assert.notEqual(view.monthlyMedian, 99999);
});

test("competition is only a measured band, and the dashboard page does not fall back to catalog scores", () => {
  const bands = ["低", "中", "高"] as const;
  const rows = bands.map((competition, index) => measuredFrom(spainLookup({
    keyword: `band ${competition}`,
    monthlySearches: (index + 1) * 10,
    competition,
    cpc: null,
  }))).flat();
  const view = libraryDashboard({
    measured: rows,
    market: "ES",
    category: "all",
    settings,
  });
  assert.equal(view.matrix.axis, "competition");
  assert.deepEqual(
    view.matrix.points.map((point) => [point.keyword, point.y]),
    [
      ["band 高", 2],
      ["band 中", 1],
      ["band 低", 0],
    ],
  );
  assert.equal(view.matrix.opportunityIndex, null);
  assert.equal(view.opportunityIndex, null);
  assert.equal(view.highIntentShare, null);
  assert.deepEqual(view.competition, { low: 1, mid: 1, high: 1 });
  assert.match(matrixAxisCopy("competition"), /不是机会指数/);
  assert.equal(view.keywords.find((row) => row.lead)?.keyword, "band 高");

  const dashboard = readFileSync(join(dir, "../components/dashboard.tsx"), "utf8");
  const measured = readFileSync(join(dir, "../components/measured-dashboard.tsx"), "utf8");
  const matrix = readFileSync(join(dir, "../components/keyword-matrix.tsx"), "utf8");
  const library = readFileSync(join(dir, "dashboard-library.ts"), "utf8");
  for (const source of [dashboard, measured, matrix, library]) {
    assert.equal(source.includes("scoreProduct"), false);
    assert.equal(source.includes("demandScore"), false);
    assert.equal(source.includes("marketSignal"), false);
    assert.equal(source.includes('from "./catalog"') || source.includes('from "@/lib/catalog"'), false);
  }
  assert.equal(dashboard.includes("OpportunityMatrix"), false);
  assert.equal(measured.includes("主推单品"), false);
  assert.equal(measured.includes("对得上"), false);
  assert.match(measured, /实测词排序/);
  assert.match(measured, /主推词/);
  assert.match(measured, /假设询盘粗算/);
});
