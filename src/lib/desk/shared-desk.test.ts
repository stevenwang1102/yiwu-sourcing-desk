import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DFS_MEASURED_CAUTION } from "../dfs/measured-save";
import type { DfsLookupResponse, DfsSerpResponse, DfsSerpItem } from "../dfs/types";
import { keywordStatus } from "../keyword-origin";
import { DEFAULT_SETTINGS } from "../markets";
import type { AppState, Inquiry, MeasuredKeyword, SerpRow } from "../types";
import { buildSharedDesk, measuredFromVolume, observationInstant, serpFromResponse } from "./shared-map";
import { marketIdFromNote, mergeSharedDesk, parseSharedDesk, sharedSyncLine } from "./shared-merge";

const dir = dirname(fileURLToPath(import.meta.url));
const volume = JSON.parse(readFileSync(join(dir, "seed/dfs-3c-volume.json"), "utf8")) as DfsLookupResponse;
const serp = JSON.parse(readFileSync(join(dir, "seed/dfs-3c-serp.json"), "utf8")) as DfsSerpResponse;

const EXPECTED = [
  ["charging station", 165000, "低", 28, 1.07, 0.33, 2.57, "desk-charger", "竞争指数 28 · 最近有数据的月份 2026-10 搜索量 135000"],
  ["bluetooth speaker", 135000, "高", 100, 1.22, 0.25, 1.9, "fabric-speaker", "竞争指数 100 · 最近有数据的月份 2026-10 搜索量 135000"],
  ["wireless earbuds", 135000, "高", 73, 1.62, 0.48, 2.95, "tws-earbuds", "竞争指数 73 · 最近有数据的月份 2026-10 搜索量 90500"],
  ["usb-c hub", 14800, "高", 100, 0.64, 0.34, 1.04, "usbc-hub", "竞争指数 100 · 最近有数据的月份 2026-10 搜索量 14800"],
  ["gan charger", 5400, "高", 84, 0.86, 0.15, 0.96, "gan-charger", "竞争指数 84 · 最近有数据的月份 2026-10 搜索量 5400"],
  ["magnetic power bank", 4400, "高", 100, 1.18, 0.28, 2.28, "mag-power-bank", "竞争指数 100 · 最近有数据的月份 2026-10 搜索量 6600"],
] as const;

const INQUIRY: Inquiry = {
  id: "inq-1",
  title: "保留的询盘",
  customer: "Northwind",
  market: "US",
  category: "cat-gift",
  requirements: "",
  priceMin: null,
  priceMax: null,
  moq: null,
  certs: [],
  buyerType: "",
  notes: "",
  createdAt: "2026-11-01T00:00:00.000Z",
  sampleCase: false,
};

function deskState(measured: MeasuredKeyword[] = [], serpRows: SerpRow[] = []): AppState {
  return {
    version: 1,
    settings: {
      ...DEFAULT_SETTINGS,
      companyName: "洲凯测试",
      fxUsdCny: 6.8,
      customCategories: [{ id: "cat-gift", name: "礼品" }],
      categories: ["3c", "cat-gift"],
    },
    workspace: { market: "US", category: "cat-gift", compareIds: ["mag-power-bank"], reportProductIds: [], reportCaseId: "case-1" },
    inquiries: [INQUIRY],
    cases: [{
      id: "case-1",
      createdAt: "2026-11-01T00:00:00.000Z",
      inquiry: INQUIRY,
      results: [],
      selectedProductIds: [],
      note: "保留这条案例",
    }],
    customers: [{ id: "buyer-1", name: "Northwind", createdAt: "2026-11-01T00:00:00.000Z" }],
    assignCustomerId: "buyer-1",
    measured,
    serp: serpRows,
    notes: { "mag-power-bank": "不要清掉这条笔记" },
    checks: { "mag-power-bank": { 认证: { marked: true, note: "问过" } } },
  };
}

function localVolume(patch: Partial<MeasuredKeyword> = {}): MeasuredKeyword {
  return {
    id: "kw-local",
    keyword: "charging station",
    monthlySearches: 1,
    competition: "低",
    bidLow: null,
    bidHigh: null,
    bidCurrency: null,
    trendIndex: null,
    cpc: null,
    source: "DataForSEO · 搜索量",
    origin: "dataforseo",
    customerId: "buyer-1",
    pastedAt: "2026-01-01T00:00:00.000Z",
    productId: "desk-charger",
    note: "Google Ads 搜索量 · 英语 / 美国 · 旧记录",
    ...patch,
  };
}

