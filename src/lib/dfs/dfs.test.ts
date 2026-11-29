import assert from "node:assert/strict";
import test from "node:test";
import { clearLookupCache } from "./cache";
import { DFS_MARKETS, presetForDesk } from "./constants";
import { explainDfsFailure } from "./messages";
import { normalizeByMode, normalizeSerp, normalizeTrends, parseAccount } from "./normalize";
import { observationsFromSerp } from "./serp-save";
import { serpStubPayload, serpStubRejected } from "./serp-stub";
import { executeAccount, executeLookup, executeSerp } from "./service";
import type { DfsSerpResponse } from "./types";
import { hasCredentials, parseLookupInput, parseSerpInput } from "./validate";

const LOGIN = "desk-test-login";
const PASSWORD = "desk-test-password";

function envelope(result: unknown, cost = 0.075, code = 20000) {
  return {
    status_code: code,
    status_message: code === 20000 ? "Ok." : "Error.",
    cost,
    tasks: [{ status_code: code, status_message: "Ok.", cost, result }],
  };
}

test("markets map the same way as AnswerThePublic, and the Middle East is two countries", () => {
  const byId = Object.fromEntries(DFS_MARKETS.map((item) => [item.id, item]));
  assert.equal(byId.US.locationCode, 2840);
  assert.equal(byId.US.languageCode, "en");
  assert.equal(byId.UK.locationCode, 2826);
  assert.equal(byId.UK.languageCode, "en");
  assert.equal(byId.DE.locationCode, 2276);
  assert.equal(byId.DE.languageCode, "de");
  assert.equal(byId.AU.locationCode, 2036);
  assert.equal(byId.AU.languageCode, "en");
  assert.equal(byId.AE.locationCode, 2784);
  assert.equal(byId.AE.languageCode, "en");
  assert.equal(byId.SA.locationCode, 2682);
  assert.equal(byId.SA.languageCode, "ar");
  assert.equal(byId.JP.locationCode, 2392);
  assert.equal(byId.JP.languageCode, "ja");
  assert.equal(byId.ES.locationCode, 2724);
  assert.equal(byId.ES.languageCode, "es");
  assert.equal(byId.MX.locationCode, 2484);
  assert.equal(byId.MX.languageCode, "es");
  assert.equal(byId.IT.locationCode, 2380);
  assert.equal(byId.IT.languageCode, "it");
  assert.equal(byId.FR.locationCode, 2250);
  assert.equal(byId.FR.languageCode, "fr");
  assert.equal(byId.PT.locationCode, 2620);
  assert.equal(byId.PT.languageCode, "pt");
  assert.equal(byId.BR.locationCode, 2076);
  assert.equal(byId.BR.languageCode, "pt");
  assert.equal(byId.NL.locationCode, 2528);
  assert.equal(byId.NL.languageCode, "nl");
  assert.equal(byId.PL.locationCode, 2616);
  assert.equal(byId.PL.languageCode, "pl");
  assert.equal(byId.KR.locationCode, 2410);
  assert.equal(byId.KR.languageCode, "ko");
  assert.equal(DFS_MARKETS.some((item) => (item.id as string) === "ME"), false);
  assert.equal(presetForDesk("ME").id, "AE");
  assert.equal(presetForDesk("UK").locationCode, 2826);
  assert.equal(presetForDesk("JP").languageCode, "ja");
  assert.equal(presetForDesk("ES").locationCode, 2724);
  assert.equal(presetForDesk("MX").languageCode, "es");
  assert.equal(presetForDesk("KR").languageCode, "ko");
  assert.equal(presetForDesk("KR").locationCode, 2410);
});

