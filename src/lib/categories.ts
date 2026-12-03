import { CATEGORIES, CATEGORY_MAP } from "./markets";
import type { CategoryId, CustomCategory, Settings } from "./types";

/** Old built-in ids. A saved display name moves onto `next` only when it is not the old default. */
const LEGACY_CATEGORIES: Record<string, { next: CategoryId; oldName: string }> = {
  "3c": { next: "consumer-electronics", oldName: "3C 数码" },
  wellness: { next: "personal-home-care", oldName: "大健康" },
  home: { next: "daily-necessities", oldName: "家居" },
  kids: { next: "kids", oldName: "儿童玩具" },
  funny: { next: "seasonal", oldName: "搞怪趣味" },
};

const LEGACY_CATEGORY_IDS = ["3c", "wellness", "home", "kids", "funny"] as const;

export function migrateCategoryId(id: string) {
  return LEGACY_CATEGORIES[id]?.next ?? id;
}

export const BUILTIN_CATEGORY_IDS: CategoryId[] = CATEGORIES.map((item) => item.id);

export const EMPTY_CATEGORY_COPY =
  "这个类目还没有目录单品。自加类目不会填示例货，搜索量、CPC 和竞争结构保持未知。";

const NAME_MAX = 20;

export interface DeskCategory {
  id: string;
  name: string;
  builtin: boolean;
  blurb?: string;
  compete?: { label: string; value: number }[];
  competeNote?: string;
}

export type CategoryChange =
  | { ok: true; settings: Settings }
  | { ok: false; message: string };

export function isBuiltinCategory(id: string): id is CategoryId {
  return Object.prototype.hasOwnProperty.call(CATEGORY_MAP, id);
}

export function cleanCategoryName(raw: string) {
  return raw.trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
}

export function categoryRecords(settings: Pick<Settings, "customCategories" | "categoryNames">): DeskCategory[] {
  const names = settings.categoryNames ?? {};
  const builtins: DeskCategory[] = CATEGORIES.map((item) => ({
    id: item.id,
    name: names[item.id]?.trim() || item.name,
    builtin: true,
    blurb: item.blurb,
  }));
  const custom = normalizeCustomCategories(settings.customCategories).map((item) => ({
    id: item.id,
    name: item.name,
    builtin: false as const,
  }));
  return [...builtins, ...custom];
}

export function categoryLabel(settings: Pick<Settings, "customCategories" | "categoryNames">, id: string) {
  if (id === "all") return "全部类目";
  return categoryRecords(settings).find((item) => item.id === id)?.name ?? "已移除的类目";
}

export function enabledCategories(settings: Pick<Settings, "categories" | "customCategories" | "categoryNames">) {
  const on = new Set(settings.categories);
  return categoryRecords(settings).filter((item) => on.has(item.id));
}

