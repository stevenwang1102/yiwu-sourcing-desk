import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCTS } from "../catalog";
import { mergeMeasuredKeywords } from "../desk/shared-merge";
import { PICK_SERP_CAP, VOLUME_KEYWORD_CAP } from "./constants";
import { clearLookupCache } from "./cache";
import { displayableImageUrl, normalizeSerp, readItemImageUrl, readListedPrice } from "./normalize";
import {
  PICK_BROWSE_REJECTION,
  buildRecommendations,
  canReusePickBrowser,
  countHotKeywords,
  knownOrUnknown,
  listedPriceText,
  listingsForSerp,
  measuredHeat,
  parsePickRequest,
  pickBillPreview,
  pickInputKey,
  PICK_CACHE_VERSION,
  salesLabel,
  selectSerpKeywords,
  selectVolumeKeywords,
  type PickRecommendation,
} from "./pick";
import { executePick } from "./pick-run";
import { shouldAutoWriteLookup } from "./library-write";
import { pickVolumeWrite } from "./pick-write";
import type { DfsKeywordRow, DfsLookupResponse, DfsSerpResponse } from "./types";
import { emptyVolumeWindow } from "./volume-window";

const dir = dirname(fileURLToPath(import.meta.url));
const PASSWORD = "desk-test-password";
const GOTO = "https://www.google.com/goto?url=https%3A%2F%2Fshop.example%2Fearbuds";
const MARKETPLACE = "https://shop.example/earbuds";

function row(patch: Partial<DfsKeywordRow> = {}): DfsKeywordRow {
  return {
    keyword: "earbuds",
    monthlySearches: null,
    volumeWindow: emptyVolumeWindow(),
    competition: null,
    competitionIndex: null,
    cpc: null,
    bidLow: null,
    bidHigh: null,
    bidCurrency: null,
    trendIndex: null,
    roleLabel: null,
    note: null,
    ...patch,
  };
}

function windowFrom(points: Array<{ year: number; month: number; volume: number }>) {
  const months = [...points].sort((a, b) => a.year - b.year || a.month - b.month);
  return {
    months,
    latest: months[months.length - 1] ?? null,
    recentAverage: null,
    missingMonths: [] as Array<{ year: number; month: number }>,
  };
}

function serp(patch: Partial<DfsSerpResponse> = {}): DfsSerpResponse {
  return {
    ok: true,
    keyword: "earbuds",
    marketId: "UA",
    locationCode: 2804,
    locationLabel: "乌克兰",
    languageCode: "uk",
    languageLabel: "乌克兰语",
    device: "desktop",
    depth: 10,
    organicSlots: Array.from({ length: 10 }, () => null),
    extraOrganic: [],
    unrankedOrganic: [],
    paid: [],
    featured: [],
    products: [],
    paidTruncated: false,
    itemTypes: [],
    ignoredTypes: [],
    seResultsCount: null,
    checkUrl: null,
    observedAt: null,
    returnedKeyword: null,
    returnedLocationCode: 2804,
    spell: null,
    reused: false,
    reuseNote: null,
    cost: 0.002,
    charged: true,
    message: "",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    cacheKey: "serp-test",
    ...patch,
  };
}

function volumeLookup(rows: DfsKeywordRow[], patch: Partial<DfsLookupResponse> = {}): DfsLookupResponse {
  return {
    ok: true,
    mode: "volume",
    modeLabel: "搜索量",
    channel: "Google Ads 搜索量",
    marketId: "UA",
    locationCode: 2804,
    locationLabel: "乌克兰",
    languageCode: "uk",
    languageLabel: "乌克兰语",
    keywords: rows.map((item) => item.keyword),
    rows,
    truncated: false,
    receivedCount: rows.length,
    reused: false,
    reuseNote: null,
    cost: 0.05,
    charged: true,
    message: "完成",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    cacheKey: "volume-test",
    ...patch,
  };
}

function envelope(result: unknown, cost = 0.05, code = 20000) {
  return {
    status_code: code,
    status_message: code === 20000 ? "Ok." : "Error.",
    cost,
    tasks: [{ status_code: code, status_message: "Ok.", cost, result }],
  };
}

test("heat uses the 3-month average, then the latest month, then the period average, and a zero does not fall through", () => {
  const recent = measuredHeat(row({
    monthlySearches: 500,
    volumeWindow: {
      months: [
        { year: 2026, month: 1, volume: 0 },
        { year: 2026, month: 2, volume: 0 },
        { year: 2026, month: 3, volume: 0 },
      ],
      latest: { year: 2026, month: 3, volume: 0 },
      recentAverage: 0,
      missingMonths: [],
    },
  }));
  assert.deepEqual(recent, { score: 0, basis: "近3月均" });

  const gap = measuredHeat(row({
    monthlySearches: 80,
    volumeWindow: windowFrom([
      { year: 2026, month: 1, volume: 10 },
      { year: 2026, month: 3, volume: 30 },
    ]),
  }));
  assert.equal(gap?.basis, "最近月份");
  assert.equal(gap?.score, 30);

  const averageOnly = measuredHeat(row({ monthlySearches: 0 }));
  assert.deepEqual(averageOnly, { score: 0, basis: "月均" });
  assert.equal(measuredHeat(row()), null);
  assert.equal(knownOrUnknown(null), "未知");
  assert.equal(knownOrUnknown(0).includes("0"), true);
  assert.notEqual(knownOrUnknown(0), "未知");
  assert.equal(salesLabel(null), "未知");
});