test("lookup input rejects anything that would fan out or leave the mapped markets", () => {
  const base = { mode: "volume", marketId: "US", languageCode: "en", text: "silicone utensil" };
  assert.equal(parseLookupInput(base).ok, true);
  assert.equal(parseLookupInput({ ...base, text: "" }).ok, false);
  assert.match(parseLookupInput({ ...base, marketId: "ME" }).ok ? "" : (parseLookupInput({ ...base, marketId: "ME" }) as { message: string }).message, /阿联酋/);
  const many = Array.from({ length: 21 }, (_, index) => `word${index}`).join("\n");
  assert.match((parseLookupInput({ ...base, text: many }) as { message: string }).message, /20/);
  assert.match((parseLookupInput({ ...base, mode: "ideas", text: "cup, mug" }) as { message: string }).message, /一个/);
  assert.match((parseLookupInput({ ...base, text: "cup 😀" }) as { message: string }).message, /符号/);
  const shirt = parseLookupInput({ ...base, text: "men's t-shirt" });
  assert.equal(shirt.ok, true);
  const japan = parseLookupInput({ mode: "volume", marketId: "JP", languageCode: "ja", text: "ワイヤレスイヤホン" });
  assert.equal(japan.ok, true);
  const germany = parseLookupInput({ mode: "related", marketId: "DE", languageCode: "de", text: "Küchenhelfer" });
  assert.equal(germany.ok, true);
  const same = parseLookupInput({ ...base, text: "Foo, foo" });
  assert.equal(same.ok && same.value.keywords.length, 1);
});

test("measured numbers stay as returned, blanks stay null, and a later month is not averaged in", () => {
  const normalized = normalizeByMode("volume", [
    {
      keyword: "silicone utensil",
      search_volume: 100,
      cpc: 1.2,
      competition: "LOW",
      competition_index: 20,
      low_top_of_page_bid: 0.4,
      high_top_of_page_bid: 1.1,
      monthly_searches: [
        { year: 2025, month: 1, search_volume: 80 },
        { year: 2026, month: 10, search_volume: 50 },
      ],
    },
    { keyword: "empty metric", search_volume: null, cpc: null, competition: null, low_top_of_page_bid: null },
    { keyword: "zero metric", search_volume: 0, cpc: 0, competition: "HIGH" },
    { keyword: "negative", search_volume: -5, cpc: -1 },
  ], ["silicone utensil", "empty metric", "zero metric", "negative", "not returned"]);
  const byKeyword = Object.fromEntries(normalized.rows.map((row) => [row.keyword, row]));
  assert.equal(byKeyword["silicone utensil"].monthlySearches, 100);
  assert.equal(byKeyword["silicone utensil"].cpc, 1.2);
  assert.equal(byKeyword["silicone utensil"].competition, "低");
  assert.equal(byKeyword["silicone utensil"].bidLow, 0.4);
  assert.equal(byKeyword["silicone utensil"].bidCurrency, "USD");
  assert.match(byKeyword["silicone utensil"].note ?? "", /2026-10/);
  assert.match(byKeyword["silicone utensil"].note ?? "", /50/);
  assert.equal(byKeyword["empty metric"].monthlySearches, null);
  assert.equal(byKeyword["empty metric"].cpc, null);
  assert.equal(byKeyword["empty metric"].bidCurrency, null);
  assert.equal(byKeyword["zero metric"].monthlySearches, 0);
  assert.equal(byKeyword["zero metric"].cpc, 0);
  assert.equal(byKeyword["zero metric"].competition, "高");
  assert.equal(byKeyword.negative.monthlySearches, null);
  assert.equal(byKeyword.negative.cpc, null);
  assert.deepEqual(normalized.missing, ["not returned"]);
  assert.equal("not returned" in byKeyword, false);
});

test("ideas keep the highest volumes and do not turn null into zero", () => {
  const rows = Array.from({ length: 81 }, (_, index) => ({ keyword: `idea ${index}`, search_volume: index === 80 ? null : index }));
  const normalized = normalizeByMode("ideas", rows, ["seed"]);
  assert.equal(normalized.receivedCount, 81);
  assert.equal(normalized.truncated, true);
  assert.equal(normalized.rows.length, 80);
  assert.equal(normalized.rows[0].monthlySearches, 79);
  assert.equal(normalized.rows.at(-1)?.monthlySearches, 0);
  assert.equal(normalized.rows.some((row) => row.keyword === "idea 80"), false);
});

test("related keywords read keyword info and ignore clickstream fill-ins", () => {
  const normalized = normalizeByMode("related", [{
    seed_keyword_data: { keyword: "phone", keyword_info: { search_volume: 10, cpc: null, competition_level: "MEDIUM" } },
    items: [{
      keyword_data: {
        keyword: "phone case",
        keyword_info: { search_volume: null, cpc: 0.5 },
        clickstream_keyword_info: { search_volume: 999 },
      },
    }],
  }], ["phone"]);
  const byKeyword = Object.fromEntries(normalized.rows.map((row) => [row.keyword, row]));
  assert.equal(byKeyword.phone.monthlySearches, 10);
  assert.equal(byKeyword.phone.cpc, null);
  assert.equal(byKeyword.phone.competition, "中");
  assert.equal(byKeyword["phone case"].monthlySearches, null);
  assert.equal(byKeyword["phone case"].cpc, 0.5);
  assert.equal(JSON.stringify(normalized).includes("999"), false);
});

