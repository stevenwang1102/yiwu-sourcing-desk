"use client";

import { AtpPanel } from "@/components/atp-panel";
import { DfsPanel } from "@/components/dfs-panel";
import { SerpPanel } from "@/components/serp-panel";
import { KeywordLibrary } from "@/components/keyword-library";
import { ProvBadge, SectionTitle } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { matchProductId } from "@/lib/match-product";
import { parseKeywordPaste, parseSerpPaste } from "@/lib/parse-metrics";
import { sharedSyncLine } from "@/lib/desk/shared-merge";
import { assignCustomerPhrase, keywordStatus } from "@/lib/keyword-origin";
import { DATA_SOURCES } from "@/lib/sources";
import { useStore } from "@/lib/storage";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export function DataScreen() {
  const params = useSearchParams();
  const { state, workspace, addMeasured, addSerp, removeSerp, applySharedDesk } = useStore();
  const [syncLine, setSyncLine] = useState("");
  const initialKeyword = params.get("keyword")?.slice(0, 255) ?? "";
  const initialMarket = params.get("market") || workspace.market;
  const [source, setSource] = useState<"Keyword Planner" | "Google Trends">("Keyword Planner");
  const [text, setText] = useState("");
  const [serpText, setSerpText] = useState("");
  const [serpKeyword, setSerpKeyword] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/desk/shared", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const body: unknown = await response.json();
        const counts = applySharedDesk(body);
        if (!active) return;
        setSyncLine(counts ? sharedSyncLine(counts) : "共享实测这次没有取到。词库仍是这台浏览器里已有的记录。");
      } catch {
        if (!active) return;
        setSyncLine("共享实测这次没有取到。词库仍是这台浏览器里已有的记录。");
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [applySharedDesk]);

  const measuredRows = state.measured.filter((row) => keywordStatus(row) === "measured").length;
  const linked = state.measured.filter((row) => row.productId).length;
  const withVolume = state.measured.filter((row) => row.monthlySearches != null).length;
  const withTrend = state.measured.filter((row) => row.trendIndex != null).length;

  function pasteKeywords() {
    const parsed = parseKeywordPaste(text, source);
    if (!parsed.rows.length) {
      toast.error(parsed.warnings.join(" "));
      return;
    }
    const origin = source === "Google Trends" ? "google-trends" : "keyword-planner";
    addMeasured(parsed.rows.map((row) => ({
      ...row,
      source: source === "Google Trends" ? "Google Trends" : "关键字规划师",
      origin,
      customerId: state.assignCustomerId,
      productId: matchProductId(row.keyword),
      note: source === "Google Trends" ? "相对热度，不是搜索量" : "页首出价是广告出价区间",
    })));
    toast.success(`写入 ${parsed.rows.length} 行。${parsed.warnings.join(" ")}`);
    setText("");
  }

  function pasteSerp() {
    const parsed = parseSerpPaste(serpText, serpKeyword);
    if (!parsed.rows.length) {
      toast.error(parsed.warnings[0] ?? "没有行");
      return;
    }
    addSerp(parsed.rows.map((row) => ({ ...row, source: "手工搜索", productId: matchProductId(row.keyword) })));
    toast.success(`写入 ${parsed.rows.length} 条当次观察`);
    setSerpText("");
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Data desk</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">数据工位</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          关键词库是这张实测词表，可以按客户和来源筛选。下面用 AnswerThePublic 查疑问句，用 DataForSEO 查搜索量、建议词、相关词和趋势热度，或手动获取当次 Google 搜索结果。也可以把关键字规划师、Trends 或当次搜索结果贴进来。写入时来源自动带上对应工具，客户用词库里的「新写入归到」，没有选定客户就留空。只有查到或贴上来的才标实测，空着的保持未知，返回 0 仍显示 0。目录里原来的数字继续标示例。打开页面不会创建检索，也不会扣关键字或搜索结果的查询费，留下的旧表也不会自动再写入。搜索量、建议词或相关词一旦这次查到有结果，会自动写入实测词表，选品大盘按当前市场读取；趋势热度不会当成月搜索量。按钮仍可再点，已经写入的不会重复加行。刷新本页会并入服务器上已有的共享实测和当次搜索观察。设置、类目、案例和其他词留在这台浏览器里。本地记录如果更新，不会被更早的共享结果盖掉。
        </p>
        <p className="mt-2 text-sm leading-6">
          <Link href="/pick" className="font-medium underline">热度选品</Link>
          在数据工位旁边：选市场和语言，填精确词或一个泛词，再手动开始。打开那个页面同样不会扣费。
        </p>
        {syncLine ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{syncLine}</p> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="词库" value={state.measured.length} kind={measuredRows ? "measured" : "unknown"} />
        <Stat label="其中有月搜索" value={withVolume} kind={withVolume ? "measured" : "unknown"} />
        <Stat label="其中有 Trends 热度" value={withTrend} kind={withTrend ? "measured" : "unknown"} />
        <Stat label="已挂到单品" value={linked} kind={linked ? "catalog" : "unknown"} />
      </div>
      <KeywordLibrary />
      <AtpPanel key={`${initialKeyword}:${initialMarket}`} initialKeyword={initialKeyword} initialMarket={initialMarket} />
      <DfsPanel key={`dfs:${initialKeyword}:${initialMarket}`} initialKeyword={initialKeyword} initialMarket={initialMarket} />
      <SerpPanel key={`serp:${initialKeyword}:${initialMarket}`} initialKeyword={initialKeyword} initialMarket={initialMarket} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="粘贴关键字或趋势" />
          <div className="mb-2 flex gap-2">
            <Button size="sm" variant={source === "Keyword Planner" ? "default" : "outline"} onClick={() => setSource("Keyword Planner")}>关键字规划师</Button>
            <Button size="sm" variant={source === "Google Trends" ? "default" : "outline"} onClick={() => setSource("Google Trends")}>Google Trends</Button>
          </div>
          <Textarea rows={8} value={text} onChange={(event) => setText(event.target.value)} placeholder={source === "Keyword Planner" ? "关键字\t月均搜索量\t竞争程度\t页首出价（低价位）\t页首出价（高价位）" : "关键字\t热度"} />
          <Button className="mt-2" onClick={pasteKeywords}>写入实测</Button>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            写入关键词库时，来源记为 {source === "Google Trends" ? "Google Trends" : "关键字规划师"}，客户归到 {assignCustomerPhrase(state.customers, state.assignCustomerId)}。空着的搜索量保持未知。
          </p>
        </Card>
        <Card className="p-4">
          <SectionTitle title="粘贴当次搜索结果" />
          <Input className="mb-2" value={serpKeyword} placeholder="这批结果对应的检索词，例如 wholesale silicone utensils" onChange={(event) => setSerpKeyword(event.target.value)} />
          <Textarea rows={6} value={serpText} onChange={(event) => setSerpText(event.target.value)} placeholder={"排名\t标题\t链接\t类型"} />
          <Button className="mt-2" onClick={pasteSerp}>写入观察</Button>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">上面的获取会按次扣费。你也可以把当次看到的结果贴在这里。没看到广告就留空。不要为了凑十行去编。</p>
        </Card>
      </div>
      {state.serp.length ? (
        <Card className="p-4">
          <SectionTitle title={`SERP 观察 ${state.serp.length} 行`} />
          <ul className="space-y-1 text-sm">
              {state.serp.slice(0, 40).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-2">
                  <span>{row.keyword} · {row.position}. {row.title || "未知"}{row.domain ? ` · ${row.domain}` : ""} · {row.type} · {row.source}</span>
                  <Button size="sm" variant="ghost" onClick={() => removeSerp(row.id)}>移除</Button>
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
      <Card className="p-4">
        <SectionTitle title="数据来源对照" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-2">想回答</th><th>用什么</th><th>得到什么</th><th>不能当成什么</th></tr></thead>
            <tbody>
              {DATA_SOURCES.map((row) => (
                <tr key={row.question} className="border-b align-top">
                  <td className="py-2 pr-3">{row.question}</td>
                  <td className="py-2 pr-3">{row.tool}</td>
                  <td className="py-2 pr-3">{row.gives}</td>
                  <td className="py-2 text-muted-foreground">{row.not}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value, kind }: { label: string; value: number; kind: "measured" | "unknown" | "catalog" }) {
  return (
    <Card className="p-3">
      <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span><ProvBadge kind={kind} /></div>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </Card>
  );
}

