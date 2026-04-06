// ==========================================
// API Route: Execute Trades (Paper Trading)
// POST /api/trading/execute
// ==========================================

import type { NextApiRequest, NextApiResponse } from "next";
import type { TradeSignal, TradingBotConfig, MarketData } from "../../../utils/trading-types";
import { TradingBotOrchestrator } from "../../../services/trading-bot-engine";

// In-memory bot instances (per session, simplified for demo)
const botInstances = new Map<string, TradingBotOrchestrator>();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { action, botConfig, signals, markets, botId } = req.body as {
      action: "create" | "execute" | "resolve" | "status" | "stop";
      botConfig?: TradingBotConfig;
      signals?: TradeSignal[];
      markets?: MarketData[];
      botId?: string;
    };

    switch (action) {
      case "create": {
        if (!botConfig) {
          return res.status(400).json({ error: "Bot config required" });
        }

        const id = `bot-${Date.now()}`;
        const orchestrator = new TradingBotOrchestrator(botConfig);
        orchestrator.start();
        botInstances.set(id, orchestrator);

        return res.status(200).json({
          botId: id,
          state: orchestrator.getState(),
          message: "Bot created and started",
        });
      }

      case "execute": {
        const bot = botInstances.get(botId || "");
        if (!bot) {
          return res.status(404).json({ error: "Bot not found" });
        }

        if (!signals || signals.length === 0) {
          return res.status(400).json({ error: "No signals provided" });
        }

        const result = bot.processSignals(signals);

        return res.status(200).json({
          ...result,
          state: bot.getState(),
        });
      }

      case "resolve": {
        const bot2 = botInstances.get(botId || "");
        if (!bot2) {
          return res.status(404).json({ error: "Bot not found" });
        }

        if (!markets) {
          return res.status(400).json({ error: "Markets required for resolution" });
        }

        bot2.simulateResolutions(markets);

        return res.status(200).json({
          state: bot2.getState(),
          message: "Positions resolved",
        });
      }

      case "status": {
        const bot3 = botInstances.get(botId || "");
        if (!bot3) {
          return res.status(404).json({ error: "Bot not found" });
        }

        return res.status(200).json({
          state: bot3.getState(),
        });
      }

      case "stop": {
        const bot4 = botInstances.get(botId || "");
        if (bot4) {
          bot4.stop();
          const state = bot4.getState();
          botInstances.delete(botId || "");
          return res.status(200).json({ state, message: "Bot stopped" });
        }
        return res.status(404).json({ error: "Bot not found" });
      }

      default:
        return res.status(400).json({ error: "Invalid action" });
    }
  } catch (error) {
    console.error("Execute API error:", error);
    return res.status(500).json({ error: "Trade execution failed" });
  }
}