test("trends keep relative interest out of monthly searches", () => {
  const normalized = normalizeTrends([{
    items: [
      { type: "google_trends_graph", keywords: ["silicone utensil"], averages: [40], data: [{ values: [80] }] },
      {
        type: "google_trends_queries_list",
        data: {
          top: [{ query: "silicone spoon", value: "15" }, { query: "weird", value: "Breakout" }],
          rising: [{ query: "silicone trend", value: "250" }],
        },
      },
    ],
  }], ["silicone utensil"]);
  const byKeyword = Object.fromEntries(normalized.rows.map((row) => [row.keyword, row]));
  assert.equal(byKeyword["silicone utensil"].trendIndex, 40);
  assert.equal(byKeyword["silicone utensil"].monthlySearches, null);
  assert.equal(byKeyword["silicone spoon"].trendIndex, 15);
  assert.equal(byKeyword["silicone spoon"].monthlySearches, null);
  assert.equal(byKeyword.weird.trendIndex, null);
  assert.match(byKeyword.weird.note ?? "", /Breakout/);
  assert.equal(byKeyword["silicone trend"].trendIndex, null);
  assert.equal(byKeyword["silicone trend"].monthlySearches, null);
  assert.match(byKeyword["silicone trend"].note ?? "", /250/);

  const missingAverage = normalizeTrends([{ items: [{ type: "google_trends_graph", keywords: ["solo"], data: [{ values: [80] }] }] }], ["solo"]);
  assert.equal(missingAverage.rows[0].trendIndex, null);
  assert.equal(missingAverage.rows[0].monthlySearches, null);

  const zero = normalizeTrends([{ items: [{ type: "google_trends_graph", keywords: ["quiet"], averages: [0] }] }], ["quiet"]);
  assert.equal(zero.rows[0].trendIndex, 0);
  assert.match(zero.rows[0].note ?? "", /不是补的/);

  const tooHigh = normalizeTrends([{ items: [{ type: "google_trends_graph", keywords: ["hot"], averages: [101] }] }], ["hot"]);
  assert.equal(tooHigh.rows[0].trendIndex, null);
});

test("account view keeps the balance and live price, and drops the login", () => {
  const parsed = parseAccount({
    status_code: 20000,
    tasks: [{
      status_code: 20000,
      result: [{
        login: "should-not-leak@example.com",
        money: { balance: 12.5, total: 100 },
        price: {
          keywords_data: {
            google_ads: {
              search_volume: {
                live: { priority_normal: { cost_type: "per_request", cost: 0.075 } },
                task_post: { priority_normal: { cost: 0.05 } },
              },
            },
            google_trends: { explore: { live: { priority_normal: { cost_type: "per_request", cost: 0.009 } } } },
          },
          dataforseo_labs: { google: { related_keywords: { live: { priority_high: { cost: 1 } } } } },
        },
      }],
    }],
  });
  assert.equal(parsed?.balance, 12.5);
  assert.equal(parsed?.prices.find((item) => item.mode === "volume")?.cost, 0.075);
  assert.equal(parsed?.prices.find((item) => item.mode === "trends")?.cost, 0.009);
  assert.equal(parsed?.prices.find((item) => item.mode === "related")?.cost, null);
  assert.equal(parsed?.prices.find((item) => item.mode === "ideas")?.cost, null);
  assert.equal(JSON.stringify(parsed).includes("should-not-leak"), false);
});

