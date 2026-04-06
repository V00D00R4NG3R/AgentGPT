// ==========================================
// AI Trading Analysis Engine
// Uses LangChain + OpenAI to analyze markets
// and generate trading signals
// ==========================================

import { OpenAI } from "langchain/llms/openai";
import { PromptTemplate } from "langchain/prompts";
import { LLMChain } from "langchain/chains";
import type { ModelSettings } from "../utils/types";
import type {
  MarketData,
  AIAnalysis,
  TradeSignal,
  Strategy,
} from "../utils/trading-types";
import { GPT_35_TURBO } from "../utils/constants";

const createTradingModel = (settings: ModelSettings) =>
  new OpenAI({
    openAIApiKey:
      settings.customApiKey === ""
        ? process.env.OPENAI_API_KEY
        : settings.customApiKey,
    temperature: 0.3, // Lower temp for more analytical responses
    modelName:
      settings.customModelName === "" ? GPT_35_TURBO : settings.customModelName,
    maxTokens: 800,
  });

// ==========================================
// Prompt Templates for Market Analysis
// ==========================================

const marketAnalysisPrompt = new PromptTemplate({
  template: `You are an elite AI prediction market analyst. Analyze the following market and provide a probability estimate.

MARKET: {question}
DESCRIPTION: {description}
CURRENT YES PRICE: {yesPrice} (implies {impliedProb}% probability)
CURRENT NO PRICE: {noPrice}
24HR VOLUME: ${"{volume24hr}"}
TOTAL VOLUME: {volume}
CATEGORY: {category}
END DATE: {endDate}

Analyze this market considering:
1. Base rates and historical precedents
2. Current news and information landscape
3. Market efficiency and potential mispricings
4. Time decay and resolution timeline
5. Liquidity and volume patterns

Return your analysis in EXACTLY this JSON format (no other text):
{{"estimatedProbability": 0.XX, "confidence": 0.XX, "sentiment": "bullish|bearish|neutral", "reasoning": "brief reasoning", "newsFactors": ["factor1", "factor2"], "riskFactors": ["risk1", "risk2"], "recommendation": "strong_buy|buy|hold|sell|strong_sell"}}`,
  inputVariables: [
    "question",
    "description",
    "yesPrice",
    "noPrice",
    "impliedProb",
    "volume24hr",
    "volume",
    "category",
    "endDate",
  ],
});

const arbitrageAnalysisPrompt = new PromptTemplate({
  template: `You are an AI arbitrage detection specialist for prediction markets.

Analyze these market prices for arbitrage opportunity:
MARKET: {question}
YES PRICE: {yesPrice}
NO PRICE: {noPrice}
PRICE SUM: {priceSum} (should be ~1.00, deviation = arb opportunity)
SPREAD: {spread}
VOLUME: {volume}
LIQUIDITY: {liquidity}

If prices sum to significantly more or less than 1.0, there's an arbitrage opportunity.
If YES price + NO price > 1.02, you can sell both sides for risk-free profit.
If YES price + NO price < 0.98, you can buy both sides cheaply.

Return EXACTLY this JSON format (no other text):
{{"isArbitrage": true|false, "arbType": "overpriced|underpriced|none", "expectedProfit": 0.XX, "confidence": 0.XX, "reasoning": "brief reasoning", "recommendedAction": "buy_both|sell_both|buy_yes|buy_no|none"}}`,
  inputVariables: [
    "question",
    "yesPrice",
    "noPrice",
    "priceSum",
    "spread",
    "volume",
    "liquidity",
  ],
});

