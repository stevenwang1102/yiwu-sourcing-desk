"use client";

import { FieldSelect, ProvBadge, SectionTitle } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BROWSER_CACHE_TTL_MS, DFS_LANGUAGES, DFS_MARKETS, dfsMarketNotice, presetForDesk } from "@/lib/dfs/constants";
import { observationsFromSerp } from "@/lib/dfs/serp-save";
import { getDfsSerpSession, getServerDfsSerpSession, subscribeDfsSerpSession, writeDfsSerpSession } from "@/lib/dfs/serp-session";
import type { DfsAccountResponse, DfsPublicError, DfsSerpItem, DfsSerpResponse } from "@/lib/dfs/types";
import { parseSerpInput } from "@/lib/dfs/validate";
import { matchProductId } from "@/lib/match-product";
import { useStore } from "@/lib/storage";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

const BROWSER_REUSE_NOTE = "这次用的是本浏览器 24 小时内相同条件的搜索结果，没有再次请求 DataForSEO，因此没有再扣 SERP 费用。";

function formatUsd(value: number) {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

function safeHttp(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return value;
  } catch {
    return null;
  }
}

export function SerpPanel({ initialKeyword, initialMarket }: { initialKeyword: string; initialMarket: string }) {
  const preset = presetForDesk(initialMarket);
  const { addSerp } = useStore();
  const [text, setText] = useState(initialKeyword);
  const [marketId, setMarketId] = useState<string>(preset?.id ?? "unset");
  const [languageCode, setLanguageCode] = useState<string>(preset?.languageCode ?? "");
  const [account, setAccount] = useState<DfsAccountResponse | DfsPublicError | null>(null);
  const [checking, setChecking] = useState(true);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("打开页面时只核对账户和价目，不会查询搜索结果。");
  const session = useSyncExternalStore(subscribeDfsSerpSession, getDfsSerpSession, getServerDfsSerpSession);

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
          message: "没有读到 DataForSEO 账户接口。粘贴录入仍可使用。这一步没有查询搜索结果。",
          retryAfterSeconds: null,
        });
      })
      .finally(() => {
        if (alive) setChecking(false);
      });
    if (window.location.hash === "#serp") {
      document.getElementById("serp")?.scrollIntoView({ block: "start" });
    }
    return () => {
      alive = false;
      controller.abort();
    };
  }, []);

  async function refreshAccount(quiet = false) {
    if (!quiet) setChecking(true);
    try {
      const response = await fetch("/api/dataforseo/status");
      setAccount((await response.json()) as DfsAccountResponse | DfsPublicError);
    } catch {
      setAccount({
        ok: false,
        configured: false,
        code: "network",
        message: "没有读到 DataForSEO 账户接口。粘贴录入仍可使用。这一步没有查询搜索结果。",
        retryAfterSeconds: null,
      });
    } finally {
      if (!quiet) setChecking(false);
    }
  }

  function remember(response: DfsSerpResponse, baseMessage: string, savedAt: string) {
    writeDfsSerpSession({ v: 1, savedAt, baseMessage, response });
  }

  async function runSearch(refresh: boolean) {
    if (running) return;
    if (!account || (account.ok === false && account.code !== "network")) {
      setStatusText(account && !account.ok ? account.message : "还在检查账户。这次没有查询搜索结果。");
      return;
    }
    const parsed = parseSerpInput({ marketId, languageCode, text, refresh });
    if (!parsed.ok) {
      setStatusText(parsed.message);
      return;
    }
    const current = getDfsSerpSession();
    const savedAt = current ? Date.parse(current.savedAt) : Number.NaN;
    if (!refresh && current && current.response.cacheKey === parsed.value.cacheKey && Number.isFinite(savedAt) && Date.now() - savedAt < BROWSER_CACHE_TTL_MS) {
      const response: DfsSerpResponse = {
        ...current.response,
        reused: true,
        charged: false,
        cost: null,
        reuseNote: BROWSER_REUSE_NOTE,
        message: `${BROWSER_REUSE_NOTE}${current.baseMessage}`,
      };
      remember(response, current.baseMessage, current.savedAt);
      setStatusText(BROWSER_REUSE_NOTE);
      return;
    }
    setRunning(true);
    setStatusText(refresh ? "正在重新向 DataForSEO 要一次搜索结果，这一次会计费…" : "正在向 DataForSEO 要一次搜索结果…");
    try {
      const response = await fetch("/api/dataforseo/serp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketId, languageCode, text, refresh }),
      });
      const body = (await response.json()) as DfsSerpResponse | DfsPublicError;
      if (!body.ok) {
        setStatusText(body.message);
        return;
      }
      remember(body, body.message, body.fetchedAt);
      setStatusText(body.reuseNote ?? body.message);
      if (body.charged) void refreshAccount(true);
    } catch {
      setStatusText("浏览器没有送到搜索结果接口。请再试一次。如果刚才那次其实已经受理，相同条件短时间内再点可能被算作重复任务。");
    } finally {
      setRunning(false);
    }
  }

  function saveRows() {
    if (!result) {
      toast.error("还没有可写入的搜索结果。");
      return;
    }
    const rows = observationsFromSerp(result);
    if (!rows.length) {
      toast.error("没有可写入的行。空名次不会被补上。");
      return;
    }
    addSerp(rows.map((row) => ({ ...row, productId: matchProductId(row.keyword) })));
    toast.success(`已写入 ${rows.length} 条当次观察。来源 DataForSEO，标为实测。空着的名次没有写入。`);
  }

  const setupBlocked = account?.ok === false && account.code !== "network";
  const canSearch = !checking && account != null && !setupBlocked;
  const quote = account?.ok ? account.serp : null;
  const result = session?.response ?? null;
  const hasResult = result != null;

  return (
    <Card id="serp" className="scroll-mt-24 p-4">
      <SectionTitle title="Google 搜索结果" action={<ProvBadge kind={hasResult ? "measured" : "unknown"} />} />
      <p className="text-sm leading-6 text-muted-foreground">
        填一个关键词，选市场和语言，再点「开始检索」。打开本页只核对账户和价目，不会向 DataForSEO 查搜索结果，也不会扣 SERP 费用。返回的自然结果和广告标为实测，来源是 DataForSEO；没返回的名次保持未知。这是查询当下、所选市场的一次观察，不是长期排名。这次没有广告，只说明当次返回是空的。不想查询时，仍可在下面粘贴。
      </p>
      <div className="mt-3 space-y-3">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-1 text-sm md:col-span-2">
            关键词
            <Input
              value={text}
              maxLength={200}
              placeholder="例如 wholesale silicone utensils"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !canSearch || running || !text.trim()) return;
                event.preventDefault();
                void runSearch(false);
              }}
            />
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
                ...DFS_MARKETS.map((item) => ({ value: item.id, label: item.label })),
              ]}
            />
          </label>
          <label className="space-y-1 text-sm">
            语言
            {languageCode ? (
              <FieldSelect value={languageCode} onChange={setLanguageCode} options={DFS_LANGUAGES.map((item) => ({ value: item.id, label: item.label }))} />
            ) : (
              <p className="text-sm text-muted-foreground">先选市场。不会默认成英语。</p>
            )}
          </label>
        </div>
        {dfsMarketNotice(initialMarket) ? (
          <p className="rounded-lg border border-dashed px-3 py-2 text-sm leading-6">{dfsMarketNotice(initialMarket)}</p>
        ) : null}
        <p className="text-xs leading-5 text-muted-foreground">
          一次只查一个词，桌面端，深度 10。地区和语言用上面选的市场，和搜索量查询同一套代码。没有对应语言时不会改成英语。从单品页进来只会预填，不会自动查询。
        </p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!canSearch || running || !text.trim() || marketId === "unset" || !languageCode} onClick={() => void runSearch(false)}>
            {running ? "检索中…" : "开始检索"}
          </Button>
          <Button variant="outline" disabled={!canSearch || running || !text.trim() || marketId === "unset" || !languageCode} onClick={() => void runSearch(true)}>
            重新请求（会计费）
          </Button>
          <Button variant="outline" disabled={checking} onClick={() => void refreshAccount()}>
            {checking ? "正在检查账户…" : "查看账户"}
          </Button>
        </div>
      </div>
      <div className="mt-3 space-y-1 text-sm leading-6" aria-live="polite">
        {checking ? <p>正在检查 DataForSEO 配置和余额…这一步只走不计费的账户接口，不会查询搜索结果。</p> : null}
        {account?.ok ? (
          <p>
            搜索结果已可手动获取。余额 {account.balance == null ? "未知" : formatUsd(account.balance)}。
            {quote?.cost == null ? "这一档标价未知。点「开始检索」仍会按账户价目扣一次。" : `这一档标价约 ${formatUsd(quote.cost)} / 次。这是价目，不是已经扣掉的费用。`}
            {account.note}
          </p>
        ) : null}
        {account && !account.ok ? <p>{account.message}</p> : null}
        <p>{statusText}</p>
        {session ? <p>下面如果有表，是本浏览器留下的上次结果。打开页面没有为了显示它再向 DataForSEO 查搜索结果。</p> : null}
      </div>
      {result ? <SerpResult result={result} onSave={saveRows} /> : null}
    </Card>
  );
}

