"use client";

import { MeasuredDashboard } from "@/components/measured-dashboard";
import { categoryLabel } from "@/lib/categories";
import { libraryDashboard } from "@/lib/dashboard-library";
import { MARKET_MAP } from "@/lib/markets";
import { useStore } from "@/lib/storage";

export function Dashboard() {
  const { settings, workspace, state } = useStore();
  const view = libraryDashboard({
    measured: state.measured,
    market: workspace.market,
    category: workspace.category,
    settings,
  });
  const scopeText = workspace.category === "all" ? "全部类目" : categoryLabel(settings, workspace.category);

  return (
    <MeasuredDashboard
      view={view}
      settings={settings}
      marketName={MARKET_MAP[workspace.market].name}
      scopeText={scopeText}
      marketNote={MARKET_MAP[workspace.market].note}
      selectedMarket={workspace.market}
    />
  );
}