const sentimentAnalysisPrompt = new PromptTemplate({
  template: `You are an AI sentiment analysis specialist for prediction markets.

MARKET: {question}
CATEGORY: {category}
CURRENT PRICE: {yesPrice} (YES)
VOLUME TREND: 24hr volume is {volume24hr} vs total {volume}

Based on your knowledge of current events, news sentiment, and market dynamics:
1. What is the general public sentiment on this topic?
2. Is there information asymmetry the market hasn't priced in?
3. Are there upcoming catalysts that could move this market?

Return EXACTLY this JSON format (no other text):
{{"sentimentScore": 0.XX, "momentum": "accelerating|stable|decelerating", "catalysts": ["catalyst1", "catalyst2"], "contrarian": true|false, "reasoning": "brief analysis"}}`,
  inputVariables: [
    "question",
    "category",
    "yesPrice",
    "volume24hr",
    "volume",
  ],
});

// ==========================================
// Analysis Functions
// ==========================================

export async function analyzeMarket(
  model: OpenAI,
  market: MarketData
): Promise<AIAnalysis> {
  const yesPrice = market.outcomePrices[0] || 0.5;
  const noPrice = market.outcomePrices[1] || 0.5;

  try {
    const chain = new LLMChain({ llm: model, prompt: marketAnalysisPrompt });
    const result = await chain.call({
      question: market.question,
      description: market.description.slice(0, 500),
      yesPrice: yesPrice.toFixed(2),
      noPrice: noPrice.toFixed(2),
      impliedProb: (yesPrice * 100).toFixed(1),
      volume24hr: formatVolume(market.volume24hr),
      volume: formatVolume(market.volume),
      category: market.category,
      endDate: market.endDate,
    });

    const parsed = parseJSON(result.text as string);

    return {
      marketId: market.id,
      estimatedProbability: clamp(parsed.estimatedProbability ?? 0.5, 0, 1),
      currentPrice: yesPrice,
      edge: (parsed.estimatedProbability ?? 0.5) - yesPrice,
      sentiment: parsed.sentiment ?? "neutral",
      confidence: clamp(parsed.confidence ?? 0.5, 0, 1),
      reasoning: parsed.reasoning ?? "Analysis unavailable",
      newsFactors: parsed.newsFactors ?? [],
      riskFactors: parsed.riskFactors ?? [],
      recommendation: parsed.recommendation ?? "hold",
    };
  } catch (error) {
    console.error("Market analysis failed:", error);
    return generateFallbackAnalysis(market);
  }
}

export async function detectArbitrage(
  model: OpenAI,
  market: MarketData
): Promise<{
  isArbitrage: boolean;
  arbType: string;
  expectedProfit: number;
  confidence: number;
  reasoning: string;
  recommendedAction: string;
}> {
  const yesPrice = market.outcomePrices[0] || 0.5;
  const noPrice = market.outcomePrices[1] || 0.5;
  const priceSum = yesPrice + noPrice;

  try {
    const chain = new LLMChain({
      llm: model,
      prompt: arbitrageAnalysisPrompt,
    });
    const result = await chain.call({
      question: market.question,
      yesPrice: yesPrice.toFixed(3),
      noPrice: noPrice.toFixed(3),
      priceSum: priceSum.toFixed(3),
      spread: market.spread.toFixed(3),
      volume: formatVolume(market.volume),
      liquidity: formatVolume(market.liquidity),
    });

    return parseJSON(result.text as string);
  } catch (error) {
    console.error("Arbitrage analysis failed:", error);
    // Fallback to pure mathematical check
    return {
      isArbitrage: Math.abs(priceSum - 1.0) > 0.02,
      arbType:
        priceSum > 1.02
          ? "overpriced"
          : priceSum < 0.98
          ? "underpriced"
          : "none",
      expectedProfit: Math.abs(priceSum - 1.0),
      confidence: 0.7,
      reasoning: `Price sum is ${priceSum.toFixed(3)}, deviation from 1.0 suggests ${
        Math.abs(priceSum - 1.0) > 0.02 ? "arbitrage opportunity" : "fair pricing"
      }`,
      recommendedAction:
        priceSum < 0.98 ? "buy_both" : priceSum > 1.02 ? "sell_both" : "none",
    };
  }
}

