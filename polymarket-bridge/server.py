"""
Polymarket Bridge - Python Microservice
========================================
Flask server that wraps py-clob-client for real Polymarket trading.
Provides REST endpoints consumed by the Next.js frontend.

Architecture:
  Next.js Frontend → /api/trading/* → This Python bridge → Polymarket CLOB API
"""

import os
import json
import time
import logging
from datetime import datetime
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from clob_client import PolymarketCLOB
from data_pipeline import DataPipeline
from execution_engine import ExecutionEngine
from backtester import Backtester
from risk_manager import RiskGuard

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("bridge")

app = Flask(__name__)
CORS(app, origins=["http://localhost:3000", "http://127.0.0.1:3000"])

# ── Core services ──────────────────────────────────────────────

clob = PolymarketCLOB(
    private_key=os.getenv("POLYMARKET_PRIVATE_KEY", ""),
    clob_url=os.getenv("CLOB_API_URL", "https://clob.polymarket.com"),
    gamma_url=os.getenv("GAMMA_API_URL", "https://gamma-api.polymarket.com"),
    chain_id=int(os.getenv("CHAIN_ID", "137")),
)

pipeline = DataPipeline(
    binance_ws=os.getenv("BINANCE_WS_URL", "wss://stream.binance.com:9443/ws"),
    odds_api_key=os.getenv("ODDS_API_KEY", ""),
    news_api_key=os.getenv("NEWS_API_KEY", ""),
)

risk = RiskGuard(
    max_position=float(os.getenv("MAX_POSITION_USDC", "100")),
    max_daily_trades=int(os.getenv("MAX_DAILY_TRADES", "500")),
    max_concurrent=int(os.getenv("MAX_CONCURRENT_POSITIONS", "20")),
)

engine = ExecutionEngine(clob=clob, risk=risk)
backtester = Backtester()

# ── Health ─────────────────────────────────────────────────────


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "clob_connected": clob.is_connected(),
            "pipeline_sources": pipeline.active_sources(),
            "timestamp": datetime.utcnow().isoformat(),
        }
    )


# ── Markets ────────────────────────────────────────────────────


@app.route("/markets", methods=["GET"])
def get_markets():
    """Fetch live markets from Polymarket Gamma API."""
    try:
        limit = int(request.args.get("limit", 50))
        category = request.args.get("category", None)
        active_only = request.args.get("active", "true") == "true"

        markets = clob.get_markets(
            limit=limit, category=category, active_only=active_only
        )

        # Enrich with arb detection
        for m in markets:
            prices = m.get("outcomePrices", [0.5, 0.5])
            if len(prices) == 2:
                price_sum = prices[0] + prices[1]
                m["arbSpread"] = round(abs(price_sum - 1.0), 4)
                m["hasArb"] = m["arbSpread"] > 0.02

        return jsonify({"markets": markets, "count": len(markets)})
    except Exception as e:
        log.error(f"Markets error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/markets/<market_id>/orderbook", methods=["GET"])
def get_orderbook(market_id):
    """Fetch live orderbook for a specific market token."""
    try:
        book = clob.get_orderbook(market_id)
        return jsonify(book)
    except Exception as e:
        log.error(f"Orderbook error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/markets/<market_id>/price", methods=["GET"])
def get_price(market_id):
    """Get current mid price for a token."""
    try:
        price = clob.get_price(market_id)
        return jsonify({"tokenId": market_id, "price": price})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Trading ────────────────────────────────────────────────────


@app.route("/order", methods=["POST"])
def place_order():
    """
    Place an order on Polymarket CLOB.
    Body: { tokenId, side, price, size, orderType? }
    """
    try:
        data = request.json
        token_id = data["tokenId"]
        side = data["side"]  # BUY or SELL
        price = float(data["price"])
        size = float(data["size"])
        order_type = data.get("orderType", "GTC")

        # Risk checks
        risk_result = risk.check_order(
            token_id=token_id,
            side=side,
            price=price,
            size=size,
            current_positions=clob.get_positions(),
        )

        if not risk_result["approved"]:
            return jsonify(
                {
                    "error": "Risk check failed",
                    "checks": risk_result["checks"],
                }
            ), 403

        # Execute
        result = engine.place_order(
            token_id=token_id,
            side=side,
            price=price,
            size=size,
            order_type=order_type,
        )

        return jsonify(result)
    except Exception as e:
        log.error(f"Order error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/order/<order_id>", methods=["DELETE"])
