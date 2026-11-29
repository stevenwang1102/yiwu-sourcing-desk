import type { DfsSerpResponse } from "./types";

const TYPE_LABEL = {
  organic: "自然结果",
  paid: "广告",
  featured_snippet: "精选摘要",
} as const;

/** Rows worth keeping. Empty ranks and rows with no title, URL, or domain are left out. */
export function observationsFromSerp(response: DfsSerpResponse) {
  const items = [...response.organicSlots, ...response.extraOrganic, ...response.paid, ...response.featured];
  const rows: Array<{
    keyword: string;
    position: number;
    title: string;
    url: string;
    domain: string | null;
    type: string;
    source: string;
  }> = [];
  for (const item of items) {
    if (!item || item.position == null) continue;
    if (item.title == null && item.url == null && item.domain == null) continue;
    rows.push({
      keyword: response.keyword,
      position: item.position,
      title: item.title ?? "",
      url: item.url ?? "",
      domain: item.domain,
      type: TYPE_LABEL[item.kind],
      source: "DataForSEO · 搜索结果",
    });
  }
  return rows;
}