test("a seed keeps only stronger idea words inside the volume cap, and exact heat skips zeros", () => {
  const ideas = [
    row({ keyword: "weak", monthlySearches: 0 }),
    row({ keyword: "unknown heat", monthlySearches: null }),
    ...Array.from({ length: 25 }, (_, index) => row({ keyword: `idea ${index}`, monthlySearches: index + 1 })),
  ];
  const selected = selectVolumeKeywords("earbuds", ideas, (keyword) => keyword !== "idea 3");
  assert.equal(selected.length, VOLUME_KEYWORD_CAP);
  assert.equal(selected[0], "earbuds");
  assert.equal(selected.includes("weak"), false);
  assert.equal(selected.includes("unknown heat"), false);
  assert.equal(selected.includes("idea 3"), false);
  assert.equal(selected.includes("idea 24"), true);
  assert.equal(selected.includes("idea 1"), false);

  const measured = [
    row({ keyword: "zero", monthlySearches: 0 }),
    row({ keyword: "missing", monthlySearches: null }),
    ...Array.from({ length: 6 }, (_, index) => row({ keyword: `hot ${index}`, monthlySearches: index + 1 })),
  ];
  assert.equal(countHotKeywords(measured), 6);
  assert.deepEqual(selectSerpKeywords(measured), ["hot 5", "hot 4", "hot 3", "hot 2", "hot 1"]);
  assert.equal(selectSerpKeywords(measured).length, PICK_SERP_CAP);
});

test("shopping titles win, goto links stay, sales stay unknown, and the sample catalog is not a source", () => {
  const normalized = normalizeSerp([{
    item_types: ["shopping", "organic", "popular_products"],
    items: [
      {
        type: "shopping",
        title: "Shopping",
        items: [
          {
            type: "shopping_element",
            title: "Acme Wireless Earbuds",
            url: GOTO,
            marketplace_url: MARKETPLACE,
            domain: "www.google.com",
            price: { current: 19.99, currency: "USD" },
            image_url: "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:acme",
          },
        ],
      },
      {
        type: "organic",
        rank_group: 1,
        title: PRODUCTS[0]?.nameZh,
        url: "https://catalog.example/should-not-win",
        domain: "catalog.example",
      },
      {
        type: "popular_products",
        title: "Popular products",
        items: [{ type: "popular_products_element", title: "Second Card", seller: "Shop" }],
      },
    ],
  }]);
  assert.equal(normalized.products.some((item) => item.title === "Shopping"), false);
  assert.equal(normalized.products[0]?.url, GOTO);
  assert.equal(normalized.products[0]?.domain, "www.google.com");
  assert.equal(normalized.products[0]?.imageUrl, "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:acme");
  assert.equal(normalized.products[1]?.imageUrl, null);
  assert.equal(normalized.products[0]?.listedPrice?.amount, 19.99);
  assert.equal(normalized.products[0]?.listedPrice?.currency, "USD");
  assert.equal(normalized.products[0]?.listedPrice?.displayed, null);
  assert.equal(normalized.products[1]?.listedPrice, null);
  assert.equal(JSON.stringify(normalized.products).includes(MARKETPLACE), false);
  assert.equal(normalized.organicSlots[0]?.title, PRODUCTS[0]?.nameZh);
  assert.equal(normalized.ignoredTypes.includes("shopping"), true);

  const bare = normalizeSerp([{
    items: [{ type: "shopping_element", title: "Bare Link", url: "https://shop.example/a" }],
  }]);
  assert.equal(bare.products[0]?.domain, null);
  assert.equal(bare.products[0]?.url, "https://shop.example/a");

  const volume = volumeLookup([
    row({
      keyword: "earbuds",
      monthlySearches: 12,
      cpc: 0.4,
      competition: "中",
      competitionIndex: 20,
      volumeWindow: {
        months: [
          { year: 2026, month: 1, volume: 4 },
          { year: 2026, month: 3, volume: 0 },
        ],
        latest: { year: 2026, month: 3, volume: 0 },
        recentAverage: 999,
        missingMonths: [],
      },
    }),
  ]);
  const response = serp({
    products: normalized.products,
    organicSlots: normalized.organicSlots,
  });
  const built = buildRecommendations(volume, [response]);
  assert.equal(built.recommendations.length, 1);
  assert.equal(built.recommendations[0]?.title, "Acme Wireless Earbuds");
  assert.equal(built.recommendations[0]?.url, GOTO);
  assert.equal(built.recommendations[0]?.domain, "www.google.com");
  assert.equal(built.recommendations[0]?.imageUrl, "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:acme");
  assert.equal(built.recommendations[0]?.sales, null);
  assert.equal(built.recommendations[0]?.recentAverage, null);
  assert.deepEqual(built.recommendations[0]?.missingMonths, [{ year: 2026, month: 2 }]);
  assert.equal(built.recommendations[0]?.latestMonth?.volume, 0);
  assert.equal(built.recommendations[0]?.monthlySearches, 12);
  assert.deepEqual(built.recommendations[0]?.sources, [
    "DataForSEO Google Ads 搜索量 实测",
    "DataForSEO SERP / Shopping 需核实",
  ]);
  assert.equal(built.recommendations.some((item) => item.title === PRODUCTS[0]?.nameZh), false);
  assert.equal(built.recommendations[0]?.listedPrice?.amount, 19.99);
  assert.equal(listedPriceText(built.recommendations[0]?.listedPrice), "19.99 USD");
  assert.equal(built.recommendations[0]?.sales, null);
  assert.equal(JSON.stringify(built.recommendations).includes("999"), false);
  assert.equal("productId" in (built.recommendations[0] as PickRecommendation), false);

  const organicOnly = listingsForSerp(serp({
    organicSlots: [
      { kind: "organic", position: 1, rankAbsolute: 1, title: "Listing One", url: GOTO, domain: "www.google.com", description: null, imageUrl: null, listedPrice: null },
      ...Array.from({ length: 9 }, () => null),
    ],
    paid: [{ kind: "paid", position: 1, rankAbsolute: 1, title: "Ad Not A Product", url: "https://ads.example/", domain: null, description: null, imageUrl: null, listedPrice: null }],
  }));
  assert.equal(organicOnly.fromProducts, false);
  assert.equal(organicOnly.listings[0]?.kind, "organic");
  assert.equal(organicOnly.listings[0]?.url, GOTO);
  assert.equal(organicOnly.listings.some((item) => item.title === "Ad Not A Product"), false);
  const organicRecs = buildRecommendations(volume, [serp({
    organicSlots: organicOnly.listings.length
      ? [
        { kind: "organic", position: 1, rankAbsolute: 1, title: organicOnly.listings[0]!.title, url: GOTO, domain: "www.google.com", description: null, imageUrl: "https://cdn.example/listing.jpg", listedPrice: null },
        ...Array.from({ length: 9 }, () => null),
      ]
      : [],
  })]);
  assert.equal(organicRecs.recommendations[0]?.sources[1], "DataForSEO SERP / 搜索列表 需核实");
  assert.equal(organicRecs.recommendations[0]?.sales, null);
  assert.equal(organicRecs.recommendations[0]?.url, GOTO);
  assert.equal(organicRecs.recommendations[0]?.imageUrl, "https://cdn.example/listing.jpg");

  const empty = buildRecommendations(volumeLookup([]), []);
  assert.deepEqual(empty.recommendations, []);
  const noSerp = buildRecommendations(volume, [serp()]);
  assert.deepEqual(noSerp.recommendations, []);
  assert.match(noSerp.notes.join(""), /没有用目录补款/);
});

