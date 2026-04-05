// ==========================================
// Trading Bot Core Engine
// Manages bot lifecycle, risk management,
// position sizing, and trade execution
// ==========================================

import type {
  TradingBotConfig,
  TradingBotState,
  TradeSignal,
  TradeRecord,
  PortfolioStats,
  BotLogEntry,
  RiskCheck,
  RiskLevel,
  MarketData,
} from "../utils/trading-types";
import { RISK_PARAMS } from "../utils/trading-types";

// ==========================================
// Risk Management Engine
// ==========================================

export class RiskManager {
  private riskLevel: RiskLevel;
  private balance: number;
  private openTrades: TradeRecord[];

  constructor(riskLevel: RiskLevel, balance: number, openTrades: TradeRecord[]) {
    this.riskLevel = riskLevel;
    this.balance = balance;
    this.openTrades = openTrades;
  }

  runRiskChecks(signal: TradeSignal): RiskCheck[] {
    const params = RISK_PARAMS[this.riskLevel];
    const checks: RiskCheck[] = [];

    // 1. Confidence threshold check
    checks.push({
      passed: signal.confidence >= params.minConfidence,
      name: "Confidence Threshold",
      details: `Signal confidence ${(signal.confidence * 100).toFixed(1)}% vs required ${(params.minConfidence * 100).toFixed(1)}%`,
      severity: signal.confidence >= params.minConfidence ? "info" : "critical",
    });

    // 2. Edge threshold check
    checks.push({
      passed: signal.expectedValue >= params.minEdge,
      name: "Edge Threshold",
      details: `Expected value ${(signal.expectedValue * 100).toFixed(1)}% vs required ${(params.minEdge * 100).toFixed(1)}%`,
      severity: signal.expectedValue >= params.minEdge ? "info" : "critical",
    });

    // 3. Position size check
    const positionValue = signal.suggestedPrice * signal.suggestedQuantity;
    const maxPosition = this.balance * (params.maxPositionPct / 100);
    checks.push({
      passed: positionValue <= maxPosition,
      name: "Position Size Limit",
      details: `Position $${positionValue.toFixed(2)} vs max $${maxPosition.toFixed(2)} (${params.maxPositionPct}% of balance)`,
      severity: positionValue <= maxPosition ? "info" : "warning",
    });

    // 4. Concurrent trades check
    checks.push({
      passed: this.openTrades.length < params.maxConcurrentTrades,
      name: "Concurrent Trades",
      details: `${this.openTrades.length} open trades vs max ${params.maxConcurrentTrades}`,
      severity: this.openTrades.length < params.maxConcurrentTrades ? "info" : "warning",
    });

    // 5. Drawdown check
    const drawdown = this.calculateDrawdown();
    checks.push({
      passed: drawdown < params.maxDrawdownPct,
      name: "Max Drawdown",
      details: `Current drawdown ${drawdown.toFixed(1)}% vs max ${params.maxDrawdownPct}%`,
      severity: drawdown < params.maxDrawdownPct ? "info" : "critical",
    });

    // 6. Risk score check
    checks.push({
      passed: signal.riskScore < 0.8,
      name: "Risk Score",
      details: `Signal risk score ${(signal.riskScore * 100).toFixed(0)}% - ${signal.riskScore < 0.4 ? "Low" : signal.riskScore < 0.7 ? "Medium" : "High"} risk`,
      severity: signal.riskScore < 0.4 ? "info" : signal.riskScore < 0.7 ? "warning" : "critical",
    });

    // 7. Duplicate position check
    const hasDuplicate = this.openTrades.some(
      (t) => t.marketId === signal.marketId && t.outcome === signal.outcome
    );
    checks.push({
      passed: !hasDuplicate,
      name: "Duplicate Position",
      details: hasDuplicate
        ? "Already have an open position in this market/outcome"
        : "No duplicate positions",
      severity: hasDuplicate ? "warning" : "info",
    });

    // 8. Liquidity check
    checks.push({
      passed: signal.suggestedPrice > 0.02 && signal.suggestedPrice < 0.98,
      name: "Price Bounds",
      details: `Entry price ${signal.suggestedPrice.toFixed(3)} is within tradable range`,
      severity:
        signal.suggestedPrice > 0.02 && signal.suggestedPrice < 0.98
          ? "info"
          : "warning",
    });

    return checks;
  }

  calculatePositionSize(signal: TradeSignal): number {
    const params = RISK_PARAMS[this.riskLevel];

    // Fractional Kelly Criterion
    const p = signal.confidence; // Probability of winning
    const b = (1 / signal.suggestedPrice) - 1; // Odds
    const q = 1 - p;

    // Kelly fraction: f* = (bp - q) / b
    const kellyFraction = b > 0 ? (b * p - q) / b : 0;
    const adjustedKelly = Math.max(0, kellyFraction * params.kellyFraction);

    // Cap at max position percentage
    const maxPositionValue = this.balance * (params.maxPositionPct / 100);
    const kellyPositionValue = this.balance * adjustedKelly;

    const positionValue = Math.min(kellyPositionValue, maxPositionValue);
    const quantity = positionValue / signal.suggestedPrice;

    return Math.max(1, Math.floor(quantity));
  }