test("the volume seed maps like a data-desk save and leaves unknown metrics unknown", () => {
  assert.equal(volume.marketId, "US");
  assert.equal(volume.fetchedAt, "2026-12-02T07:07:42.216Z");
  assert.equal(volume.rows.length, 6);
  const rows = measuredFromVolume(volume);
  assert.equal(rows.length, 6);
  for (const [keyword, monthly, competition, index, cpc, low, high, productId, rowNote] of EXPECTED) {
    const row = rows.find((item) => item.keyword === keyword);
    assert.ok(row, keyword);
    assert.equal(row.monthlySearches, monthly);
    assert.equal(row.competition, competition);
    assert.equal(row.cpc, cpc);
    assert.equal(row.bidLow, low);
    assert.equal(row.bidHigh, high);
    assert.equal(row.bidCurrency, "USD");
    assert.equal(row.trendIndex, null);
    assert.equal(row.monthlySeries, null);
    assert.equal(row.latestMonth, null);
    assert.equal(row.recentAverage, null);
    assert.equal(row.recentMissingMonths, null);
    assert.equal(row.origin, "dataforseo");
    assert.equal(row.source, "DataForSEO · 搜索量");
    assert.equal(row.marketId, "US");
    assert.equal(row.pastedAt, "2026-12-02T07:07:42.216Z");
    assert.equal(row.productId, productId);
    assert.equal(marketIdFromNote(row.note), "US");
    assert.equal(keywordStatus({ ...row, origin: "dataforseo" }), "measured");
    const note = [
      "Google Ads 搜索量",
      "英语 / 美国",
      `竞争指数 ${index}`,
      rowNote,
      DFS_MEASURED_CAUTION,
    ].join(" · ");
    assert.equal(row.note, note);
    assert.equal(JSON.stringify(row).includes("\"trendIndex\":0"), false);
  }
  const earbuds = rows.find((row) => row.keyword === "wireless earbuds");
  assert.equal(earbuds?.monthlySearches, 135000);
  assert.match(earbuds?.note ?? "", /90500/);
  const bank = rows.find((row) => row.keyword === "magnetic power bank");
  assert.equal(bank?.monthlySearches, 4400);
  assert.match(bank?.note ?? "", /6600/);
});

