// ==========================================
// Bridge Client
// Connects Next.js frontend to Python microservice
// Handles REST calls + WebSocket real-time feed
// ==========================================

import axios from "axios";
import type {
  MarketData,
  TradeSignal,
  TradeRecord,
  PortfolioStats,
} from "../utils/trading-types";

const BRIDGE_URL =
  typeof window !== "undefined"
    ? (window as unknown as Record<string, string>).__BRIDGE_URL__ ||
      "http://127.0.0.1:8899"
    : "http://127.0.0.1:8899";

const WS_URL = "ws://127.0.0.1:8900";

const bridge = axios.create({
  baseURL: BRIDGE_URL,
  timeout: 15_000,
});

// ── Health Check ──────────────────────────────────────────────

export async function checkBridgeHealth(): Promise<{
  connected: boolean;
  clobConnected: boolean;
  sources: string[];
}> {
  try {
    const res = await bridge.get("/health");
    return {
      connected: true,
      clobConnected: res.data.clob_connected,
      sources: res.data.pipeline_sources,
    };
  } catch {
    return { connected: false, clobConnected: false, sources: [] };
  }
}

// ── Markets ───────────────────────────────────────────────────

export async function fetchLiveMarkets(
  limit = 50,
  category?: string
): Promise<MarketData[]> {
  try {
    const res = await bridge.get("/markets", {
      params: { limit, category },
    });
    return res.data.markets || [];
  } catch {
    return [];
  }
}

export async function fetchOrderbook(tokenId: string): Promise<{
  bids: Array<{ price: number; size: number }>;
  asks: Array<{ price: number; size: number }>;
  spread: number;
  midPrice: number;
}> {
  try {
    const res = await bridge.get(`/markets/${tokenId}/orderbook`);
    return res.data;
  } catch {
    return { bids: [], asks: [], spread: 0, midPrice: 0.5 };
  }
}

export async function fetchPrice(tokenId: string): Promise<number> {
  try {
    const res = await bridge.get(`/markets/${tokenId}/price`);
    return res.data.price || 0.5;
  } catch {
    return 0.5;
  }
}

// ── Trading ───────────────────────────────────────────────────

export async function placeOrder(params: {
  tokenId: string;
  side: "BUY" | "SELL";
  price: number;
  size: number;
  orderType?: string;
}): Promise<{
  orderId?: string;
  status: string;
  error?: string;
  checks?: Array<{ name: string; passed: boolean; details: string }>;
}> {
  try {
    const res = await bridge.post("/order", params);
    return res.data;
  } catch (e: unknown) {
    const err = e as { response?: { data?: { error?: string; checks?: unknown[] } } };
    if (err.response?.data) {
      return {
        status: "failed",
        error: err.response.data.error,
        checks: err.response.data.checks as Array<{
          name: string;
          passed: boolean;
          details: string;
        }>,
      };
    }
    return { status: "failed", error: "Bridge connection failed" };
  }
}

export async function cancelOrder(orderId: string): Promise<{ status: string }> {
  try {
    const res = await bridge.delete(`/order/${orderId}`);
    return res.data;
  } catch {
    return { status: "failed" };
  }
}

export async function cancelAllOrders(): Promise<{ status: string }> {
  try {
    const res = await bridge.delete("/orders/cancel-all");
    return res.data;
  } catch {
    return { status: "failed" };
  }
}

// ── Positions & Balance ──────────────────────────────────────

export async function fetchPositions(): Promise<
  Array<{
    tokenId: string;
    size: number;
    avgPrice: number;
    side: string;
    market: string;
  }>
> {
  try {
    const res = await bridge.get("/positions");
    return res.data.positions || [];
  } catch {
    return [];
  }
}

export async function fetchBalance(): Promise<number> {
  try {
    const res = await bridge.get("/balance");
    return res.data.balance || 0;
  } catch {
    return 0;
  }
}

export async function fetchTradeHistory(
  limit = 100
): Promise<TradeRecord[]> {
  try {
    const res = await bridge.get("/trades", { params: { limit } });
    return res.data.trades || [];
  } catch {
    return [];
  }
}

// ── Execution Engine ─────────────────────────────────────────

export async function startEngine(config: {
  strategy: string;
  riskLevel: string;
  maxTrades?: number;
}): Promise<{ status: string; config?: Record<string, unknown> }> {
  try {
    const res = await bridge.post("/engine/start", config);
    return res.data;
  } catch {
    return { status: "failed" };
  }
}

export async function stopEngine(): Promise<{
  running: boolean;
  totalPnl: number;
  totalTrades: number;
}> {
  try {
    const res = await bridge.post("/engine/stop");
    return res.data;
  } catch {
    return { running: false, totalPnl: 0, totalTrades: 0 };
  }
}

