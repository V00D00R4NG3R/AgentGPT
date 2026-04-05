// ==========================================
// Portfolio Statistics Dashboard Cards
// ==========================================

import React from "react";
import type { PortfolioStats } from "../../utils/trading-types";
import PopIn from "../motions/popin";

interface TradingStatsProps {
  stats: PortfolioStats;
  initialBalance: number;
}

const TradingStats: React.FC<TradingStatsProps> = ({ stats, initialBalance }) => {
  const multiplier = initialBalance > 0 ? stats.totalValue / initialBalance : 1;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <StatCard
        label="Portfolio Value"
        value={`$${formatNumber(stats.totalValue)}`}
        subtext={`${multiplier.toFixed(1)}x`}
        color={stats.totalPnl >= 0 ? "green" : "red"}
        delay={0.1}
      />
      <StatCard
        label="Total P&L"
        value={`${stats.totalPnl >= 0 ? "+" : ""}$${formatNumber(stats.totalPnl)}`}
        subtext={`${stats.totalPnlPercent >= 0 ? "+" : ""}${stats.totalPnlPercent.toFixed(1)}%`}
        color={stats.totalPnl >= 0 ? "green" : "red"}
        delay={0.15}
      />
      <StatCard
        label="Win Rate"
        value={`${(stats.winRate * 100).toFixed(1)}%`}
        subtext={`${stats.totalTrades} trades`}
        color={stats.winRate >= 0.5 ? "green" : "yellow"}
        delay={0.2}
      />
      <StatCard
        label="Open Positions"
        value={stats.openPositions.toString()}
        subtext="active"
        color="blue"
        delay={0.25}
      />
      <StatCard
        label="Profit Factor"
        value={stats.profitFactor === Infinity ? "INF" : stats.profitFactor.toFixed(2)}
        subtext="gross P / gross L"
        color={stats.profitFactor >= 1.5 ? "green" : "yellow"}
        delay={0.3}
      />
      <StatCard
        label="Max Drawdown"
        value={`${stats.maxDrawdown.toFixed(1)}%`}
        subtext="peak to trough"
        color={stats.maxDrawdown < 10 ? "green" : stats.maxDrawdown < 25 ? "yellow" : "red"}
        delay={0.35}
      />
    </div>
  );
};

interface StatCardProps {
  label: string;
  value: string;
  subtext: string;
  color: "green" | "red" | "yellow" | "blue";
  delay: number;
}

const colorMap = {
  green: "border-green-500/30 bg-green-500/10 text-green-400",
  red: "border-red-500/30 bg-red-500/10 text-red-400",
  yellow: "border-yellow-500/30 bg-yellow-500/10 text-yellow-400",
  blue: "border-blue-500/30 bg-blue-500/10 text-blue-400",
};

const StatCard: React.FC<StatCardProps> = ({ label, value, subtext, color, delay }) => (
  <PopIn delay={delay}>
    <div
      className={`rounded-lg border p-3 transition-all hover:scale-105 ${colorMap[color]}`}
    >
      <div className="text-xs font-medium uppercase tracking-wider text-white/50">
        {label}
      </div>
      <div className="mt-1 text-xl font-bold">{value}</div>
      <div className="text-xs text-white/40">{subtext}</div>
    </div>
  </PopIn>
);

function formatNumber(num: number): string {
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toFixed(2);
}

export default TradingStats;