test("plan, auth, billing and rate-limit errors stay in Chinese", () => {
  const auth = explainDfsFailure({ httpStatus: 401, body: { status_code: 40100 }, retryAfterHeader: null });
  assert.match(auth.message, /密码/);
  assert.equal(auth.code, "auth");
  const billing = explainDfsFailure({ httpStatus: 200, body: { status_code: 20000, tasks: [{ status_code: 40210 }] }, retryAfterHeader: null });
  assert.equal(billing.code, "billing");
  assert.match(billing.message, /余额/);
  const rate = explainDfsFailure({ httpStatus: 200, body: { status_code: 40202 }, retryAfterHeader: "30" });
  assert.equal(rate.code, "rate");
  assert.equal(rate.retryAfterSeconds, 30);
  assert.match(rate.message, /频率/);
  const duplicate = explainDfsFailure({ httpStatus: 200, body: { status_code: 40205 }, retryAfterHeader: null });
  assert.equal(duplicate.code, "duplicate");
  assert.match(duplicate.message, /重复/);
  const limit = explainDfsFailure({ httpStatus: 200, body: { status_code: 40203 }, retryAfterHeader: null });
  assert.match(limit.message, /费用上限/);
});

test("credentials need both values and never invent a password", () => {
  assert.equal(hasCredentials(undefined, undefined), null);
  assert.equal(hasCredentials("login", ""), null);
  assert.equal(hasCredentials("  ", "secret"), null);
  assert.deepEqual(hasCredentials(" login ", " secret "), { login: "login", password: "secret" });
});

test("a lookup is one live call, repeats reuse it, and secrets stay out of the result", async () => {
  clearLookupCache();
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const raw = typeof init?.body === "string" ? JSON.parse(init.body) as unknown : null;
    calls.push({ url, method: init?.method ?? "GET", body: raw });
    const authorization = new Headers(init?.headers).get("authorization") ?? "";
    assert.match(authorization, /^Basic /);
    assert.equal(Buffer.from(authorization.slice(6), "base64").toString("utf8"), `${LOGIN}:${PASSWORD}`);
    if (url.endsWith("/v3/keywords_data/google_ads/search_volume/live")) {
      return Response.json(envelope([
        { keyword: "cup", search_volume: null, cpc: null },
        { keyword: "mug", search_volume: 0, cpc: 0.2 },
      ], 0.075));
    }
    return Response.json({ status_code: 40400 }, { status: 404 });
  };
  const options = { login: LOGIN, password: PASSWORD, fetchImpl, now: () => Date.parse("2026-11-26T00:00:00.000Z") };
  const first = await executeLookup({ mode: "volume", marketId: "UK", languageCode: "en", text: "mug\ncup" }, options);
  assert.equal(first.body.ok, true);
  if (!first.body.ok) return;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.match(calls[0].url, /\/v3\/keywords_data\/google_ads\/search_volume\/live$/);
  assert.equal(Array.isArray(calls[0].body) && calls[0].body.length, 1);
  const task = (calls[0].body as Array<Record<string, unknown>>)[0];
  assert.deepEqual(task.keywords, ["cup", "mug"]);
  assert.equal(task.location_code, 2826);
  assert.equal(task.language_code, "en");
  assert.equal(task.search_partners, false);
  assert.equal(first.body.rows.find((row) => row.keyword === "cup")?.monthlySearches, null);
  assert.equal(first.body.rows.find((row) => row.keyword === "mug")?.monthlySearches, 0);
  assert.equal(first.body.charged, true);
  assert.equal(JSON.stringify(first.body).includes(PASSWORD), false);
  assert.equal(JSON.stringify(first.body).includes(LOGIN), false);

  const second = await executeLookup({ mode: "volume", marketId: "UK", languageCode: "en", text: "cup, mug" }, options);
  assert.equal(calls.length, 1);
  assert.equal(second.body.ok && second.body.reused, true);
  assert.equal(second.body.ok && second.body.charged, false);
  assert.match(second.body.ok ? second.body.message : "", /没有再扣/);

  const third = await executeLookup({ mode: "volume", marketId: "UK", languageCode: "en", text: "mug\ncup", refresh: true }, options);
  assert.equal(calls.length, 2);
  assert.equal(third.body.ok && third.body.reused, false);
});

