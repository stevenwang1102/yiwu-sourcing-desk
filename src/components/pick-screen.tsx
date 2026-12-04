"use client";

import { FieldSelect, ProvBadge, SectionTitle } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DFS_LANGUAGES, DFS_MARKETS, PICK_SERP_CAP, dfsMarketNotice, presetForDesk } from "@/lib/dfs/constants";
import { pickPrefillFromSearch } from "@/lib/dfs/pick-prefill";
import { autoWriteConfirmation } from "@/lib/dfs/library-write";
import {
  canReusePickBrowser,
  competitionText,
  knownOrUnknown,
  latestMonthText,
  listedPriceText,
  parsePickRequest,
  pickBillPreview,
  salesLabel,
  type PickFailure,
  type PickHeatRow,
  type PickKind,
  type PickRecommendation,
  type PickSuccess,
} from "@/lib/dfs/pick";
import { getPickSession, getServerPickSession, subscribePickSession, writePickSession } from "@/lib/dfs/pick-session";
import { pickVolumeWrite } from "@/lib/dfs/pick-write";
import type { DfsAccountResponse, DfsPublicError } from "@/lib/dfs/types";
import { missingMonthsCopy } from "@/lib/dfs/volume-window";
import { useStore } from "@/lib/storage";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

const BROWSER_REUSE_NOTE = "这次用的是本浏览器 24 小时内相同条件的结果，没有再次请求 DataForSEO，因此没有再扣查询费。";

