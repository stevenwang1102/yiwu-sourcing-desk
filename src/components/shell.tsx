"use client";

import { BrandLockup } from "@/components/brand-lockup";
import { FieldSelect, LinkButton, ProvBadge } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { enabledCategories } from "@/lib/categories";
import { libraryDashboard } from "@/lib/dashboard-library";
import { MARKETS } from "@/lib/markets";
import { trendKeywordCount } from "@/lib/trends";
import { useStore } from "@/lib/storage";
import { cn } from "cn";
import { BarChart3, FileText, FlaskConical, Menu, Moon, Search, Settings, Sparkles, Sun, Table2, X } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const NAV = [
  { href: "/", label: "选品大盘", icon: BarChart3, hint: "看结构" },
  { href: "/recommend", label: "按需推荐", icon: Sparkles, hint: "客户来了" },
  { href: "/trends", label: "行情推新", icon: Table2, hint: "主动出击" },
  { href: "/products", label: "单品分析", icon: FlaskConical, hint: "拆一个品" },
  { href: "/report", label: "选品报告", icon: FileText, hint: "一页给同事" },
  { href: "/pick", label: "热度选品", icon: Search, hint: "查热度推款" },
  { href: "/data", label: "数据工位", icon: FlaskConical, hint: "查词实测" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { settings, workspace, setMarket, setCategory, state } = useStore();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const markets = MARKETS.filter((item) => settings.markets.includes(item.id));
  const categories = enabledCategories(settings);
  const onTrends = pathname.startsWith("/trends");
  const measured = onTrends
    ? trendKeywordCount(state.measured, workspace.market, workspace.category, settings.categories)
    : libraryDashboard({
      measured: state.measured,
      market: workspace.market,
      category: workspace.category,
      settings,
    }).keywordCount;
  const libraryCount = state.measured.length;
  const measuredLabel = onTrends
    ? measured ? `当前清单 ${measured} 条实测词` : "当前清单尚无实测"
    : measured
      ? `${workspace.category === "all" ? "本市场" : "本类目"} ${measured} 条实测词`
      : libraryCount
        ? `${workspace.category === "all" ? "本市场" : "本类目"}尚无实测`
        : "尚无实测";
  const measuredKind = onTrends ? (measured ? "measured" : "unknown") : measured ? "measured" : libraryCount ? "unknown" : "sample";

  const nav = (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-4">
        <BrandLockup tone="sidebar" />
        <p className="mt-3 text-xs leading-5 text-sidebar-foreground/70">市场采购公司的选品工作台。推荐给海外买家，不是工厂建站决策。</p>
      </div>
      <nav className="flex flex-1 flex-col gap-1 px-2">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                active && "bg-sidebar-accent text-sidebar-foreground",
              )}
            >
              <Icon className="size-4 opacity-80" />
              <span className="flex-1">{item.label}</span>
              <span className="text-[10px] text-sidebar-foreground/50">{item.hint}</span>
            </Link>
          );
        })}
        <div className="my-3 h-px bg-sidebar-border" />
        <Link href="/site" onClick={() => setOpen(false)} className={cn("rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent", pathname.startsWith("/site") && "bg-sidebar-accent text-sidebar-foreground")}>
          独立站规划
          <span className="ml-2 text-[10px] text-sidebar-foreground/50">可选</span>
        </Link>
        <Link href="/settings" onClick={() => setOpen(false)} className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent", pathname.startsWith("/settings") && "bg-sidebar-accent text-sidebar-foreground")}>
          <Settings className="size-4" /> 设置
        </Link>
      </nav>
      <div className="m-3 rounded-lg border border-sidebar-border bg-sidebar-accent/60 p-3 text-[11px] leading-5 text-sidebar-foreground/75">
        {onTrends
          ? "行情推新只读已经测过的词。搜索量、CPC 和竞争有数字才是实测，没有就是未知。季节和新品标记词库里还没有。"
          : "搜索量、CPC、难度、趋势和竞争结构在贴上工具导出之前都是示例。认证只写需核实。"}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border bg-sidebar lg:block">{nav}</aside>
      {open ? (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-label="关闭菜单" />
          <div className="absolute inset-y-0 left-0 w-72 bg-sidebar shadow-xl">{nav}</div>
        </div>
      ) : null}
      <div className="lg:pl-64">
        <header className="no-print sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 md:px-5">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="打开菜单">
              {open ? <X /> : <Menu />}
            </Button>
            <div className="min-w-0 shrink lg:hidden">
              <BrandLockup tone="header" />
            </div>
            <div className="min-w-[220px] flex-1 md:w-[280px] md:flex-none">
              <FieldSelect
                value={workspace.market}
                onChange={(value) => setMarket(value as typeof workspace.market)}
                options={markets.map((item) => ({ value: item.id, label: `${item.name} · ${item.lang}` }))}
              />
            </div>
            <div className="min-w-[140px] flex-1 md:max-w-[180px] md:flex-none">
              <FieldSelect
                value={workspace.category}
                onChange={(value) => setCategory(value)}
                options={[{ value: "all", label: "全部类目" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]}
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              {workspace.compareIds.length ? (
                <LinkButton href="/compare" variant="outline" size="sm">
                  对比 {workspace.compareIds.length}
                </LinkButton>
              ) : null}
              <span className="flex items-center gap-1" suppressHydrationWarning>
                <ProvBadge kind={measuredKind} suppressHydrationWarning />
                <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {measuredLabel}
                </span>
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label="切换深色模式"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              >
                <Sun className="hidden dark:block" />
                <Moon className="block dark:hidden" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-1.5 text-[11px] text-muted-foreground md:px-5">
            {onTrends ? (
              <span>行情推新只展示实测词库里已经有的搜索量、CPC 和竞争。有数字标实测，没有标未知。这一页不使用示例搜索量、示例 CPC、示例流量或示例趋势百分比。</span>
            ) : (
              <span>本页未贴工具导出的搜索量、CPC、流量和趋势都是示例数据，不代表真实行情。</span>
            )}
            {onTrends ? null : <ProvBadge kind="sample" />}
            <ProvBadge kind="measured" />
            <ProvBadge kind="unknown" />
            <ProvBadge kind="assumption" />
            <ProvBadge kind="verify" />
          </div>
        </header>
        <main className="shell-main px-3 py-4 md:px-5 md:py-6">{children}</main>
      </div>
    </div>
  );
}
