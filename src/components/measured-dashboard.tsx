"use client";

import { LinkButton, ProvBadge, SectionTitle } from "@/components/bits";
import { KeywordMatrix } from "@/components/keyword-matrix";
import { Card } from "@/components/ui/card";
import {
  LEAD_RULE,
  MATRIX_RULE,
  dashboardEmptyCopy,
  leadBasisCopy,
  matrixAxisCopy,
  type LibraryDashboard,
  type LibraryKeywordView,
} from "@/lib/dashboard-library";
import { missingMonthsCopy, monthStamp } from "@/lib/dfs/volume-window";
import { formatInt } from "@/lib/format";
import { INQUIRY_FORMULA } from "@/lib/sources";
import type { Settings } from "@/lib/types";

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
}: {
  view: LibraryDashboard;
  settings: Settings;
  marketName: string;
  scopeText: string;
  marketNote: string;
  selectedMarket: string;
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
  const empty = view.emptyReason === "none" ? null : dashboardEmptyCopy(view.emptyReason, view.marketKeywordCount);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Dashboard</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">选品大盘</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          {marketName}市场 · {scopeText}。下面按这个市场的实测词来排，不对照目录单品，也不套示例难度。月均是整段平均，不是最近一个月。没有数字是未知，返回的 0 仍是 0。其他市场的词不会算进来。
          {view.categoryTagged ? "" : " 词上还没有类目标签，所以只有全部类目会列出这些词。"}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          name="实测词"
          value={String(view.keywordCount)}
          unit="条"
          tag={view.keywordCount ? "measured" : "unknown"}
          foot={view.keywordCount
            ? "当前市场和类目下的搜索量、建议词或相关词。趋势热度不计入，也不会当成月搜索量。"
            : "当前筛选里没有实测词。条数是 0，搜索量仍是未知。"}
        />
        <Kpi
          name="月均搜索"
          value={countText(view.monthlyMedian)}
          unit=""
          tag={view.monthlyMedian == null ? "unknown" : "measured"}
          foot="这些词的整段月均中位数。没有数字的词不参与，也不当成 0。"
        />
        <Kpi
          name="近3个月均"
          value={countText(view.recentMedian)}
          unit=""
          tag={view.recentMedian == null ? "unknown" : "measured"}
          foot={view.keywordCount ? `${recentFoot}${latestFoot}` : "没有实测词，近 3 个月均保持未知。"}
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
        机会指数：未知。高意图占比：未知。词库里没有意图数据，也不用示例公式现编。
        {view.keywordCount ? leadBasisCopy(view.leadBasis) : ""}
      </p>

      {empty ? (
        <Card className="p-4">
          <SectionTitle kicker="Empty" title="这里还没有实测词" action={<ProvBadge kind="unknown" />} />
          <p className="text-sm leading-6 text-muted-foreground">{empty}</p>
          <div className="mt-3">
            <LinkButton href="/data" variant="outline" size="sm">打开数据工位</LinkButton>
          </div>
        </Card>
      ) : null}

      <Card className="p-4">
        <SectionTitle kicker="Matrix" title="机会矩阵" action={<ProvBadge kind={view.matrix.points.length ? "measured" : "unknown"} />} />
        <p className="mb-3 text-sm leading-6 text-muted-foreground">{MATRIX_RULE}</p>
        <KeywordMatrix matrix={view.matrix} keywords={view.keywords} emptyNote={empty ? "没有可画的实测词。" : matrixAxisCopy(null)} />
      </Card>

      <Card className="p-4">
        <SectionTitle kicker="Ranking" title="实测词排序" action={<ProvBadge kind={view.keywordCount ? "measured" : "unknown"} />} />
        <p className="mb-3 text-sm leading-6 text-muted-foreground">{LEAD_RULE} {view.keywordCount ? leadBasisCopy(view.leadBasis) : ""}</p>
        {view.keywords.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2 font-medium">词</th>
                  <th className="py-2 pr-2 font-medium">主推词</th>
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
                    <td className="py-2 pr-2">{row.lead ? <span>主推词 <ProvBadge kind="measured" /></span> : "—"}</td>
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
        ) : (
          <p className="text-sm text-muted-foreground">没有可排序的实测词。</p>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">机会指数保持未知，不套用示例公式。{INQUIRY_FORMULA}</p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-4">
          <SectionTitle kicker="Markets" title="市场对照" />
          <p className="mb-3 text-sm text-muted-foreground">
            {marketNote} 这一列只读各市场自己的实测词。当前类目筛选用同一条规则：没有类目标签的词不进具体类目。
          </p>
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
              这是关键词竞争，不是网站流量占比，也不是目录里的示例竞争结构，更不是机会指数。
            </p>
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">竞争程度未知。目录里的示例竞争结构不套到这个市场上。</p>
          )}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">机会指数仍然未知。高意图占比也是未知。要看前十是谁，去数据工位查当次搜索结果。</p>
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

function Metric({ value, missing }: { value: number | null; missing?: LibraryKeywordView["recentMissing"] }) {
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

function Latest({ latest }: { latest: LibraryKeywordView["latest"] }) {
  if (!latest) return <Unknown />;
  return (
    <span>
      <span className="block">{monthStamp(latest)}</span>
      {formatInt(latest.volume)} <ProvBadge kind="measured" />
    </span>
  );
}