function SerpResult({ result, onSave }: { result: DfsSerpResponse; onSave: () => void }) {
  const filled = result.organicSlots.filter((item) => item != null).length;
  const checkHref = safeHttp(result.checkUrl);
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{result.keyword}</span>
        <span className="text-muted-foreground">{result.languageLabel} / {result.locationLabel} · 桌面 · 深度 {result.depth}</span>
        <ProvBadge kind="measured" />
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        {result.reuseNote ?? result.message}
        {result.charged && result.cost != null ? ` 本次费用 ${formatUsd(result.cost)}。` : ""}
        {` 取回时间 ${new Date(result.fetchedAt).toLocaleString("zh-CN", { hour12: false })}。`}
        {result.observedAt ? ` 接口观察时间 ${result.observedAt}。` : " 接口没有给出观察时间。"}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        搜索引擎结果总数 {result.seResultsCount == null ? "未知" : result.seResultsCount.toLocaleString("zh-CN")}
        {result.seResultsCount == null ? null : "（接口返回的数字，不是用前十数出来的）"}。
        {checkHref ? (
          <>
            {" "}
            <a className="underline underline-offset-2" href={checkHref} target="_blank" rel="noreferrer">打开当次搜索核对</a>
          </>
        ) : " 接口没有给出核对链接。"}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onSave}>写入当次观察到搜索记录</Button>
        <span className="text-xs text-muted-foreground">只写入接口实际返回的行。空白名次不会写进去。</span>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">自然结果前 10 <ProvBadge kind={filled ? "measured" : "unknown"} /></p>
        <p className="mb-2 text-xs leading-5 text-muted-foreground">名次用接口的组内排名。某一名没有返回时，标题、链接和域名都是未知。</p>
        <SerpTable rows={result.organicSlots.map((item, index) => ({ item, slot: index + 1 }))} />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">广告 <ProvBadge kind={result.paid.length ? "measured" : "unknown"} /></p>
        {result.paid.length ? (
          <>
            <p className="mb-2 text-xs leading-5 text-muted-foreground">这些是当次结果里的广告。域名只显示接口给的值，没有就标未知，不用标题代替广告主。</p>
            <SerpTable rows={result.paid.map((item) => ({ item, slot: item.position }))} />
          </>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">这次结果里没有广告。这只说明当次返回是空的，不能当成这个词没有人投放。</p>
        )}
      </div>
      {result.featured.length ? (
        <div>
          <p className="mb-2 text-sm font-medium">精选摘要 <ProvBadge kind="measured" /></p>
          <p className="mb-2 text-xs leading-5 text-muted-foreground">精选摘要不是自然排名，单独列出，不占前十的名次。</p>
          <SerpTable rows={result.featured.map((item) => ({ item, slot: item.position }))} />
        </div>
      ) : null}
      {result.unrankedOrganic.length ? (
        <div>
          <p className="mb-2 text-sm font-medium">没有名次的自然结果 <ProvBadge kind="measured" /></p>
          <p className="mb-2 text-xs leading-5 text-muted-foreground">接口给了标题或链接，但没有给名次。这里不编排名，也不写入观察列表。</p>
          <SerpTable rows={result.unrankedOrganic.map((item) => ({ item, slot: null }))} />
        </div>
      ) : null}
      {result.extraOrganic.length ? (
        <div>
          <p className="mb-2 text-sm font-medium">没有放进前十表格的自然结果 <ProvBadge kind="measured" /></p>
          <p className="mb-2 text-xs leading-5 text-muted-foreground">名次按接口原样保留。重复名次或 10 名开外的行都没有改写进上面的空位。</p>
          <SerpTable rows={result.extraOrganic.map((item) => ({ item, slot: item.position }))} />
        </div>
      ) : null}
    </div>
  );
}

