// ==========================================
// AI Trading Bot Dashboard
// Inspired by the Claude bot that turned $1
// into $3.3M on Polymarket
// ==========================================

import React, { useEffect, useState, useCallback } from "react";
import { type NextPage } from "next";
import DefaultLayout from "../layout/default";
import Drawer from "../components/Drawer";
import PopIn from "../components/motions/popin";
import Expand from "../components/motions/expand";
import Badge from "../components/Badge";
import { useAuth } from "../hooks/useAuth";
import { GPT_35_TURBO } from "../utils/constants";

import type {
  TradingBotConfig,
  TradeSignal,
  TradeRecord,
  BotLogEntry,
  PortfolioStats,
  MarketData,
  BotStatus,
} from "../utils/trading-types";

import TradingStats from "../components/trading/TradingStats";
import MarketScanner from "../components/trading/MarketScanner";
import SignalPanel from "../components/trading/SignalPanel";
import BotConfig from "../components/trading/BotConfig";
import TradeLog, {
  OpenPositions,
  TradeHistory,
} from "../components/trading/TradeLog";
import BacktestPanel from "../components/trading/BacktestPanel";
import DataPipelinePanel from "../components/trading/DataPipelinePanel";
import {
  checkBridgeHealth,
  fetchPipelineStatus,
  scanArbitrage,
  runBacktest,
} from "../services/bridge-client";
import axios from "axios";

const defaultConfig: TradingBotConfig = {
  name: "Claude Alpha",
  strategy: "composite",
  riskLevel: "medium",
  maxPositionSize: 100,
  stopLossPercent: 10,
  takeProfitPercent: 25,
  initialBalance: 1.0,
};

const defaultStats: PortfolioStats = {
  totalValue: 1.0,
  totalPnl: 0,
  totalPnlPercent: 0,
  totalTrades: 0,
  openPositions: 0,
  winRate: 0,
  sharpeRatio: 0,
  maxDrawdown: 0,
  bestTrade: 0,
  worstTrade: 0,
  avgTradeReturn: 0,
  profitFactor: 0,
};

