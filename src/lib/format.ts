import type { Settings } from "./types";

export function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

export function formatInt(n: number) {
  return Math.round(n).toLocaleString("zh-CN");
}

/** Assumed USD→CNY rate, always shown with two decimal places. 7.2 displays as 7.20. */
export function formatFxRate(rate: number) {
  if (!Number.isFinite(rate)) return "";
  return (Math.round(rate * 100) / 100).toFixed(2);
}

/**
 * Keep a rate draft the user is still typing.
 * Returns null when the keystroke should be ignored.
 * A trailing dot is allowed so "7." is not collapsed to 7.
 */
export function fxDraft(raw: string): string | null {
  const text = raw.trim();
  if (text === "") return "";
  if (!/^[\d.]+$/.test(text)) return null;
  const pieces = text.split(".");
  if (pieces.length > 2) return null;
  const whole = pieces[0] ?? "";
  if (!/^\d{0,6}$/.test(whole)) return null;
  if (whole.length > 1 && whole.startsWith("0")) return null;
  if (pieces.length === 1) return whole;
  const frac = pieces[1] ?? "";
  if (!/^\d*$/.test(frac)) return null;
  if (frac.length <= 2) return `${whole}.${frac}`;
  const rounded = Math.round(Number(`${whole || "0"}.${frac}`) * 100) / 100;
  if (!Number.isFinite(rounded) || rounded <= 0) return null;
  return rounded.toFixed(2);
}

/** Positive assumed rate with at most two decimal places. Incomplete or non-positive input is rejected. */
export function parseFxRate(raw: string): number | null {
  let text = raw.trim().replace(/\.$/, "");
  if (text.startsWith(".")) text = `0${text}`;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  if (text.length > 1 && text.startsWith("0") && !text.startsWith("0.")) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

export function normalizeFxRate(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.round(value * 100) / 100;
}

export function formatUsd(n: number) {
  const digits = n >= 100 ? 0 : n >= 10 ? 1 : 2;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatMoney(usd: number, settings: Settings) {
  if (settings.currency === "CNY") {
    return `¥${Math.round(usd * settings.fxUsdCny).toLocaleString("zh-CN")}`;
  }
  return formatUsd(usd);
}

export function formatRange(pair: [number, number], settings: Settings) {
  return `${formatMoney(pair[0], settings)}–${formatMoney(pair[1], settings)}`;
}

export function pct(n: number) {
  return `${Math.round(n)}%`;
}

export function signedPct(n: number) {
  const rounded = Math.round(n);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

export function gradeLabel(grade: "A" | "B" | "C") {
  if (grade === "A") return "优先准备报价和样品";
  if (grade === "B") return "可以推荐，先补未知项";
  return "不作为主推，除非客户点名";
}

export function shortText(text: string, max = 72) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
