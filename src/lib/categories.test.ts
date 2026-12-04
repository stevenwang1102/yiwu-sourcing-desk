import assert from "node:assert/strict";
import test from "node:test";
import { PRODUCTS } from "./catalog";
import {
  BUILTIN_CATEGORY_IDS,
  addCustomCategory,
  categoryLabel,
  cleanCategoryName,
  enabledCategories,
  migrateCategoryId,
  migrateSavedCategoryState,
  normalizeCategoryNames,
  normalizeCustomCategories,
  normalizeEnabledCategories,
  normalizeWorkspaceCategory,
  removeCustomCategory,
  renameCategory,
  setCategoryEnabled,
} from "./categories";
import { matchProductId } from "./match-product";
import { CATEGORIES, DEFAULT_SETTINGS } from "./markets";
import { recommendFor } from "./recommend";
import { trendBoard } from "./trends";
import type { Inquiry, Settings } from "./types";

const OFFICIAL_NAMES = [
  "日用百货",
  "工艺饰品",
  "节庆婚礼",
  "母婴",
  "玩具童车",
  "美妆",
  "个护家清",
  "办公文具",
  "钟表眼镜",
  "服装内衣",
  "鞋袜",
  "文体",
  "汽车用品",
  "针织纺织",
  "宠物园艺",
  "箱包",
  "配件包装",
  "数码电器",
  "建材家居",
  "五金工具",
  "电工电气",
  "厨卫",
  "食品",
  "全球商品",
];

const EXPECTED_COUNTS: Record<string, number> = {
  "consumer-electronics": 9,
  "automotive-accessories": 1,
  "personal-home-care": 6,
  "beauty-makeup": 1,
  "shoes-socks": 2,
  "sports-entertainment": 2,
  "daily-necessities": 5,
  "kitchen-bath": 4,
  "knitting-textiles": 2,
  "building-materials-home-decor": 1,
  kids: 10,
  seasonal: 7,
};

function inquiry(category: string): Omit<Inquiry, "id" | "createdAt" | "sampleCase"> {
  return {
    title: "测试",
    customer: "",
    market: "US",
    category,
    requirements: "测试需求",
    priceMin: null,
    priceMax: null,
    moq: null,
    certs: [],
    buyerType: "进口批发商",
    notes: "",
  };
}

function must<T extends { ok: true }>(result: T | { ok: false; message: string }): T {
  if (!result.ok) throw new Error(result.message);
  return result;
}

test("built-in categories are the 24 official ones, and starter SKUs are remapped one by one", () => {
  assert.deepEqual(BUILTIN_CATEGORY_IDS, CATEGORIES.map((item) => item.id));
  assert.deepEqual(CATEGORIES.map((item) => item.name), OFFICIAL_NAMES);
  assert.equal(CATEGORIES.some((item) => item.name === "采购代理" || item.name === "未归类"), false);
  assert.deepEqual(DEFAULT_SETTINGS.categories, BUILTIN_CATEGORY_IDS);
  assert.equal(PRODUCTS.length, 50);
  const counts = Object.fromEntries(BUILTIN_CATEGORY_IDS.map((id) => [id, PRODUCTS.filter((product) => product.category === id).length]));
  for (const [id, count] of Object.entries(EXPECTED_COUNTS)) assert.equal(counts[id], count, id);
  for (const id of BUILTIN_CATEGORY_IDS) {
    if (!(id in EXPECTED_COUNTS)) assert.equal(counts[id], 0, id);
  }
  assert.equal(PRODUCTS.find((item) => item.id === "mag-power-bank")?.category, "consumer-electronics");
  assert.equal(PRODUCTS.find((item) => item.id === "car-mount")?.category, "automotive-accessories");
  assert.equal(PRODUCTS.find((item) => item.id === "red-light-panel")?.category, "beauty-makeup");
  assert.equal(PRODUCTS.find((item) => item.id === "massage-gun")?.category, "personal-home-care");
  assert.equal(PRODUCTS.find((item) => item.id === "compression-socks")?.category, "shoes-socks");
  assert.equal(PRODUCTS.find((item) => item.id === "foam-roller")?.category, "sports-entertainment");
  assert.equal(PRODUCTS.find((item) => item.id === "silicone-tools")?.category, "kitchen-bath");
  assert.equal(PRODUCTS.find((item) => item.id === "knit-throw")?.category, "knitting-textiles");
  assert.equal(PRODUCTS.find((item) => item.id === "led-strip")?.category, "building-materials-home-decor");
  assert.equal(PRODUCTS.find((item) => item.id === "mood-lamp")?.category, "daily-necessities");
  assert.equal(matchProductId("magnetic power bank"), "mag-power-bank");
  assert.equal(matchProductId("usb-c hub"), "usbc-hub");
  assert.deepEqual(
    enabledCategories(DEFAULT_SETTINGS).map((item) => item.name),
    OFFICIAL_NAMES,
  );
});

