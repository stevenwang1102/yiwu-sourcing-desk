import { DFS_SERP_SESSION_KEY } from "./constants";
import type { DfsSerpItem, DfsSerpResponse } from "./types";

export interface DfsSerpSession {
  v: 1;
  savedAt: string;
  baseMessage: string;
  response: DfsSerpResponse;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isItem(value: unknown): value is DfsSerpItem {
  const record = asRecord(value);
  if (!record) return false;
  if (record.kind !== "organic" && record.kind !== "paid" && record.kind !== "featured_snippet") return false;
  if (record.position != null && (typeof record.position !== "number" || !Number.isInteger(record.position) || record.position <= 0)) return false;
  if (record.title != null && typeof record.title !== "string") return false;
  if (record.url != null && typeof record.url !== "string") return false;
  if (record.domain != null && typeof record.domain !== "string") return false;
  if (record.description != null && typeof record.description !== "string") return false;
  if (record.rankAbsolute != null && typeof record.rankAbsolute !== "number") return false;
  return true;
}

function isSlotList(value: unknown) {
  return Array.isArray(value) && value.length === 10 && value.every((item) => item == null || isItem(item));
}

function isItemList(value: unknown) {
  return Array.isArray(value) && value.every((item) => isItem(item));
}

let cachedRaw: string | null = null;
let cachedSession: DfsSerpSession | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function parseSession(raw: string | null): DfsSerpSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    const record = asRecord(parsed);
    const response = asRecord(record?.response);
    if (!record || record.v !== 1 || typeof record.savedAt !== "string" || typeof record.baseMessage !== "string") return null;
    if (!response || response.ok !== true || response.device !== "desktop" || response.depth !== 10) return null;
    if (typeof response.keyword !== "string" || typeof response.cacheKey !== "string" || typeof response.message !== "string") return null;
    if (!isSlotList(response.organicSlots) || !isItemList(response.paid) || !isItemList(response.featured)) return null;
    if (!isItemList(response.extraOrganic) || !isItemList(response.unrankedOrganic)) return null;
    return parsed as DfsSerpSession;
  } catch {
    return null;
  }
}

export function subscribeDfsSerpSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDfsSerpSession() {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(DFS_SERP_SESSION_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSession = parseSession(raw);
  }
  return cachedSession;
}

export function getServerDfsSerpSession(): DfsSerpSession | null {
  return null;
}

export function writeDfsSerpSession(session: DfsSerpSession) {
  if (typeof window === "undefined") return;
  const raw = JSON.stringify(session);
  cachedRaw = raw;
  cachedSession = session;
  sessionStorage.setItem(DFS_SERP_SESSION_KEY, raw);
  emit();
}

export function clearDfsSerpSession() {
  if (typeof window === "undefined") return;
  cachedRaw = null;
  cachedSession = null;
  sessionStorage.removeItem(DFS_SERP_SESSION_KEY);
  emit();
}
