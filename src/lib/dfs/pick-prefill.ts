import { DFS_MARKETS } from "./constants";

/** Read a 热度选品 link. Does not start a lookup. An unknown market is left unset, not switched to the US. */
export function pickPrefillFromSearch(search: string) {
  const query = search.includes("?") ? search.slice(search.indexOf("?") + 1) : search.replace(/^\?/, "");
  const params = new URLSearchParams(query);
  const keyword = (params.get("keyword") ?? "").replace(/\s+/g, " ").trim();
  const market = (params.get("market") ?? "").trim();
  const known = DFS_MARKETS.some((item) => item.id === market);
  return { marketId: known ? market : null, keyword };
}