export function normalizeCustomCategories(raw: unknown): CustomCategory[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomCategory[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<CustomCategory>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const name = typeof record.name === "string" ? cleanCategoryName(record.name) : "";
    if (!id || !name || isBuiltinCategory(id) || id === "all" || seen.has(id) || isOfficialCategoryName(name)) continue;
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/i.test(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

export function normalizeCategoryNames(raw: unknown): Partial<Record<CategoryId, string>> {
  if (!raw || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  const out: Partial<Record<CategoryId, string>> = {};
  for (const item of CATEGORIES) {
    const value = source[item.id];
    if (typeof value !== "string") continue;
    const name = cleanCategoryName(value);
    if (!name || name === item.name) continue;
    out[item.id] = name;
  }
  return out;
}

export function migrateSavedCategoryState(raw: {
  categories: unknown;
  categoryNames: unknown;
  customCategories: unknown;
}): { categories: string[]; categoryNames: Partial<Record<CategoryId, string>>; customCategories: CustomCategory[] } {
  const customCategories = normalizeCustomCategories(raw.customCategories);
  const customIds = new Set(customCategories.map((item) => item.id));
  const rawCustomIds = new Set(
    (Array.isArray(raw.customCategories) ? raw.customCategories : []).flatMap((item) => {
      if (!item || typeof item !== "object" || typeof (item as { id?: unknown }).id !== "string") return [];
      const id = (item as { id: string }).id.trim();
      return id ? [id] : [];
    }),
  );
  const source = raw.categoryNames && typeof raw.categoryNames === "object" ? raw.categoryNames as Record<string, unknown> : {};
  const draft: Record<string, string> = {};
  for (const [oldId, meta] of Object.entries(LEGACY_CATEGORIES)) {
    const value = source[oldId];
    if (typeof value !== "string") continue;
    const name = cleanCategoryName(value);
    if (!name || name === meta.oldName || name === CATEGORY_MAP[meta.next].name) continue;
    draft[meta.next] = name;
  }
  for (const item of CATEGORIES) {
    const value = source[item.id];
    if (typeof value !== "string") continue;
    const name = cleanCategoryName(value);
    const oldName = Object.values(LEGACY_CATEGORIES).find((meta) => meta.next === item.id)?.oldName;
    if (!name || name === item.name || name === oldName) continue;
    draft[item.id] = name;
  }
  const categoryNames = normalizeCategoryNames(draft);
  const enabledRaw = Array.isArray(raw.categories) ? raw.categories.filter((id): id is string => typeof id === "string") : null;
  if (!enabledRaw) {
    return { customCategories, categoryNames, categories: BUILTIN_CATEGORY_IDS.slice() };
  }
  const fullOld = LEGACY_CATEGORY_IDS.every((id) => enabledRaw.includes(id))
    && enabledRaw.every((id) => (LEGACY_CATEGORY_IDS as readonly string[]).includes(id) || customIds.has(id) || rawCustomIds.has(id));
  if (fullOld) {
    const customsOn = customCategories.filter((item) => enabledRaw.includes(item.id)).map((item) => item.id);
    return { customCategories, categoryNames, categories: [...BUILTIN_CATEGORY_IDS, ...customsOn] };
  }
  const mapped = enabledRaw.flatMap((id) => {
    if (customIds.has(id)) return [id];
    const next = migrateCategoryId(id);
    return isBuiltinCategory(next) ? [next] : [];
  });
  return {
    customCategories,
    categoryNames,
    categories: normalizeEnabledCategories([...new Set(mapped)], customCategories),
  };
}

export function normalizeEnabledCategories(raw: unknown, custom: readonly CustomCategory[]): string[] {
  const known = new Set<string>([...BUILTIN_CATEGORY_IDS, ...custom.map((item) => item.id)]);
  if (!Array.isArray(raw)) return BUILTIN_CATEGORY_IDS.slice();
  const next = raw.filter((id): id is string => typeof id === "string" && known.has(id));
  const unique = [...new Set(next)];
  return unique.length ? unique : BUILTIN_CATEGORY_IDS.slice();
}

export function normalizeWorkspaceCategory(category: unknown, enabled: readonly string[]) {
  if (category === "all") return "all";
  if (typeof category === "string" && enabled.includes(category)) return category;
  return "all";
}

function nameKey(name: string) {
  return name.toLocaleLowerCase("zh-CN");
}

function isOfficialCategoryName(name: string) {
  const key = nameKey(name);
  return CATEGORIES.some((item) => nameKey(item.name) === key || item.nameEn.toLocaleLowerCase("en-US") === key);
}

function takenNames(settings: Settings, exceptId?: string) {
  return new Set(
    categoryRecords(settings)
      .filter((item) => item.id !== exceptId)
      .map((item) => nameKey(item.name)),
  );
}

function reservedName(name: string) {
  return name === "全部" || name === "全部类目";
}

export function createCategoryId(existing: readonly string[]) {
  const taken = new Set(existing);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = `c-${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.has(id) && !isBuiltinCategory(id)) return id;
  }
  return `c-${Date.now().toString(36)}`;
}

export function addCustomCategory(settings: Settings, rawName: string, id?: string): CategoryChange {
  const name = cleanCategoryName(rawName);
  if (!name) return { ok: false, message: "请先写类目名称。" };
  if (reservedName(name)) return { ok: false, message: "这个名称留给「全部类目」。" };
  if (isOfficialCategoryName(name)) return { ok: false, message: "这个名称是官方类目。" };
  if (takenNames(settings).has(nameKey(name))) return { ok: false, message: "已经有这个类目。" };
  const nextId = id ?? createCategoryId(categoryRecords(settings).map((item) => item.id));
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/i.test(nextId) || isBuiltinCategory(nextId) || nextId === "all") {
    return { ok: false, message: "这个类目编号不能用。" };
  }
  if (settings.customCategories.some((item) => item.id === nextId)) {
    return { ok: false, message: "已经有这个类目。" };
  }
  return {
    ok: true,
    settings: {
      ...settings,
      customCategories: [...settings.customCategories, { id: nextId, name }],
      categories: settings.categories.includes(nextId) ? settings.categories : [...settings.categories, nextId],
    },
  };
}

export function renameCategory(settings: Settings, id: string, rawName: string): CategoryChange {
  const name = cleanCategoryName(rawName);
  if (!name) return { ok: false, message: "类目名称不能空着。" };
  if (reservedName(name)) return { ok: false, message: "这个名称留给「全部类目」。" };
  const ownOfficial = isBuiltinCategory(id)
    && (nameKey(name) === nameKey(CATEGORY_MAP[id].name) || name.toLocaleLowerCase("en-US") === CATEGORY_MAP[id].nameEn.toLocaleLowerCase("en-US"));
  if (isOfficialCategoryName(name) && !ownOfficial) return { ok: false, message: "这个名称是官方类目。" };
  const current = categoryRecords(settings).find((item) => item.id === id);
  if (!current) return { ok: false, message: "没有这个类目。" };
  if (current.name === name) return { ok: true, settings };
  if (takenNames(settings, id).has(nameKey(name))) return { ok: false, message: "已经有这个类目。" };
  if (current.builtin && isBuiltinCategory(id)) {
    const categoryNames = { ...settings.categoryNames };
    if (name === CATEGORY_MAP[id].name) delete categoryNames[id];
    else categoryNames[id] = name;
    return { ok: true, settings: { ...settings, categoryNames } };
  }
  return {
    ok: true,
    settings: {
      ...settings,
      customCategories: settings.customCategories.map((item) => (item.id === id ? { ...item, name } : item)),
    },
  };
}

export function setCategoryEnabled(settings: Settings, id: string, on: boolean): CategoryChange {
  if (!categoryRecords(settings).some((item) => item.id === id)) {
    return { ok: false, message: "没有这个类目。" };
  }
  const has = settings.categories.includes(id);
  if (on === has) return { ok: true, settings };
  const categories = on ? [...settings.categories, id] : settings.categories.filter((item) => item !== id);
  if (!categories.length) return { ok: false, message: "至少留一个类目" };
  return { ok: true, settings: { ...settings, categories } };
}

export function removeCustomCategory(settings: Settings, id: string): CategoryChange {
  if (isBuiltinCategory(id)) return { ok: false, message: "内置类目不能删除。可以停用。" };
  if (!settings.customCategories.some((item) => item.id === id)) return { ok: false, message: "没有这个类目。" };
  const categories = settings.categories.filter((item) => item !== id);
  if (!categories.length) return { ok: false, message: "至少留一个类目" };
  return {
    ok: true,
    settings: {
      ...settings,
      customCategories: settings.customCategories.filter((item) => item.id !== id),
      categories,
    },
  };
}
