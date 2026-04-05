// ==========================================
// API Route: Fetch prediction markets
// GET /api/trading/markets
// ==========================================

import type { NextApiRequest, NextApiResponse } from "next";
import { polymarketClient } from "../../../services/polymarket-client";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { category, trending } = req.query;

    let markets;
    if (trending === "true") {
      markets = await polymarketClient.getTrendingMarkets();
    } else if (category && typeof category === "string") {
      markets = await polymarketClient.getMarketsByCategory(category);
    } else {
      markets = await polymarketClient.getActiveMarkets(50);
    }

    // Find arbitrage opportunities
    const arbOpportunities = polymarketClient.findArbitrageOpportunities(markets);

    return res.status(200).json({
      markets,
      arbOpportunities,
      totalMarkets: markets.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Markets API error:", error);
    return res.status(500).json({ error: "Failed to fetch markets" });
  }
}
