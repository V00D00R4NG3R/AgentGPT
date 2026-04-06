// ==========================================
// Backtesting Dashboard Panel
// Run strategy backtests and visualize results
// ==========================================

import React, { useState } from "react";
import PopIn from "../motions/popin";
import FadeIn from "../motions/FadeIn";

interface BacktestConfig {
  strategy: string;
  startDate: string;
  endDate: string;
  initialBalance: number;
  riskLevel: string;
}

interface BacktestResult {
  config: Record<string, unknown>;
  summary: {
    finalBalance: number;
    totalPnl: number;
    totalReturnPct: number;
    multiplier: string;
    cagr: string;
    bust: boolean;
  };
  trades: {
    total: number;
    wins: number;
    losses: number;
    winRate: number;
    avgWin: number;
    avgLoss: number;
    bestTrade: number;
    worstTrade: number;
    avgTradesPerDay: number;
  };
  risk: {
    maxDrawdown: string;
    sharpeRatio: number;
    profitFactor: number;
    maxWinStreak: number;
    maxLossStreak: number;
  };
  equityCurve: Array<{ day: number; balance: number; date: string }>;
  recentTrades: Array<Record<string, unknown>>;
}

interface BacktestPanelProps {
  onRunBacktest: (config: BacktestConfig) => Promise<BacktestResult>;
}