function SerpTable({ rows }: { rows: Array<{ item: DfsSerpItem | null; slot: number | null }> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 pr-2">名次</th>
            <th className="py-2 pr-2">标题</th>
            <th className="py-2 pr-2">域名</th>
            <th className="py-2">链接</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.slot ?? "x"}-${index}`} className="border-b align-top">
              <td className="py-2 pr-2">
                {row.item?.position ?? row.slot ?? "未知"}
                {row.item?.position != null ? null : <span className="ml-1"><ProvBadge kind="unknown" /></span>}
              </td>
              <td className="py-2 pr-2">
                <FieldValue value={row.item?.title ?? null} />
                {row.item?.description ? <span className="mt-1 block text-xs leading-5 text-muted-foreground">{row.item.description}</span> : null}
              </td>
              <td className="py-2 pr-2"><FieldValue value={row.item?.domain ?? null} /></td>
              <td className="py-2"><FieldValue value={row.item?.url ?? null} link /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FieldValue({ value, link }: { value: string | null; link?: boolean }) {
  if (!value) {
    return <span>未知 <ProvBadge kind="unknown" /></span>;
  }
  const href = link ? safeHttp(value) : null;
  return (
    <span>
      {href ? <a className="break-all underline underline-offset-2" href={href} target="_blank" rel="noreferrer">{value}</a> : <span className="break-all">{value}</span>}
      <span className="ml-1"><ProvBadge kind="measured" /></span>
    </span>
  );
}
