"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRODUCT_NAME_ZH } from "@/lib/brand";
import { categoryRecords } from "@/lib/categories";
import { formatFxRate, fxDraft, parseFxRate } from "@/lib/format";
import { MARKETS } from "@/lib/markets";
import { INQUIRY_FORMULA } from "@/lib/sources";
import { keywordStatus } from "@/lib/keyword-origin";
import { useStore } from "@/lib/storage";
import type { MarketId } from "@/lib/types";
import { useState } from "react";
import { toast } from "sonner";

export function SettingsScreen() {
  const { settings, updateSettings, resetAll, state } = useStore();
  const measuredCount = state.measured.filter((row) => keywordStatus(row) === "measured").length;

  function toggleMarket(id: MarketId, on: boolean) {
    const markets = on ? [...settings.markets, id] : settings.markets.filter((item) => item !== id);
    if (!markets.length) {
      toast.error("至少留一个市场");
      return;
    }
    updateSettings({ markets, defaultMarket: markets.includes(settings.defaultMarket) ? settings.defaultMarket : markets[0] });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">设置</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">公司显示名用在报告抬头。侧栏固定为{PRODUCT_NAME_ZH}。请使用你们自己的名称，不要把工具假装成某个官方品牌。</p>
      </div>
      <Card className="space-y-3 p-4">
        <Label htmlFor="company">公司显示名</Label>
        <Input id="company" value={settings.companyName} onChange={(event) => updateSettings({ companyName: event.target.value || PRODUCT_NAME_ZH })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            显示货币
            <select className="h-8 w-full rounded-lg border bg-transparent px-2" value={settings.currency} onChange={(event) => updateSettings({ currency: event.target.value as "USD" | "CNY" })}>
              <option value="USD">美元</option>
              <option value="CNY">人民币（按假设汇率）</option>
            </select>
          </label>
          <label className="space-y-1 text-sm" htmlFor="fx-usd-cny">
            假设汇率：1 美元兑人民币
            <AssumedRateField value={settings.fxUsdCny} onCommit={(fxUsdCny) => updateSettings({ fxUsdCny })} />
            <span id="fx-usd-cny-hint" className="block text-xs leading-5 text-muted-foreground">假设，不是银行牌价。离开输入框后显示两位小数，例如 7.20。</span>
          </label>
        </div>
      </Card>
      <Card className="p-4">
        <h2 className="font-medium">默认市场与类目</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {MARKETS.map((market) => (
            <label key={market.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={settings.markets.includes(market.id)} onCheckedChange={(checked) => toggleMarket(market.id, Boolean(checked))} />
              {market.name} · {market.lang}
            </label>
          ))}
        </div>
        <CategoryEditor />
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">假设比率</h2>
        <p className="text-sm leading-6 text-muted-foreground">{INQUIRY_FORMULA}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">询盘率
            <Input inputMode="decimal" value={settings.inquiryRate} onChange={(event) => updateSettings({ inquiryRate: clampRate(event.target.value, settings.inquiryRate) })} />
          </label>
          <label className="space-y-1 text-sm">点击份额
            <Input inputMode="decimal" value={settings.clickShare} onChange={(event) => updateSettings({ clickShare: clampRate(event.target.value, settings.clickShare) })} />
          </label>
          <label className="space-y-1 text-sm">验证点击次数
            <Input inputMode="numeric" value={settings.testClicks} onChange={(event) => updateSettings({ testClicks: Math.max(1, Number(event.target.value) || settings.testClicks) })} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">0.02 表示 2%。改这里不会把结果变成实测。</p>
      </Card>
      <Card className="p-4">
        <h2 className="font-medium">示例数据</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          当前有 {state.cases.length} 个案例、词库 {state.measured.length} 条（其中实测 {measuredCount} 条）、{state.customers.length} 个客户、{state.serp.length} 行搜索观察。恢复示例会清掉这些录入和客户名单，清掉本浏览器里尚未写入的 AnswerThePublic、DataForSEO 词和搜索结果，并放回预置的美国礼品询盘。自加的类目会一并清掉，二十四个官方类目恢复原名并重新开启。
        </p>
        <Button className="mt-3" variant="destructive" onClick={() => { resetAll(); toast.success("已恢复示例数据"); }}>恢复示例并清空录入</Button>
      </Card>
    </div>
  );
}

function AssumedRateField({ value, onCommit }: { value: number; onCommit: (next: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? formatFxRate(value);

  return (
    <Input
      id="fx-usd-cny"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      aria-describedby="fx-usd-cny-hint"
      value={shown}
      onFocus={() => setDraft(formatFxRate(value))}
      onChange={(event) => {
        const next = fxDraft(event.target.value);
        if (next != null) setDraft(next);
      }}
      onBlur={() => {
        const parsed = parseFxRate(draft ?? "");
        setDraft(null);
        if (parsed == null) {
          toast.error("假设汇率要是大于 0 的数字，例如 7.25。");
          return;
        }
        if (parsed !== value) onCommit(parsed);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

function CategoryEditor() {
  const { settings, addCategory, renameCategory, setCategoryEnabled, removeCategory } = useStore();
  const rows = categoryRecords(settings);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState("");

  function commitName(id: string) {
    const raw = drafts[id];
    if (raw == null) return;
    const result = renameCategory(id, raw);
    if (!result.ok) toast.error(result.message);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  return (
    <div className="mt-4 border-t pt-4">
      <h3 className="text-sm font-medium">要查询的类目</h3>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        二十四个官方类目可以改显示名，也可以停用，不能删除。目录里有单品的类目会显示这些单品；没有单品的类目不填示例货，搜索量、CPC 和竞争结构保持未知。自加类目同样不填示例货。至少留一个类目。
      </p>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2">
            <Checkbox
              checked={settings.categories.includes(row.id)}
              aria-label={`启用${drafts[row.id] ?? row.name}`}
              onCheckedChange={(checked) => {
                const result = setCategoryEnabled(row.id, Boolean(checked));
                if (!result.ok) toast.error(result.message);
              }}
            />
            <Input
              className="min-w-0 flex-1"
              aria-label={`${row.name}的名称`}
              value={drafts[row.id] ?? row.name}
              onChange={(event) => setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))}
              onBlur={() => commitName(row.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
            <span className="w-8 shrink-0 text-xs text-muted-foreground">{row.builtin ? "内置" : "自加"}</span>
            {row.builtin ? null : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`删除${row.name}`}
                onClick={() => {
                  const result = removeCategory(row.id);
                  if (!result.ok) toast.error(result.message);
                  else toast.success("已删除这个类目。内置目录没有动。");
                }}
              >
                删除
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const result = addCategory(adding);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          setAdding("");
          toast.success("已添加类目。目录里还没有单品，搜索量和 CPC 保持未知。");
        }}
      >
        <Input
          className="min-w-0 flex-1"
          aria-label="新类目名称"
          value={adding}
          placeholder="新类目，例如宠物用品"
          onChange={(event) => setAdding(event.target.value)}
        />
        <Button type="submit">添加类目</Button>
      </form>
    </div>
  );
}

function clampRate(value: string, fallback: number) {
  const next = Number(value);
  if (Number.isNaN(next)) return fallback;
  return Math.min(1, Math.max(0, next));
}
