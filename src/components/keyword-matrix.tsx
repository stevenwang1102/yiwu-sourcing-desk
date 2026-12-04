"use client";

import { ProvBadge } from "@/components/bits";
import type { KeywordMatrix, LibraryKeywordView } from "@/lib/dashboard-library";
import { matrixAxisCopy } from "@/lib/dashboard-library";
import { missingMonthsCopy, monthStamp } from "@/lib/dfs/volume-window";
import { formatInt } from "@/lib/format";
import { useState } from "react";

const Y_LABEL = {
  recent: "近3个月均",
  cpc: "实测 CPC",
  competition: "竞争程度",
} as const;

function place(value: number, max: number, size: number) {
  if (max <= 0) return 0;
  return (value / max) * size;
}

function yTick(axis: KeywordMatrix["axis"], value: number) {
  if (axis === "cpc") return `$${value.toFixed(2)}`;
  if (axis === "competition") return value === 0 ? "低" : value === 1 ? "中" : "高";
  return formatInt(value);
}

export function KeywordMatrix({
  matrix,
  keywords,
  emptyNote,
}: {
  matrix: KeywordMatrix;
  keywords: LibraryKeywordView[];
  emptyNote?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const points = matrix.points;
  const currentId = points.some((point) => point.id === active) ? active : points[0]?.id ?? null;
  const current = keywords.find((row) => row.id === currentId) ?? null;
  const axis = matrix.axis;

  if (!points.length || !axis) {
    return <p className="text-sm leading-6 text-muted-foreground">{emptyNote ?? matrixAxisCopy(null)}</p>;
  }

  const xMax = Math.max(...points.map((point) => point.monthlySearches), 0);
  const yMax = axis === "competition" ? 2 : Math.max(...points.map((point) => point.y), 0);
  const yTicks = axis === "competition" ? [0, 1, 2] : yMax > 0 ? [0, yMax] : [0];
  const left = 72;
  const top = 16;
  const width = 548;
  const height = 332;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_280px]">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>横轴：月均搜索（向右更高）</span>
          <span>纵轴：{Y_LABEL[axis]}</span>
          <ProvBadge kind="measured" />
        </div>
        <svg viewBox="0 0 640 420" className="h-auto w-full rounded-xl border bg-card" role="img" aria-label="实测词散点图">
          <rect x={left} y={top} width={width} height={height} className="fill-muted/40" />
          <text x={left + width / 2} y="404" textAnchor="middle" className="fill-muted-foreground" fontSize="12">
            月均搜索 →
          </text>
          <text x={left} y={top + height + 16} className="fill-muted-foreground" fontSize="11">0</text>
          {xMax > 0 ? (
            <text x={left + width} y={top + height + 16} textAnchor="end" className="fill-muted-foreground" fontSize="11">
              {formatInt(xMax)}
            </text>
          ) : null}
          {yTicks.map((tick) => {
            const y = top + height - place(tick, yMax, height);
            return (
              <text key={tick} x={left - 8} y={y + 4} textAnchor="end" className="fill-muted-foreground" fontSize="11">
                {yTick(axis, tick)}
              </text>
            );
          })}
          {points.map((point) => {
            const cx = Math.round(left + place(point.monthlySearches, xMax, width));
            const cy = Math.round(top + height - place(point.y, yMax, height));
            const on = point.id === currentId;
            const row = keywords.find((item) => item.id === point.id);
            return (
              <g
                key={point.id}
                role="button"
                tabIndex={0}
                aria-label={point.keyword}
                className="cursor-pointer"
                onClick={() => setActive(point.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setActive(point.id);
                  }
                }}
              >
                <circle cx={cx} cy={cy} r="14" fill="transparent" />
                <circle cx={cx} cy={cy} r="8" className="fill-primary" opacity={on ? 1 : 0.78} stroke={on ? "var(--foreground)" : "transparent"} strokeWidth="2" />
                <title>{`${point.keyword}${row?.lead ? "，主推词" : ""}。月均 ${formatInt(point.monthlySearches)}，${Y_LABEL[axis]} ${yTick(axis, point.y)}`}</title>
              </g>
            );
          })}
        </svg>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{matrixAxisCopy(axis)}</p>
        {matrix.omitted > 0 ? (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">有 {matrix.omitted} 条词没画上。缺的那条轴是未知，没有补 0。</p>
        ) : null}
      </div>
      {current ? <KeywordDetail row={current} /> : null}
    </div>
  );
}

function KeywordDetail({ row }: { row: LibraryKeywordView }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="font-medium">{row.keyword}</p>
      {row.lead ? <p className="mt-1 text-xs text-muted-foreground">主推词 <ProvBadge kind="measured" /></p> : null}
      <dl className="mt-3 space-y-2 text-sm">
        <Detail label="月均搜索" value={row.monthlySearches} />
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">最近月份</dt>
          <dd>{row.latest ? `${monthStamp(row.latest)} ${formatInt(row.latest.volume)}` : "未知"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">近3个月均</dt>
          <dd>
            {row.recentAverage == null ? "未知" : formatInt(row.recentAverage)}
            {row.recentAverage == null && row.recentMissing.length ? (
              <span className="mt-1 block text-right text-xs text-muted-foreground">{missingMonthsCopy(row.recentMissing)}</span>
            ) : null}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">CPC</dt>
          <dd>{row.cpc == null ? "未知" : `$${row.cpc.toFixed(2)}`}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">竞争</dt>
          <dd>{row.competition ?? "未知"}</dd>
        </div>
      </dl>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value == null ? "未知" : formatInt(value)}</dd>
    </div>
  );
}