test("a recommendation image comes only from a displayable image field", () => {
  const photo = "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:buds";
  const withPhoto = normalizeSerp([{
    items: [{
      type: "shopping_element",
      title: "With photo",
      url: GOTO,
      image_url: photo,
      marketplace_url: MARKETPLACE,
    }],
  }]);
  assert.equal(withPhoto.products[0]?.imageUrl, photo);
  assert.equal(withPhoto.products[0]?.url, GOTO);

  const redirectImage = normalizeSerp([{
    items: [{
      type: "popular_products_element",
      title: "Redirect picture",
      image_url: `${GOTO}&img=1`,
      images: [{ url: "https://shop.example/product", image_url: photo }],
    }],
  }]);
  assert.equal(redirectImage.products[0]?.imageUrl, photo);
  assert.equal(JSON.stringify(redirectImage.products).includes("shop.example/product"), false);

  const sharper = normalizeSerp([{
    items: [{
      type: "popular_products_element",
      title: "Sharper photo",
      image_url: photo,
      images: [{
        type: "images_element",
        url: "https://cdn.example/earbuds-large.jpg",
        image_url: "https://api.dataforseo.com/cdn/i/earbuds-small.jpg",
      }],
    }],
  }]);
  assert.equal(sharper.products[0]?.imageUrl, "https://cdn.example/earbuds-large.jpg");
  assert.notEqual(sharper.products[0]?.imageUrl, photo);

  const viewer = readItemImageUrl({
    title: "Viewer",
    url: "https://cdn.example/real-page",
    image_url: "https://www.google.com/imgres?imgurl=https%3A%2F%2Fshop.example%2Fphoto.jpg",
  });
  assert.equal(viewer, "https://shop.example/photo.jpg");
  assert.equal(displayableImageUrl("https://www.google.com/imgres?imgurl=https%3A%2F%2Fshop.example%2Fphoto.jpg"), "https://shop.example/photo.jpg");
  assert.equal(displayableImageUrl("https://www.google.com/goto?url=https%3A%2F%2Fshop.example%2Fphoto.jpg"), null);
  assert.equal(readItemImageUrl({ title: "Listing", url: GOTO }), null);
  assert.equal(displayableImageUrl("//encrypted-tbn0.gstatic.com/shopping?q=tbn:rel"), "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:rel");
  assert.equal(displayableImageUrl("https://www.googleadservices.com/pagead/aclk?sa=l"), null);

  const organic = normalizeSerp([{
    items: [{
      type: "organic",
      rank_group: 1,
      title: PRODUCTS[0]?.nameZh,
      url: GOTO,
      domain: "www.google.com",
      images: [
        { url: "https://catalog.example/page", image_url: "https://cdn.example/thumb.jpg" },
      ],
    }],
  }]);
  assert.equal(organic.organicSlots[0]?.url, GOTO);
  assert.equal(organic.organicSlots[0]?.imageUrl, "https://cdn.example/thumb.jpg");
  assert.notEqual(organic.organicSlots[0]?.imageUrl, organic.organicSlots[0]?.url);

  const noImage = normalizeSerp([{
    items: [{
      type: "organic",
      rank_group: 1,
      title: "No photo",
      url: "https://cdn.example/product.jpg",
      domain: "cdn.example",
    }],
  }]);
  assert.equal(noImage.organicSlots[0]?.imageUrl, null);
  assert.equal(noImage.organicSlots[0]?.url, "https://cdn.example/product.jpg");

  const built = buildRecommendations(volumeLookup([row({ keyword: "earbuds", monthlySearches: 3 })]), [
    serp({ products: withPhoto.products, keyword: "earbuds" }),
    serp({ keyword: "case", organicSlots: noImage.organicSlots }),
  ]);
  assert.equal(built.recommendations[0]?.imageUrl, photo);
  assert.equal(built.recommendations[0]?.sales, null);
  assert.equal(built.recommendations[0]?.sources[1], "DataForSEO SERP / Shopping 需核实");
  assert.equal(built.recommendations.some((item) => item.imageUrl === "https://cdn.example/product.jpg"), false);
  assert.equal(JSON.stringify(built.recommendations).includes(PRODUCTS[0]?.nameZh ?? "磁吸"), false);
});