def cancel_order(order_id):
    """Cancel a specific order."""
    try:
        result = clob.cancel_order(order_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/orders/cancel-all", methods=["DELETE"])
def cancel_all():
    """Cancel all open orders."""
    try:
        result = clob.cancel_all_orders()
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/positions", methods=["GET"])
def get_positions():
    """Get all open positions."""
    try:
        positions = clob.get_positions()
        return jsonify({"positions": positions})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/trades", methods=["GET"])
def get_trades():
    """Get trade history."""
    try:
        limit = int(request.args.get("limit", 100))
        trades = clob.get_trade_history(limit=limit)
        return jsonify({"trades": trades})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/balance", methods=["GET"])
def get_balance():
    """Get USDC balance."""
    try:
        balance = clob.get_balance()
        return jsonify({"balance": balance})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Execution Engine (Autonomous) ─────────────────────────────


@app.route("/engine/start", methods=["POST"])
def start_engine():
    """Start autonomous trading engine."""
    try:
        data = request.json or {}
        strategy = data.get("strategy", "composite")
        risk_level = data.get("riskLevel", "medium")
        max_trades = data.get("maxTrades", 50)

        engine.start(
            strategy=strategy,
            risk_level=risk_level,
            max_trades=max_trades,
        )
        return jsonify({"status": "running", "config": engine.get_config()})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/engine/stop", methods=["POST"])
def stop_engine():
    """Stop autonomous trading engine."""
    try:
        result = engine.stop()
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/engine/status", methods=["GET"])
def engine_status():
    """Get engine status and performance."""
    try:
        return jsonify(engine.get_status())
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/engine/signals", methods=["GET"])
def get_signals():
    """Get current trade signals from engine."""
    try:
        return jsonify({"signals": engine.get_pending_signals()})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Data Pipeline ──────────────────────────────────────────────


@app.route("/pipeline/status", methods=["GET"])
def pipeline_status():
    """Get data pipeline status and feed health."""
    try:
        return jsonify(pipeline.get_status())
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/pipeline/feed/<source>", methods=["GET"])
def get_feed(source):
    """Get latest data from a specific feed source."""
    try:
        data = pipeline.get_latest(source)
        return jsonify({"source": source, "data": data})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/pipeline/arbitrage", methods=["GET"])
def scan_arbitrage():
    """Scan all data sources for arbitrage opportunities."""
    try:
        opps = pipeline.scan_arbitrage(clob.get_markets(limit=50))
        return jsonify({"opportunities": opps, "count": len(opps)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Backtesting ────────────────────────────────────────────────


@app.route("/backtest", methods=["POST"])
def run_backtest():
    """
    Run a backtest on historical data.
    Body: { strategy, startDate, endDate, initialBalance, riskLevel }
    """
    try:
        data = request.json
        result = backtester.run(
            strategy=data.get("strategy", "composite"),
            start_date=data.get("startDate", "2025-08-01"),
            end_date=data.get("endDate", "2026-04-01"),
            initial_balance=float(data.get("initialBalance", 1.0)),
            risk_level=data.get("riskLevel", "medium"),
            markets=clob.get_markets(limit=100),
        )
        return jsonify(result)
    except Exception as e:
        log.error(f"Backtest error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/backtest/results", methods=["GET"])
def backtest_results():
    """Get latest backtest results."""
    try:
        return jsonify(backtester.get_latest_results())
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Run ────────────────────────────────────────────────────────

if __name__ == "__main__":
    host = os.getenv("BRIDGE_HOST", "127.0.0.1")
    port = int(os.getenv("BRIDGE_PORT", "8899"))
    log.info(f"Polymarket Bridge starting on {host}:{port}")
    app.run(host=host, port=port, debug=True)