export async function analyzeSentiment(
  model: OpenAI,
  market: MarketData
): Promise<{
  sentimentScore: number;
  momentum: string;
  catalysts: string[];
  contrarian: boolean;
  reasoning: string;
}> {
  try {
    const chain = new LLMChain({
      llm: model,
      prompt: sentimentAnalysisPrompt,
    });
    const result = await chain.call({
      question: market.question,
      category: market.category,
      yesPrice: (market.outcomePrices[0] || 0.5).toFixed(2),
      volume24hr: formatVolume(market.volume24hr),
      volume: formatVolume(market.volume),
    });

    return parseJSON(result.text as string);
  } catch (error) {
    console.error("Sentiment analysis failed:", error);
    return {
      sentimentScore: 0.5,
      momentum: "stable",
      catalysts: [],
      contrarian: false,
      reasoning: "Sentiment analysis unavailable",
    };
  }
}

// ==========================================
// Signal Generation
// ==========================================

export async function generateTradeSignals(
  settings: ModelSettings,
  markets: MarketData[],
  strategy: Strategy
): Promise<TradeSignal[]> {
  const model = createTradingModel(settings);
  const signals: TradeSignal[] = [];

  // Analyze top markets (limit to avoid rate limits)
  const marketsToAnalyze = markets.slice(0, 8);

  for (const market of marketsToAnalyze) {
    try {
      let signal: TradeSignal | null = null;

      switch (strategy) {
        case "arbitrage":
          signal = await generateArbitrageSignal(model, market);
          break;
        case "sentiment":
          signal = await generateSentimentSignal(model, market);
          break;
        case "momentum":
          signal = await generateMomentumSignal(model, market);
          break;
        case "composite":
          signal = await generateCompositeSignal(model, market);
          break;
      }

      if (signal && signal.confidence > 0.5) {
        signals.push(signal);
      }
    } catch (error) {
      console.error(`Signal generation failed for ${market.id}:`, error);
    }
  }

  return signals.sort((a, b) => b.confidence * b.expectedValue - a.confidence * a.expectedValue);
}

async function generateArbitrageSignal(
  model: OpenAI,
  market: MarketData
): Promise<TradeSignal | null> {
  const arb = await detectArbitrage(model, market);
  if (!arb.isArbitrage) return null;

  const yesPrice = market.outcomePrices[0] || 0.5;
  const noPrice = market.outcomePrices[1] || 0.5;

  return {
    marketId: market.id,
    marketTitle: market.question,
    outcome: arb.arbType === "underpriced" ? "YES" : yesPrice < noPrice ? "YES" : "NO",
    direction: "BUY",
    confidence: arb.confidence,
    suggestedPrice: arb.arbType === "underpriced" ? yesPrice : noPrice,
    suggestedQuantity: 10,
    reasoning: arb.reasoning,
    strategy: "arbitrage",
    riskScore: 0.2,
    expectedValue: arb.expectedProfit,
  };
}

async function generateSentimentSignal(
  model: OpenAI,
  market: MarketData
): Promise<TradeSignal | null> {
  const analysis = await analyzeMarket(model, market);
  const sentiment = await analyzeSentiment(model, market);

  if (Math.abs(analysis.edge) < 0.05) return null;

  const isBullish = analysis.edge > 0;

  return {
    marketId: market.id,
    marketTitle: market.question,
    outcome: isBullish ? "YES" : "NO",
    direction: "BUY",
    confidence: analysis.confidence * (sentiment.sentimentScore || 0.5),
    suggestedPrice: isBullish
      ? market.outcomePrices[0] || 0.5
      : market.outcomePrices[1] || 0.5,
    suggestedQuantity: 10,
    reasoning: `${analysis.reasoning}. Sentiment: ${sentiment.reasoning}`,
    strategy: "sentiment",
    riskScore: sentiment.contrarian ? 0.7 : 0.4,
    expectedValue: Math.abs(analysis.edge) * analysis.confidence,
  };
}

