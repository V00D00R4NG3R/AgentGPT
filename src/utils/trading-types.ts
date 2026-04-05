// ==========================================
// AI Trading Bot Type Definitions
// ==========================================

export type BotStatus = "idle" | "running" | "paused" | "stopped";
export type Strategy = "arbitrage" | "sentiment" | "momentum" | "composite";
export type RiskLevel = "low" | "medium" | "high" | "degen";
export type TradeDirection = "BUY" | "SELL";
export type TradeOutcome = "YES" | "NO";
export type TradeStatus = "open" | "closed" | "cancelled";

export interface TradingBotConfig {
  name: string;
  strategy: Strategy;
  riskLevel: RiskLevel;
  maxPositionSize: number;
  stopLossPercent: number;
  takeProfitPercent: number;
  initialBalance: number;
}

export interface TradingBotState {
  id: string;
  name: string;
  status: BotStatus;
  strategy: Strategy;
  riskLevel: RiskLevel;
  currentBalance: number;
  initialBalance: number;
  totalPnl: number;
  totalTrades: number;
  winRate: number;
  maxPositionSize: number;
  stopLossPercent: number;
  takeProfitPercent: number;
  createdAt: Date;
}

export interface MarketData {
  id: string;
  question: string;
  description: string;
  outcomes: string[];
  outcomePrices: number[];
  volume: number;
  volume24hr: number;
  liquidity: number;
  endDate: string;
  active: boolean;
  category: string;
  spread: number;
}

export interface TradeSignal {
  marketId: string;
  marketTitle: string;
  outcome: TradeOutcome;
  direction: TradeDirection;
  confidence: number;
  suggestedPrice: number;
  suggestedQuantity: number;
  reasoning: string;
  strategy: Strategy;
  riskScore: number;
  expectedValue: number;
}

export interface TradeRecord {
  id: string;
  marketId: string;
  marketTitle: string;
  outcome: TradeOutcome;
  direction: TradeDirection;
  entryPrice: number;
  exitPrice: number | null;
  quantity: number;
  pnl: number | null;
  status: TradeStatus;
  confidence: number;
  reasoning: string;
  strategy: Strategy;
  createdAt: Date;
  closedAt: Date | null;
}

export interface PortfolioStats {
  totalValue: number;
  totalPnl: number;
  totalPnlPercent: number;
  totalTrades: number;
  openPositions: number;
  winRate: number;
  sharpeRatio: number;
  maxDrawdown: number;
  bestTrade: number;
  worstTrade: number;
  avgTradeReturn: number;
  profitFactor: number;
}

export interface AIAnalysis {
  marketId: string;
  estimatedProbability: number;
  currentPrice: number;
  edge: number;
  sentiment: "bullish" | "bearish" | "neutral";
  confidence: number;
  reasoning: string;
  newsFactors: string[];
  riskFactors: string[];
  recommendation: "strong_buy" | "buy" | "hold" | "sell" | "strong_sell";
}

export interface BotLogEntry {
  timestamp: Date;
  type: "info" | "trade" | "analysis" | "warning" | "error" | "profit";
  message: string;
  data?: Record<string, unknown>;
}

export interface RiskCheck {
  passed: boolean;
  name: string;
  details: string;
  severity: "info" | "warning" | "critical";
}

export const RISK_PARAMS: Record<RiskLevel, {
  maxPositionPct: number;
  maxDrawdownPct: number;
  kellyFraction: number;
  maxConcurrentTrades: number;
  minConfidence: number;
  minEdge: number;
}> = {
  low: {
    maxPositionPct: 2,
    maxDrawdownPct: 5,
    kellyFraction: 0.1,
    maxConcurrentTrades: 3,
    minConfidence: 0.8,
    minEdge: 0.1,
  },
  medium: {
    maxPositionPct: 5,
    maxDrawdownPct: 15,
    kellyFraction: 0.25,
    maxConcurrentTrades: 5,
    minConfidence: 0.65,
    minEdge: 0.05,
  },
  high: {
    maxPositionPct: 10,
    maxDrawdownPct: 30,
    kellyFraction: 0.5,
    maxConcurrentTrades: 10,
    minConfidence: 0.55,
    minEdge: 0.03,
  },
  degen: {
    maxPositionPct: 25,
    maxDrawdownPct: 50,
    kellyFraction: 0.75,
    maxConcurrentTrades: 20,
    minConfidence: 0.5,
    minEdge: 0.01,
  },
};