test("a listed price is the search result's own price string, and a missing price stays unknown", () => {
  assert.equal(readListedPrice({ price: { current: 0, currency: "USD" } }), null);
  assert.equal(readListedPrice({ price: { regular: 40, currency: "USD" } }), null);
  assert.equal(listedPriceText(null), "未知");
  const european = readListedPrice({ price: { current: 12.5, currency: "EUR", displayed_price: "€12,50" } });
  assert.equal(european?.amount, 12.5);
  assert.equal(european?.currency, "EUR");
  assert.equal(listedPriceText(european), "€12,50");
  const organic = normalizeSerp([{
    items: [{
      type: "organic",
      rank_group: 1,
      title: PRODUCTS[0]?.nameZh,
      url: GOTO,
      domain: "www.google.com",
      price: { current: 88, currency: "JPY", displayed_price: "¥88" },
    }],
  }]);
  assert.equal(organic.organicSlots[0]?.url, GOTO);
  assert.equal(organic.organicSlots[0]?.listedPrice?.displayed, "¥88");
  assert.equal(listedPriceText(organic.organicSlots[0]?.listedPrice), "¥88");
  const bare = normalizeSerp([{
    items: [{ type: "organic", rank_group: 1, title: "No price", url: "https://shop.example/item", domain: "shop.example" }],
  }]);
  assert.equal(bare.organicSlots[0]?.listedPrice, null);
  assert.equal(listedPriceText(bare.organicSlots[0]?.listedPrice), "未知");
  assert.equal(JSON.stringify(bare.organicSlots).includes(String(PRODUCTS[0]?.priceUsd[0])), false);
});

