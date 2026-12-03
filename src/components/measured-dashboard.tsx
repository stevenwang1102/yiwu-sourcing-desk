"use client";

import { MoneyRange, ProvBadge, SectionTitle } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { LibraryDashboard } from "@/lib/dashboard-library";
import { missingMonthsCopy, monthStamp } from "@/lib/dfs/volume-window";
import { formatInt } from "@/lib/format";
import { categoryLabel } from "@/lib/categories";
import { INQUIRY_FORMULA } from "@/lib/sources";
import type { Settings } from "@/lib/types";
import Link from "next/link";

function countText(value: number | null) {
  if (value == null) return "未知";
  return formatInt(value);
}

export function MeasuredDashboard({
  view,
  settings,
  marketName,
  scopeText,
  marketNote,
  selectedMarket,
  compareIds,
  onCompare,
  onReport,
}: {
  view: LibraryDashboard;
  settings: Settings;
  marketName: string;
  scopeText: string;
  marketNote: string;
  selectedMarket: string;
  compareIds: string[];
  onCompare: (id: string) => void;
  onReport: (ids: string[]) => void;
}) {
  const competitionKnown = view.competition.low + view.competition.mid + view.competition.high;
  const recentFoot = view.recentMedian != null
    ? `连续三个月都有数字的 ${view.recentCount} 个词，取近 3 个月均的中位数。缺月的词不补 0，也不算进这个数。`
    : view.latestCount
      ? "没有词同时具备连续三个月的数字，近 3 个月均保持未知，不补 0。"
      : "这些词没有可用的按月数字，近 3 个月均和最近月份都是未知。";
  const latestFoot = view.latestCount
    ? view.latestStamp
      ? `最近月份 ${view.latestStamp}，这 ${view.latestCount} 个词的搜索量中位数是 ${countText(view.latestMedian)}。`
      : `各词最近有数据的月份不一样。这 ${view.latestCount} 个词的最近月份搜索量中位数是 ${countText(view.latestMedian)}。`
    : "最近月份未知。";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Dashboard</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">选品大盘</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          {marketName}市场 · {scopeText}。下面的搜索量来自词库里这个市场的实测词，不是目录示例倍率。月均是整段平均，不是最近一个月。没有数字是未知，返回的 0 仍是 0。其他市场的词不会算进来。
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi name="实测词" value={String(view.keywordCount)} unit="条" tag="measured" foot="当前市场和类目下的搜索量、建议词或相关词。趋势热度不计入，也不会当成月搜索量。" />
        <Kpi
          name="月均搜索"
          value={countText(view.monthlyMedian)}
          unit={view.monthlyMedian == null ? "" : ""}
          tag={view.monthlyMedian == null ? "unknown" : "measured"}
          foot="这些词的整段月均中位数。没有数字的词不参与，也不当成 0。"
        />
        <Kpi
          name="近3个月均"
          value={countText(view.recentMedian)}
          unit=""
          tag={view.recentMedian == null ? "unknown" : "measured"}
          foot={`${recentFoot}${latestFoot}`}
        />
        <Kpi
          name="假设询盘粗算"
          value={view.inquiry == null ? "未知" : formatInt(view.inquiry)}
          unit={view.inquiry == null ? "" : "条/月"}
          tag={view.inquiryTag}
          foot={view.inquiry == null
            ? "没有实测月均，粗算保持未知，不补 0。"
            : `用实测月均 × ${(settings.clickShare * 100).toFixed(0)}% × ${(settings.inquiryRate * 100).toFixed(0)}%。比率没有 CRM 验证，所以仍是假设。`}
        />
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        机会指数：未知。高意图占比：未知。这两项只存在于示例公式里，这里不用搜索量现编。主推单品 {view.promoted.length} 个，只计入品名或别名和实测词完全一致的目录单品。
      </p>

      <Card className="p-4">
        <SectionTitle kicker="Matrix" title="机会矩阵" action={<ProvBadge kind={view.promoted.length ? "measured" : "unknown"} />} />
        <p className="text-sm leading-6 text-muted-foreground">
          不画示例气泡，也不把美国、英国、德国、澳大利亚的示例难度挪到这个市场。这些词没有实测难度，矩阵留空。
          {view.promoted.length
            ? ` 有 ${view.promoted.length} 个单品的品名或别名和实测词完全一致，列在下面的排行里。`
            : " 主推单品是 0。词还在，只是没有目录单品对得上。"}
        </p>
      </Card>

      <Card className="p-4">
        <SectionTitle
          kicker="Ranking"
          title="对得上的单品"
          action={view.promoted.length ? (
            <Button variant="outline" size="sm" onClick={() => onReport(view.promoted.slice(0, 5).map((row) => row.id))}>
              前 5 放入报告
            </Button>
          ) : <ProvBadge kind="unknown" />}
        />
        {view.promoted.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2 font-medium">单品</th>
                  <th className="py-2 pr-2 font-medium">对上的词</th>
                  <th className="py-2 pr-2 font-medium">月均搜索</th>
                  <th className="py-2 pr-2 font-medium">最近月份</th>
                  <th className="py-2 pr-2 font-medium">近3个月均</th>
                  <th className="py-2 pr-2 font-medium">CPC</th>
                  <th className="py-2 pr-2 font-medium">竞争</th>
                  <th className="py-2 pr-2 font-medium">示例起订</th>
                  <th className="py-2 pr-2 font-medium">示例价带</th>
                  <th className="py-2 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {view.promoted.map((row) => (
                  <tr key={row.id} className="border-b last:border-0">
                    <td className="py-2 pr-2">
                      <Link href={`/products/${row.id}`} className="font-medium hover:underline">{row.nameZh}</Link>
                      <div className="text-xs text-muted-foreground">{row.nameEn} · {categoryLabel(settings, row.category)}</div>
                    </td>
                    <td className="py-2 pr-2">{row.keyword}</td>
                    <td className="py-2 pr-2"><Metric value={row.monthlySearches} /></td>
                    <td className="py-2 pr-2"><Latest latest={row.latest} /></td>
                    <td className="py-2 pr-2"><Metric value={row.recentAverage} /></td>
                    <td className="py-2 pr-2">{row.cpc == null ? <Unknown /> : <span>${row.cpc.toFixed(2)} <ProvBadge kind="measured" /></span>}</td>
                    <td className="py-2 pr-2">{row.competition ? <span>{row.competition} <ProvBadge kind="measured" /></span> : <Unknown />}</td>
                    <td className="py-2 pr-2">{row.moq} <ProvBadge kind="sample" /></td>
                    <td className="py-2 pr-2"><MoneyRange pair={row.priceUsd} settings={settings} /></td>
                    <td className="py-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => onCompare(row.id)}>
                        {compareIds.includes(row.id) ? "已对比" : "对比"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">主推单品 0 个。没有目录单品的英文名或别名和这些实测词完全一致。</p>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">机会指数保持未知，不套用示例公式。{INQUIRY_FORMULA}</p>
      </Card>

      <Card className="p-4">
        <SectionTitle kicker="Keywords" title="实测词" action={<ProvBadge kind="measured" />} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-2 font-medium">词</th>
                <th className="py-2 pr-2 font-medium">月均搜索</th>
                <th className="py-2 pr-2 font-medium">最近月份</th>
                <th className="py-2 pr-2 font-medium">近3个月均</th>
                <th className="py-2 pr-2 font-medium">CPC</th>
                <th className="py-2 font-medium">竞争</th>
              </tr>
            </thead>
            <tbody>
              {view.keywords.map((row) => (
                <tr key={row.id} className="border-b last:border-0">
                  <td className="py-2 pr-2 font-medium">{row.keyword}</td>
                  <td className="py-2 pr-2"><Metric value={row.monthlySearches} /></td>
                  <td className="py-2 pr-2"><Latest latest={row.latest} /></td>
                  <td className="py-2 pr-2"><Metric value={row.recentAverage} missing={row.recentMissing} /></td>
                  <td className="py-2 pr-2">{row.cpc == null ? <Unknown /> : <span>${row.cpc.toFixed(2)} <ProvBadge kind="measured" /></span>}</td>
                  <td className="py-2">{row.competition ? <span>{row.competition} <ProvBadge kind="measured" /></span> : <Unknown />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-4">
          <SectionTitle kicker="Markets" title="市场对照" />
          <p className="mb-3 text-sm text-muted-foreground">{marketNote} 这一列只读各市场自己的实测词，不用示例倍率互相填。</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 font-medium">市场</th>
                  <th className="py-2 font-medium">实测词</th>
                  <th className="py-2 font-medium">月均中位</th>
                  <th className="py-2 font-medium">近3月均中位</th>
                  <th className="py-2 font-medium">语言</th>
                </tr>
              </thead>
              <tbody>
                {view.markets.map((market) => (
                  <tr key={market.marketId} className={market.marketId === selectedMarket ? "bg-muted/60" : "border-b"}>
                    <td className="py-2">{market.name}</td>
                    <td className="py-2">{market.keywordCount ? <span>{market.keywordCount} <ProvBadge kind="measured" /></span> : <Unknown />}</td>
                    <td className="py-2">{market.monthlyMedian == null ? <Unknown /> : <span>{formatInt(market.monthlyMedian)} <ProvBadge kind="measured" /></span>}</td>
                    <td className="py-2">{market.recentMedian == null ? <Unknown /> : <span>{formatInt(market.recentMedian)} <ProvBadge kind="measured" /></span>}</td>
                    <td className="py-2">{market.lang}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle kicker="Competition" title="竞争" action={<ProvBadge kind={competitionKnown ? "measured" : "unknown"} />} />
          {competitionKnown ? (
            <p className="text-sm leading-6">
              实测词的竞争程度：低 {view.competition.low}，中 {view.competition.mid}，高 {view.competition.high}。
              这是关键词竞争，不是网站流量占比，也不是目录里的示例竞争结构。
            </p>
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">竞争程度未知。目录里的示例竞争结构不套到这个市场上。</p>
          )}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">机会指数仍然未知。要看前十是谁，去数据工位查当次搜索结果。</p>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ name, value, unit, tag, foot }: { name: string; value: string; unit: string; tag: "measured" | "assumption" | "unknown"; foot: string }) {
  return (
    <Card className="gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{name}</p>
        <ProvBadge kind={tag} />
      </div>
      <p className="text-3xl font-semibold tracking-tight">
        {value}
        {unit ? <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span> : null}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">{foot}</p>
    </Card>
  );
}

function Unknown() {
  return <span>未知 <ProvBadge kind="unknown" /></span>;
}

function Metric({ value, missing }: { value: number | null; missing?: Array<{ year: number; month: number }> }) {
  if (value == null) {
    const note = missing?.length ? missingMonthsCopy(missing) : null;
    return (
      <span>
        未知 <ProvBadge kind="unknown" />
        {note ? <span className="mt-1 block text-xs text-muted-foreground">{note}</span> : null}
      </span>
    );
  }
  return <span>{formatInt(value)} <ProvBadge kind="measured" /></span>;
}

function Latest({ latest }: { latest: { year: number; month: number; volume: number } | null }) {
  if (!latest) return <Unknown />;
  return (
    <span>
      <span className="block">{monthStamp(latest)}</span>
      {formatInt(latest.volume)} <ProvBadge kind="measured" />
    </span>
  );
}