const BacktestPanel: React.FC<BacktestPanelProps> = ({ onRunBacktest }) => {
  const [config, setConfig] = useState<BacktestConfig>({
    strategy: "composite",
    startDate: "2025-08-01",
    endDate: "2026-04-01",
    initialBalance: 1.0,
    riskLevel: "medium",
  });

  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await onRunBacktest(config);
      setResult(res);
    } catch (e) {
      console.error("Backtest failed:", e);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Config */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
        <h3 className="mb-3 text-lg font-bold text-white">Backtest Configuration</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/40">
              Strategy
            </label>
            <select
              value={config.strategy}
              onChange={(e) => setConfig({ ...config, strategy: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-2 py-1.5 text-sm text-white"
            >
              <option value="arbitrage">Arbitrage</option>
              <option value="sentiment">Sentiment</option>
              <option value="momentum">Momentum</option>
              <option value="composite">Composite</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/40">
              Risk Level
            </label>
            <select
              value={config.riskLevel}
              onChange={(e) => setConfig({ ...config, riskLevel: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-2 py-1.5 text-sm text-white"
            >
              <option value="low">Conservative</option>
              <option value="medium">Moderate</option>
              <option value="high">Aggressive</option>
              <option value="degen">DEGEN</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/40">
              Start Balance
            </label>
            <input
              type="number"
              value={config.initialBalance}
              onChange={(e) =>
                setConfig({ ...config, initialBalance: parseFloat(e.target.value) || 1 })
              }
              step={0.1}
              min={0.01}
              className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-2 py-1.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/40">
              Start Date
            </label>
            <input
              type="date"
              value={config.startDate}
              onChange={(e) => setConfig({ ...config, startDate: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-2 py-1.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/40">
              End Date
            </label>
            <input
              type="date"
              value={config.endDate}
              onChange={(e) => setConfig({ ...config, endDate: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-2 py-1.5 text-sm text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={handleRun}
              disabled={running}
              className={`w-full rounded-lg border border-purple-500/30 bg-purple-500/20 py-1.5 text-sm font-bold text-purple-400 transition-all hover:bg-purple-500/30 ${
                running ? "animate-pulse" : ""
              }`}
            >
              {running ? "Running..." : "Run Backtest"}
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {result && (
        <FadeIn>
          <div className="space-y-4">
            {/* Summary Stats */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              <ResultStat
                label="Final Balance"
                value={`$${result.summary.finalBalance.toFixed(2)}`}
                color={result.summary.totalPnl >= 0 ? "green" : "red"}
              />
              <ResultStat
                label="Multiplier"
                value={result.summary.multiplier}
                color={result.summary.totalPnl >= 0 ? "green" : "red"}
              />
              <ResultStat
                label="Total Return"
                value={`${result.summary.totalReturnPct.toFixed(0)}%`}
                color={result.summary.totalReturnPct >= 0 ? "green" : "red"}
              />
              <ResultStat label="CAGR" value={result.summary.cagr} color="blue" />
              <ResultStat
                label="Win Rate"
                value={`${(result.trades.winRate * 100).toFixed(1)}%`}
                color={result.trades.winRate >= 0.5 ? "green" : "yellow"}
              />
              <ResultStat
                label="Trades"
                value={result.trades.total.toString()}
                color="blue"
              />
              <ResultStat
                label="Sharpe"
                value={result.risk.sharpeRatio.toFixed(2)}
                color={result.risk.sharpeRatio > 1 ? "green" : "yellow"}
              />
              <ResultStat
                label="Max DD"
                value={result.risk.maxDrawdown}
                color="red"
              />
            </div>

            {/* Equity Curve */}
            <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
              <h4 className="mb-2 text-sm font-bold text-white">Equity Curve</h4>
              <EquityCurve data={result.equityCurve} bust={result.summary.bust} />
            </div>

            {/* Detailed Stats */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
                <h4 className="mb-2 text-sm font-bold text-white">Trade Statistics</h4>
                <div className="space-y-1 text-xs">
                  <StatRow label="Total Trades" value={result.trades.total} />
                  <StatRow label="Wins" value={result.trades.wins} color="green" />
                  <StatRow label="Losses" value={result.trades.losses} color="red" />
                  <StatRow
                    label="Avg Win"
                    value={`$${result.trades.avgWin.toFixed(6)}`}
                    color="green"
                  />
                  <StatRow
                    label="Avg Loss"
                    value={`$${result.trades.avgLoss.toFixed(6)}`}
                    color="red"
                  />
                  <StatRow
                    label="Best Trade"
                    value={`$${result.trades.bestTrade.toFixed(6)}`}
                    color="green"
                  />
                  <StatRow
                    label="Worst Trade"
                    value={`$${result.trades.worstTrade.toFixed(6)}`}
                    color="red"
                  />
                  <StatRow
                    label="Trades/Day"
                    value={result.trades.avgTradesPerDay.toFixed(1)}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
                <h4 className="mb-2 text-sm font-bold text-white">Risk Metrics</h4>
                <div className="space-y-1 text-xs">
                  <StatRow label="Sharpe Ratio" value={result.risk.sharpeRatio.toFixed(3)} />
                  <StatRow
                    label="Profit Factor"
                    value={result.risk.profitFactor.toFixed(3)}
                  />
                  <StatRow label="Max Drawdown" value={result.risk.maxDrawdown} color="red" />
                  <StatRow
                    label="Max Win Streak"
                    value={result.risk.maxWinStreak}
                    color="green"
                  />
                  <StatRow
                    label="Max Loss Streak"
                    value={result.risk.maxLossStreak}
                    color="red"
                  />
                  <StatRow
                    label="Status"
                    value={result.summary.bust ? "BUSTED" : "SURVIVED"}
                    color={result.summary.bust ? "red" : "green"}
                  />
                </div>
              </div>
            </div>
          </div>
        </FadeIn>
      )}
    </div>
  );
};

// ── Sub-components ────────────────────────────────────────────

const ResultStat: React.FC<{
  label: string;
  value: string;
  color: "green" | "red" | "yellow" | "blue";
}> = ({ label, value, color }) => {
  const colorMap = {
    green: "text-green-400",
    red: "text-red-400",
    yellow: "text-yellow-400",
    blue: "text-blue-400",
  };
  return (
    <PopIn delay={0.1}>
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-2 text-center">
        <div className="text-[10px] uppercase tracking-wider text-white/40">{label}</div>
        <div className={`text-lg font-bold ${colorMap[color]}`}>{value}</div>
      </div>
    </PopIn>
  );
};

const StatRow: React.FC<{
  label: string;
  value: string | number;
  color?: "green" | "red";
}> = ({ label, value, color }) => (
  <div className="flex justify-between text-white/60">
    <span>{label}</span>
    <span
      className={`font-mono font-bold ${
        color === "green"
          ? "text-green-400"
          : color === "red"
          ? "text-red-400"
          : "text-white/80"
      }`}
    >
      {value}
    </span>
  </div>
);

const EquityCurve: React.FC<{
  data: Array<{ day: number; balance: number; date: string }>;
  bust: boolean;
}> = ({ data, bust }) => {
  if (data.length === 0)
    return <div className="text-center text-sm text-white/30">No data</div>;

  const maxBalance = Math.max(...data.map((d) => d.balance));
  const minBalance = Math.min(...data.map((d) => d.balance));
  const range = maxBalance - minBalance || 1;

  const width = 100;
  const height = 40;

  const points = data
    .map((d, i) => {
      const x = (i / Math.max(data.length - 1, 1)) * width;
      const y = height - ((d.balance - minBalance) / range) * height;
      return `${x},${y}`;
    })
    .join(" ");

  const color = bust ? "#ef4444" : data[data.length - 1]!.balance > data[0]!.balance ? "#22c55e" : "#eab308";

  return (
    <div className="relative h-32 w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="curveGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.3" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* Fill area */}
        <polygon
          points={`0,${height} ${points} ${width},${height}`}
          fill="url(#curveGrad)"
        />
        {/* Line */}
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="0.3"
          vectorEffect="non-scaling-stroke"
        />
        {/* Starting line */}
        <line
          x1="0"
          y1={height - ((data[0]!.balance - minBalance) / range) * height}
          x2={width}
          y2={height - ((data[0]!.balance - minBalance) / range) * height}
          stroke="white"
          strokeOpacity="0.1"
          strokeWidth="0.15"
          strokeDasharray="1,1"
        />
      </svg>
      {/* Labels */}
      <div className="absolute left-0 top-0 text-[10px] text-white/30">
        ${maxBalance.toFixed(maxBalance > 100 ? 0 : 4)}
      </div>
      <div className="absolute bottom-0 left-0 text-[10px] text-white/30">
        ${minBalance.toFixed(minBalance > 100 ? 0 : 4)}
      </div>
      <div className="absolute right-0 top-0 text-[10px] text-white/30">
        {data[data.length - 1]?.date}
      </div>
    </div>
  );
};

export default BacktestPanel;