test("a saved regular result has no photo, and the advanced item keeps its own thumbnail and goto link", () => {
  const saved = JSON.parse(readFileSync(join(dir, "../desk/seed/dfs-3c-serp.json"), "utf8")) as DfsSerpResponse;
  const plain = buildRecommendations(volumeLookup([row({ keyword: "usb-c hub", monthlySearches: 40 })]), [{
    ...saved,
    products: saved.products ?? [],
    organicSlots: saved.organicSlots.map((item) => item ? { ...item, imageUrl: item.imageUrl ?? null } : item),
  }]);
  assert.equal(plain.recommendations.length > 0, true);
  assert.equal(plain.recommendations.every((item) => item.imageUrl == null), true);
  assert.match(plain.recommendations[0]?.url ?? "", /google\.com\/goto/);
  assert.equal(plain.recommendations[0]?.sales, null);

  const thumb = "https://api.dataforseo.com/cdn/i/usb-hub.jpg";
  const advanced = normalizeSerp([{
    item_types: ["shopping", "popular_products", "organic", "images"],
    items: [
      {
        type: "shopping",
        title: "Shopping",
        items: [{
          type: "shopping_element",
          title: "Hub without a picture",
          url: "https://www.google.com/goto?url=shopping-token",
          source: "Shop",
        }],
      },
      {
        type: "images",
        title: "Images",
        items: [{
          type: "images_element",
          alt: "Unrelated pack",
          url: "https://images.example/unrelated.jpg",
          image_url: "https://api.dataforseo.com/cdn/i/unrelated.jpg",
        }],
      },
      {
        type: "organic",
        rank_group: 1,
        title: saved.organicSlots[0]?.title,
        url: saved.organicSlots[0]?.url,
        domain: "google.com",
        description: saved.organicSlots[0]?.description,
        images: [{
          type: "images_element",
          alt: saved.organicSlots[0]?.title,
          url: "https://merchant.example/hub",
          image_url: thumb,
        }],
      },
      {
        type: "popular_products",
        title: "Popular products",
        items: [{
          type: "popular_products_element",
          title: "Anker hub",
          url: "https://www.google.com/goto?url=popular-token",
          domain: "google.com",
          seller: "Anker",
          image_url: "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:hub",
        }],
      },
    ],
  }]);
  assert.equal(advanced.organicSlots[0]?.imageUrl, thumb);
  assert.equal(advanced.organicSlots[0]?.url, saved.organicSlots[0]?.url);
  assert.equal(advanced.products[0]?.title, "Hub without a picture");
  assert.equal(advanced.products[0]?.imageUrl, null);
  assert.equal(advanced.products[1]?.imageUrl, "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:hub");
  assert.equal(JSON.stringify(advanced.organicSlots).includes("unrelated"), false);
  const shown = listingsForSerp(serp({
    products: advanced.products,
    organicSlots: advanced.organicSlots,
  }));
  assert.equal(shown.listings[0]?.title, "Anker hub");
  assert.equal(shown.listings[0]?.imageUrl, "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:hub");
  assert.equal(shown.listings.some((item) => item.title === "Hub without a picture"), false);
  assert.equal(shown.listings.some((item) => item.imageUrl?.includes("unrelated")), false);

  const onlyImagelessShopping = listingsForSerp(serp({
    products: advanced.products.filter((item) => item.title === "Hub without a picture"),
    organicSlots: advanced.organicSlots,
  }));
  assert.equal(onlyImagelessShopping.listings[0]?.title, saved.organicSlots[0]?.title);
  assert.equal(onlyImagelessShopping.listings[0]?.imageUrl, thumb);
  assert.equal(onlyImagelessShopping.listings[0]?.url, saved.organicSlots[0]?.url);

  const fresh = pickInputKey("exact", 2804, "uk", ["earbuds"]);
  assert.equal(fresh.startsWith(`pick|${PICK_CACHE_VERSION}|`), true);
  assert.equal(canReusePickBrowser({
    savedAt: "2026-12-04T02:00:00.000Z",
    cacheKey: "pick|exact|2804|uk|earbuds",
  }, fresh, Date.parse("2026-12-04T03:00:00.000Z")), false);
});

test("opening the page does not schedule a billed pick, and the copy keeps sources and unknown sales", () => {
  const screen = readFileSync(join(dir, "../../components/pick-screen.tsx"), "utf8");
  const page = readFileSync(join(dir, "../../app/pick/page.tsx"), "utf8");
  const route = readFileSync(join(dir, "../../app/api/dataforseo/pick/route.ts"), "utf8");
  const pick = readFileSync(join(dir, "pick.ts"), "utf8");
  const run = readFileSync(join(dir, "pick-run.ts"), "utf8");
  const effectStart = screen.indexOf("useEffect(() => {");
  const effectEnd = screen.indexOf("}, []);", effectStart);
  const effect = screen.slice(effectStart, effectEnd);
  assert.match(effect, /\/api\/dataforseo\/status/);
  assert.equal(effect.includes("/api/dataforseo/pick"), false);
  assert.equal(effect.includes("saveDfsMeasured"), false);
  assert.equal(effect.includes("pickVolumeWrite"), false);
  assert.equal(page.includes("fetch"), false);
  assert.equal(page.includes("dataforseo"), false);
  assert.equal(route.slice(route.indexOf("export async function GET")).includes("runPick"), false);
  assert.match(route, /PICK_BROWSE_REJECTION/);
  assert.equal(PICK_BROWSE_REJECTION.ok, false);
  assert.match(PICK_BROWSE_REJECTION.message, /不会向 DataForSEO 查词或查搜索结果/);
  assert.equal(screen.includes("热销"), false);
  assert.equal(screen.includes("getProduct"), false);
  assert.equal(screen.includes("recommendFor"), false);
  assert.equal(screen.includes("matchProductId"), false);
  assert.equal(screen.includes("@/lib/catalog"), false);
  assert.match(screen, /开始选品（会计费）/);
  assert.match(screen, /重新请求（会计费）/);
  assert.match(screen, /无图/);
  assert.match(screen, /加上主图之前/);
  assert.match(screen, /h-80 w-80/);
  assert.match(screen, /object-contain/);
  assert.match(screen, /参考标价/);
  assert.equal(screen.includes("object-cover"), false);
  assert.equal(screen.includes("unsplash"), false);
  assert.equal(screen.includes("picsum"), false);
  assert.equal(pick.includes("unsplash"), false);
  assert.equal(screen.includes("?? \"en\""), false);
  assert.equal(screen.includes("|| \"en\""), false);
  assert.match(screen, /setLanguageCode\(next\.languageCode\)/);
  assert.equal(pick.includes("catalog"), false);
  assert.equal(pick.includes("matchProductId"), false);
  assert.equal(run.includes("catalog"), false);
  assert.equal(run.includes("matchProductId"), false);
  assert.equal(pickBillPreview("exact").maxSteps, 1 + PICK_SERP_CAP);
  assert.equal(pickBillPreview("seed").maxSteps, 2 + PICK_SERP_CAP);
  assert.match(pickBillPreview("seed").lines.join(""), /关键词建议/);
  assert.match(pickBillPreview("seed").lines.join(""), /趋势热度不当成搜索量/);
});

