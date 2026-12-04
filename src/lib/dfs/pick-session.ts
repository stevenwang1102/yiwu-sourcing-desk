import { DFS_PICK_SESSION_KEY } from "./constants";
import type { PickSuccess } from "./pick";

export interface PickSession {
  v: 1;
  savedAt: string;
  cacheKey: string;
  baseMessage: string;
  response: PickSuccess;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

let cachedRaw: string | null = null;
let cachedSession: PickSession | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function parseSession(raw: string | null): PickSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    const record = asRecord(parsed);
    const response = asRecord(record?.response);
    if (!record || record.v !== 1 || typeof record.savedAt !== "string" || typeof record.cacheKey !== "string") return null;
    if (typeof record.baseMessage !== "string" || !response || response.ok !== true) return null;
    if (!Array.isArray(response.recommendations) || !Array.isArray(response.heat) || response.volume == null) return null;
    return parsed as PickSession;
  } catch {
    return null;
  }
}

export function subscribePickSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPickSession() {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(DFS_PICK_SESSION_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSession = parseSession(raw);
  }
  return cachedSession;
}

export function getServerPickSession(): PickSession | null {
  return null;
}

export function writePickSession(session: PickSession) {
  if (typeof window === "undefined") return;
  const raw = JSON.stringify(session);
  cachedRaw = raw;
  cachedSession = session;
  sessionStorage.setItem(DFS_PICK_SESSION_KEY, raw);
  emit();
}