test("each mode hits only its own live endpoint", async () => {
  clearLookupCache();
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push(String(input));
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Array<Record<string, unknown>> : [];
    const task = body[0] ?? {};
    if (String(input).includes("keywords_for_keywords")) {
      assert.deepEqual(task.keywords, ["phone"]);
      assert.equal(body.length, 1);
    }
    if (String(input).includes("related_keywords")) {
      assert.equal(task.keyword, "phone");
      assert.equal(task.depth, 1);
      assert.equal(task.limit, 20);
      assert.equal(task.include_serp_info, false);
      assert.equal("include_clickstream_data" in task, false);
    }
    if (String(input).includes("google_trends")) {
      assert.deepEqual(task.keywords, ["phone"]);
      assert.deepEqual(task.item_types, ["google_trends_graph", "google_trends_queries_list"]);
      assert.equal(task.time_range, "past_12_months");
      assert.equal(task.type, "web");
    }
    if (String(input).includes("related_keywords")) {
      return Response.json(envelope([{ seed_keyword: "phone", items: [] }]));
    }
    if (String(input).includes("google_trends")) {
      return Response.json(envelope([{ items: [{ type: "google_trends_graph", keywords: ["phone"], averages: [12] }] }]));
    }
    return Response.json(envelope([{ keyword: "phone", search_volume: 3, cpc: null }]));
  };
  const options = { login: LOGIN, password: PASSWORD, fetchImpl };
  await executeLookup({ mode: "ideas", marketId: "US", languageCode: "en", text: "phone" }, options);
  await executeLookup({ mode: "related", marketId: "AE", languageCode: "en", text: "phone" }, options);
  await executeLookup({ mode: "trends", marketId: "SA", languageCode: "ar", text: "phone" }, options);
  assert.deepEqual(calls.map((url) => url.replace("https://api.dataforseo.com", "")), [
    "/v3/keywords_data/google_ads/keywords_for_keywords/live",
    "/v3/dataforseo_labs/google/related_keywords/live",
    "/v3/keywords_data/google_trends/explore/live",
  ]);
  const trends = await executeLookup({ mode: "trends", marketId: "SA", languageCode: "ar", text: "phone" }, options);
  assert.equal(calls.length, 3);
  assert.equal(trends.body.ok && trends.body.rows[0]?.trendIndex, 12);
  assert.equal(trends.body.ok && trends.body.rows[0]?.monthlySearches, null);
  assert.equal(trends.body.ok && trends.body.locationCode, 2682);
});

