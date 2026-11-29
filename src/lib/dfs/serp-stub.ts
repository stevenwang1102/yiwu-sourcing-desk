export function serpStubPayload(configured: boolean) {
  return {
    ok: true as const,
    configured,
    serpAvailable: configured,
    calledProvider: false as const,
    billing: "disabled" as const,
    message: configured
      ? "DataForSEO 已配置。搜索结果要在数据工位点「开始检索」才会查询。这个占位地址不会外呼，也不会扣费。你仍可以把当次看到的标题和链接贴进数据工位。看不到广告时不要补行。"
      : "SERP 尚未配置。请在数据工位粘贴当次搜索观察到的标题和链接。看不到广告时不要补行。配好服务器上的 DATAFORSEO_LOGIN 和 DATAFORSEO_PASSWORD 之后，可以在数据工位手动获取。这个占位地址仍然不会外呼。",
  };
}

export function serpStubRejected() {
  return {
    ok: false as const,
    calledProvider: false as const,
    billing: "disabled" as const,
    code: "STUB",
    message: "这个占位地址不查询搜索结果，也不会扣费。请到数据工位点「开始检索」，或继续粘贴当次看到的标题和链接。看不到广告时不要补行。",
  };
}