const TradingDashboard: NextPage = () => {
  const { session } = useAuth();

  // Bot state
  const [config, setConfig] = useState<TradingBotConfig>(defaultConfig);
  const [botStatus, setBotStatus] = useState<BotStatus>("idle");
  const [botId, setBotId] = useState<string | null>(null);
  const [stats, setStats] = useState<PortfolioStats>(defaultStats);

  // Market data
  const [markets, setMarkets] = useState<MarketData[]>([]);
  const [selectedMarkets, setSelectedMarkets] = useState<Set<string>>(
    new Set()
  );
  const [loadingMarkets, setLoadingMarkets] = useState(false);

  // Trading state
  const [signals, setSignals] = useState<TradeSignal[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [logs, setLogs] = useState<BotLogEntry[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Settings
  const [customApiKey, setCustomApiKey] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "signals" | "positions" | "history"
  >("signals");

  // Page-level tabs
  const [pageView, setPageView] = useState<"trading" | "backtest" | "pipeline">(
    "trading"
  );

  // Bridge / pipeline state
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [pipelineFeeds, setPipelineFeeds] = useState<
    Record<string, { active: boolean; lastUpdate: string; dataPoints: number; errors: number }>
  >({});
  const [arbOpportunities, setArbOpportunities] = useState<
    Array<{
      marketId: string;
      question: string;
      type: string;
      edge: number;
      direction: string;
      confidence: number;
      reasoning: string;
      source: string;
    }>
  >([]);
  const [isScanning, setIsScanning] = useState(false);

  // Check bridge health on mount
  useEffect(() => {
    const checkBridge = async () => {
      const health = await checkBridgeHealth();
      setBridgeConnected(health.connected);
      if (health.connected) {
        const status = await fetchPipelineStatus();
        setPipelineFeeds(status.feeds);
      }
    };
    void checkBridge();
    const interval = setInterval(() => void checkBridge(), 30_000);
    return () => clearInterval(interval);
  }, []);

  // Load markets on mount
  useEffect(() => {
    void fetchMarkets();
  }, []);

  const fetchMarkets = async () => {
    setLoadingMarkets(true);
    try {
      const res = await axios.get<{
        markets: MarketData[];
        arbOpportunities: MarketData[];
      }>("/api/trading/markets?trending=true");
      const allMarkets = res.data.markets;
      setMarkets(allMarkets);

      // Auto-select top 5 markets
      const topIds = allMarkets.slice(0, 5).map((m) => m.id);
      setSelectedMarkets(new Set(topIds));

      addLog("info", `Loaded ${allMarkets.length} markets from Polymarket`);
      if (res.data.arbOpportunities.length > 0) {
        addLog(
          "analysis",
          `Found ${res.data.arbOpportunities.length} potential arbitrage opportunities`
        );
      }
    } catch (e) {
      addLog("error", "Failed to fetch markets, using simulated data");
    } finally {
      setLoadingMarkets(false);
    }
  };

  const addLog = useCallback(
    (type: BotLogEntry["type"], message: string) => {
      setLogs((prev) => [
        ...prev,
        { timestamp: new Date(), type, message },
      ]);
    },
    []
  );

  const handleStartBot = async () => {
    try {
      const res = await axios.post<{
        botId: string;
        state: { balance: number; trades: TradeRecord[]; logs: BotLogEntry[]; stats: PortfolioStats };
      }>("/api/trading/execute", {
        action: "create",
        botConfig: config,
      });

      setBotId(res.data.botId);
      setBotStatus("running");
      setStats(res.data.state.stats);
      addLog("info", `Bot "${config.name}" launched with $${config.initialBalance.toFixed(2)} | Strategy: ${config.strategy} | Risk: ${config.riskLevel}`);
    } catch (e) {
      addLog("error", "Failed to start bot");
    }
  };

  const handleStopBot = async () => {
    if (!botId) return;

    try {
      const res = await axios.post<{
        state: { stats: PortfolioStats; trades: TradeRecord[]; logs: BotLogEntry[] };
      }>("/api/trading/execute", {
        action: "stop",
        botId,
      });

      setBotStatus("stopped");
      setStats(res.data.state.stats);
      setTrades(res.data.state.trades);
      addLog("info", `Bot stopped. Final P&L: $${res.data.state.stats.totalPnl.toFixed(2)}`);
    } catch (e) {
      addLog("error", "Failed to stop bot");
      setBotStatus("stopped");
    }
  };

  const handleAnalyze = async () => {
    const selected = markets.filter((m) => selectedMarkets.has(m.id));
    if (selected.length === 0) {
      addLog("warning", "No markets selected for analysis");
      return;
    }

    setIsAnalyzing(true);
    setSignals([]);
    addLog("analysis", `AI analyzing ${selected.length} markets with ${config.strategy} strategy...`);

    try {
      const res = await axios.post<{
        signals: TradeSignal[];
        signalsGenerated: number;
      }>("/api/trading/analyze", {
        modelSettings: {
          customApiKey,
          customModelName: GPT_35_TURBO,
          customTemperature: 0.3,
          customMaxLoops: 10,
        },
        markets: selected,
        strategy: config.strategy,
      });

      setSignals(res.data.signals);
      addLog(
        "analysis",
        `AI generated ${res.data.signalsGenerated} trade signals from ${selected.length} markets`
      );

      for (const signal of res.data.signals) {
        addLog(
          "analysis",
          `Signal: ${signal.direction} ${signal.outcome} on "${signal.marketTitle.slice(0, 50)}" | Confidence: ${(signal.confidence * 100).toFixed(0)}% | EV: ${(signal.expectedValue * 100).toFixed(1)}%`
        );
      }
    } catch (e) {
      addLog("error", "AI analysis failed. Check API key in settings.");
      // Generate demo signals as fallback
      generateDemoSignals(selected);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const generateDemoSignals = (selected: MarketData[]) => {
    const demoSignals: TradeSignal[] = selected.slice(0, 5).map((market) => {
      const yesPrice = market.outcomePrices[0] || 0.5;
      const noPrice = market.outcomePrices[1] || 0.5;
      const priceSum = yesPrice + noPrice;
      const hasArb = Math.abs(priceSum - 1.0) > 0.02;
      const isBullish = Math.random() > 0.4;

      return {
        marketId: market.id,
        marketTitle: market.question,
        outcome: isBullish ? "YES" as const : "NO" as const,
        direction: "BUY" as const,
        confidence: 0.55 + Math.random() * 0.35,
        suggestedPrice: isBullish ? yesPrice : noPrice,
        suggestedQuantity: Math.floor(5 + Math.random() * 20),
        reasoning: hasArb
          ? `Arbitrage detected: prices sum to ${priceSum.toFixed(3)} (${((Math.abs(priceSum - 1.0)) * 100).toFixed(1)}% deviation). ${isBullish ? "YES" : "NO"} side is undervalued.`
          : `AI estimates ${isBullish ? "higher" : "lower"} probability than current market price. Volume trend supports ${isBullish ? "bullish" : "bearish"} momentum.`,
        strategy: config.strategy,
        riskScore: 0.2 + Math.random() * 0.5,
        expectedValue: 0.02 + Math.random() * 0.15,
      };
    });

    setSignals(demoSignals);
    addLog("info", `Generated ${demoSignals.length} demo signals (API key not configured)`);
  };

  const handleExecuteSignal = async (signal: TradeSignal) => {
    if (!botId) {
      addLog("warning", "Start bot first before executing trades");
      return;
    }

    try {
      const res = await axios.post<{
        executedTrades: TradeRecord[];
        rejectedSignals: Array<{ signal: TradeSignal }>;
        state: { balance: number; trades: TradeRecord[]; logs: BotLogEntry[]; stats: PortfolioStats };
      }>("/api/trading/execute", {
        action: "execute",
        botId,
        signals: [signal],
      });

      setTrades(res.data.state.trades);
      setStats(res.data.state.stats);

      // Merge server logs
      if (res.data.state.logs.length > 0) {
        const newLogs = res.data.state.logs.slice(-3);
        for (const log of newLogs) {
          addLog(log.type, log.message);
        }
      }

      if (res.data.executedTrades.length > 0) {
        addLog("trade", `Executed: ${signal.direction} ${signal.outcome} on "${signal.marketTitle.slice(0, 50)}"`);
      }
      if (res.data.rejectedSignals.length > 0) {
        addLog("warning", "Signal rejected by risk management");
      }
    } catch (e) {
      addLog("error", "Trade execution failed");
    }
  };

  const handleExecuteAll = async () => {
    for (const signal of signals) {
      await handleExecuteSignal(signal);
    }
  };

  const handleResolve = async () => {
    if (!botId) return;

    try {
      const res = await axios.post<{
        state: { balance: number; trades: TradeRecord[]; logs: BotLogEntry[]; stats: PortfolioStats };
      }>("/api/trading/execute", {
        action: "resolve",
        botId,
        markets,
      });

      setTrades(res.data.state.trades);
      setStats(res.data.state.stats);

      // Merge server logs
      const newLogs = res.data.state.logs.slice(-10);
      for (const log of newLogs) {
        addLog(log.type, log.message);
      }

      addLog(
        "profit",
        `Positions resolved. Balance: $${res.data.state.balance.toFixed(2)} | P&L: ${res.data.state.stats.totalPnl >= 0 ? "+" : ""}$${res.data.state.stats.totalPnl.toFixed(2)}`
      );
    } catch (e) {
      addLog("error", "Failed to resolve positions");
    }
  };

  const toggleMarket = (id: string) => {
    setSelectedMarkets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleScanArbitrage = async () => {
    setIsScanning(true);
    try {
      const opps = await scanArbitrage();
      setArbOpportunities(opps);
      addLog("analysis", `Arbitrage scan found ${opps.length} opportunities across all data sources`);
    } catch {
      addLog("error", "Arbitrage scan failed");
    } finally {
      setIsScanning(false);
    }
  };

  const handleRunBacktest = async (btConfig: {
    strategy: string;
    startDate: string;
    endDate: string;
    initialBalance: number;
    riskLevel: string;
  }) => {
    addLog("info", `Running backtest: ${btConfig.strategy} strategy, $${btConfig.initialBalance} starting balance`);
    try {
      const result = await runBacktest(btConfig);
      addLog(
        "profit",
        `Backtest complete: ${result.summary.multiplier} return | ${(result.trades as { total?: number }).total || 0} trades | Win rate: ${((result.trades as { winRate?: number }).winRate || 0) * 100}%`
      );
      return result;
    } catch {
      addLog("error", "Backtest failed");
      throw new Error("Backtest failed");
    }
  };

  const multiplier = config.initialBalance > 0 ? stats.totalValue / config.initialBalance : 1;

  return (
    <DefaultLayout>
      <main className="flex min-h-screen flex-row">
        <Drawer
          showHelp={() => setShowHelp(true)}
          showSettings={() => setShowSettings(true)}
        />
        <div className="z-10 flex min-h-screen w-full flex-col p-3 sm:p-4 md:p-6">
          {/* Header */}
          <PopIn delay={0.1}>
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-white sm:text-3xl">
                    <span className="text-[#C0C0C0]">Agent</span>
                    <span className="text-white">GPT</span>
                    <span className="ml-2 text-purple-400">Trading</span>
                  </h1>
                  <Badge>Alpha</Badge>
                </div>
                <p className="mt-1 text-sm text-white/40">
                  AI-Powered Prediction Market Trading Bot | Inspired by the $1
                  to $3.3M Polymarket strategy
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold ${
                    botStatus === "running"
                      ? "border-green-500/30 bg-green-500/10 text-green-400"
                      : botStatus === "stopped"
                      ? "border-red-500/30 bg-red-500/10 text-red-400"
                      : "border-white/10 bg-white/5 text-white/50"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      botStatus === "running"
                        ? "animate-pulse bg-green-400"
                        : botStatus === "stopped"
                        ? "bg-red-400"
                        : "bg-white/30"
                    }`}
                  />
                  {botStatus === "running"
                    ? "LIVE"
                    : botStatus === "stopped"
                    ? "STOPPED"
                    : "IDLE"}
                </div>
                {multiplier > 1 && (
                  <div className="rounded-full border border-green-500/30 bg-green-500/10 px-3 py-1 text-sm font-bold text-green-400">
                    {multiplier.toFixed(1)}x
                  </div>
                )}

                {/* API Key Input */}
                <div className="flex items-center gap-1">
                  <input
                    type="password"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    placeholder="OpenAI API Key"
                    className="w-36 rounded-lg border border-white/10 bg-zinc-800 px-2 py-1.5 text-xs text-white placeholder-white/30 outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </PopIn>

          {/* Stats Bar */}
          <Expand delay={0.2}>
            <div className="mb-4">
              <TradingStats stats={stats} initialBalance={config.initialBalance} />
            </div>
          </Expand>

          {/* Page View Tabs */}
          <div className="mb-4 flex gap-1 rounded-lg border border-white/10 bg-zinc-900/80 p-1">
            {(
              [
                ["trading", "Live Trading"],
                ["backtest", "Backtesting"],
                ["pipeline", "Data Pipeline"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setPageView(key)}
                className={`rounded-md px-4 py-2 text-sm font-medium transition-all ${
                  pageView === key
                    ? "bg-white/10 text-white"
                    : "text-white/40 hover:text-white/60"
                }`}
              >
                {label}
                {key === "pipeline" && bridgeConnected && (
                  <span className="ml-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-green-400" />
                )}
              </button>
            ))}
          </div>

          {/* Backtest View */}
          {pageView === "backtest" && (
            <Expand delay={0.3}>
              <BacktestPanel onRunBacktest={handleRunBacktest} />
            </Expand>
          )}

          {/* Pipeline View */}
          {pageView === "pipeline" && (
            <Expand delay={0.3}>
              <DataPipelinePanel
                feeds={pipelineFeeds}
                opportunities={arbOpportunities}
                bridgeConnected={bridgeConnected}
                onRefreshArb={handleScanArbitrage}
                isScanning={isScanning}
              />
            </Expand>
          )}

          {/* Main Grid (Trading View) */}
          {pageView === "trading" && <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Column - Config + Log */}
            <div className="flex flex-col gap-4 lg:col-span-3">
              <Expand delay={0.3}>
                <BotConfig
                  config={config}
                  onConfigChange={setConfig}
                  botStatus={botStatus}
                  onStart={handleStartBot}
                  onStop={handleStopBot}
                  onAnalyze={handleAnalyze}
                  onResolve={handleResolve}
                  isAnalyzing={isAnalyzing}
                />
              </Expand>
              <Expand delay={0.4}>
                <TradeLog logs={logs} trades={trades} />
              </Expand>
            </div>

            {/* Center Column - Markets */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <Expand delay={0.35}>
                <MarketScanner
                  markets={markets}
                  selectedMarkets={selectedMarkets}
                  onToggleMarket={toggleMarket}
                  onSelectAll={() =>
                    setSelectedMarkets(new Set(markets.map((m) => m.id)))
                  }
                  onDeselectAll={() => setSelectedMarkets(new Set())}
                />
              </Expand>
            </div>

            {/* Right Column - Signals + Positions */}
            <div className="flex flex-col gap-4 lg:col-span-4">
              {/* Tab Navigation */}
              <div className="flex gap-1 rounded-lg border border-white/10 bg-zinc-900/80 p-1">
                {(
                  [
                    ["signals", "Signals"],
                    ["positions", "Positions"],
                    ["history", "History"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setActiveTab(key)}
                    className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-all ${
                      activeTab === key
                        ? "bg-white/10 text-white"
                        : "text-white/40 hover:text-white/60"
                    }`}
                  >
                    {label}
                    {key === "positions" &&
                      trades.filter((t) => t.status === "open").length > 0 && (
                        <span className="ml-1 rounded-full bg-blue-500/20 px-1.5 text-xs text-blue-400">
                          {trades.filter((t) => t.status === "open").length}
                        </span>
                      )}
                  </button>
                ))}
              </div>

              <Expand delay={0.4}>
                {activeTab === "signals" && (
                  <SignalPanel
                    signals={signals}
                    onExecuteSignal={handleExecuteSignal}
                    onExecuteAll={handleExecuteAll}
                    isAnalyzing={isAnalyzing}
                  />
                )}
                {activeTab === "positions" && (
                  <OpenPositions trades={trades} />
                )}
                {activeTab === "history" && <TradeHistory trades={trades} />}
              </Expand>
            </div>
          </div>}
        </div>
      </main>
    </DefaultLayout>
  );
};

export default TradingDashboard;
