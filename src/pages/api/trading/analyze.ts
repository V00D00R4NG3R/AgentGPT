// ==========================================
// API Route: AI Market Analysis
// POST /api/trading/analyze
// ==========================================

import type { NextApiRequest, NextApiResponse } from "next";
import type { ModelSettings } from "../../../utils/types";
import type { MarketData, Strategy } from "../../../utils/trading-types";
import { generateTradeSignals } from "../../../services/trading-ai-engine";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const {
      modelSettings,
      markets,
      strategy,
    } = req.body as {
      modelSettings: ModelSettings;
      markets: MarketData[];
      strategy: Strategy;
    };

    if (!markets || markets.length === 0) {
      return res.status(400).json({ error: "No markets provided" });
    }

    const signals = await generateTradeSignals(
      modelSettings,
      markets,
      strategy
    );

    return res.status(200).json({
      signals,
      marketsAnalyzed: markets.length,
      signalsGenerated: signals.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Analysis API error:", error);
    return res.status(500).json({ error: "Failed to analyze markets" });
  }
}