test("monthly history is kept on merge, and an older payload does not wipe a newer local series", () => {
  const months = [
    { year: 2026, month: 8, volume: 100 },
    { year: 2026, month: 9, volume: 0 },
    { year: 2026, month: 10, volume: 50 },
  ];
  const withHistory = {
    ...volume,
    rows: [{
      ...volume.rows[0],
      volumeWindow: {
        months,
        latest: months[2],
        recentAverage: 999,
        missingMonths: [{ year: 2026, month: 1 }],
      },
    }],
  } satisfies DfsLookupResponse;
  const mapped = measuredFromVolume(withHistory);
  assert.equal(mapped[0]?.monthlySearches, 165000);
  assert.equal(mapped[0]?.recentAverage, 50);
  assert.equal(mapped[0]?.latestMonth?.volume, 50);
  assert.equal(mapped[0]?.monthlySeries?.[1]?.volume, 0);
  assert.equal(mapped[0]?.recentMissingMonths, null);
  assert.equal(JSON.stringify(mapped).includes("999"), false);

  const payload = buildSharedDesk(withHistory, serp);
  const older = localVolume({ monthlySearches: 1 });
  const updated = mergeSharedDesk(deskState([older]), payload);
  const updatedRow = updated.state.measured.find((item) => item.id === "kw-local");
  assert.equal(updated.counts.measuredUpdated, 1);
  assert.equal(updatedRow?.monthlySearches, 165000);
  assert.equal(updatedRow?.recentAverage, 50);
  assert.equal(updatedRow?.monthlySeries?.[1]?.volume, 0);
  assert.equal(updatedRow?.customerId, "buyer-1");
  const again = mergeSharedDesk(updated.state, payload);
  assert.equal(again.changed, false);
  assert.equal(again.state.measured.find((item) => item.id === "kw-local")?.recentAverage, 50);

  const localSeries = [
    { year: 2026, month: 1, volume: 3 },
    { year: 2026, month: 2, volume: 3 },
    { year: 2026, month: 3, volume: 3 },
  ];
  const newer = localVolume({
    pastedAt: "2026-12-03T00:00:00.000Z",
    monthlySearches: 10,
    monthlySeries: localSeries,
    latestMonth: localSeries[2],
    recentAverage: 3,
    recentMissingMonths: null,
  });
  const kept = mergeSharedDesk(deskState([newer]), payload);
  const keptRow = kept.state.measured.find((item) => item.id === "kw-local");
  assert.equal(kept.counts.measuredKeptLocal, 1);
  assert.equal(keptRow?.monthlySearches, 10);
  assert.equal(keptRow?.recentAverage, 3);
  assert.deepEqual(keptRow?.monthlySeries, localSeries);

  const olderWithSeries = localVolume({
    monthlySeries: localSeries,
    latestMonth: localSeries[2],
    recentAverage: 3,
    recentMissingMonths: null,
  });
  const omitted = parseSharedDesk(JSON.parse(JSON.stringify({
    ok: true,
    measured: [{ ...payload.measured[0], monthlySeries: undefined, recentAverage: 999 }],
    serp: [],
  })));
  assert.ok(omitted);
  assert.equal(omitted.measured[0]?.monthlySeries, undefined);
  const preserved = mergeSharedDesk(deskState([olderWithSeries]), omitted);
  const preservedRow = preserved.state.measured.find((item) => item.id === "kw-local");
  assert.equal(preservedRow?.monthlySearches, 165000);
  assert.deepEqual(preservedRow?.monthlySeries, localSeries);
  assert.equal(preservedRow?.recentAverage, 3);

  const explicit = parseSharedDesk({
    ok: true,
    measured: [{ ...payload.measured[0], monthlySeries: null, recentAverage: 999 }],
    serp: [],
  });
  assert.equal(explicit?.measured[0]?.monthlySeries, null);
  assert.equal(explicit?.measured[0]?.recentAverage, null);
  const cleared = mergeSharedDesk(deskState([olderWithSeries]), explicit!);
  assert.equal(cleared.state.measured.find((item) => item.id === "kw-local")?.monthlySeries, null);
  assert.equal(cleared.state.measured.find((item) => item.id === "kw-local")?.recentAverage, null);

  const gapped = parseSharedDesk({
    ok: true,
    measured: [{
      ...payload.measured[0],
      monthlySeries: [
        { year: 2026, month: 1, volume: 0 },
        { year: 2026, month: 3, volume: 9 },
        { year: 2026, month: 2, volume: -1 },
      ],
      recentAverage: 3,
    }],
    serp: [],
  });
  assert.equal(gapped?.measured.length, 1);
  assert.equal(gapped?.measured[0]?.monthlySearches, 165000);
  assert.equal(gapped?.measured[0]?.recentAverage, null);
  assert.equal(gapped?.measured[0]?.monthlySeries?.[0]?.volume, 0);
  assert.deepEqual(gapped?.measured[0]?.recentMissingMonths, [{ year: 2026, month: 2 }]);
  assert.equal(gapped?.measured[0]?.monthlySeries?.some((point) => point.month === 2), false);
});

test("serp seed keeps the eight organic goto urls and does not invent empty slots or ads", () => {
  assert.equal(serp.paid.length, 0);
  assert.equal(serp.organicSlots[8], null);
  assert.equal(serp.organicSlots[9], null);
  assert.equal(observationInstant(serp.observedAt, serp.fetchedAt), "2026-12-02T07:08:09.000Z");
  const rows = serpFromResponse(serp);
  const slots = serp.organicSlots.filter((item): item is DfsSerpItem => item != null);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((row) => row.position), [1, 2, 3, 4, 5, 6, 7, 8]);
  rows.forEach((row, index) => {
    assert.equal(row.keyword, "usb-c hub");
    assert.equal(row.title, slots[index]?.title);
    assert.equal(row.url, slots[index]?.url);
    assert.match(row.url, /^https:\/\/google\.com\/goto\?/);
    assert.equal(row.domain, "google.com");
    assert.equal(row.type, "自然结果");
    assert.equal(row.source, "DataForSEO · 搜索结果");
    assert.equal(row.marketId, "US");
    assert.equal(row.pastedAt, "2026-12-02T07:08:09.000Z");
    assert.equal(row.productId, "usbc-hub");
  });
  const packed = JSON.stringify(rows);
  assert.equal(packed.includes("没有人投放"), false);
  assert.equal(packed.includes("没有广告"), false);
  assert.equal(rows.some((row) => row.type === "广告"), false);
});

