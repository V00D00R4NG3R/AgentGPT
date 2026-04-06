// ==========================================
// AI Signal Panel - Shows generated trade signals
// ==========================================

import React from "react";
import type { TradeSignal, RiskCheck } from "../../utils/trading-types";
import FadeIn from "../motions/FadeIn";

interface SignalPanelProps {
  signals: TradeSignal[];
  onExecuteSignal: (signal: TradeSignal) => void;
  onExecuteAll: () => void;
  isAnalyzing: boolean;
}

const SignalPanel: React.FC<SignalPanelProps> = ({
  signals,
  onExecuteSignal,
  onExecuteAll,
  isAnalyzing,
}) => {
  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-bold text-white">
          AI Trade Signals
          {isAnalyzing && (
            <span className="ml-2 inline-flex items-center gap-1 text-sm font-normal text-purple-400">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-purple-400" />
              Analyzing...
            </span>
          )}
          {!isAnalyzing && signals.length > 0 && (
            <span className="ml-2 text-sm font-normal text-white/40">
              {signals.length} signals
            </span>
          )}
        </h3>
        {signals.length > 0 && (
          <button
            onClick={onExecuteAll}
            className="rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-1.5 text-sm font-bold text-green-400 transition-all hover:bg-green-500/20"
          >
            Execute All ({signals.length})
          </button>
        )}
      </div>

      <div className="max-h-[400px] space-y-2 overflow-y-auto">
        {signals.length === 0 && !isAnalyzing && (
          <div className="py-8 text-center text-sm text-white/30">
            Select markets and run AI analysis to generate signals
          </div>
        )}

        {isAnalyzing && (
          <div className="flex flex-col items-center justify-center gap-3 py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
            <span className="text-sm text-purple-400">
              AI is analyzing markets and generating signals...
            </span>
          </div>
        )}

        {signals.map((signal, i) => (
          <FadeIn key={`${signal.marketId}-${i}`}>
            <SignalCard signal={signal} onExecute={() => onExecuteSignal(signal)} />
          </FadeIn>
        ))}
      </div>
    </div>
  );
};

const SignalCard: React.FC<{
  signal: TradeSignal;
  onExecute: () => void;
}> = ({ signal, onExecute }) => {
  const strengthLabel =
    signal.confidence >= 0.8
      ? "STRONG"
      : signal.confidence >= 0.6
      ? "MODERATE"
      : "WEAK";

  const strengthColor =
    signal.confidence >= 0.8
      ? "text-green-400 border-green-500/30"
      : signal.confidence >= 0.6
      ? "text-yellow-400 border-yellow-500/30"
      : "text-red-400 border-red-500/30";

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 transition-all hover:border-white/20">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`rounded border px-1.5 py-0.5 text-xs font-bold ${strengthColor}`}
            >
              {strengthLabel}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                signal.outcome === "YES"
                  ? "bg-green-500/20 text-green-400"
                  : "bg-red-500/20 text-red-400"
              }`}
            >
              {signal.direction} {signal.outcome}
            </span>
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-xs capitalize text-white/50">
              {signal.strategy}
            </span>
          </div>
          <div className="mt-1 text-sm font-medium text-white/80">
            {signal.marketTitle}
          </div>
          <div className="mt-1 text-xs text-white/40">{signal.reasoning}</div>
        </div>

        <button
          onClick={onExecute}
          className="shrink-0 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-400 transition-all hover:bg-cyan-500/20"
        >
          Execute
        </button>
      </div>

      <div className="mt-2 flex gap-4 text-xs text-white/50">
        <span>
          Price:{" "}
          <span className="font-mono text-white/70">
            {(signal.suggestedPrice * 100).toFixed(1)}c
          </span>
        </span>
        <span>
          Confidence:{" "}
          <span className="font-mono text-white/70">
            {(signal.confidence * 100).toFixed(0)}%
          </span>
        </span>
        <span>
          EV:{" "}
          <span className="font-mono text-green-400">
            +{(signal.expectedValue * 100).toFixed(1)}%
          </span>
        </span>
        <span>
          Risk:{" "}
          <span
            className={`font-mono ${
              signal.riskScore < 0.4
                ? "text-green-400"
                : signal.riskScore < 0.7
                ? "text-yellow-400"
                : "text-red-400"
            }`}
          >
            {(signal.riskScore * 100).toFixed(0)}%
          </span>
        </span>
      </div>
    </div>
  );
};

export default SignalPanel;
