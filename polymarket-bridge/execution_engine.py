"""
Execution Engine
================
Sub-second order execution with:
- Fractional Kelly position sizing
- Multi-strategy signal processing
- Automatic stop-loss and take-profit
- Trade journaling and P&L tracking

This is the brain that decides WHEN, WHAT, and HOW MUCH to trade.
"""

import time
import logging
import threading
from datetime import datetime
from typing import Optional

log = logging.getLogger("bridge.engine")


class ExecutionEngine:
    """
    Autonomous execution engine.
    Processes signals from the data pipeline and executes via CLOB client.
    """

    def __init__(self, clob, risk):
        self.clob = clob
        self.risk = risk

        # Engine state
        self._running = False
        self._strategy = "composite"
        self._risk_level = "medium"
        self._max_trades = 50
        self._trades_today = 0

        # Performance tracking
        self._total_pnl = 0.0
        self._total_trades = 0
        self._wins = 0
        self._losses = 0
        self._start_time = None

        # Signal queue
        self._pending_signals = []
        self._executed_trades = []
        self._open_positions = []
        self._trade_log = []

        # Kelly parameters per risk level
        self._kelly_fractions = {
            "low": 0.10,       # 10% of Kelly = very conservative
            "medium": 0.25,    # 25% of Kelly = standard
            "high": 0.50,      # 50% of Kelly = aggressive
            "degen": 0.75,     # 75% of Kelly = maximum growth
        }

    def start(self, strategy: str = "composite", risk_level: str = "medium", max_trades: int = 50):
        """Start the autonomous execution engine."""
        self._running = True
        self._strategy = strategy
        self._risk_level = risk_level
        self._max_trades = max_trades
        self._start_time = time.time()
        self._trades_today = 0

        self._log("ENGINE", f"Started | Strategy: {strategy} | Risk: {risk_level} | Max trades: {max_trades}")

    def stop(self) -> dict:
        """Stop the engine and return final stats."""
        self._running = False
        stats = self.get_status()
        self._log("ENGINE", f"Stopped | P&L: ${self._total_pnl:.4f} | Trades: {self._total_trades}")
        return stats

    def get_config(self) -> dict:
        return {
            "strategy": self._strategy,
            "riskLevel": self._risk_level,
            "maxTrades": self._max_trades,
            "kellyFraction": self._kelly_fractions.get(self._risk_level, 0.25),
        }

    def get_status(self) -> dict:
        balance = self.clob.get_balance()
        uptime = time.time() - self._start_time if self._start_time else 0

        return {
            "running": self._running,
            "strategy": self._strategy,
            "riskLevel": self._risk_level,
            "balance": balance,
            "totalPnl": round(self._total_pnl, 6),
            "totalTrades": self._total_trades,
            "tradesToday": self._trades_today,
            "maxTrades": self._max_trades,
            "wins": self._wins,
            "losses": self._losses,
            "winRate": round(self._wins / max(self._total_trades, 1), 4),
            "openPositions": len(self._open_positions),
            "pendingSignals": len(self._pending_signals),
            "uptimeSeconds": round(uptime),
            "log": self._trade_log[-50:],  # Last 50 entries
        }

    def get_pending_signals(self) -> list:
        return list(self._pending_signals)

    # ── Signal Processing ─────────────────────────────────────

    def process_signal(self, signal: dict) -> dict:
        """
        Process a single trade signal through the execution pipeline.

        Signal format:
        {
            "marketId": str,
            "tokenId": str,
            "question": str,
            "side": "BUY" | "SELL",
            "outcome": "YES" | "NO",
            "confidence": float (0-1),
            "estimatedProb": float (0-1),
            "marketPrice": float (0-1),
            "edge": float,
            "source": str,
            "reasoning": str,
        }
        """
        if not self._running:
            return {"status": "rejected", "reason": "Engine not running"}

        if self._trades_today >= self._max_trades:
            return {"status": "rejected", "reason": f"Daily trade limit reached ({self._max_trades})"}

        # ── Step 1: Validate signal ──
        confidence = signal.get("confidence", 0)
        edge = signal.get("edge", 0)

        min_confidence = {"low": 0.80, "medium": 0.65, "high": 0.55, "degen": 0.50}
        min_edge = {"low": 0.10, "medium": 0.05, "high": 0.03, "degen": 0.01}

        if confidence < min_confidence.get(self._risk_level, 0.65):
            return {"status": "rejected", "reason": f"Confidence {confidence:.2f} below threshold"}

        if abs(edge) < min_edge.get(self._risk_level, 0.05):
            return {"status": "rejected", "reason": f"Edge {edge:.3f} below threshold"}

        # ── Step 2: Calculate position size (Kelly Criterion) ──
        position = self._calculate_kelly_position(signal)

        if position["size"] < 5:  # Polymarket minimum order: 5 shares
            return {"status": "rejected", "reason": "Position too small (min 5 shares)"}

        # ── Step 3: Risk checks ──
        risk_result = self.risk.check_order(
            token_id=signal.get("tokenId", ""),
            side=signal.get("side", "BUY"),
            price=position["price"],
            size=position["size"],
            current_positions=self.clob.get_positions(),
        )

        if not risk_result["approved"]:
            self._log("RISK", f"Rejected: {risk_result['reason']} | {signal.get('question', '')[:40]}")
            return {"status": "rejected", "reason": risk_result["reason"], "checks": risk_result["checks"]}

        # ── Step 4: Execute ──
        result = self.clob.place_order(
            token_id=signal.get("tokenId", signal.get("marketId", "")),
            side=signal.get("side", "BUY"),
            price=position["price"],
            size=position["size"],
            order_type="GTC",
        )

        if result.get("status") in ["placed", "filled"]:
            self._total_trades += 1
            self._trades_today += 1
            cost = position["price"] * position["size"]

            trade_record = {
                "id": result.get("orderId", f"trade-{self._total_trades}"),
                "marketId": signal.get("marketId", ""),
                "question": signal.get("question", ""),
                "side": signal.get("side", "BUY"),
                "outcome": signal.get("outcome", "YES"),
                "price": position["price"],
                "size": position["size"],
                "cost": cost,
                "confidence": confidence,
                "edge": edge,
                "kellyFraction": position["kellyFraction"],
                "strategy": self._strategy,
                "source": signal.get("source", ""),
                "reasoning": signal.get("reasoning", ""),
                "timestamp": datetime.utcnow().isoformat(),
                "status": "open",
            }

            self._executed_trades.append(trade_record)
            self._open_positions.append(trade_record)

            self._log(
                "EXEC",
                f"{signal['side']} {position['size']}x {signal.get('outcome', 'YES')} @ "
                f"${position['price']:.3f} (${cost:.4f}) | "
                f"Edge: {edge*100:.1f}% | Kelly: {position['kellyFraction']*100:.0f}% | "
                f"{signal.get('question', '')[:50]}",
            )

            return {"status": "executed", "trade": trade_record}
        else:
            self._log("ERROR", f"Order failed: {result.get('error', 'Unknown')}")
            return {"status": "failed", "error": result.get("error", "Unknown")}

    def process_signals_batch(self, signals: list) -> list:
        """Process multiple signals in priority order."""
        # Sort by expected value (edge * confidence)
        sorted_signals = sorted(
            signals,
            key=lambda s: abs(s.get("edge", 0)) * s.get("confidence", 0),
            reverse=True,
        )

        results = []
        for signal in sorted_signals:
            result = self.process_signal(signal)
            results.append({"signal": signal, "result": result})

            # Small delay between orders to avoid rate limiting
            if result.get("status") == "executed":
                time.sleep(0.1)

        return results

    def close_position(self, trade_id: str, exit_price: float) -> dict:
        """Close an open position and calculate P&L."""
        trade = next(
            (t for t in self._open_positions if t["id"] == trade_id), None
        )
        if not trade:
            return {"error": "Position not found"}

        pnl = (exit_price - trade["price"]) * trade["size"]
        trade["exitPrice"] = exit_price
        trade["pnl"] = pnl
        trade["status"] = "closed"
        trade["closedAt"] = datetime.utcnow().isoformat()

        self._total_pnl += pnl
        if pnl >= 0:
            self._wins += 1
        else:
            self._losses += 1

        self._open_positions = [t for t in self._open_positions if t["id"] != trade_id]

        emoji = "+" if pnl >= 0 else ""
        self._log(
            "CLOSE",
            f"P&L: {emoji}${pnl:.4f} | Exit: ${exit_price:.3f} | "
            f"{trade.get('question', '')[:50]}",
        )

        return {"status": "closed", "pnl": pnl, "trade": trade}

    # ── Kelly Criterion Position Sizing ───────────────────────

    def _calculate_kelly_position(self, signal: dict) -> dict:
        """
        Fractional Kelly Criterion for binary outcome markets.

        f* = (bp - q) / b

        Where:
          p = estimated probability of winning
          q = 1 - p
          b = payout odds = (1/price) - 1

        We use fractional Kelly (25% default) to reduce variance.
        """
        balance = self.clob.get_balance()
        price = signal.get("marketPrice", 0.5)
        estimated_prob = signal.get("estimatedProb", 0.5)

        # Determine which side we're betting
        if signal.get("side") == "BUY":
            if signal.get("outcome") == "YES":
                p = estimated_prob
                entry_price = price
            else:
                p = 1 - estimated_prob
                entry_price = 1 - price
        else:
            p = 1 - estimated_prob
            entry_price = price

        q = 1 - p
        b = (1 / max(entry_price, 0.01)) - 1  # Payout odds

        # Full Kelly fraction
        if b > 0:
            full_kelly = (b * p - q) / b
        else:
            full_kelly = 0

        full_kelly = max(0, min(full_kelly, 1.0))  # Clamp 0-1

        # Apply risk-level fractional Kelly
        fraction = self._kelly_fractions.get(self._risk_level, 0.25)
        adjusted_kelly = full_kelly * fraction

        # Calculate position size in USDC
        position_value = balance * adjusted_kelly
        position_value = min(position_value, self.risk.max_position)  # Cap at max

        # Convert to shares
        size = position_value / max(entry_price, 0.01)
        size = max(5, int(size))  # Min 5 shares (Polymarket minimum)

        return {
            "price": round(entry_price, 4),
            "size": size,
            "positionValue": round(position_value, 6),
            "fullKelly": round(full_kelly, 4),
            "kellyFraction": fraction,
            "adjustedKelly": round(adjusted_kelly, 4),
            "balance": balance,
        }

    # ── Logging ───────────────────────────────────────────────

    def _log(self, category: str, message: str):
        entry = {
            "timestamp": datetime.utcnow().isoformat(),
            "category": category,
            "message": message,
        }
        self._trade_log.append(entry)
        log.info(f"[{category}] {message}")

    # ── Order Management ──────────────────────────────────────

    def place_order(self, token_id: str, side: str, price: float, size: float, order_type: str = "GTC") -> dict:
        """Direct order placement (bypasses signal processing)."""
        risk_result = self.risk.check_order(
            token_id=token_id,
            side=side,
            price=price,
            size=size,
            current_positions=self.clob.get_positions(),
        )

        if not risk_result["approved"]:
            return {"status": "rejected", "reason": risk_result["reason"]}

        result = self.clob.place_order(token_id, side, price, size, order_type)

        if result.get("status") in ["placed", "filled"]:
            self._total_trades += 1
            self._trades_today += 1
            self._log("ORDER", f"{side} {size}x @ ${price:.3f} | Token: {token_id[:16]}...")

        return result