test("merge adds the batch beside existing desk state and a second pass does not duplicate it", () => {
  const payload = buildSharedDesk(volume, serp);
  const other = localVolume({
    id: "kw-other",
    keyword: "funny gift",
    origin: "manual",
    source: "手动录入",
    monthlySearches: null,
    customerId: null,
    note: "手写",
    pastedAt: "2026-11-02T00:00:00.000Z",
  });
  const start = deskState([other], []);
  const first = mergeSharedDesk(start, payload);
  assert.equal(first.changed, true);
  assert.equal(first.counts.measuredAdded, 6);
  assert.equal(first.counts.serpAdded, 8);
  assert.equal(first.state.settings, start.settings);
  assert.equal(first.state.cases, start.cases);
  assert.equal(first.state.notes, start.notes);
  assert.equal(first.state.checks, start.checks);
  assert.equal(first.state.customers, start.customers);
  assert.equal(first.state.assignCustomerId, "buyer-1");
  assert.equal(first.state.workspace.category, "cat-gift");
  assert.equal(first.state.measured.at(-1), other);
  assert.equal(first.state.measured.filter((row) => row.origin === "dataforseo").length, 6);
  assert.equal(first.state.measured.every((row) => row.origin !== "dataforseo" || row.customerId == null), true);
  assert.equal(sharedSyncLine(first.counts), "已并入共享实测 6 条、搜索观察 8 条。");

  const second = mergeSharedDesk(first.state, payload);
  assert.equal(second.changed, false);
  assert.equal(second.state, first.state);
  assert.equal(second.counts.measuredAdded, 0);
  assert.equal(second.counts.serpAdded, 0);
  assert.equal(second.state.measured.length, 7);
  assert.equal(second.state.serp.length, 8);
  assert.equal(sharedSyncLine(second.counts), "共享实测已在词库里。");
});

test("a newer local volume row is kept and an older one takes the shared metrics", () => {
  const payload = buildSharedDesk(volume, serp);
  const newer = localVolume({
    pastedAt: "2026-12-03T00:00:00.000Z",
    monthlySearches: 10,
    note: "Google Ads 搜索量 · 英语 / 美国 · 本地刚改过",
  });
  const kept = mergeSharedDesk(deskState([newer]), payload);
  assert.equal(kept.counts.measuredKeptLocal, 1);
  assert.equal(kept.counts.measuredAdded, 5);
  const keptRow = kept.state.measured.find((row) => row.id === "kw-local");
  assert.equal(keptRow?.monthlySearches, 10);
  assert.equal(keptRow?.note, newer.note);
  assert.equal(kept.state.measured.filter((row) => row.keyword === "charging station").length, 1);

  const older = localVolume({ monthlySearches: 1, customerId: "buyer-1" });
  const updated = mergeSharedDesk(deskState([older]), payload);
  assert.equal(updated.counts.measuredUpdated, 1);
  assert.equal(updated.counts.measuredAdded, 5);
  const row = updated.state.measured.find((item) => item.id === "kw-local");
  assert.equal(row?.monthlySearches, 165000);
  assert.equal(row?.cpc, 1.07);
  assert.equal(row?.trendIndex, null);
  assert.equal(row?.customerId, "buyer-1");
  assert.equal(row?.pastedAt, "2026-12-02T07:07:42.216Z");
  assert.match(row?.note ?? "", /135000/);
  assert.equal(updated.state.settings.companyName, "洲凯测试");
  assert.equal(updated.state.settings.customCategories[0]?.name, "礼品");
});

