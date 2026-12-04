import assert from "node:assert/strict";
import test from "node:test";
import { historyCaption } from "./dfs/volume-window";
import { formatMetric, inferOrigin, keywordStatus, normalizeMeasured } from "./keyword-origin";

test("origin is inferred from the provider that actually wrote the row", () => {
  assert.equal(inferOrigin("AnswerThePublic · Google"), "answerthepublic");
  assert.equal(inferOrigin("DataForSEO · 搜索量"), "dataforseo");
  assert.equal(inferOrigin("Keyword Planner"), "keyword-planner");
  assert.equal(inferOrigin("Google Trends"), "google-trends");
  assert.equal(inferOrigin("手动录入"), "manual");
  assert.equal(inferOrigin("某份自己的表"), "custom");
});

test("a returned 0 stays 0 and a missing metric stays null", () => {
  assert.equal(formatMetric(0), "0");
  assert.equal(formatMetric(null), "未知");
  assert.equal(formatMetric(undefined), "未知");
  const [row] = normalizeMeasured(
    [
      {
        id: "kw-1",
        keyword: "wholesale kids bath toy",
        monthlySearches: 0,
        competition: "",
        bidLow: null,
        bidHigh: null,
        trendIndex: null,
        cpc: 0,
        source: "DataForSEO · 搜索量",
        customerId: "missing-buyer",
      },
    ],
    new Set(["buyer-1"]),
  );
  assert.equal(row.monthlySearches, 0);
  assert.equal(row.cpc, 0);
  assert.equal(row.bidLow, null);
  assert.equal(row.competition, null);
  assert.equal(row.origin, "dataforseo");
  assert.equal(row.customerId, null);
  assert.equal(keywordStatus(row), "measured");
});

test("older rows keep monthly history unknown, and a missing month is not filled with zero", () => {
  const [legacy, series] = normalizeMeasured(
    [
      { keyword: "legacy word", source: "DataForSEO · 搜索量", monthlySearches: 40, recentAverage: 999 },
      {
        keyword: "with months",
        source: "DataForSEO · 搜索量",
        monthlySearches: 40,
        recentAverage: 999,
        monthlySeries: [
          { year: 2026, month: 1, volume: 0 },
          { year: 2026, month: 2, volume: -4 },
          { year: 2026, month: 3, volume: 9 },
        ],
      },
    ],
    new Set(),
  );
  assert.equal(legacy.monthlySearches, 40);
  assert.equal(legacy.monthlySeries, null);
  assert.equal(legacy.latestMonth, null);
  assert.equal(legacy.recentAverage, null);
  assert.equal(legacy.recentMissingMonths, null);
  assert.equal(historyCaption(legacy), null);
  assert.equal(series.monthlySearches, 40);
  assert.equal(series.monthlySeries?.length, 2);
  assert.equal(series.monthlySeries?.[0]?.volume, 0);
  assert.equal(series.latestMonth?.volume, 9);
  assert.equal(series.recentAverage, null);
  assert.deepEqual(series.recentMissingMonths, [{ year: 2026, month: 2 }]);
  assert.match(historyCaption(series) ?? "", /近3月均未知，缺 2026-02/);
  assert.match(historyCaption(series) ?? "", /2026-01 0/);
  assert.equal(historyCaption(series)?.includes("999"), false);
});

test("a hand-entered word without numbers is unknown, not measured", () => {
  const [row] = normalizeMeasured(
    [{ keyword: "funny gift for office", source: "手动录入", origin: "manual", monthlySearches: null }],
    new Set(),
  );
  assert.equal(row.origin, "manual");
  assert.equal(formatMetric(row.monthlySearches), "未知");
  assert.equal(keywordStatus(row), "unknown");
});
