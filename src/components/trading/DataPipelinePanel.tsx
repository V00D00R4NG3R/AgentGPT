// ==========================================
// Data Pipeline Dashboard
// Shows live data feed status and arbitrage opportunities
// ==========================================

import React from "react";
import FadeIn from "../motions/FadeIn";

interface FeedStatus {
  active: boolean;
  lastUpdate: string;
  dataPoints: number;
  errors: number;
}

interface ArbOpportunity {
  marketId: string;
  question: string;
  type: string;
  edge: number;
  direction: string;
  confidence: number;
  reasoning: string;
  source: string;
}

interface DataPipelinePanelProps {
  feeds: Record<string, FeedStatus>;
  opportunities: ArbOpportunity[];
  bridgeConnected: boolean;
  onRefreshArb: () => void;
  isScanning: boolean;
}

const feedMeta: Record<string, { name: string; icon: string; desc: string }> = {
  binance: { name: "Binance", icon: "BTC", desc: "Crypto prices (<100ms)" },
  noaa: { name: "NOAA", icon: "WX", desc: "Weather forecasts (free)" },
  odds: { name: "Sports Odds", icon: "SP", desc: "350+ sportsbooks" },
  news: { name: "News/Sentiment", icon: "NW", desc: "Breaking news + NLP" },
  whale: { name: "Whale Tracker", icon: "WH", desc: "On-chain whale activity" },
};

const DataPipelinePanel: React.FC<DataPipelinePanelProps> = ({
  feeds,
  opportunities,
  bridgeConnected,
  onRefreshArb,
  isScanning,
}) => {
  return (
    <div className="space-y-4">
      {/* Connection Status */}
      <div
        className={`flex items-center gap-2 rounded-lg border p-2 text-sm ${
          bridgeConnected
            ? "border-green-500/20 bg-green-500/5 text-green-400"
            : "border-yellow-500/20 bg-yellow-500/5 text-yellow-400"
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            bridgeConnected ? "animate-pulse bg-green-400" : "bg-yellow-400"
          }`}
        />
        {bridgeConnected
          ? "Python bridge connected - Live data active"
          : "Bridge offline - Using simulated data (start polymarket-bridge/server.py)"}
      </div>

      {/* Feed Status Grid */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
        <h3 className="mb-3 text-lg font-bold text-white">Data Feeds</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {Object.entries(feedMeta).map(([key, meta]) => {
            const status = feeds[key];
            const isActive = status?.active || false;

            return (
              <FadeIn key={key}>
                <div
                  className={`rounded-lg border p-3 ${
                    isActive
                      ? "border-green-500/20 bg-green-500/5"
                      : "border-white/5 bg-white/[0.02]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive ? "text-green-400" : "text-white/40"
                      }`}
                    >
                      {meta.icon}
                    </span>
                    <span className="text-sm font-medium text-white/80">
                      {meta.name}
                    </span>
                    <span
                      className={`ml-auto h-1.5 w-1.5 rounded-full ${
                        isActive ? "bg-green-400" : "bg-white/20"
                      }`}
                    />
                  </div>
                  <div className="mt-1 text-[10px] text-white/40">{meta.desc}</div>
                  {status && (
                    <div className="mt-1 text-[10px] text-white/30">
                      {status.dataPoints} pts | Last: {status.lastUpdate === "never" ? "N/A" : new Date(status.lastUpdate).toLocaleTimeString()}
                      {status.errors > 0 && (
                        <span className="ml-1 text-red-400">
                          ({status.errors} err)
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </FadeIn>
            );
          })}
        </div>
      </div>

      {/* Arbitrage Scanner */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-bold text-white">
            Cross-Source Arbitrage Scanner
            {opportunities.length > 0 && (
              <span className="ml-2 text-sm font-normal text-yellow-400">
                {opportunities.length} opportunities
              </span>
            )}
          </h3>
          <button
            onClick={onRefreshArb}
            disabled={isScanning}
            className={`rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-sm font-bold text-yellow-400 transition-all hover:bg-yellow-500/20 ${
              isScanning ? "animate-pulse" : ""
            }`}
          >
            {isScanning ? "Scanning..." : "Scan Now"}
          </button>
        </div>

        <div className="max-h-[300px] space-y-1 overflow-y-auto">
          {opportunities.length === 0 && !isScanning && (
            <div className="py-4 text-center text-sm text-white/30">
              No arbitrage opportunities detected. Click Scan to check.
            </div>
          )}
          {opportunities.map((opp, i) => (
            <FadeIn key={`${opp.marketId}-${i}`}>
              <div className="flex items-center gap-3 rounded-lg border border-white/5 bg-white/[0.02] p-2">
                <div className="flex flex-col items-center">
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                      opp.edge > 0.05
                        ? "bg-green-500/20 text-green-400"
                        : "bg-yellow-500/20 text-yellow-400"
                    }`}
                  >
                    {(opp.edge * 100).toFixed(1)}%
                  </span>
                  <span className="mt-0.5 text-[9px] text-white/30">edge</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="rounded bg-white/5 px-1 text-[10px] uppercase text-white/50">
                      {opp.type.replace("_", " ")}
                    </span>
                    <span className="rounded bg-white/5 px-1 text-[10px] text-white/40">
                      via {opp.source}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-white/70">
                    {opp.question}
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/40">
                    {opp.reasoning}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-cyan-400">{opp.direction.replace("_", " ").toUpperCase()}</div>
                  <div className="text-[10px] text-white/40">
                    {(opp.confidence * 100).toFixed(0)}% conf
                  </div>
                </div>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DataPipelinePanel;
