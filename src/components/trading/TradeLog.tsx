// ==========================================
// Trade Log - Bot activity feed
// ==========================================

import React, { useRef, useEffect } from "react";
import type { BotLogEntry, TradeRecord } from "../../utils/trading-types";
import FadeIn from "../motions/FadeIn";

interface TradeLogProps {
  logs: BotLogEntry[];
  trades: TradeRecord[];
}

const TradeLog: React.FC<TradeLogProps> = ({ logs, trades }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs.length]);

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <h3 className="mb-3 text-lg font-bold text-white">
        Bot Activity Log
        <span className="ml-2 text-sm font-normal text-white/40">
          {trades.length} trades | {logs.length} events
        </span>
      </h3>

      <div
        ref={scrollRef}
        className="max-h-[350px] overflow-y-auto font-mono text-xs"
      >
        {logs.length === 0 ? (
          <div className="py-8 text-center text-white/30">
            Bot is idle. Configure and start to begin trading.
          </div>
        ) : (
          logs.map((log, i) => (
            <FadeIn key={i}>
              <LogEntry log={log} />
            </FadeIn>
          ))
        )}
      </div>
    </div>
  );
};

const LogEntry: React.FC<{ log: BotLogEntry }> = ({ log }) => {
  const iconMap: Record<BotLogEntry["type"], string> = {
    info: "INFO",
    trade: "TRADE",
    analysis: "AI",
    warning: "WARN",
    error: "ERR",
    profit: "P&L",
  };

  const colorMap: Record<BotLogEntry["type"], string> = {
    info: "text-blue-400",
    trade: "text-cyan-400",
    analysis: "text-purple-400",
    warning: "text-yellow-400",
    error: "text-red-400",
    profit: "text-green-400",
  };

  const bgMap: Record<BotLogEntry["type"], string> = {
    info: "bg-blue-500/5",
    trade: "bg-cyan-500/5",
    analysis: "bg-purple-500/5",
    warning: "bg-yellow-500/5",
    error: "bg-red-500/5",
    profit: "bg-green-500/5",
  };

  const timestamp = new Date(log.timestamp).toLocaleTimeString();

  return (
    <div
      className={`mb-0.5 flex items-start gap-2 rounded px-2 py-1 ${bgMap[log.type]}`}
    >
      <span className="whitespace-nowrap text-white/30">{timestamp}</span>
      <span
        className={`w-12 shrink-0 rounded px-1 text-center font-bold ${colorMap[log.type]}`}
      >
        {iconMap[log.type]}
      </span>
      <span className="text-white/80">{log.message}</span>
    </div>
  );
};

export default TradeLog;

// ==========================================
// Open Positions Table
// ==========================================

export const OpenPositions: React.FC<{ trades: TradeRecord[] }> = ({
  trades,
}) => {
  const openTrades = trades.filter((t) => t.status === "open");

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <h3 className="mb-3 text-lg font-bold text-white">
        Open Positions
        <span className="ml-2 text-sm font-normal text-white/40">
          {openTrades.length} active
        </span>
      </h3>

      {openTrades.length === 0 ? (
        <div className="py-4 text-center text-sm text-white/30">
          No open positions
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase text-white/40">
                <th className="pb-2">Market</th>
                <th className="pb-2">Side</th>
                <th className="pb-2">Entry</th>
                <th className="pb-2">Qty</th>
                <th className="pb-2">Confidence</th>
                <th className="pb-2">Strategy</th>
              </tr>
            </thead>
            <tbody>
              {openTrades.map((trade) => (
                <tr
                  key={trade.id}
                  className="border-b border-white/5 text-white/70"
                >
                  <td className="max-w-[200px] truncate py-2 pr-2">
                    {trade.marketTitle}
                  </td>
                  <td className="py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                        trade.outcome === "YES"
                          ? "bg-green-500/20 text-green-400"
                          : "bg-red-500/20 text-red-400"
                      }`}
                    >
                      {trade.outcome}
                    </span>
                  </td>
                  <td className="py-2 font-mono">
                    {(trade.entryPrice * 100).toFixed(1)}c
                  </td>
                  <td className="py-2 font-mono">{trade.quantity}</td>
                  <td className="py-2">
                    <ConfidenceBar confidence={trade.confidence} />
                  </td>
                  <td className="py-2">
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-xs capitalize">
                      {trade.strategy}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ==========================================
// Trade History Table
// ==========================================

export const TradeHistory: React.FC<{ trades: TradeRecord[] }> = ({
  trades,
}) => {
  const closedTrades = trades
    .filter((t) => t.status === "closed")
    .sort(
      (a, b) =>
        new Date(b.closedAt || 0).getTime() -
        new Date(a.closedAt || 0).getTime()
    );

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <h3 className="mb-3 text-lg font-bold text-white">
        Trade History
        <span className="ml-2 text-sm font-normal text-white/40">
          {closedTrades.length} closed
        </span>
      </h3>

      {closedTrades.length === 0 ? (
        <div className="py-4 text-center text-sm text-white/30">
          No closed trades yet
        </div>
      ) : (
        <div className="max-h-[300px] overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-zinc-900">
              <tr className="border-b border-white/10 text-xs uppercase text-white/40">
                <th className="pb-2">Market</th>
                <th className="pb-2">Side</th>
                <th className="pb-2">Entry</th>
                <th className="pb-2">Exit</th>
                <th className="pb-2">P&L</th>
                <th className="pb-2">Strategy</th>
              </tr>
            </thead>
            <tbody>
              {closedTrades.map((trade) => (
                <tr
                  key={trade.id}
                  className="border-b border-white/5 text-white/70"
                >
                  <td className="max-w-[180px] truncate py-2 pr-2">
                    {trade.marketTitle}
                  </td>
                  <td className="py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                        trade.outcome === "YES"
                          ? "bg-green-500/20 text-green-400"
                          : "bg-red-500/20 text-red-400"
                      }`}
                    >
                      {trade.outcome}
                    </span>
                  </td>
                  <td className="py-2 font-mono">
                    {(trade.entryPrice * 100).toFixed(1)}c
                  </td>
                  <td className="py-2 font-mono">
                    {trade.exitPrice
                      ? `${(trade.exitPrice * 100).toFixed(1)}c`
                      : "-"}
                  </td>
                  <td className="py-2 font-mono">
                    <span
                      className={`font-bold ${
                        (trade.pnl || 0) >= 0
                          ? "text-green-400"
                          : "text-red-400"
                      }`}
                    >
                      {(trade.pnl || 0) >= 0 ? "+" : ""}$
                      {(trade.pnl || 0).toFixed(2)}
                    </span>
                  </td>
                  <td className="py-2">
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-xs capitalize">
                      {trade.strategy}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const ConfidenceBar: React.FC<{ confidence: number }> = ({ confidence }) => {
  const width = `${(confidence * 100).toFixed(0)}%`;
  const color =
    confidence >= 0.8
      ? "bg-green-500"
      : confidence >= 0.6
      ? "bg-yellow-500"
      : "bg-red-500";

  return (
    <div className="flex items-center gap-1">
      <div className="h-1.5 w-16 rounded-full bg-white/10">
        <div className={`h-full rounded-full ${color}`} style={{ width }} />
      </div>
      <span className="text-xs text-white/50">
        {(confidence * 100).toFixed(0)}%
      </span>
    </div>
  );
};
