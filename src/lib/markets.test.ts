import assert from "node:assert/strict";
import test from "node:test";
import { ATP_MARKETS, atpMarketNotice, presetForDesk as atpPreset } from "./atp/constants";
import { DFS_MARKETS, presetForDesk as dfsPreset } from "./dfs/constants";
import { MARKETS, coerceMarket, mergeSavedMarkets } from "./markets";
import { marketSignal } from "./scoring";
import { PRODUCTS } from "./catalog";

const PREVIOUS = ["US", "UK", "DE", "AU", "ME", "JP", "ES", "MX", "IT", "FR", "PT", "BR", "NL", "PL", "KR"];
const LEGACY = ["US", "UK", "DE", "AU", "ME", "JP"];

test("an untouched saved market list becomes the 50 official territories", () => {
  const ids = MARKETS.map((item) => item.id);
  assert.deepEqual(mergeSavedMarkets(PREVIOUS), ids);
  assert.deepEqual(mergeSavedMarkets(LEGACY), ids);
  assert.deepEqual(mergeSavedMarkets(undefined), ids);
  assert.equal(ids.includes("MNE"), true);
  assert.equal(ids.includes("ME" as never), false);
  assert.equal(ids.includes("JP" as never), false);
  assert.equal(ids.includes("CA"), true);
});

test("a custom market list drops Middle East, Japan, Mexico, and Korea without becoming Montenegro", () => {
  assert.deepEqual(mergeSavedMarkets(["US", "JP", "XX"]), ["US"]);
  assert.deepEqual(mergeSavedMarkets(["US", "ME"]), ["US"]);
  assert.deepEqual(mergeSavedMarkets(["DE", "FR"]), ["DE", "FR"]);
  assert.equal(mergeSavedMarkets(["ME", "JP", "MX", "KR"]).length, 50);
  assert.equal(coerceMarket("ME", ["DE", "FR"]), "DE");
  assert.equal(coerceMarket("MNE", ["US", "MNE"]), "MNE");
});

test("AnswerThePublic does not silently use English for unsupported languages", () => {
  assert.equal(atpPreset("ES")?.region, "es");
  assert.equal(atpPreset("ES")?.language, "es");
  assert.equal(atpPreset("UK")?.region, "gb");
  assert.equal(atpPreset("SE")?.language, "sv");
  assert.equal(atpPreset("BE")?.language, "fr");
  assert.equal(atpPreset("RO"), null);
  assert.equal(atpPreset("UA"), null);
  assert.equal(atpPreset("MNE"), null);
  assert.equal(atpPreset("ME"), null);
  assert.match(atpMarketNotice("RO") ?? "", /罗马尼亚语/);
  assert.match(atpMarketNotice("RO") ?? "", /不会改用英语/);
  assert.match(atpMarketNotice("ME") ?? "", /不是黑山/);
  assert.equal(atpMarketNotice("US"), null);
  assert.equal(ATP_MARKETS.some((item) => item.language === "sr" || item.region === "me" || item.id === "MNE"), false);
  assert.equal(dfsPreset("MNE")?.languageCode, "sr");
  assert.equal(dfsPreset("MNE")?.locationCode, 2499);
  assert.equal(dfsPreset("UA")?.languageCode, "uk");
  assert.equal(dfsPreset("UK")?.languageCode, "en");
  for (const market of ATP_MARKETS) {
    const dfs = DFS_MARKETS.find((item) => item.id === market.id);
    assert.equal(dfs?.languageCode, market.language);
  }
});

test("new territories do not inherit US sample search numbers", () => {
  const product = PRODUCTS[0];
  assert.equal(marketSignal(product, "US").monthlySearches != null, true);
  assert.equal(marketSignal(product, "CA").monthlySearches, null);
  assert.equal(marketSignal(product, "MNE").monthlySearches, null);
  assert.equal(marketSignal(product, "ME").monthlySearches, null);
  assert.equal(marketSignal(product, "JP").monthlySearches, null);
  for (const item of PRODUCTS) {
    for (const market of item.markets) {
      assert.equal(["US", "UK", "DE", "AU"].includes(market), true);
    }
  }
  assert.equal(MARKETS.filter((item) => !item.sampled).every((item) => item.sv === 0), true);
});
