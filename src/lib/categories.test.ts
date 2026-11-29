import assert from "node:assert/strict";
import test from "node:test";
import { PRODUCTS } from "./catalog";
import {
  BUILTIN_CATEGORY_IDS,
  addCustomCategory,
  categoryLabel,
  cleanCategoryName,
  enabledCategories,
  normalizeCategoryNames,
  normalizeCustomCategories,
  normalizeEnabledCategories,
  normalizeWorkspaceCategory,
  removeCustomCategory,
  renameCategory,
  setCategoryEnabled,
} from "./categories";
import { DEFAULT_SETTINGS } from "./markets";
import { recommendFor } from "./recommend";
import { trendBoard } from "./trends";
import type { Inquiry, Settings } from "./types";

const BUILTIN_NAMES = ["3C 数码", "大健康", "家居", "儿童玩具", "搞怪趣味"];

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

test("the starter catalog stays ten products in each built-in category", () => {
  assert.deepEqual(BUILTIN_CATEGORY_IDS, ["3c", "wellness", "home", "kids", "funny"]);
  assert.deepEqual(DEFAULT_SETTINGS.categories, BUILTIN_CATEGORY_IDS);
  assert.deepEqual(DEFAULT_SETTINGS.customCategories, []);
  assert.equal(DEFAULT_SETTINGS.fxUsdCny, 7.2);
  for (const id of BUILTIN_CATEGORY_IDS) {
    assert.equal(PRODUCTS.filter((product) => product.category === id).length, 10);
  }
  assert.equal(PRODUCTS.length, 50);
  assert.deepEqual(
    enabledCategories(DEFAULT_SETTINGS).map((item) => item.name),
    BUILTIN_NAMES,
  );
});

test("saved settings without custom categories still enable the five starters", () => {
  assert.deepEqual(normalizeCustomCategories(undefined), []);
  assert.deepEqual(normalizeCategoryNames(undefined), {});
  assert.deepEqual(
    normalizeEnabledCategories(["3c", "wellness", "home", "kids", "funny", "nope"], []),
    BUILTIN_CATEGORY_IDS,
  );
  assert.deepEqual(normalizeEnabledCategories(["home"], []), ["home"]);
  assert.deepEqual(normalizeEnabledCategories([], []), BUILTIN_CATEGORY_IDS);
  assert.equal(normalizeWorkspaceCategory("gone", ["home"]), "all");
  assert.equal(normalizeWorkspaceCategory("home", ["home"]), "home");
});

test("a custom category can be added, renamed, disabled, and removed without touching the catalog", () => {
  const added = must(addCustomCategory(DEFAULT_SETTINGS, " 宠物用品 ", "c-pet"));
  assert.equal(categoryLabel(added.settings, "c-pet"), "宠物用品");
  assert.equal(added.settings.categories.includes("c-pet"), true);
  assert.deepEqual([...new Set(PRODUCTS.map((product) => product.category))].sort(), [...BUILTIN_CATEGORY_IDS].sort());
  assert.equal(recommendFor(inquiry("c-pet")).length, 0);
  const board = trendBoard("US", "c-pet", { enabled: ["c-pet"] });
  assert.equal(board.week.length, 0);
  assert.equal(board.rising.length, 0);
  assert.equal(board.seasonal.length, 0);
  assert.equal(board.fresh.length, 0);

  const renamed = must(renameCategory(added.settings, "c-pet", "宠物周边"));
  assert.equal(categoryLabel(renamed.settings, "c-pet"), "宠物周边");
  const off = must(setCategoryEnabled(renamed.settings, "c-pet", false));
  assert.equal(enabledCategories(off.settings).some((item) => item.id === "c-pet"), false);
  const removed = must(removeCustomCategory(off.settings, "c-pet"));
  assert.equal(removed.settings.customCategories.length, 0);
  assert.equal(removed.settings.categories.includes("c-pet"), false);
  for (const id of BUILTIN_CATEGORY_IDS) {
    assert.equal(PRODUCTS.filter((product) => product.category === id).length, 10);
  }
});

test("built-in categories can be renamed and disabled, and cannot be deleted", () => {
  const renamed = must(renameCategory(DEFAULT_SETTINGS, "home", "家居日用"));
  assert.equal(categoryLabel(renamed.settings, "home"), "家居日用");
  assert.equal(PRODUCTS.filter((product) => product.category === "home").length, 10);
  const restored = must(renameCategory(renamed.settings, "home", "家居"));
  assert.deepEqual(restored.settings.categoryNames, {});

  const blocked = removeCustomCategory(DEFAULT_SETTINGS, "kids");
  assert.equal(blocked.ok, false);

  let settings: Settings = DEFAULT_SETTINGS;
  for (const id of ["wellness", "home", "kids", "funny"]) {
    settings = must(setCategoryEnabled(settings, id, false)).settings;
  }
  const last = setCategoryEnabled(settings, "3c", false);
  assert.equal(last.ok, false);
  assert.deepEqual(settings.categories, ["3c"]);
  assert.equal(PRODUCTS.filter((product) => product.category === "kids").length, 10);
});

test("custom category names are required, unique, and the last enabled category stays", () => {
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "   ").ok, false);
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "家居").ok, false);
  assert.equal(addCustomCategory(DEFAULT_SETTINGS, "全部类目").ok, false);
  assert.equal(cleanCategoryName("  宠物   用品  "), "宠物 用品");

  const added = must(addCustomCategory(DEFAULT_SETTINGS, "宠物用品", "c-pet"));
  let settings = added.settings;
  for (const id of BUILTIN_CATEGORY_IDS) {
    settings = must(setCategoryEnabled(settings, id, false)).settings;
  }
  assert.deepEqual(settings.categories, ["c-pet"]);
  assert.equal(removeCustomCategory(settings, "c-pet").ok, false);
  assert.equal(setCategoryEnabled(settings, "c-pet", false).ok, false);
});

test("filtering to one built-in category does not borrow products from the others", () => {
  const scoped = trendBoard("US", "all", { enabled: ["3c"] });
  assert.ok(scoped.week.length > 0);
  assert.ok(scoped.week.every((card) => card.product.category === "3c"));
  assert.ok(scoped.rising.every((card) => card.product.category === "3c"));
  assert.ok(recommendFor(inquiry("funny")).length > 0);
});
