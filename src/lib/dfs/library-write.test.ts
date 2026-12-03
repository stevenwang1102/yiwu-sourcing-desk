import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marketIdFromNote, mergeMeasuredKeywords } from "../desk/shared-merge";
import type { MeasuredKeyword } from "../types";
import type { DfsKeywordRow, DfsLookupResponse } from "./types";
import { autoWriteConfirmation, measuredDraftsFromLookup, shouldAutoWriteLookup } from "./library-write";

const dir = dirname(fileURLToPath(import.meta.url));
const usVolume = JSON.parse(readFileSync(join(dir, "../desk/seed/dfs-3c-volume.json"), "utf8")) as DfsLookupResponse;

function row(patch: Partial<DfsKeywordRow> = {}): DfsKeywordRow {
  return {
    keyword: "auriculares",
    monthlySearches: 80,
    volumeWindow: { months: [], latest: null, recentAverage: null, missingMonths: [] },
    competition: "中",
    competitionIndex: 40,
    cpc: 0.5,
    bidLow: 0.2,
    bidHigh: 0.9,
    bidCurrency: "USD",
    trendIndex: null,
    roleLabel: null,
    note: null,
    ...patch,
  };
}

function lookup(patch: Partial<DfsLookupResponse> = {}, keyword: Partial<DfsKeywordRow> = {}): DfsLookupResponse {
  const base = row(keyword);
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
    keywords: [base.keyword],
    truncated: false,
    receivedCount: 1,
    reused: false,
    reuseNote: null,
    cost: 0.05,
    charged: true,
    message: "完成",
    fetchedAt: "2026-12-03T08:00:00.000Z",
    cacheKey: "es-volume",
    ...patch,
    rows: patch.rows ?? [base],
  };
}

test("a finished volume search with rows is written, including a cache hit", () => {
  assert.equal(shouldAutoWriteLookup("search", { ok: true, mode: "volume", rowCount: 2 }), true);
  assert.equal(shouldAutoWriteLookup("search", { ok: true, mode: "ideas", rowCount: 1 }), true);
  assert.equal(shouldAutoWriteLookup("search", { ok: true, mode: "related", rowCount: 4 }), true);
});

test("opening the page, an empty result, an error, or trends does not write", () => {
  const ready = { ok: true, mode: "volume", rowCount: 6 };
  assert.equal(shouldAutoWriteLookup("page-open", ready), false);
  assert.equal(shouldAutoWriteLookup("search", { ok: true, mode: "volume", rowCount: 0 }), false);
  assert.equal(shouldAutoWriteLookup("search", { ok: false, mode: "volume", rowCount: 3 }), false);
  assert.equal(shouldAutoWriteLookup("search", { ok: true, mode: "trends", rowCount: 5 }), false);
  assert.equal(shouldAutoWriteLookup("search", null), false);
});

test("volume rows keep monthly history and a returned 0, and trends are not stored as search volume", () => {
  const months = [
    { year: 2026, month: 8, volume: 10 },
    { year: 2026, month: 9, volume: 0 },
    { year: 2026, month: 10, volume: 20 },
  ];
  const saved = measuredDraftsFromLookup(lookup({}, {
    monthlySearches: 0,
    volumeWindow: { months, latest: months[2], recentAverage: 999, missingMonths: [{ year: 2026, month: 1 }] },
  }));
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.monthlySearches, 0);
  assert.equal(saved[0]?.recentAverage, 10);
  assert.equal(saved[0]?.latestMonth?.volume, 20);
  assert.equal(saved[0]?.monthlySeries?.[1]?.volume, 0);
  assert.equal(saved[0]?.marketId, "ES");
  assert.equal(marketIdFromNote(saved[0]?.note ?? ""), "ES");
  assert.equal(JSON.stringify(saved).includes("999"), false);

  const trends = measuredDraftsFromLookup(lookup({
    mode: "trends",
    modeLabel: "趋势热度",
    channel: "Google Trends",
  }, { monthlySearches: 80, trendIndex: 80, cpc: 1.2 }));
  assert.equal(trends[0]?.monthlySearches, null);
  assert.equal(trends[0]?.cpc, null);
  assert.equal(trends[0]?.trendIndex, 80);
  assert.equal(trends[0]?.monthlySeries, null);
});

test("english wording for Spain still belongs to Spain, not the United States", () => {
  const saved = measuredDraftsFromLookup(lookup({
    languageCode: "en",
    languageLabel: "英语",
    locationLabel: "西班牙",
  }));
  assert.equal(marketIdFromNote(saved[0]?.note ?? ""), "ES");
  assert.notEqual(marketIdFromNote(saved[0]?.note ?? ""), "US");
  assert.equal(marketIdFromNote("Google Ads 搜索量 · 英语 / 美国 · 旧记录"), "US");
});