function formatUsd(value: number) {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function PickScreen() {
  const params = useSearchParams();
  const prefill = pickPrefillFromSearch(params.toString());
  const { workspace, saveDfsMeasured, state } = useStore();
  const preset = presetForDesk(workspace.market);
  const linked = prefill.marketId ? DFS_MARKETS.find((item) => item.id === prefill.marketId) : null;
  const [kind, setKind] = useState<PickKind>(prefill.keyword.includes("\n") ? "exact" : "seed");
  const [text, setText] = useState(prefill.keyword);
  const [marketId, setMarketId] = useState<string>(linked?.id ?? preset?.id ?? "unset");
  const [languageCode, setLanguageCode] = useState<string>(linked?.languageCode ?? preset?.languageCode ?? "");
  const [account, setAccount] = useState<DfsAccountResponse | DfsPublicError | null>(null);
  const [checking, setChecking] = useState(true);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("打开页面时只核对账户和价目，不会创建关键字任务，也不会查询搜索结果。");
  const session = useSyncExternalStore(subscribePickSession, getPickSession, getServerPickSession);
  const preview = pickBillPreview(kind);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    fetch("/api/dataforseo/status", { signal: controller.signal })
      .then((response) => response.json())
      .then((body: DfsAccountResponse | DfsPublicError) => {
        if (alive) setAccount(body);
      })
      .catch(() => {
        if (!alive) return;
        setAccount({
          ok: false,
          configured: false,
          code: "network",
          message: "没有读到 DataForSEO 账户接口。这次没有查词，也没有查搜索结果。",
          retryAfterSeconds: null,
        });
      })
      .finally(() => {
        if (alive) setChecking(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, []);

  function remember(response: PickSuccess) {
    writePickSession({
      v: 1,
      savedAt: response.fetchedAt,
      cacheKey: response.cacheKey,
      baseMessage: response.message,
      response,
    });
  }

  function finishStatus(base: string, response: PickSuccess) {
    const write = pickVolumeWrite(response);
    if (!write.write) return base;
    const counts = saveDfsMeasured(write.drafts, state.assignCustomerId);
    const line = autoWriteConfirmation(counts, write.drafts.length);
    if (!line) return base;
    if (counts.added || counts.updated) toast.success(line);
    return `${base}${line}`;
  }

  async function runPick(refresh: boolean) {
    if (running) return;
    const parsed = parsePickRequest({ kind, marketId, languageCode, text, refresh });
    if (!parsed.ok) {
      setStatusText(parsed.message);
      return;
    }
    const current = getPickSession();
    if (!refresh && current && canReusePickBrowser(current, parsed.value.cacheKey)) {
      setStatusText(finishStatus(`${BROWSER_REUSE_NOTE}${current.response.message}`, current.response));
      return;
    }
    setRunning(true);
    setStatusText(refresh ? "正在重新向 DataForSEO 发起这一轮，会计费…" : "正在向 DataForSEO 发起这一轮…");
    try {
      const response = await fetch("/api/dataforseo/pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, marketId, languageCode, text, refresh }),
      });
      const body = (await response.json()) as PickSuccess | PickFailure;
      if (!body.ok) {
        setStatusText(body.message);
        return;
      }
      remember(body);
      setStatusText(finishStatus(body.message, body));
    } catch {
      setStatusText("浏览器没有送到选品接口。请再试一次。如果刚才那一轮其实已经受理，相同条件短时间内再点可能被算作重复任务。");
    } finally {
      setRunning(false);
    }
  }

  const setupBlocked = account?.ok === false && account.code !== "network";
  const canSearch = !checking && account != null && !setupBlocked && marketId !== "unset" && Boolean(languageCode) && Boolean(text.trim());
  const result = session?.response.serpTier === "advanced" ? session.response : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Heat pick</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">热度选品</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          选一个市场和它的语言，填精确词，或填一个泛词。点「开始选品（会计费）」之后，才按搜索热度测量，并给出当次搜索结果里看得到的款。搜索量是热度，不是销量。没有销量数字时，销量标为未知。这些款按搜索热度和搜索结果可见度推荐，不是已核实卖出了多少件。
        </p>
      </div>
      <Card id="heat-pick" className="scroll-mt-24 p-4">
        <SectionTitle title="发起一轮" action={<ProvBadge kind={result?.recommendations.length ? "verify" : "unknown"} />} />
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" variant={kind === "seed" ? "default" : "outline"} onClick={() => setKind("seed")}>泛词</Button>
          <Button size="sm" variant={kind === "exact" ? "default" : "outline"} onClick={() => setKind("exact")}>精确词</Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1 text-sm md:col-span-2">
            {kind === "seed" ? "泛词" : "精确关键词"}
            {kind === "seed" ? (
              <Input
                value={text}
                maxLength={80}
                placeholder="例如 wireless earbuds"
                onChange={(event) => setText(event.target.value)}
              />
            ) : (
              <Textarea
                rows={4}
                value={text}
                placeholder={"一行一个词，或用逗号分开。最多 20 个。例如：\nwireless earbuds\nearbuds case"}
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </label>
          <label className="space-y-1 text-sm">
            市场
            <FieldSelect
              value={marketId}
              onChange={(value) => {
                setMarketId(value);
                const next = DFS_MARKETS.find((item) => item.id === value);
                if (next) setLanguageCode(next.languageCode);
              }}
              options={[
                ...(marketId === "unset" ? [{ value: "unset", label: "请选择市场" }] : []),
                ...DFS_MARKETS.map((item) => ({ value: item.id, label: `${item.label} · ${item.languageLabel}` })),
              ]}
            />
          </label>
          <label className="space-y-1 text-sm">
            语言
            {languageCode ? (
              <FieldSelect
                value={languageCode}
                onChange={setLanguageCode}
                options={DFS_LANGUAGES.map((item) => ({ value: item.id, label: item.id === "uk" ? `${item.label}（uk，不是英国）` : item.label }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">先选市场。语言跟着这个市场，不会默认成英语。</p>
            )}
          </label>
        </div>
        {dfsMarketNotice(workspace.market) ? (
          <p className="mt-3 rounded-lg border border-dashed px-3 py-2 text-sm leading-6">{dfsMarketNotice(workspace.market)}</p>
        ) : null}
        <div className="mt-3 rounded-lg border border-dashed px-3 py-2 text-sm leading-6">
          <p className="font-medium">开始前最多 {preview.maxSteps} 步会计费</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
            {preview.lines.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-1 text-muted-foreground">搜索结果最多 {PICK_SERP_CAP} 个词，用的是带商品图的完整搜索结果。普通结果没有图片。有图片的热门商品优先，否则用该条结果自带的图片。没有图片才标无图。不会把 google.com/goto 改写成猜测的域名。以前留下的无图结果不会再当作这次的结果。</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={!canSearch || running} onClick={() => void runPick(false)}>
            {running ? "选品中…" : "开始选品（会计费）"}
          </Button>
          <Button variant="outline" disabled={!canSearch || running} onClick={() => void runPick(true)}>
            重新请求（会计费）
          </Button>
        </div>
        <div className="mt-3 space-y-1 text-sm leading-6" aria-live="polite">
          {checking ? <p>正在检查 DataForSEO 配置和余额…这一步只走不计费的账户接口，不会查关键字，也不会查搜索结果。</p> : null}
          {account?.ok ? (
            <p>
              已连接 DataForSEO。余额 {account.balance == null ? "未知" : formatUsd(account.balance)}。
              上面的步数是这一轮最多会扣的次数，不是已经扣掉的费用。{account.note}
            </p>
          ) : null}
          {account && !account.ok ? <p>{account.message}</p> : null}
          <p>{statusText}</p>
          {session?.response.serpTier === "advanced" ? <p>下面如果有表，是本浏览器留下的上次结果。打开页面没有为了显示它再向 DataForSEO 查词或查搜索结果，也不会把它再写入实测词表。</p> : null}
          {session && session.response.serpTier !== "advanced" ? (
            <p>这台浏览器还留着加上主图之前的结果，那些款没有图片。打开本页不会重新查询，也不会扣费。点「开始选品（会计费）」会重新查带图片的搜索结果。</p>
          ) : null}
        </div>
      </Card>
      {result ? <PickResult result={result} /> : null}
    </div>
  );
}

function PickResult({ result }: { result: PickSuccess }) {
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle
          title="实测热度"
          action={<ProvBadge kind={result.heat.length ? "measured" : "unknown"} />}
        />
        <p className="text-sm leading-6 text-muted-foreground">
          {result.languageLabel} / {result.locationLabel}。
          {result.kind === "seed" ? `泛词「${result.seed ?? ""}」。` : "精确词，没有扩展。"}
          实际计费 {result.chargedSteps} 步，复用 {result.reusedSteps} 步。
          月均是整段平均，不是最近一个月。近 3 个月均缺月时是未知，不会补 0。
        </p>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{result.message}</p>
        {result.heat.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2">词</th>
                  <th className="py-2 pr-2">月均</th>
                  <th className="py-2 pr-2">最近月份</th>
                  <th className="py-2 pr-2">近3月均</th>
                  <th className="py-2 pr-2">热度依据</th>
                  <th className="py-2 pr-2">CPC</th>
                  <th className="py-2 pr-2">竞争</th>
                  <th className="py-2 pr-2">搜索结果</th>
                  <th className="py-2">来源</th>
                </tr>
              </thead>
              <tbody>
                {result.heat.map((row) => <HeatRow key={row.keyword} row={row} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">这次搜索量没有返回词条。没有推荐款，也没有用起步目录补商品。</p>
        )}
      </Card>
      <Card className="p-4">
        <SectionTitle title="按搜索热度推荐的款" action={<ProvBadge kind={result.recommendations.length ? "verify" : "unknown"} />} />
        <p className="text-sm leading-6 text-muted-foreground">
          名称、链接和主图按接口返回展示。有购物或热门商品时用那些标题；没有时用搜索列表，并写明这只是搜索结果里的可见度。主图放在方框里完整显示，不裁切。同一条结果里如果有更清晰的原图，就用那张；只有小缩略图时不把它拉满。没有图片，或图片地址是跳转链接、不能当图片显示时，标为无图。不会用起步目录或库存图代替。参考标价紧挨在款名后面，是这条搜索结果里的标价，需核实，不是销量，也不是义乌洲凯的报价。没有标价就标未知。销量没有接口数字，一律未知。
        </p>
        {result.recommendations.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[1480px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="w-80 min-w-80 py-2 pr-3">主图</th>
                  <th className="py-2 pr-2">款</th>
                  <th className="py-2 pr-2">
                    参考标价
                    <span className="mt-0.5 block font-normal">搜索结果标价，需核实</span>
                  </th>
                  <th className="py-2 pr-2">链接</th>
                  <th className="py-2 pr-2">关联词</th>
                  <th className="py-2 pr-2">月均</th>
                  <th className="py-2 pr-2">最近月份</th>
                  <th className="py-2 pr-2">近3月均</th>
                  <th className="py-2 pr-2">CPC</th>
                  <th className="py-2 pr-2">竞争</th>
                  <th className="py-2 pr-2">销量</th>
                  <th className="py-2">来源</th>
                </tr>
              </thead>
              <tbody>
                {result.recommendations.map((row, index) => <RecommendationRow key={`${row.keyword}-${row.title}-${index}`} row={row} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">这次没有推荐款。销量未知。没有从起步目录补商品。</p>
        )}
      </Card>
    </div>
  );
}

function HeatRow({ row }: { row: PickHeatRow }) {
  const missing = missingMonthsCopy(row.missingMonths);
  return (
    <tr className="border-b align-top">
      <td className="py-2 pr-2">{row.keyword}</td>
      <td className="py-2 pr-2">{knownOrUnknown(row.monthlySearches)} <ProvBadge kind={row.monthlySearches == null ? "unknown" : "measured"} /></td>
      <td className="py-2 pr-2">{latestMonthText(row.latestMonth)} <ProvBadge kind={row.latestMonth ? "measured" : "unknown"} /></td>
      <td className="py-2 pr-2">
        {knownOrUnknown(row.recentAverage)}
        {row.recentAverage == null && missing ? <span className="mt-1 block text-xs text-muted-foreground">{missing}</span> : null}
        <ProvBadge kind={row.recentAverage == null ? "unknown" : "measured"} />
      </td>
      <td className="py-2 pr-2">{row.heatBasis ?? "未知"}{row.heat == null ? "" : ` ${knownOrUnknown(row.heat)}`}</td>
      <td className="py-2 pr-2">{row.cpc == null ? "未知" : formatUsd(row.cpc)} <ProvBadge kind={row.cpc == null ? "unknown" : "measured"} /></td>
      <td className="py-2 pr-2">{competitionText(row.competition, row.competitionIndex)} <ProvBadge kind={row.competition == null && row.competitionIndex == null ? "unknown" : "measured"} /></td>
      <td className="py-2 pr-2">{row.serpCalled ? "已查" : "未查"}</td>
      <td className="py-2">{row.source} <ProvBadge kind="measured" /></td>
    </tr>
  );
}

const MAIN_IMAGE_BOX = "block h-80 w-80 min-h-80 min-w-80 shrink-0";

function ProductImage({ title, imageUrl }: { title: string; imageUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!imageUrl || failed) {
    return (
      <div className={`${MAIN_IMAGE_BOX} flex flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-muted text-sm text-muted-foreground`} role="img" aria-label="无图">
        无图
        <ProvBadge kind="unknown" />
      </div>
    );
  }
  return (
    <div className={`${MAIN_IMAGE_BOX} flex items-center justify-center overflow-hidden rounded-md border bg-white`}>
      {/* The address is the image URL the API returned. A loader would proxy it and can break a signed thumbnail. */}
      {/* The frame stays square. The bitmap keeps its own size up to that frame, so a small thumb is not stretched and a full photo is not cropped. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt={title}
        className="max-h-full max-w-full object-contain"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function RecommendationRow({ row }: { row: PickRecommendation }) {
  const missing = missingMonthsCopy(row.missingMonths);
  return (
    <tr className="border-b align-top">
      <td className="w-80 min-w-80 py-2 pr-3">
        <ProductImage title={row.title} imageUrl={row.imageUrl} />
      </td>
      <td className="py-2 pr-2">
        {row.title}
        <span className="mt-1 block text-xs text-muted-foreground">{row.listingLabel}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {row.domain ? `接口返回的域名 ${row.domain}` : "接口返回的域名 未知"}
        </span>
      </td>
      <td className="py-2 pr-3 whitespace-nowrap">
        <span className="block text-xs text-muted-foreground">参考标价</span>
        <span className="text-base font-medium">{listedPriceText(row.listedPrice)}</span>
        <span className="mt-1 block"><ProvBadge kind={row.listedPrice ? "verify" : "unknown"} /></span>
      </td>
      <td className="py-2 pr-2 break-all">
        {row.url ? (
          <a href={row.url} target="_blank" rel="noreferrer" className="underline">{row.url}</a>
        ) : (
          <>链接 未知 <ProvBadge kind="unknown" /></>
        )}
      </td>
      <td className="py-2 pr-2">{row.keyword}</td>
      <td className="py-2 pr-2">{knownOrUnknown(row.monthlySearches)} <ProvBadge kind={row.monthlySearches == null ? "unknown" : "measured"} /></td>
      <td className="py-2 pr-2">{latestMonthText(row.latestMonth)} <ProvBadge kind={row.latestMonth ? "measured" : "unknown"} /></td>
      <td className="py-2 pr-2">
        {knownOrUnknown(row.recentAverage)}
        {row.recentAverage == null && missing ? <span className="mt-1 block text-xs text-muted-foreground">{missing}</span> : null}
        <ProvBadge kind={row.recentAverage == null ? "unknown" : "measured"} />
      </td>
      <td className="py-2 pr-2">{row.cpc == null ? "未知" : formatUsd(row.cpc)} <ProvBadge kind={row.cpc == null ? "unknown" : "measured"} /></td>
      <td className="py-2 pr-2">{competitionText(row.competition, row.competitionIndex)}</td>
      <td className="py-2 pr-2">{salesLabel(row.sales)} <ProvBadge kind="unknown" /></td>
      <td className="py-2">
        <ul className="space-y-1 text-xs leading-5">
          {row.sources.map((source) => (
            <li key={source}>
              {source} <ProvBadge kind={source.includes("搜索量") ? "measured" : "verify"} />
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}