async function generateMomentumSignal(
  model: OpenAI,
  market: MarketData
): Promise<TradeSignal | null> {
  const analysis = await analyzeMarket(model, market);

  // Momentum: high volume + strong directional price = trend
  const volumeRatio = market.volume24hr / Math.max(market.volume / 30, 1);
  const hasMomentum = volumeRatio > 1.5;

  if (!hasMomentum || Math.abs(analysis.edge) < 0.03) return null;

  const isBullish = analysis.edge > 0;

  return {
    marketId: market.id,
    marketTitle: market.question,
    outcome: isBullish ? "YES" : "NO",
    direction: "BUY",
    confidence: analysis.confidence * Math.min(volumeRatio / 3, 1),
    suggestedPrice: isBullish
      ? market.outcomePrices[0] || 0.5
      : market.outcomePrices[1] || 0.5,
    suggestedQuantity: 10,
    reasoning: `Momentum detected: ${volumeRatio.toFixed(1)}x avg volume. ${analysis.reasoning}`,
    strategy: "momentum",
    riskScore: 0.5,
    expectedValue: Math.abs(analysis.edge) * volumeRatio * 0.5,
  };
}

async function generateCompositeSignal(
  model: OpenAI,
  market: MarketData
): Promise<TradeSignal | null> {
  const [analysis, arb, sentiment] = await Promise.all([
    analyzeMarket(model, market),
    detectArbitrage(model, market),
    analyzeSentiment(model, market),
  ]);

  // Composite score from all strategies
  let score = 0;
  const reasons: string[] = [];

  if (arb.isArbitrage) {
    score += 0.3;
    reasons.push(`Arbitrage: ${arb.reasoning}`);
  }

  if (Math.abs(analysis.edge) > 0.05) {
    score += 0.4 * analysis.confidence;
    reasons.push(`Analysis: ${analysis.reasoning}`);
  }

  const volumeRatio = market.volume24hr / Math.max(market.volume / 30, 1);
  if (volumeRatio > 1.5) {
    score += 0.2 * Math.min(volumeRatio / 3, 1);
    reasons.push(`Momentum: ${volumeRatio.toFixed(1)}x avg volume`);
  }

  if (sentiment.sentimentScore > 0.6 || sentiment.sentimentScore < 0.4) {
    score += 0.1;
    reasons.push(`Sentiment: ${sentiment.reasoning}`);
  }

  if (score < 0.3) return null;

  const isBullish = analysis.edge > 0;

  return {
    marketId: market.id,
    marketTitle: market.question,
    outcome: isBullish ? "YES" : "NO",
    direction: "BUY",
    confidence: Math.min(score, 0.95),
    suggestedPrice: isBullish
      ? market.outcomePrices[0] || 0.5
      : market.outcomePrices[1] || 0.5,
    suggestedQuantity: 10,
    reasoning: reasons.join(" | "),
    strategy: "composite",
    riskScore: arb.isArbitrage ? 0.2 : 0.5,
    expectedValue: Math.abs(analysis.edge) * score,
  };
}

// ==========================================
// Utility Functions
// ==========================================

function parseJSON(text: string): Record<string, unknown> {
  try {
    // Try to extract JSON from the response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    }
  } catch (e) {
    console.error("JSON parse error:", e);
  }
  return {};
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function formatVolume(volume: number): string {
  if (volume >= 1_000_000) return `$${(volume / 1_000_000).toFixed(1)}M`;
  if (volume >= 1_000) return `$${(volume / 1_000).toFixed(0)}K`;
  return `$${volume.toFixed(0)}`;
}

function generateFallbackAnalysis(market: MarketData): AIAnalysis {
  const yesPrice = market.outcomePrices[0] || 0.5;
  return {
    marketId: market.id,
    estimatedProbability: yesPrice,
    currentPrice: yesPrice,
    edge: 0,
    sentiment: "neutral",
    confidence: 0.3,
    reasoning: "Fallback analysis - AI engine unavailable, using market price as estimate",
    newsFactors: [],
    riskFactors: ["AI analysis unavailable"],
    recommendation: "hold",
  };
}