export async function fetchEngineStatus(): Promise<{
  running: boolean;
  balance: number;
  totalPnl: number;
  totalTrades: number;
  winRate: number;
  openPositions: number;
  log: Array<{ timestamp: string; category: string; message: string }>;
}> {
  try {
    const res = await bridge.get("/engine/status");
    return res.data;
  } catch {
    return {
      running: false,
      balance: 0,
      totalPnl: 0,
      totalTrades: 0,
      winRate: 0,
      openPositions: 0,
      log: [],
    };
  }
}

export async function fetchEngineSignals(): Promise<TradeSignal[]> {
  try {
    const res = await bridge.get("/engine/signals");
    return res.data.signals || [];
  } catch {
    return [];
  }
}

// ── Data Pipeline ────────────────────────────────────────────

export async function fetchPipelineStatus(): Promise<{
  running: boolean;
  feeds: Record<
    string,
    {
      active: boolean;
      lastUpdate: string;
      dataPoints: number;
      errors: number;
    }
  >;
}> {
  try {
    const res = await bridge.get("/pipeline/status");
    return res.data;
  } catch {
    return { running: false, feeds: {} };
  }
}

export async function fetchFeedData(
  source: string
): Promise<Record<string, unknown>> {
  try {
    const res = await bridge.get(`/pipeline/feed/${source}`);
    return res.data.data || {};
  } catch {
    return {};
  }
}

export async function scanArbitrage(): Promise<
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
> {
  try {
    const res = await bridge.get("/pipeline/arbitrage");
    return res.data.opportunities || [];
  } catch {
    return [];
  }
}

// ── Backtesting ──────────────────────────────────────────────

export async function runBacktest(config: {
  strategy: string;
  startDate: string;
  endDate: string;
  initialBalance: number;
  riskLevel: string;
}): Promise<{
  config: Record<string, unknown>;
  summary: {
    finalBalance: number;
    totalPnl: number;
    totalReturnPct: number;
    multiplier: string;
    cagr: string;
    bust: boolean;
  };
  trades: Record<string, unknown>;
  risk: Record<string, unknown>;
  equityCurve: Array<{ day: number; balance: number; date: string }>;
  recentTrades: Array<Record<string, unknown>>;
}> {
  try {
    const res = await bridge.post("/backtest", config);
    return res.data;
  } catch {
    return {
      config: {},
      summary: {
        finalBalance: 0,
        totalPnl: 0,
        totalReturnPct: 0,
        multiplier: "0x",
        cagr: "0%",
        bust: true,
      },
      trades: {},
      risk: {},
      equityCurve: [],
      recentTrades: [],
    };
  }
}

export async function fetchBacktestResults(): Promise<Record<string, unknown>> {
  try {
    const res = await bridge.get("/backtest/results");
    return res.data;
  } catch {
    return { error: "No results" };
  }
}

// ── WebSocket Hook ───────────────────────────────────────────

export type WSMessage = {
  channel: string;
  data: Record<string, unknown>;
  ts: number;
};

export type WSCallback = (msg: WSMessage) => void;

export class BridgeWebSocket {
  private ws: WebSocket | null = null;
  private callbacks: Map<string, Set<WSCallback>> = new Map();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private url: string;

  constructor(url: string = WS_URL) {
    this.url = url;
  }

  connect(): void {
    if (typeof window === "undefined") return;

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        console.log("[WS] Connected to bridge");
        // Subscribe to all channels
        this.send({ type: "subscribe", channel: "all" });
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WSMessage;
          this._dispatch(msg.channel, msg);
          this._dispatch("all", msg);
        } catch {
          // ignore parse errors
        }
      };

      this.ws.onclose = () => {
        console.log("[WS] Disconnected. Reconnecting in 3s...");
        this.reconnectTimer = setTimeout(() => this.connect(), 3000);
      };

      this.ws.onerror = () => {
        // Will trigger onclose
      };
    } catch {
      // WebSocket not available
    }
  }

  disconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  subscribe(channel: string, callback: WSCallback): () => void {
    if (!this.callbacks.has(channel)) {
      this.callbacks.set(channel, new Set());
    }
    this.callbacks.get(channel)!.add(callback);

    // Return unsubscribe function
    return () => {
      this.callbacks.get(channel)?.delete(callback);
    };
  }

  send(data: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  private _dispatch(channel: string, msg: WSMessage): void {
    const cbs = this.callbacks.get(channel);
    if (cbs) {
      for (const cb of cbs) {
        try {
          cb(msg);
        } catch {
          // ignore callback errors
        }
      }
    }
  }
}

// Singleton instance
export const bridgeWS = new BridgeWebSocket();