test("the old five category ids migrate, and a custom subset does not turn every new category on", () => {
  const full = migrateSavedCategoryState({
    categories: ["3c", "wellness", "home", "kids", "funny", "c-pet", "c-dup"],
    categoryNames: { kids: "儿童玩具", home: "生活馆", "3c": "3C 数码" },
    customCategories: [{ id: "c-pet", name: "宠物周边" }, { id: "seasonal", name: "重复官方" }, { id: "c-dup", name: "日用百货" }],
  });
  assert.deepEqual(full.categories, [...BUILTIN_CATEGORY_IDS, "c-pet"]);
  assert.deepEqual(full.categoryNames, { "daily-necessities": "生活馆" });
  assert.deepEqual(full.customCategories, [{ id: "c-pet", name: "宠物周边" }]);

  const subset = migrateSavedCategoryState({
    categories: ["home", "c-pet"],
    categoryNames: { wellness: "康复护理" },
    customCategories: [{ id: "c-pet", name: "宠物周边" }],
  });
  assert.deepEqual(subset.categories, ["daily-necessities", "c-pet"]);
  assert.deepEqual(subset.categoryNames, { "personal-home-care": "康复护理" });
  assert.equal(migrateCategoryId("funny"), "seasonal");
  assert.equal(normalizeWorkspaceCategory(migrateCategoryId("funny"), subset.categories), "all");
  assert.equal(normalizeWorkspaceCategory("kids", ["kids"]), "kids");
  assert.deepEqual(normalizeCustomCategories(undefined), []);
  assert.deepEqual(normalizeCategoryNames(undefined), {});
  assert.deepEqual(normalizeEnabledCategories(["nope"], []), BUILTIN_CATEGORY_IDS);
});

test("a custom category can be added, renamed, disabled, and removed without touching the catalog", () => {
  const added = must(addCustomCategory(DEFAULT_SETTINGS, " 宠物周边 ", "c-pet"));
  assert.equal(categoryLabel(added.settings, "c-pet"), "宠物周边");
  assert.equal(added.settings.categories.includes("c-pet"), true);
  assert.equal(recommendFor(inquiry("c-pet")).length, 0);
  const board = trendBoard([], "US", "c-pet", { enabled: ["c-pet"] });
  assert.equal(board.week.length, 0);
  assert.equal(board.sampleBackfill, false);
  assert.equal(board.rising.length, 0);
  assert.equal(board.seasonal.length, 0);
  assert.equal(board.fresh.length, 0);

  const renamed = must(renameCategory(added.settings, "c-pet", "宠物小件"));
  assert.equal(categoryLabel(renamed.settings, "c-pet"), "宠物小件");
  const off = must(setCategoryEnabled(renamed.settings, "c-pet", false));
  assert.equal(enabledCategories(off.settings).some((item) => item.id === "c-pet"), false);
  const removed = must(removeCustomCategory(off.settings, "c-pet"));
  assert.equal(removed.settings.customCategories.length, 0);
  assert.equal(PRODUCTS.length, 50);
});

test("built-in categories can be renamed and disabled, and cannot be deleted", () => {
  const renamed = must(renameCategory(DEFAULT_SETTINGS, "daily-necessities", "家居日用"));
  assert.equal(categoryLabel(renamed.settings, "daily-necessities"), "家居日用");
  assert.equal(PRODUCTS.filter((product) => product.category === "daily-necessities").length, 5);
  const restored = must(renameCategory(renamed.settings, "daily-necessities", "日用百货"));
  assert.deepEqual(restored.settings.categoryNames, {});

  const blocked = removeCustomCategory(DEFAULT_SETTINGS, "kids");
  assert.equal(blocked.ok, false);

  let settings: Settings = DEFAULT_SETTINGS;
  for (const id of BUILTIN_CATEGORY_IDS.slice(1)) {
    settings = must(setCategoryEnabled(settings, id, false)).settings;
  }
  const last = setCategoryEnabled(settings, BUILTIN_CATEGORY_IDS[0], false);
  assert.equal(last.ok, false);
  assert.deepEqual(settings.categories, [BUILTIN_CATEGORY_IDS[0]]);
  assert.equal(PRODUCTS.filter((product) => product.category === "kids").length, 10);
});

test("custom category names are required, unique, and the last enabled category stays", () => {
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "   ").ok, false);
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "日用百货").ok, false);
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "Mom & Baby").ok, false);
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "全部类目").ok, false);
  assert.equal(cleanCategoryName("  宠物   用品  "), "宠物 用品");

  const added = must(addCustomCategory(DEFAULT_SETTINGS, "宠物周边", "c-pet"));
  let settings = added.settings;
  for (const id of BUILTIN_CATEGORY_IDS) {
    settings = must(setCategoryEnabled(settings, id, false)).settings;
  }
  assert.deepEqual(settings.categories, ["c-pet"]);
  assert.equal(removeCustomCategory(settings, "c-pet").ok, false);
  assert.equal(setCategoryEnabled(settings, "c-pet", false).ok, false);
});

test("filtering to one built-in category does not borrow products from the others", () => {
  const scoped = trendBoard([], "US", "all", { enabled: ["consumer-electronics"] });
  assert.equal(scoped.week.length, 0);
  assert.equal(scoped.rising.length, 0);
  assert.equal(scoped.seasonal.length, 0);
  assert.equal(scoped.fresh.length, 0);
  assert.equal(scoped.sampleBackfill, false);
  assert.equal(scoped.catalogMatched, false);
  assert.ok(recommendFor(inquiry("seasonal")).length > 0);
  assert.equal(recommendFor(inquiry("mom-baby")).length, 0);
});