  private calculateDrawdown(): number {
    const totalInvested = this.openTrades.reduce(
      (sum, t) => sum + t.entryPrice * t.quantity,
      0
    );
    // Simple drawdown: percentage of capital at risk
    return totalInvested > 0 ? (totalInvested / this.balance) * 100 : 0;
  }
}

// ==========================================
// Portfolio Tracker
// ==========================================

export class PortfolioTracker {
  calculateStats(
    initialBalance: number,
    currentBalance: number,
    trades: TradeRecord[]
  ): PortfolioStats {
    const closedTrades = trades.filter((t) => t.status === "closed");
    const openTrades = trades.filter((t) => t.status === "open");

    const wins = closedTrades.filter((t) => (t.pnl || 0) > 0);
    const losses = closedTrades.filter((t) => (t.pnl || 0) < 0);

    const totalPnl = currentBalance - initialBalance;
    const totalPnlPercent =
      initialBalance > 0 ? (totalPnl / initialBalance) * 100 : 0;

    const winRate =
      closedTrades.length > 0 ? wins.length / closedTrades.length : 0;

    const pnls = closedTrades.map((t) => t.pnl || 0);
    const bestTrade = pnls.length > 0 ? Math.max(...pnls) : 0;
    const worstTrade = pnls.length > 0 ? Math.min(...pnls) : 0;
    const avgTradeReturn = pnls.length > 0 ? pnls.reduce((a, b) => a + b, 0) / pnls.length : 0;

    const grossProfit = wins.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const grossLoss = Math.abs(
      losses.reduce((sum, t) => sum + (t.pnl || 0), 0)
    );
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

    // Simplified Sharpe Ratio
    const avgReturn = pnls.length > 0 ? pnls.reduce((a, b) => a + b, 0) / pnls.length : 0;
    const stdDev =
      pnls.length > 1
        ? Math.sqrt(
            pnls.reduce((sum, p) => sum + Math.pow(p - avgReturn, 2), 0) /
              (pnls.length - 1)
          )
        : 1;
    const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0;

    // Max Drawdown
    let maxDrawdown = 0;
    let peak = initialBalance;
    let runningBalance = initialBalance;
    for (const trade of closedTrades) {
      runningBalance += trade.pnl || 0;
      if (runningBalance > peak) peak = runningBalance;
      const drawdown = ((peak - runningBalance) / peak) * 100;
      if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    }

    return {
      totalValue: currentBalance,
      totalPnl,
      totalPnlPercent,
      totalTrades: trades.length,
      openPositions: openTrades.length,
      winRate,
      sharpeRatio,
      maxDrawdown,
      bestTrade,
      worstTrade,
      avgTradeReturn,
      profitFactor,
    };
  }
}

// ==========================================
// Trade Simulator (Paper Trading)
// ==========================================

export class TradeSimulator {
  private balance: number;
  private trades: TradeRecord[] = [];
  private logs: BotLogEntry[] = [];
  private tradeIdCounter = 0;

  constructor(initialBalance: number) {
    this.balance = initialBalance;
    this.log("info", `Bot initialized with $${initialBalance.toFixed(2)} balance`);
  }

  getBalance(): number {
    return this.balance;
  }

  getTrades(): TradeRecord[] {
    return [...this.trades];
  }

  getOpenTrades(): TradeRecord[] {
    return this.trades.filter((t) => t.status === "open");
  }

  getClosedTrades(): TradeRecord[] {
    return this.trades.filter((t) => t.status === "closed");
  }

  getLogs(): BotLogEntry[] {
    return [...this.logs];
  }

  executeTrade(signal: TradeSignal, quantity: number): TradeRecord | null {
    const cost = signal.suggestedPrice * quantity;

    if (cost > this.balance) {
      this.log("warning", `Insufficient balance for trade. Need $${cost.toFixed(2)}, have $${this.balance.toFixed(2)}`);
      return null;
    }

    this.balance -= cost;
    this.tradeIdCounter++;

    const trade: TradeRecord = {
      id: `trade-${this.tradeIdCounter}-${Date.now()}`,
      marketId: signal.marketId,
      marketTitle: signal.marketTitle,
      outcome: signal.outcome,
      direction: signal.direction,
      entryPrice: signal.suggestedPrice,
      exitPrice: null,
      quantity,
      pnl: null,
      status: "open",
      confidence: signal.confidence,
      reasoning: signal.reasoning,
      strategy: signal.strategy,
      createdAt: new Date(),
      closedAt: null,
    };

    this.trades.push(trade);
    this.log(
      "trade",
      `OPENED: ${signal.direction} ${quantity}x ${signal.outcome} @ $${signal.suggestedPrice.toFixed(3)} on "${signal.marketTitle.slice(0, 60)}"`,
      { tradeId: trade.id, cost }
    );

    return trade;
  }