test("missing credentials and invalid input do not call DataForSEO", async () => {
  clearLookupCache();
  let called = 0;
  const fetchImpl: typeof fetch = async () => {
    called += 1;
    return Response.json(envelope([]));
  };
  const missing = await executeLookup({ mode: "volume", marketId: "US", languageCode: "en", text: "cup" }, { login: LOGIN, password: null, fetchImpl });
  assert.equal(missing.body.ok, false);
  if (!missing.body.ok) assert.match(missing.body.message, /DATAFORSEO_LOGIN/);
  assert.equal(called, 0);
  const invalid = await executeLookup({ mode: "volume", marketId: "ME", languageCode: "en", text: "cup" }, { login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(invalid.status, 400);
  assert.equal(called, 0);
  const account = await executeAccount({ login: null, password: null, fetchImpl });
  assert.equal(account.body.ok, false);
  assert.equal(called, 0);
});

test("account status is the free user endpoint and does not create a keyword task", async () => {
  clearLookupCache();
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    calls.push(String(input));
    return Response.json({
      status_code: 20000,
      cost: 0,
      tasks: [{ status_code: 20000, cost: 0, result: [{ login: LOGIN, money: { balance: 0 } }] }],
    });
  };
  const account = await executeAccount({ login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(account.body.ok, true);
  if (account.body.ok) {
    assert.equal(account.body.keywordTask, false);
    assert.equal(account.body.serpTask, false);
    assert.equal(account.body.serp.available, true);
    assert.equal(account.body.serp.device, "desktop");
    assert.equal(account.body.serp.depth, 10);
    assert.equal(account.body.balance, 0);
    assert.match(account.body.note, /没有创建关键字任务/);
    assert.match(account.body.note, /没有发起搜索结果查询/);
  }
  assert.deepEqual(calls, ["https://api.dataforseo.com/v3/appendix/user_data"]);
  assert.equal(JSON.stringify(account.body).includes(LOGIN), false);
  assert.equal(JSON.stringify(account.body).includes(PASSWORD), false);
});

test("serp price reads the live regular tier and ignores the advanced tier", () => {
  const parsed = parseAccount({
    status_code: 20000,
    tasks: [{
      status_code: 20000,
      result: [{
        money: { balance: 3 },
        price: {
          serp: {
            google: {
              organic: {
                live: {
                  regular: { priority_normal: { cost_type: "per_request", cost: 0.002 } },
                  advanced: { priority_normal: { cost: 0.004 } },
                },
              },
            },
          },
        },
      }],
    }],
  });
  assert.equal(parsed?.serpPrice?.cost, 0.002);
  assert.equal(parsed?.serpPrice?.costType, "per_request");
  assert.equal(JSON.stringify(parsed).includes("0.004"), false);
});

test("serp input uses the same market codes and refuses a more expensive query", () => {
  for (const market of DFS_MARKETS) {
    const parsed = parseSerpInput({ marketId: market.id, languageCode: market.languageCode, text: "silicone utensil" });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) continue;
    assert.equal(parsed.value.locationCode, market.locationCode);
    assert.equal(parsed.value.languageCode, market.languageCode);
    assert.equal(parsed.value.device, "desktop");
    assert.equal(parsed.value.depth, 10);
  }
  const middleEast = parseSerpInput({ marketId: "ME", languageCode: "en", text: "cup" });
  assert.equal(middleEast.ok, false);
  if (!middleEast.ok) assert.match(middleEast.message, /阿联酋/);
  const korea = parseSerpInput({ marketId: "KR", languageCode: "ko", text: "무선 이어폰" });
  assert.equal(korea.ok, true);
  if (korea.ok) assert.equal(korea.value.locationCode, 2410);
  const saudi = parseSerpInput({ marketId: "SA", languageCode: "ar", text: "cup" });
  assert.equal(saudi.ok, true);
  if (saudi.ok) assert.equal(saudi.value.locationCode, 2682);
  assert.match((parseSerpInput({ marketId: "US", languageCode: "en", text: "cup, mug" }) as { message: string }).message, /一个/);
  assert.match((parseSerpInput({ marketId: "US", languageCode: "en", text: "site:amazon.com cups" }) as { message: string }).message, /运算符/);
  assert.equal(parseSerpInput({ marketId: "US", languageCode: "en", text: "cup", depth: 100, device: "mobile" }).ok, true);
});

test("serp rows keep only what the API returned", () => {
  const normalized = normalizeSerp([{
    keyword: "cup",
    location_code: 2826,
    language_code: "en",
    check_url: "https://www.google.com/search?q=cup",
    datetime: "2026-11-29 02:00:00 +00:00",
    se_results_count: 1000,
    item_types: ["organic", "people_also_ask", "paid"],
    items: [
      { type: "organic", rank_group: 1, rank_absolute: 1, title: "Cup One", url: "https://one.example/cup", domain: "one.example", description: "A cup" },
      { type: "organic", rank_group: 3, rank_absolute: 4, title: "Cup Three", url: "https://three.example/cup", domain: "three.example" },
      { type: "organic", rank_group: 2, title: null, url: null, domain: null },
      { type: "organic", rank_group: null, title: "No rank", url: "https://norank.example/" },
      { type: "organic", rank_group: 15, title: "Later", url: "https://later.example/" },
      { type: "paid", rank_group: 1, title: "Buy cups", url: "https://ads.example/cup", domain: null },
      { type: "people_also_ask", title: "What is a cup?", url: "https://should-not-appear.example/" },
      { type: "featured_snippet", rank_group: 1, title: "Cup snippet", url: "https://snippet.example/", domain: "snippet.example" },
      { type: "organic", rank_group: 1, title: "Duplicate rank", url: "https://dup.example/" },
    ],
  }]);
  assert.equal(normalized.organicSlots.length, 10);
  assert.equal(normalized.organicSlots[0]?.title, "Cup One");
  assert.equal(normalized.organicSlots[1], null);
  assert.equal(normalized.organicSlots[2]?.title, "Cup Three");
  assert.equal(normalized.organicSlots.slice(3).every((item) => item == null), true);
  assert.equal(normalized.paid.length, 1);
  assert.equal(normalized.paid[0]?.domain, null);
  assert.equal(normalized.paid[0]?.title, "Buy cups");
  assert.equal(normalized.featured[0]?.title, "Cup snippet");
  assert.equal(normalized.featured.some((item) => normalized.organicSlots.includes(item)), false);
  assert.equal(normalized.unrankedOrganic[0]?.title, "No rank");
  assert.equal(normalized.unrankedOrganic[0]?.position, null);
  assert.equal(normalized.extraOrganic.some((item) => item.title === "Duplicate rank"), true);
  assert.equal(normalized.extraOrganic.some((item) => item.title === "Later" && item.position === 15), true);
  assert.equal(normalized.ignoredTypes.includes("people_also_ask"), true);
  assert.equal(JSON.stringify(normalized).includes("should-not-appear"), false);
  assert.equal(normalized.seResultsCount, 1000);
  assert.equal(normalized.checkUrl, "https://www.google.com/search?q=cup");
  assert.equal(normalized.returnedLocationCode, 2826);

  const none = normalizeSerp([{ items: [], item_types: ["organic"] }]);
  assert.equal(none.paid.length, 0);
  assert.equal(none.organicSlots.every((item) => item == null), true);
  assert.equal(none.seResultsCount, null);
});

test("saved serp observations do not invent titles, ranks, or advertisers", () => {
  const normalized = normalizeSerp([{
    items: [
      { type: "organic", rank_group: 1, title: "Cup", url: "https://one.example/", domain: "one.example" },
      { type: "paid", rank_group: 1, title: "Buy", url: "https://ads.example/", domain: null },
      { type: "organic", title: "Unranked", url: "https://norank.example/" },
    ],
  }]);
  const response: DfsSerpResponse = {
    ok: true,
    keyword: "cup",
    marketId: "UK",
    locationCode: 2826,
    locationLabel: "英国",
    languageCode: "en",
    languageLabel: "英语",
    device: "desktop",
    depth: 10,
    ...normalized,
    reused: false,
    reuseNote: null,
    cost: 0.002,
    charged: true,
    message: "",
    fetchedAt: "2026-11-29T00:00:00.000Z",
    cacheKey: "test",
  };
  const rows = observationsFromSerp(response);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.title, "Cup");
  assert.equal(rows[0]?.type, "自然结果");
  assert.equal(rows[1]?.title, "Buy");
  assert.equal(rows[1]?.domain, null);
  assert.equal(rows[1]?.type, "广告");
  assert.equal(rows.some((row) => row.title === "Unranked"), false);
  assert.equal(rows.some((row) => row.title === "ads.example"), false);
  assert.equal(JSON.stringify(rows).includes("未知广告主"), false);
});

test("a serp lookup is one live regular call and does not invent ads", async () => {
  clearLookupCache();
  const calls: { url: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const raw = typeof init?.body === "string" ? JSON.parse(init.body) as unknown : null;
    calls.push({ url, body: raw });
    const authorization = new Headers(init?.headers).get("authorization") ?? "";
    assert.equal(Buffer.from(authorization.slice(6), "base64").toString("utf8"), `${LOGIN}:${PASSWORD}`);
    return Response.json(envelope([{
      keyword: "cup",
      location_code: 2410,
      language_code: "ko",
      datetime: "2026-11-29 03:00:00 +00:00",
      se_results_count: 12,
      item_types: ["organic"],
      items: [
        { type: "organic", rank_group: 1, title: "컵", url: "https://example.kr/cup", domain: "example.kr" },
      ],
    }], 0.002));
  };
  const options = { login: LOGIN, password: PASSWORD, fetchImpl, now: () => Date.parse("2026-11-29T03:00:00.000Z") };
  const first = await executeSerp({ marketId: "KR", languageCode: "ko", text: "컵세트", depth: 100, device: "mobile" }, options);
  assert.equal(first.body.ok, true);
  if (!first.body.ok) return;
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/v3\/serp\/google\/organic\/live\/regular$/);
  const task = (calls[0].body as Array<Record<string, unknown>>)[0];
  assert.equal(Array.isArray(calls[0].body) && calls[0].body.length, 1);
  assert.equal(task.keyword, "컵세트");
  assert.equal(task.location_code, 2410);
  assert.equal(task.language_code, "ko");
  assert.equal(task.device, "desktop");
  assert.equal(task.depth, 10);
  assert.equal("calculate_rectangles" in task, false);
  assert.equal("people_also_ask_click_depth" in task, false);
  assert.equal("max_crawl_pages" in task, false);
  assert.equal(first.body.organicSlots[0]?.title, "컵");
  assert.equal(first.body.organicSlots.filter((item) => item != null).length, 1);
  assert.equal(first.body.organicSlots[1], null);
  assert.deepEqual(first.body.paid, []);
  assert.match(first.body.message, /不能当成这个词没有人投放/);
  assert.match(first.body.message, /不是长期排名/);
  assert.match(first.body.message, /实测/);
  assert.equal(first.body.charged, true);
  assert.equal(first.body.cost, 0.002);
  assert.equal(first.body.device, "desktop");
  assert.equal(first.body.depth, 10);
  assert.equal(JSON.stringify(first.body).includes(PASSWORD), false);
  assert.equal(JSON.stringify(first.body).includes(LOGIN), false);

  const second = await executeSerp({ marketId: "KR", languageCode: "ko", text: "컵세트" }, options);
  assert.equal(calls.length, 1);
  assert.equal(second.body.ok && second.body.reused, true);
  assert.equal(second.body.ok && second.body.charged, false);
  assert.match(second.body.ok ? second.body.message : "", /没有再扣/);

  const third = await executeSerp({ marketId: "KR", languageCode: "ko", text: "컵세트", refresh: true }, options);
  assert.equal(calls.length, 2);
  assert.equal(third.body.ok && third.body.reused, false);
});