test("a different origin, market, or DataForSEO mode is not treated as the same volume row", () => {
  const payload = buildSharedDesk(volume, serp);
  const planner = localVolume({
    id: "kw-planner",
    origin: "keyword-planner",
    source: "关键字规划师",
    note: "页首出价是广告出价区间",
    monthlySearches: 99,
  });
  const uk = localVolume({
    id: "kw-uk",
    note: "Google Ads 搜索量 · 英语 / 英国 · 另一市场",
    monthlySearches: 50,
  });
  const trends = localVolume({
    id: "kw-trends",
    source: "DataForSEO · 趋势热度",
    note: "Google Trends · 英语 / 美国",
    monthlySearches: null,
    trendIndex: 40,
    cpc: null,
  });
  const merged = mergeSharedDesk(deskState([planner, uk, trends]), payload);
  assert.equal(merged.state.measured.filter((row) => row.keyword === "charging station").length, 4);
  assert.equal(merged.state.measured.find((row) => row.id === "kw-planner")?.monthlySearches, 99);
  assert.equal(merged.state.measured.find((row) => row.id === "kw-uk")?.monthlySearches, 50);
  assert.equal(merged.state.measured.find((row) => row.id === "kw-trends")?.trendIndex, 40);
  assert.equal(merged.counts.measuredAdded, 6);
});

test("serp dedupe is keyword plus position plus exact url", () => {
  const payload = buildSharedDesk(volume, serp);
  const url = payload.serp[0]?.url ?? "";
  assert.match(url, /goto\?/);
  const newer = {
    id: "serp-local",
    keyword: "usb-c hub",
    position: 1,
    title: "我刚改过的标题",
    url,
    domain: "google.com",
    type: "自然结果",
    source: "DataForSEO · 搜索结果",
    pastedAt: "2026-12-03T00:00:00.000Z",
    productId: "usbc-hub",
  } satisfies SerpRow;
  const kept = mergeSharedDesk(deskState([], [newer]), payload);
  assert.equal(kept.counts.serpKeptLocal, 1);
  assert.equal(kept.counts.serpAdded, 7);
  assert.equal(kept.state.serp.find((row) => row.id === "serp-local")?.title, "我刚改过的标题");
  assert.equal(kept.state.serp.filter((row) => row.position === 1).length, 1);

  const older = { ...newer, pastedAt: "2026-01-01T00:00:00.000Z", title: "旧标题" };
  const updated = mergeSharedDesk(deskState([], [older]), payload);
  assert.equal(updated.counts.serpUpdated, 1);
  assert.equal(updated.state.serp.find((row) => row.id === "serp-local")?.title, payload.serp[0]?.title);
  assert.equal(updated.state.serp.find((row) => row.id === "serp-local")?.url, url);

  const otherUrl = { ...newer, id: "serp-other", url: "https://google.com/goto?url=different", pastedAt: "2026-01-01T00:00:00.000Z" };
  const both = mergeSharedDesk(deskState([], [otherUrl]), payload);
  assert.equal(both.counts.serpAdded, 8);
  assert.equal(both.state.serp.filter((row) => row.position === 1).length, 2);
  assert.equal(both.state.serp.find((row) => row.id === "serp-other")?.url, otherUrl.url);
});

test("a bad shared number is dropped instead of being stored as zero", () => {
  const payload = buildSharedDesk(volume, serp);
  const first = payload.measured[0];
  const second = payload.measured[1];
  const serpRow = payload.serp[0];
  const serpBlank = payload.serp[1];
  assert.ok(first && second && serpRow && serpBlank);
  const good = { ...first, keyword: "zero stays zero", monthlySearches: 0, trendIndex: null };
  const parsed = parseSharedDesk({
    ok: true,
    measured: [good, { ...second, monthlySearches: "165000", trendIndex: "0" }],
    serp: [{ ...serpRow }, { ...serpBlank, url: "" }, null],
  });
  assert.ok(parsed);
  assert.equal(parsed.measured.length, 1);
  assert.equal(parsed.measured[0]?.monthlySearches, 0);
  assert.equal(parsed.measured[0]?.trendIndex, null);
  assert.equal(parsed.serp.length, 1);
  assert.equal(parseSharedDesk(null), null);
  assert.equal(parseSharedDesk({ ok: true, measured: {}, serp: [] }), null);
  const untouched = deskState([localVolume()]);
  assert.equal(mergeSharedDesk(untouched, { ok: true, measured: [], serp: [] }).state, untouched);
});
