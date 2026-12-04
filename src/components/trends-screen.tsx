"use client";

import { EmptyState, LinkButton, ProvBadge } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { categoryLabel } from "@/lib/categories";
import { missingMonthsCopy, monthStamp } from "@/lib/dfs/volume-window";
import { formatInt } from "@/lib/format";
import { MARKET_MAP } from "@/lib/markets";
import { useStore } from "@/lib/storage";
import {
  PAGE_MEASURED_NOTE,
  RANK_RULE,
  TREND_RULE,
  TRENDS_CHECK_NOTE,
  emptyMarketCopy,
  pickHref,
  trendBoard,
  type TrendKeywordCard,
} from "@/lib/trends";
import { toast } from "sonner";

export function TrendsScreen() {
  const { workspace, settings, state } = useStore();
  const market = MARKET_MAP[workspace.market];
  const selectedCategory = workspace.category === "all" ? "全部类目" : categoryLabel(settings, workspace.category);
  const board = trendBoard(state.measured, workspace.market, workspace.category, {
    enabled: settings.categories,
    companyName: settings.companyName,
    categoryName: selectedCategory,
    categoryLabelFor: (id) => categoryLabel(settings, id),
  });
  const marketEmpty = board.emptyReason === "no-measured";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Trends</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">行情推新</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          {market.name} · {market.lang}。这里是销售这周可以主动开口的词，只来自这个市场已经测过的搜索量。{RANK_RULE}
        </p>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{PAGE_MEASURED_NOTE}</p>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{TRENDS_CHECK_NOTE}</p>
      </div>

      <section>
        <h2 className="mb-1 font-medium">本周值得发</h2>
        <p className="mb-3 text-sm leading-6 text-muted-foreground">
          {board.categoryNote} 发给谁：未知。词库没有买家类型，不要按目录猜客户。
        </p>
        {marketEmpty ? (
          <EmptyState
            title="这个市场还没有实测词"
            body={emptyMarketCopy(market.name, market.lang)}
            action={(
              <div className="flex flex-wrap justify-center gap-2">
                <LinkButton href="/data" variant="outline" size="sm">打开数据工位</LinkButton>
                <LinkButton href={pickHref(workspace.market)} variant="outline" size="sm">打开热度选品</LinkButton>
              </div>
            )}
          />
        ) : board.week.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {board.week.map((card) => <TrendArticle key={card.id} card={card} />)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">当前筛选里没有实测词。不会改用起步目录的单品来填。</p>
        )}
      </section>

      <section>
        <h2 className="mb-1 font-medium">趋势向上</h2>
        <p className="mb-3 text-sm leading-6 text-muted-foreground">{TREND_RULE}</p>
        {board.rising.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {board.rising.map((card) => <TrendArticle key={card.id} card={card} />)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {marketEmpty
              ? "没有实测词，也就没有能算出来的上涨。"
              : "这些词里没有一条能用相邻月份算出上涨。缺月保持未知，不会补 0，也不会改用示例趋势。"}
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-medium">季节窗口</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          {board.seasonNote} <ProvBadge kind="unknown" />
        </p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {board.calendarNote} <ProvBadge kind="assumption" />
        </p>
      </section>

      <section>
        <h2 className="mb-3 font-medium">新品窗口</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          {board.freshNote} <ProvBadge kind="unknown" />
        </p>
      </section>

      <p className="text-xs leading-5 text-muted-foreground">
        公司名「{settings.companyName}」写在话术里。话术不冒充工厂，也不把搜索量说成销量或本周订单。
        Google Ads 经 DataForSEO 的数字，不要说成关键字规划师当场导出的结果。
      </p>
    </div>
  );
}

function TrendArticle({ card }: { card: TrendKeywordCard }) {
  const heat = heatLine(card);
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">实测词</p>
          <h3 className="font-semibold">{card.keyword}</h3>
        </div>
        {card.change.rising && card.change.percent != null ? (
          <span className="text-sm">+{card.change.percent}% <ProvBadge kind="measured" /></span>
        ) : null}
      </div>
      <p className="mt-2 text-sm">
        类目：{card.categoryLabel}{card.categoryTagged ? null : <> <ProvBadge kind="unknown" /></>}
      </p>
      <p className="mt-1 text-sm">{heat}</p>
      <dl className="mt-2 space-y-1 text-sm">
        <MetricRow label="月均搜索" value={card.monthlySearches} />
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">最近月份</dt>
          <dd>{card.latest ? <span>{monthStamp(card.latest)} {formatInt(card.latest.volume)} <ProvBadge kind="measured" /></span> : <Unknown />}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">近3个月均</dt>
          <dd>
            {card.recentAverage == null ? (
              <span>
                <Unknown />
                {card.recentMissing.length ? <span className="ml-1 text-xs text-muted-foreground">{missingMonthsCopy(card.recentMissing)}</span> : null}
              </span>
            ) : (
              <span>{formatInt(card.recentAverage)} <ProvBadge kind="measured" /></span>
            )}
          </dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">CPC</dt>
          <dd>{card.cpc == null ? <Unknown /> : <span>${card.cpc.toFixed(2)} <ProvBadge kind="measured" /></span>}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">竞争</dt>
          <dd>{card.competition ? <span>{card.competition} <ProvBadge kind="measured" /></span> : <Unknown />}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm leading-6">
        {card.change.tag === "measured" && card.change.percent != null ? (
          <span>相邻月 {card.change.percent > 0 ? "+" : ""}{card.change.percent}% <ProvBadge kind="measured" /></span>
        ) : (
          <span>相邻月涨幅未知 <ProvBadge kind="unknown" /></span>
        )}
      </p>
      <p className="text-sm leading-6 text-muted-foreground">{card.change.detail}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{card.sourceNote}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <LinkButton href={card.pickHref} size="sm" variant="outline">用这个词去热度选品</LinkButton>
        <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(card.pitch); toast.success("推新话术已复制"); }}>复制话术</Button>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">打开热度选品只带上这个词和当前市场，不会自动开始计费查询。</p>
    </Card>
  );
}

function heatLine(card: TrendKeywordCard) {
  if (card.heat.value == null || card.heat.basis == null) {
    return <span>排序热度：未知 <ProvBadge kind="unknown" /></span>;
  }
  if (card.heat.basis === "latest") {
    return <span>排序热度：最近月份 {card.heat.stamp} 的搜索量 {formatInt(card.heat.value)} <ProvBadge kind="measured" /></span>;
  }
  return <span>排序热度：整段月均 {formatInt(card.heat.value)} <ProvBadge kind="measured" /></span>;
}

function MetricRow({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value == null ? <Unknown /> : <span>{formatInt(value)} <ProvBadge kind="measured" /></span>}</dd>
    </div>
  );
}

function Unknown() {
  return <span>未知 <ProvBadge kind="unknown" /></span>;
}