test("serp does not call DataForSEO for missing credentials, bad markets, or operators", async () => {
  clearLookupCache();
  let called = 0;
  const fetchImpl: typeof fetch = async () => {
    called += 1;
    return Response.json(envelope([]));
  };
  const missing = await executeSerp({ marketId: "US", languageCode: "en", text: "cup" }, { login: LOGIN, password: null, fetchImpl });
  assert.equal(missing.body.ok, false);
  if (!missing.body.ok) assert.match(missing.body.message, /DATAFORSEO_LOGIN/);
  const invalid = await executeSerp({ marketId: "ME", languageCode: "en", text: "cup" }, { login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(invalid.status, 400);
  const operator = await executeSerp({ marketId: "UK", languageCode: "en", text: "site:example.com" }, { login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(operator.status, 400);
  assert.equal(called, 0);
  assert.equal("rows" in missing.body, false);
  assert.equal("organicSlots" in missing.body, false);
});

test("serp auth failure does not invent organic or ad rows", async () => {
  clearLookupCache();
  const fetchImpl: typeof fetch = async () => Response.json({ status_code: 40100, status_message: "Unauthorized." }, { status: 401 });
  const result = await executeSerp({ marketId: "US", languageCode: "en", text: "cup" }, { login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(result.body.ok, false);
  if (!result.body.ok) {
    assert.equal(result.body.code, "auth");
    assert.equal("organicSlots" in result.body, false);
    assert.equal("paid" in result.body, false);
    assert.equal(JSON.stringify(result.body).includes(PASSWORD), false);
  }
});

test("serp stub reports availability without calling a provider", () => {
  const missing = serpStubPayload(false);
  assert.equal(missing.serpAvailable, false);
  assert.equal(missing.calledProvider, false);
  assert.equal(missing.billing, "disabled");
  assert.match(missing.message, /粘贴/);
  assert.match(missing.message, /不要补行/);
  const ready = serpStubPayload(true);
  assert.equal(ready.serpAvailable, true);
  assert.equal(ready.calledProvider, false);
  assert.match(ready.message, /不会外呼/);
  assert.match(ready.message, /不会扣费/);
  const rejected = serpStubRejected();
  assert.equal(rejected.ok, false);
  assert.equal(rejected.calledProvider, false);
  assert.match(rejected.message, /不会扣费/);
});

test("an auth failure is Chinese and does not invent rows", async () => {
  clearLookupCache();
  const fetchImpl: typeof fetch = async () => Response.json({ status_code: 40100, status_message: "Unauthorized." }, { status: 401 });
  const result = await executeLookup({ mode: "volume", marketId: "US", languageCode: "en", text: "cup" }, { login: LOGIN, password: PASSWORD, fetchImpl });
  assert.equal(result.body.ok, false);
  if (!result.body.ok) {
    assert.equal(result.body.code, "auth");
    assert.match(result.body.message, /密码/);
    assert.equal(JSON.stringify(result.body).includes(PASSWORD), false);
    assert.equal("rows" in result.body, false);
  }
});