test("writing the same result twice does not duplicate, and a newer local row keeps its monthly series", () => {
  const months = [
    { year: 2026, month: 1, volume: 3 },
    { year: 2026, month: 2, volume: 3 },
    { year: 2026, month: 3, volume: 3 },
  ];
  const response = lookup({}, {
    volumeWindow: { months, latest: months[2], recentAverage: null, missingMonths: [] },
  });
  const first = mergeMeasuredKeywords([], measuredDraftsFromLookup(response), null);
  assert.equal(first.counts.added, 1);
  assert.equal(first.rows[0]?.customerId, null);
  assert.equal(first.rows[0]?.recentAverage, 3);
  assert.equal(first.rows[0]?.monthlySeries?.[1]?.volume, 3);

  const again = mergeMeasuredKeywords(first.rows, measuredDraftsFromLookup(response), "buyer-2");
  assert.equal(again.changed, false);
  assert.equal(again.rows.length, 1);
  assert.equal(again.rows[0]?.customerId, null);
  assert.equal(again.rows[0]?.recentAverage, 3);
  assert.equal(autoWriteConfirmation(again.counts, 1), "这 1 条已在实测词表，没有重复写入。");

  const newerLocal: MeasuredKeyword = {
    ...first.rows[0]!,
    pastedAt: "2026-12-04T00:00:00.000Z",
    monthlySearches: 7,
    monthlySeries: months,
    latestMonth: months[2],
    recentAverage: 3,
    customerId: "buyer-1",
  };
  const kept = mergeMeasuredKeywords([newerLocal], measuredDraftsFromLookup(response), null);
  assert.equal(kept.counts.kept, 1);
  assert.equal(kept.counts.added, 0);
  assert.equal(kept.rows[0]?.monthlySearches, 7);
  assert.equal(kept.rows[0]?.customerId, "buyer-1");
  assert.deepEqual(kept.rows[0]?.monthlySeries, months);
});

test("an older payload without monthlySeries does not wipe a saved series, and a newer one can replace it", () => {
  const months = [
    { year: 2026, month: 8, volume: 4 },
    { year: 2026, month: 9, volume: 4 },
    { year: 2026, month: 10, volume: 4 },
  ];
  const response = lookup({}, {
    volumeWindow: { months, latest: months[2], recentAverage: null, missingMonths: [] },
  });
  const saved = mergeMeasuredKeywords([], measuredDraftsFromLookup(response), "buyer-1");
  const draft = measuredDraftsFromLookup(lookup({ fetchedAt: "2026-12-03T09:00:00.000Z" }, { monthlySearches: 11 }));
  const omitted = { ...draft[0]!, monthlySearches: 11 };
  delete omitted.monthlySeries;
  delete omitted.latestMonth;
  delete omitted.recentAverage;
  delete omitted.recentMissingMonths;
  const preserved = mergeMeasuredKeywords(saved.rows, [omitted], null);
  assert.equal(preserved.counts.updated, 1);
  assert.equal(preserved.rows[0]?.monthlySearches, 11);
  assert.deepEqual(preserved.rows[0]?.monthlySeries, saved.rows[0]?.monthlySeries);
  assert.equal(preserved.rows[0]?.recentAverage, 4);
  assert.equal(preserved.rows[0]?.customerId, "buyer-1");

  const cleared = mergeMeasuredKeywords(preserved.rows, measuredDraftsFromLookup(lookup({
    fetchedAt: "2026-12-03T10:00:00.000Z",
  }, { monthlySearches: 12 })), null);
  assert.equal(cleared.rows[0]?.monthlySearches, 12);
  assert.equal(cleared.rows[0]?.monthlySeries, null);
  assert.equal(cleared.rows[0]?.recentAverage, null);
  assert.equal(cleared.rows[0]?.customerId, "buyer-1");
});

test("ideas stay beside volume rows, and a new row can take the buyer already chosen in the desk", () => {
  const volume = mergeMeasuredKeywords([], measuredDraftsFromLookup(lookup()), "buyer-1");
  const ideas = measuredDraftsFromLookup(lookup({
    mode: "ideas",
    modeLabel: "关键词建议",
    channel: "Google Ads 关键词建议",
    fetchedAt: "2026-12-03T08:05:00.000Z",
  }, { monthlySearches: 15 }));
  const merged = mergeMeasuredKeywords(volume.rows, ideas, "buyer-1");
  assert.equal(merged.counts.added, 1);
  assert.equal(merged.rows.length, 2);
  const volumeRow = merged.rows.find((item) => item.source.includes("搜索量"));
  const ideasRow = merged.rows.find((item) => item.source.includes("关键词建议"));
  assert.equal(volumeRow?.monthlySearches, 80);
  assert.equal(ideasRow?.monthlySearches, 15);
  assert.equal(ideasRow?.customerId, "buyer-1");
  assert.match(autoWriteConfirmation(merged.counts, 1) ?? "", /写入 1 条/);
});

test("the shared United States batch is still a volume draft and is not a Spain row", () => {
  const drafts = measuredDraftsFromLookup(usVolume);
  assert.equal(drafts.length, 6);
  assert.equal(drafts.every((row) => row.marketId === "US" && marketIdFromNote(row.note) === "US"), true);
  assert.equal(drafts.every((row) => row.monthlySeries === null), true);
});
