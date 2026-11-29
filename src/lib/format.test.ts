import assert from "node:assert/strict";
import test from "node:test";
import { formatFxRate, fxDraft, normalizeFxRate, parseFxRate } from "./format";

test("the assumed rate keeps two decimal places, including a trailing zero", () => {
  assert.equal(formatFxRate(7.2), "7.20");
  assert.equal(formatFxRate(6), "6.00");
  assert.equal(formatFxRate(6.8), "6.80");
  assert.equal(parseFxRate("7.25"), 7.25);
  assert.equal(parseFxRate("6.80"), 6.8);
  assert.equal(formatFxRate(parseFxRate("6.80") ?? 0), "6.80");
  assert.equal(formatFxRate(parseFxRate("7.2") ?? 0), "7.20");
});

test("a decimal point survives while the rate is being typed", () => {
  assert.equal(fxDraft("7."), "7.");
  assert.equal(fxDraft("7.2"), "7.2");
  assert.equal(fxDraft("7.20"), "7.20");
  assert.equal(fxDraft(""), "");
  assert.equal(parseFxRate("7."), 7);
  assert.equal(formatFxRate(7), "7.00");
});

test("the assumed rate must be a positive number", () => {
  assert.equal(parseFxRate(""), null);
  assert.equal(parseFxRate("0"), null);
  assert.equal(parseFxRate("0.00"), null);
  assert.equal(parseFxRate("-1"), null);
  assert.equal(parseFxRate("abc"), null);
  assert.equal(fxDraft("-1"), null);
  assert.equal(fxDraft("7.2.1"), null);
  assert.equal(normalizeFxRate(undefined, 7.2), 7.2);
  assert.equal(normalizeFxRate(0, 7.2), 7.2);
  assert.equal(normalizeFxRate(6, 7.2), 6);
  assert.equal(normalizeFxRate(7.256, 7.2), 7.26);
});