test("language is taken from the request and is not rewritten to English", () => {
  const missing = parsePickRequest({ kind: "seed", marketId: "UA", text: "навушники" });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.message, /不会自动改成英语/);
  const ukraine = parsePickRequest({ kind: "exact", marketId: "UA", languageCode: "uk", text: "навушники" });
  assert.equal(ukraine.ok, true);
  if (!ukraine.ok) return;
  assert.equal(ukraine.value.languageCode, "uk");
  assert.equal(ukraine.value.locationCode, 2804);
  assert.notEqual(ukraine.value.locationCode, 2826);
  assert.equal(ukraine.value.languageLabel.includes("乌克兰"), true);
  const britain = parsePickRequest({ kind: "exact", marketId: "UK", languageCode: "en", text: "earbuds" });
  assert.equal(britain.ok, true);
  if (!britain.ok) return;
  assert.equal(britain.value.locationCode, 2826);
  assert.equal(britain.value.languageCode, "en");
  const tooMany = parsePickRequest({
    kind: "exact",
    marketId: "UA",
    languageCode: "uk",
    text: Array.from({ length: 21 }, (_, index) => `word${index}`).join("\n"),
  });
  assert.equal(tooMany.ok, false);
});

test("a seed run expands, measures, recommends, and writes volume; exact words skip expansion; empty volume invents nothing", async () => {
  clearLookupCache();
  const calls: { url: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const raw = typeof init?.body === "string" ? JSON.parse(init.body) as Array<Record<string, unknown>> : [];
    calls.push({ url, body: raw });
    const task = raw[0] ?? {};
    if (url.endsWith("/v3/keywords_data/google_ads/keywords_for_keywords/live")) {
      assert.equal(task.language_code, "uk");
      assert.equal(task.location_code, 2804);
      return Response.json(envelope([
        { keyword: "earbuds!", search_volume: 999 },
        { keyword: "cheap earbuds", search_volume: 0, cpc: 0.1 },
        { keyword: "earbuds review", search_volume: null },
        { keyword: "wireless earbuds", search_volume: 40, cpc: 0.3 },
        { keyword: "earbuds", search_volume: 10 },
      ], 0.02));
    }
    if (url.endsWith("/v3/keywords_data/google_ads/search_volume/live")) {
      assert.equal(task.language_code, "uk");
      assert.equal(task.location_code, 2804);
      assert.equal(task.search_partners, false);
      const words = task.keywords as string[];
      assert.equal(words.includes("earbuds!"), false);
      assert.equal(words.includes("cheap earbuds"), false);
      assert.equal(words.includes("earbuds review"), false);
      assert.deepEqual([...words].sort(), ["earbuds", "wireless earbuds"]);
      return Response.json(envelope([
        {
          keyword: "earbuds",
          search_volume: 12,
          cpc: 0.4,
          competition: "MEDIUM",
          competition_index: 20,
          monthly_searches: [
            { year: 2026, month: 1, search_volume: 4 },
            { year: 2026, month: 3, search_volume: 6 },
          ],
        },
        {
          keyword: "wireless earbuds",
          search_volume: 40,
          cpc: 0.8,
          competition: "HIGH",
          monthly_searches: [
            { year: 2026, month: 1, search_volume: 10 },
            { year: 2026, month: 2, search_volume: 0 },
            { year: 2026, month: 3, search_volume: 40 },
          ],
        },
      ], 0.05));
    }
    if (url.endsWith("/v3/serp/google/organic/live/advanced")) {
      assert.equal(task.language_code, "uk");
      assert.equal(task.location_code, 2804);
      assert.equal(task.device, "desktop");
      assert.equal(task.depth, 10);
      if (task.keyword === "wireless earbuds") {
        return Response.json(envelope([{
          keyword: "wireless earbuds",
          language_code: "uk",
          location_code: 2804,
          item_types: ["shopping", "organic"],
          items: [
            {
              type: "shopping",
              title: "Shopping",
              items: [{
                type: "shopping_element",
                title: "Acme Wireless Earbuds",
                url: GOTO,
                marketplace_url: MARKETPLACE,
                domain: "www.google.com",
                price: { current: 19.99 },
                image_url: "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:acme",
              }],
            },
            {
              type: "organic",
              rank_group: 1,
              title: PRODUCTS[0]?.nameEn,
              url: "https://catalog.example/power",
              domain: "catalog.example",
            },
          ],
        }], 0.002));
      }
      return Response.json(envelope([{
        keyword: task.keyword,
        language_code: "uk",
        location_code: 2804,
        item_types: ["organic"],
        items: [{
          type: "organic",
          rank_group: 1,
          title: "Search listing",
          url: "https://www.google.com/goto?url=https%3A%2F%2Fother.example%2Fitem",
          domain: "www.google.com",
          images: [{
            type: "images_element",
            alt: "Search listing",
            url: "https://other.example/item",
            image_url: "https://api.dataforseo.com/cdn/i/earbuds.jpg",
          }],
        }],
      }], 0.002));
    }
    throw new Error(`unexpected ${url}`);
  };
  const options = {
    login: "pick-seed",
    password: PASSWORD,
    fetchImpl,
    now: () => Date.parse("2026-12-04T00:00:00.000Z"),
  };
  const seed = await executePick({ kind: "seed", marketId: "UA", languageCode: "uk", text: "earbuds" }, options);
  assert.equal(seed.body.ok, true);
  if (!seed.body.ok) return;
  assert.deepEqual(calls.map((call) => call.url.replace("https://api.dataforseo.com", "")), [
    "/v3/keywords_data/google_ads/keywords_for_keywords/live",
    "/v3/keywords_data/google_ads/search_volume/live",
    "/v3/serp/google/organic/live/advanced",
    "/v3/serp/google/organic/live/advanced",
  ]);
  assert.equal(calls.filter((call) => call.url.includes("related_keywords") || call.url.includes("google_trends")).length, 0);
  assert.deepEqual(seed.body.expandedKeywords, ["wireless earbuds"]);
  assert.equal(seed.body.languageCode, "uk");
  assert.notEqual(seed.body.languageCode, "en");
  assert.equal(seed.body.serpKeywords[0], "wireless earbuds");
  assert.equal(seed.body.serpKeywords.includes("cheap earbuds"), false);
  const shopping = seed.body.recommendations.find((item) => item.keyword === "wireless earbuds");
  assert.equal(shopping?.title, "Acme Wireless Earbuds");
  assert.equal(shopping?.url, GOTO);
  assert.equal(shopping?.imageUrl, "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:acme");
  assert.notEqual(shopping?.url, MARKETPLACE);
  assert.equal(shopping?.domain, "www.google.com");
  assert.equal(shopping?.sales, null);
  assert.equal(shopping?.recentAverage, 17);
  assert.deepEqual(shopping?.sources, [
    "DataForSEO Google Ads 搜索量 实测",
    "DataForSEO SERP / Shopping 需核实",
  ]);
  assert.equal(seed.body.recommendations.some((item) => item.title === PRODUCTS[0]?.nameZh || item.title === PRODUCTS[0]?.nameEn), false);
  assert.equal(shopping?.listedPrice?.amount, 19.99);
  assert.equal(shopping?.listedPrice?.displayed, null);
  assert.equal(shopping?.sales, null);
  const listing = seed.body.recommendations.find((item) => item.keyword === "earbuds");
  assert.equal(listing?.listedPrice, null);
  assert.equal(listing?.listingKind, "organic");
  assert.equal(listing?.imageUrl, "https://api.dataforseo.com/cdn/i/earbuds.jpg");
  assert.equal(listing?.url, "https://www.google.com/goto?url=https%3A%2F%2Fother.example%2Fitem");
  assert.equal(listing?.recentAverage, null);
  assert.equal(listing?.latestMonth?.volume, 6);
  assert.deepEqual(listing?.missingMonths, [{ year: 2026, month: 2 }]);
  assert.equal(listing?.sources[1], "DataForSEO SERP / 搜索列表 需核实");
  const gap = seed.body.heat.find((item) => item.keyword === "earbuds");
  assert.equal(gap?.recentAverage, null);
  assert.equal(gap?.heatBasis, "最近月份");
  assert.equal(gap?.heat, 6);
  const hot = seed.body.heat.find((item) => item.keyword === "wireless earbuds");
  assert.equal(hot?.recentAverage, 17);
  assert.equal(hot?.monthlySearches, 40);
  assert.equal(seed.body.volume.rows.find((item) => item.keyword === "wireless earbuds")?.volumeWindow.months[1]?.volume, 0);
  assert.equal(hot?.serpCalled, true);
  assert.equal(seed.body.serpTier, "advanced");
  assert.equal(seed.body.chargedSteps, 4);
  assert.equal(JSON.stringify(seed.body).includes(PASSWORD), false);

  const write = pickVolumeWrite(seed.body);
  assert.equal(write.write, true);
  assert.equal(write.drafts.length, 2);
  assert.equal(write.drafts.every((item) => item.source.includes("搜索量")), true);
  assert.equal(write.drafts.some((item) => item.source.includes("关键词建议")), false);
  const gapped = write.drafts.find((item) => item.keyword === "earbuds");
  assert.equal(gapped?.monthlySearches, 12);
  assert.equal(gapped?.recentAverage, null);
  assert.equal(gapped?.latestMonth?.volume, 6);
  assert.equal(gapped?.monthlySeries?.some((point) => point.month === 2), false);
  const merged = mergeMeasuredKeywords([], write.drafts, null);
  const again = mergeMeasuredKeywords(merged.rows, write.drafts, null);
  assert.equal(again.counts.added, 0);
  assert.equal(again.rows.length, 2);
  assert.equal(again.rows.find((item) => item.keyword === "earbuds")?.recentAverage, null);
  assert.equal(shouldAutoWriteLookup("page-open", { ok: true, mode: "volume", rowCount: seed.body.volume.rows.length }), false);
  const keptZero = write.drafts.find((item) => item.keyword === "wireless earbuds");
  assert.equal(keptZero?.monthlySeries?.[1]?.volume, 0);
  assert.equal(keptZero?.recentAverage, 17);

  const repeat = await executePick({ kind: "seed", marketId: "UA", languageCode: "uk", text: "earbuds" }, options);
  assert.equal(calls.length, 4);
  assert.equal(repeat.body.ok && repeat.body.reusedSteps, 4);
  assert.equal(repeat.body.ok && repeat.body.chargedSteps, 0);
  const refreshed = await executePick({ kind: "seed", marketId: "UA", languageCode: "uk", text: "earbuds", refresh: true }, options);
  assert.equal(calls.length, 8);
  assert.equal(refreshed.body.ok && refreshed.body.chargedSteps, 4);

  const beforeExact = calls.length;
  const exact = await executePick({ kind: "exact", marketId: "UA", languageCode: "uk", text: "earbuds\nwireless earbuds" }, {
    ...options,
    login: "pick-exact",
  });
  assert.equal(exact.body.ok, true);
  if (!exact.body.ok) return;
  const exactCalls = calls.slice(beforeExact);
  assert.equal(exactCalls.some((call) => call.url.includes("keywords_for_keywords")), false);
  assert.equal(exactCalls[0]?.url.endsWith("/search_volume/live"), true);
  assert.equal(exact.body.expandedKeywords.length, 0);
  assert.equal(exact.body.ideasRowCount, null);
  assert.equal(exact.body.recommendations.length > 0, true);
  assert.equal(exact.body.recommendations.every((item) => item.sales === null), true);

  const beforeEmpty = calls.length;
  const emptyFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push({ url, body: null });
    if (url.endsWith("/search_volume/live")) {
      return Response.json(envelope(null, 0.05, 40102));
    }
    throw new Error(`empty run should not call ${url}`);
  };
  const empty = await executePick({ kind: "exact", marketId: "UA", languageCode: "uk", text: "earbuds" }, {
    login: "pick-empty",
    password: PASSWORD,
    fetchImpl: emptyFetch,
    now: () => Date.parse("2026-12-04T01:00:00.000Z"),
  });
  assert.equal(empty.body.ok, true);
  if (!empty.body.ok) return;
  assert.equal(calls.length, beforeEmpty + 1);
  assert.deepEqual(empty.body.recommendations, []);
  assert.equal(empty.body.serpKeywords.length, 0);
  assert.match(empty.body.message, /没有用起步目录补商品/);
  assert.equal(pickVolumeWrite(empty.body).write, false);
  assert.equal(JSON.stringify(empty.body.recommendations).includes(PRODUCTS[0]?.nameZh ?? "磁吸"), false);

  const beforeBad = calls.length;
  const rejected = await executePick({ kind: "exact", marketId: "UA", text: "earbuds" }, {
    login: "pick-lang",
    password: PASSWORD,
    fetchImpl: emptyFetch,
  });
  assert.equal(rejected.body.ok, false);
  if (!rejected.body.ok) assert.match(rejected.body.message, /不会自动改成英语/);
  assert.equal(calls.length, beforeBad);
  const unconfigured = await executePick({ kind: "seed", marketId: "UA", languageCode: "uk", text: "earbuds" }, {
    login: "pick-lang",
    password: null,
    fetchImpl: emptyFetch,
  });
  assert.equal(unconfigured.body.ok, false);
  assert.equal(calls.length, beforeBad);

  const stopped = await executePick({ kind: "seed", marketId: "ES", languageCode: "es", text: "auriculares" }, {
    login: "pick-stop",
    password: PASSWORD,
    fetchImpl: async (input) => {
      calls.push({ url: String(input), body: null });
      if (String(input).includes("keywords_for_keywords")) {
        return Response.json({ status_code: 40100, status_message: "Unauthorized." }, { status: 401 });
      }
      throw new Error("volume or serp ran after ideas failed");
    },
  });
  assert.equal(stopped.body.ok, false);
  if (!stopped.body.ok) {
    assert.equal(stopped.body.stage, "ideas");
    assert.equal("recommendations" in stopped.body, false);
  }
});
