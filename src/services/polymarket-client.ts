// ==========================================
// Polymarket API Client
// Fetches market data, calculates spreads,
// and identifies trading opportunities
// ==========================================

import axios from "axios";
import type { MarketData } from "../utils/trading-types";

const POLYMARKET_API = "https://gamma-api.polymarket.com";
const CLOB_API = "https://clob.polymarket.com";

interface PolymarketEvent {
  id: string;
  title: string;
  description: string;
  markets: PolymarketMarket[];
}

interface PolymarketMarket {
  id: string;
  question: string;
  description: string;
  outcomes: string;
  outcomePrices: string;
  volume: number;
  volume24hr: number;
  liquidity: number;
  endDate: string;
  active: boolean;
  groupItemTitle?: string;
  conditionId: string;
}

export class PolymarketClient {
  private cache: Map<string, { data: MarketData[]; timestamp: number }> =
    new Map();
  private cacheTTL = 30_000; // 30 second cache

  async getActiveMarkets(
    limit = 50,
    offset = 0
  ): Promise<MarketData[]> {
    const cacheKey = `markets-${limit}-${offset}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTTL) {
      return cached.data;
    }

    try {
      const response = await axios.get<PolymarketMarket[]>(
        `${POLYMARKET_API}/markets`,
        {
          params: {
            limit,
            offset,
            active: true,
            closed: false,
            order: "volume24hr",
            ascending: false,
          },
          timeout: 10_000,
        }
      );

      const markets = response.data
        .filter((m) => m.active && m.outcomePrices)
        .map((m) => this.transformMarket(m));

      this.cache.set(cacheKey, { data: markets, timestamp: Date.now() });
      return markets;
    } catch (error) {
      console.error("Failed to fetch Polymarket markets:", error);
      return this.generateSimulatedMarkets();
    }
  }

  async getMarketById(marketId: string): Promise<MarketData | null> {
    try {
      const response = await axios.get<PolymarketMarket>(
        `${POLYMARKET_API}/markets/${marketId}`,
        { timeout: 10_000 }
      );
      return this.transformMarket(response.data);
    } catch (error) {
      console.error(`Failed to fetch market ${marketId}:`, error);
      return null;
    }
  }

  async getTrendingMarkets(): Promise<MarketData[]> {
    try {
      const response = await axios.get<PolymarketMarket[]>(
        `${POLYMARKET_API}/markets`,
        {
          params: {
            limit: 20,
            active: true,
            closed: false,
            order: "volume24hr",
            ascending: false,
          },
          timeout: 10_000,
        }
      );

      return response.data
        .filter((m) => m.active && m.volume24hr > 10000)
        .map((m) => this.transformMarket(m));
    } catch (error) {
      console.error("Failed to fetch trending markets:", error);
      return this.generateSimulatedMarkets();
    }
  }

  async getMarketsByCategory(category: string): Promise<MarketData[]> {
    try {
      const response = await axios.get<PolymarketEvent[]>(
        `${POLYMARKET_API}/events`,
        {
          params: {
            limit: 30,
            active: true,
            closed: false,
            tag: category,
          },
          timeout: 10_000,
        }
      );

      return response.data
        .flatMap((e) => e.markets || [])
        .filter((m) => m.active)
        .map((m) => this.transformMarket(m));
    } catch (error) {
      console.error(`Failed to fetch ${category} markets:`, error);
      return [];
    }
  }

  findArbitrageOpportunities(markets: MarketData[]): MarketData[] {
    return markets.filter((market) => {
      if (market.outcomePrices.length !== 2) return false;
      const yesPrice = market.outcomePrices[0]!;
      const noPrice = market.outcomePrices[1]!;
      // Prices should sum to ~1.0, deviation = arb opportunity
      const sum = yesPrice + noPrice;
      return Math.abs(sum - 1.0) > 0.02; // >2% deviation
    });
  }

  findMispricedMarkets(
    markets: MarketData[],
    aiProbabilities: Map<string, number>
  ): Array<{ market: MarketData; edge: number; aiProb: number }> {
    const mispriced: Array<{ market: MarketData; edge: number; aiProb: number }> = [];

    for (const market of markets) {
      const aiProb = aiProbabilities.get(market.id);
      if (aiProb === undefined) continue;

      const marketPrice = market.outcomePrices[0] || 0.5;
      const edge = aiProb - marketPrice;

      if (Math.abs(edge) > 0.05) {
        mispriced.push({ market, edge, aiProb });
      }
    }

    return mispriced.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
  }

  private transformMarket(m: PolymarketMarket): MarketData {
    let outcomes: string[] = [];
    let prices: number[] = [];

    try {
      outcomes = JSON.parse(m.outcomes || '["Yes","No"]') as string[];
    } catch {
      outcomes = ["Yes", "No"];
    }

    try {
      const parsed = JSON.parse(m.outcomePrices || "[0.5,0.5]");
      prices = (Array.isArray(parsed) ? parsed : [0.5, 0.5]).map(
        (p: string | number) => (typeof p === "string" ? parseFloat(p) : p)
      );
    } catch {
      prices = [0.5, 0.5];
    }

    const spread =
      prices.length >= 2 ? Math.abs((prices[0] || 0.5) - (1 - (prices[1] || 0.5))) : 0;

    return {
      id: m.id || m.conditionId,
      question: m.question,
      description: m.description || "",
      outcomes,
      outcomePrices: prices,
      volume: m.volume || 0,
      volume24hr: m.volume24hr || 0,
      liquidity: m.liquidity || 0,
      endDate: m.endDate || "",
      active: m.active,
      category: m.groupItemTitle || "general",
      spread,
    };
  }

  generateSimulatedMarkets(): MarketData[] {
    const simulatedMarkets: MarketData[] = [
      {
        id: "sim-btc-100k",
        question: "Will Bitcoin exceed $100,000 by end of Q2 2026?",
        description: "Resolves YES if BTC/USD exceeds $100,000 on any major exchange before July 1, 2026.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.72, 0.30],
        volume: 15_420_000,
        volume24hr: 892_000,
        liquidity: 2_340_000,
        endDate: "2026-07-01",
        active: true,
        category: "Crypto",
        spread: 0.02,
      },
      {
        id: "sim-fed-rate",
        question: "Will the Fed cut rates at the June 2026 meeting?",
        description: "Resolves YES if the Federal Reserve reduces the federal funds rate at the June 2026 FOMC meeting.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.58, 0.44],
        volume: 8_750_000,
        volume24hr: 1_230_000,
        liquidity: 1_890_000,
        endDate: "2026-06-15",
        active: true,
        category: "Economics",
        spread: 0.02,
      },
      {
        id: "sim-nba-finals",
        question: "Will the Celtics win the 2026 NBA Finals?",
        description: "Resolves YES if the Boston Celtics win the 2026 NBA Finals.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.35, 0.67],
        volume: 12_100_000,
        volume24hr: 2_450_000,
        liquidity: 3_200_000,
        endDate: "2026-06-20",
        active: true,
        category: "Sports",
        spread: 0.02,
      },
      {
        id: "sim-ai-agi",
        question: "Will any company claim AGI achievement by end of 2026?",
        description: "Resolves YES if a major AI lab publicly claims to have achieved AGI before January 1, 2027.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.18, 0.84],
        volume: 6_340_000,
        volume24hr: 445_000,
        liquidity: 980_000,
        endDate: "2027-01-01",
        active: true,
        category: "Technology",
        spread: 0.02,
      },
      {
        id: "sim-trump-approval",
        question: "Will Trump's approval rating exceed 50% in April 2026?",
        description: "Resolves YES if any major poll shows Trump approval above 50% in April 2026.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.31, 0.71],
        volume: 9_870_000,
        volume24hr: 1_560_000,
        liquidity: 2_100_000,
        endDate: "2026-05-01",
        active: true,
        category: "Politics",
        spread: 0.02,
      },
      {
        id: "sim-eth-merge-v2",
        question: "Will Ethereum implement Pectra upgrade by May 2026?",
        description: "Resolves YES if the Ethereum Pectra upgrade goes live on mainnet before June 1, 2026.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.82, 0.20],
        volume: 4_560_000,
        volume24hr: 678_000,
        liquidity: 1_450_000,
        endDate: "2026-06-01",
        active: true,
        category: "Crypto",
        spread: 0.02,
      },
      {
        id: "sim-recession-2026",
        question: "Will the US enter a recession in 2026?",
        description: "Resolves YES if NBER officially declares a US recession starting in 2026.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.24, 0.78],
        volume: 11_200_000,
        volume24hr: 1_890_000,
        liquidity: 2_780_000,
        endDate: "2027-01-01",
        active: true,
        category: "Economics",
        spread: 0.02,
      },
      {
        id: "sim-world-cup",
        question: "Will the USA advance past group stage in 2026 World Cup?",
        description: "Resolves YES if the US Men's National Team advances beyond the group stage in the 2026 FIFA World Cup.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.73, 0.29],
        volume: 18_900_000,
        volume24hr: 3_400_000,
        liquidity: 4_500_000,
        endDate: "2026-07-19",
        active: true,
        category: "Sports",
        spread: 0.02,
      },
      {
        id: "sim-spacex-mars",
        question: "Will SpaceX launch a Starship to Mars trajectory in 2026?",
        description: "Resolves YES if SpaceX launches a Starship vehicle on a Mars transfer orbit in 2026.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.08, 0.93],
        volume: 3_200_000,
        volume24hr: 234_000,
        liquidity: 670_000,
        endDate: "2027-01-01",
        active: true,
        category: "Technology",
        spread: 0.01,
      },
      {
        id: "sim-tiktok-ban",
        question: "Will TikTok be banned in the US by end of 2026?",
        description: "Resolves YES if TikTok becomes unavailable on US app stores before January 1, 2027.",
        outcomes: ["Yes", "No"],
        outcomePrices: [0.42, 0.60],
        volume: 7_650_000,
        volume24hr: 1_120_000,
        liquidity: 1_980_000,
        endDate: "2027-01-01",
        active: true,
        category: "Politics",
        spread: 0.02,
      },
    ];

    // Inject some arb opportunities (prices that don't sum to 1.0)
    return simulatedMarkets.map((m) => ({
      ...m,
      spread: Math.abs(m.outcomePrices[0]! + m.outcomePrices[1]! - 1.0),
    }));
  }
}

export const polymarketClient = new PolymarketClient();
