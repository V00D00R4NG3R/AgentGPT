// ==========================================
// Bot Configuration Panel
// ==========================================

import React from "react";
import type { Strategy, RiskLevel, TradingBotConfig } from "../../utils/trading-types";
import PopIn from "../motions/popin";

interface BotConfigProps {
  config: TradingBotConfig;
  onConfigChange: (config: TradingBotConfig) => void;
  botStatus: "idle" | "running" | "paused" | "stopped";
  onStart: () => void;
  onStop: () => void;
  onAnalyze: () => void;
  onResolve: () => void;
  isAnalyzing: boolean;
}

const strategies: { value: Strategy; label: string; desc: string }[] = [
  {
    value: "arbitrage",
    label: "Arbitrage",
    desc: "Exploits price inefficiencies between YES/NO outcomes",
  },
  {
    value: "sentiment",
    label: "AI Sentiment",
    desc: "Uses AI to analyze news and public sentiment",
  },
  {
    value: "momentum",
    label: "Momentum",
    desc: "Follows high-volume directional trends",
  },
  {
    value: "composite",
    label: "Composite",
    desc: "Combines all strategies for strongest signals",
  },
];

const riskLevels: { value: RiskLevel; label: string; desc: string; color: string }[] = [
  { value: "low", label: "Conservative", desc: "2% max position, 5% max drawdown", color: "text-green-400" },
  { value: "medium", label: "Moderate", desc: "5% max position, 15% max drawdown", color: "text-yellow-400" },
  { value: "high", label: "Aggressive", desc: "10% max position, 30% max drawdown", color: "text-orange-400" },
  { value: "degen", label: "DEGEN", desc: "25% max position, 50% max drawdown", color: "text-red-400" },
];

const BotConfig: React.FC<BotConfigProps> = ({
  config,
  onConfigChange,
  botStatus,
  onStart,
  onStop,
  onAnalyze,
  onResolve,
  isAnalyzing,
}) => {
  const isRunning = botStatus === "running";

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <h3 className="mb-4 text-lg font-bold text-white">Bot Configuration</h3>

      <div className="space-y-4">
        {/* Bot Name */}
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-white/50">
            Bot Name
          </label>
          <input
            type="text"
            value={config.name}
            onChange={(e) =>
              onConfigChange({ ...config, name: e.target.value })
            }
            disabled={isRunning}
            className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-3 py-2 text-sm text-white outline-none transition-all focus:border-blue-500"
            placeholder="Claude Alpha Bot"
          />
        </div>

        {/* Strategy Selection */}
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-white/50">
            Strategy
          </label>
          <div className="grid grid-cols-2 gap-1">
            {strategies.map((s) => (
              <button
                key={s.value}
                onClick={() =>
                  !isRunning && onConfigChange({ ...config, strategy: s.value })
                }
                disabled={isRunning}
                className={`rounded-lg border p-2 text-left transition-all ${
                  config.strategy === s.value
                    ? "border-blue-500/50 bg-blue-500/10"
                    : "border-white/5 bg-white/[0.02] hover:bg-white/5"
                } ${isRunning ? "cursor-not-allowed opacity-50" : ""}`}
              >
                <div className="text-xs font-bold text-white/90">{s.label}</div>
                <div className="text-[10px] text-white/40">{s.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Risk Level */}
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-white/50">
            Risk Level
          </label>
          <div className="grid grid-cols-4 gap-1">
            {riskLevels.map((r) => (
              <button
                key={r.value}
                onClick={() =>
                  !isRunning &&
                  onConfigChange({ ...config, riskLevel: r.value })
                }
                disabled={isRunning}
                className={`rounded-lg border p-2 text-center transition-all ${
                  config.riskLevel === r.value
                    ? "border-blue-500/50 bg-blue-500/10"
                    : "border-white/5 bg-white/[0.02] hover:bg-white/5"
                } ${isRunning ? "cursor-not-allowed opacity-50" : ""}`}
              >
                <div className={`text-xs font-bold ${r.color}`}>{r.label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Initial Balance */}
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-white/50">
            Starting Balance (USDC)
          </label>
          <input
            type="number"
            value={config.initialBalance}
            onChange={(e) =>
              onConfigChange({
                ...config,
                initialBalance: parseFloat(e.target.value) || 1,
              })
            }
            disabled={isRunning}
            min={0.01}
            step={0.1}
            className="w-full rounded-lg border border-white/10 bg-[#3a3a3a] px-3 py-2 text-sm text-white outline-none transition-all focus:border-blue-500"
          />
        </div>

        {/* Action Buttons */}
        <PopIn delay={0.3}>
          <div className="flex gap-2">
            {!isRunning ? (
              <button
                onClick={onStart}
                className="flex-1 rounded-lg border border-green-500/30 bg-green-500/20 py-2.5 font-bold text-green-400 transition-all hover:bg-green-500/30"
              >
                Launch Bot
              </button>
            ) : (
              <button
                onClick={onStop}
                className="flex-1 rounded-lg border border-red-500/30 bg-red-500/20 py-2.5 font-bold text-red-400 transition-all hover:bg-red-500/30"
              >
                Stop Bot
              </button>
            )}
            <button
              onClick={onAnalyze}
              disabled={isAnalyzing}
              className={`flex-1 rounded-lg border border-purple-500/30 bg-purple-500/20 py-2.5 font-bold text-purple-400 transition-all hover:bg-purple-500/30 ${
                isAnalyzing ? "animate-pulse cursor-not-allowed" : ""
              }`}
            >
              {isAnalyzing ? "Analyzing..." : "AI Scan"}
            </button>
            <button
              onClick={onResolve}
              disabled={!isRunning}
              className="flex-1 rounded-lg border border-yellow-500/30 bg-yellow-500/20 py-2.5 font-bold text-yellow-400 transition-all hover:bg-yellow-500/30 disabled:cursor-not-allowed disabled:opacity-30"
            >
              Resolve
            </button>
          </div>
        </PopIn>
      </div>
    </div>
  );
};

export default BotConfig;
