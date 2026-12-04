import { SERVER_CACHE_TTL_MS } from "./constants";
import type { DfsLookupResponse, DfsSerpItem, DfsSerpProduct, DfsSerpResponse } from "./types";

interface Entry {
  at: number;
  body: DfsLookupResponse;
}

const store = new Map<string, Entry>();
const MAX = 40;

function clone(body: DfsLookupResponse): DfsLookupResponse {
  return { ...body, rows: body.rows.map((row) => ({ ...row })) };
}

const serpStore = new Map<string, { at: number; body: DfsSerpResponse }>();

function cloneItem(item: DfsSerpItem): DfsSerpItem {
  return { ...item };
}

function cloneProduct(item: DfsSerpProduct): DfsSerpProduct {
  return { ...item };
}

function cloneSerp(body: DfsSerpResponse): DfsSerpResponse {
  return {
    ...body,
    organicSlots: body.organicSlots.map((item) => (item ? cloneItem(item) : null)),
    extraOrganic: body.extraOrganic.map(cloneItem),
    unrankedOrganic: body.unrankedOrganic.map(cloneItem),
    paid: body.paid.map(cloneItem),
    featured: body.featured.map(cloneItem),
    products: (Array.isArray(body.products) ? body.products : []).map(cloneProduct),
    itemTypes: [...body.itemTypes],
    ignoredTypes: [...body.ignoredTypes],
    spell: body.spell ? { ...body.spell } : null,
  };
}

export function clearLookupCache() {
  store.clear();
  serpStore.clear();
}

export function takeCachedLookup(scope: string, key: string, now = Date.now()) {
  const hit = store.get(`${scope}|${key}`);
  if (!hit) return null;
  if (now - hit.at > SERVER_CACHE_TTL_MS) {
    store.delete(`${scope}|${key}`);
    return null;
  }
  return clone(hit.body);
}

export function storeLookup(scope: string, key: string, body: DfsLookupResponse, now = Date.now()) {
  if (!body.ok || body.reused) return;
  const id = `${scope}|${key}`;
  store.set(id, { at: now, body: clone(body) });
  if (store.size <= MAX) return;
  const oldest = [...store.entries()].sort((a, b) => a[1].at - b[1].at)[0];
  if (oldest) store.delete(oldest[0]);
}

export function takeCachedSerp(scope: string, key: string, now = Date.now()) {
  const hit = serpStore.get(`${scope}|${key}`);
  if (!hit) return null;
  if (now - hit.at > SERVER_CACHE_TTL_MS) {
    serpStore.delete(`${scope}|${key}`);
    return null;
  }
  return cloneSerp(hit.body);
}

export function storeSerp(scope: string, key: string, body: DfsSerpResponse, now = Date.now()) {
  if (!body.ok || body.reused) return;
  const id = `${scope}|${key}`;
  serpStore.set(id, { at: now, body: cloneSerp(body) });
  if (serpStore.size <= MAX) return;
  const oldest = [...serpStore.entries()].sort((a, b) => a[1].at - b[1].at)[0];
  if (oldest) serpStore.delete(oldest[0]);
}