  closeTrade(tradeId: string, exitPrice: number): TradeRecord | null {
    const trade = this.trades.find((t) => t.id === tradeId && t.status === "open");
    if (!trade) return null;

    trade.exitPrice = exitPrice;
    trade.status = "closed";
    trade.closedAt = new Date();

    // PnL calculation: if we bought YES at 0.60 and it resolves/sells at 0.80
    const pnl = (exitPrice - trade.entryPrice) * trade.quantity;
    trade.pnl = pnl;
    this.balance += exitPrice * trade.quantity;

    const emoji = pnl >= 0 ? "profit" : "warning";
    this.log(
      emoji as BotLogEntry["type"],
      `CLOSED: ${trade.outcome} @ $${exitPrice.toFixed(3)} | PnL: ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} on "${trade.marketTitle.slice(0, 60)}"`,
      { tradeId: trade.id, pnl }
    );

    return trade;
  }

  simulateMarketResolution(market: MarketData): void {
    const openTradesForMarket = this.trades.filter(
      (t) => t.marketId === market.id && t.status === "open"
    );

    for (const trade of openTradesForMarket) {
      // Simulate: use current market price as exit price
      const outcomeIndex = trade.outcome === "YES" ? 0 : 1;
      const currentPrice = market.outcomePrices[outcomeIndex] || 0.5;

      // Add some randomness to simulate price movement
      const noise = (Math.random() - 0.5) * 0.1;
      const exitPrice = Math.max(0.01, Math.min(0.99, currentPrice + noise));

      this.closeTrade(trade.id, exitPrice);
    }
  }

  private log(type: BotLogEntry["type"], message: string, data?: Record<string, unknown>) {
    this.logs.push({
      timestamp: new Date(),
      type,
      message,
      data,
    });
  }
}

// ==========================================
// Bot Orchestrator
// Ties everything together
// ==========================================

export class TradingBotOrchestrator {
  private simulator: TradeSimulator;
  private riskManager: RiskManager;
  private portfolioTracker: PortfolioTracker;
  private config: TradingBotConfig;
  private isRunning = false;

  constructor(config: TradingBotConfig) {
    this.config = config;
    this.simulator = new TradeSimulator(config.initialBalance);
    this.riskManager = new RiskManager(
      config.riskLevel,
      config.initialBalance,
      []
    );
    this.portfolioTracker = new PortfolioTracker();
  }

  processSignals(signals: TradeSignal[]): {
    executedTrades: TradeRecord[];
    rejectedSignals: Array<{ signal: TradeSignal; checks: RiskCheck[] }>;
    logs: BotLogEntry[];
  } {
    const executedTrades: TradeRecord[] = [];
    const rejectedSignals: Array<{ signal: TradeSignal; checks: RiskCheck[] }> = [];

    // Update risk manager with current state
    this.riskManager = new RiskManager(
      this.config.riskLevel,
      this.simulator.getBalance(),
      this.simulator.getOpenTrades()
    );

    for (const signal of signals) {
      // Run risk checks
      const checks = this.riskManager.runRiskChecks(signal);
      const criticalFailures = checks.filter(
        (c) => !c.passed && c.severity === "critical"
      );

      if (criticalFailures.length > 0) {
        rejectedSignals.push({ signal, checks });
        continue;
      }

      // Calculate position size
      const quantity = this.riskManager.calculatePositionSize(signal);
      if (quantity <= 0) {
        rejectedSignals.push({ signal, checks });
        continue;
      }

      // Execute trade
      const trade = this.simulator.executeTrade(signal, quantity);
      if (trade) {
        executedTrades.push(trade);
      }
    }

    return {
      executedTrades,
      rejectedSignals,
      logs: this.simulator.getLogs(),
    };
  }

  simulateResolutions(markets: MarketData[]): void {
    for (const market of markets) {
      this.simulator.simulateMarketResolution(market);
    }
  }

  getPortfolioStats(): PortfolioStats {
    return this.portfolioTracker.calculateStats(
      this.config.initialBalance,
      this.simulator.getBalance(),
      this.simulator.getTrades()
    );
  }

  getState(): {
    balance: number;
    trades: TradeRecord[];
    openTrades: TradeRecord[];
    closedTrades: TradeRecord[];
    logs: BotLogEntry[];
    stats: PortfolioStats;
  } {
    return {
      balance: this.simulator.getBalance(),
      trades: this.simulator.getTrades(),
      openTrades: this.simulator.getOpenTrades(),
      closedTrades: this.simulator.getClosedTrades(),
      logs: this.simulator.getLogs(),
      stats: this.getPortfolioStats(),
    };
  }

  isActive(): boolean {
    return this.isRunning;
  }

  start(): void {
    this.isRunning = true;
  }

  stop(): void {
    this.isRunning = false;
  }
}
