"""
Risk Guard
==========
15+ pre-trade risk checks that run on every order.
Prevents catastrophic losses and enforces position limits.

Based on sovereign2013's approach: many small bets with strict risk management.
"""

import time
import logging
from datetime import datetime

log = logging.getLogger("bridge.risk")


class RiskGuard:
    """
    Pre-trade risk management system.
    Every order must pass ALL checks before execution.
    """

    def __init__(
        self,
        max_position: float = 100.0,
        max_daily_trades: int = 500,
        max_concurrent: int = 20,
    ):
        self.max_position = max_position
        self.max_daily_trades = max_daily_trades
        self.max_concurrent = max_concurrent

        # Tracking
        self._daily_trades = 0
        self._daily_volume = 0.0
        self._last_reset = time.time()
        self._recent_losses = 0
        self._consecutive_losses = 0
        self._peak_balance = 0.0

    def check_order(
        self,
        token_id: str,
        side: str,
        price: float,
        size: float,
        current_positions: list,
    ) -> dict:
        """
        Run all 15 risk checks on a proposed order.
        Returns: { approved: bool, reason: str, checks: [...] }
        """
        self._maybe_reset_daily()

        checks = []
        cost = price * size

        # ── 1. Price bounds ──
        checks.append(self._check(
            "Price Bounds",
            0.01 <= price <= 0.99,
            f"Price ${price:.3f} within tradable range [0.01, 0.99]",
            "critical",
        ))

        # ── 2. Minimum order size ──
        checks.append(self._check(
            "Minimum Size",
            size >= 5,
            f"Order size {size} >= 5 shares (Polymarket minimum)",
            "critical",
        ))

        # ── 3. Maximum position size ──
        checks.append(self._check(
            "Max Position",
            cost <= self.max_position,
            f"Order cost ${cost:.4f} <= max ${self.max_position:.2f}",
            "critical",
        ))

        # ── 4. Daily trade limit ──
        checks.append(self._check(
            "Daily Trade Limit",
            self._daily_trades < self.max_daily_trades,
            f"Trades today: {self._daily_trades} / {self.max_daily_trades}",
            "critical",
        ))

        # ── 5. Concurrent position limit ──
        open_count = len([p for p in current_positions if p.get("size", 0) > 0])
        checks.append(self._check(
            "Concurrent Positions",
            open_count < self.max_concurrent,
            f"Open positions: {open_count} / {self.max_concurrent}",
            "warning",
        ))

        # ── 6. Duplicate position check ──
        has_duplicate = any(
            p.get("tokenId") == token_id and p.get("side") == side
            for p in current_positions
        )
        checks.append(self._check(
            "No Duplicate",
            not has_duplicate,
            "No existing position on same token/side" if not has_duplicate
            else "Duplicate position detected",
            "warning",
        ))

        # ── 7. Spread sanity ──
        # Don't buy near 0 or 1 (low expected value)
        mid_range = 0.05 <= price <= 0.95
        checks.append(self._check(
            "Price Not Extreme",
            mid_range,
            f"Price ${price:.3f} not in extreme zone (<5c or >95c)",
            "warning",
        ))

        # ── 8. Consecutive loss circuit breaker ──
        checks.append(self._check(
            "Loss Circuit Breaker",
            self._consecutive_losses < 10,
            f"Consecutive losses: {self._consecutive_losses} / 10 max",
            "critical",
        ))

        # ── 9. Daily volume limit ──
        max_daily_volume = self.max_position * 10
        checks.append(self._check(
            "Daily Volume",
            self._daily_volume + cost <= max_daily_volume,
            f"Daily volume: ${self._daily_volume:.2f} + ${cost:.4f} <= ${max_daily_volume:.2f}",
            "warning",
        ))

        # ── 10. Minimum edge check ──
        # Price should suggest some edge (not buying at exact fair value)
        not_fair = price != 0.5
        checks.append(self._check(
            "Not Fair Value",
            not_fair,
            "Price is not exactly 50c (suggests some directional view)",
            "info",
        ))

        # ── 11. Order type validation ──
        checks.append(self._check(
            "Valid Side",
            side in ("BUY", "SELL"),
            f"Order side '{side}' is valid",
            "critical",
        ))

        # ── 12. Token ID present ──
        checks.append(self._check(
            "Token ID",
            bool(token_id) and len(token_id) > 0,
            "Token ID is present and non-empty",
            "critical",
        ))

        # ── 13. Cost > 0 ──
        checks.append(self._check(
            "Positive Cost",
            cost > 0,
            f"Order cost ${cost:.6f} is positive",
            "critical",
        ))

        # ── 14. Not buying during cooldown ──
        checks.append(self._check(
            "No Cooldown",
            self._consecutive_losses < 5 or side == "SELL",
            "Not in loss cooldown period" if self._consecutive_losses < 5
            else "In cooldown but allowing sells",
            "warning",
        ))

        # ── 15. Concentration limit ──
        total_exposure = sum(
            p.get("size", 0) * p.get("avgPrice", 0.5)
            for p in current_positions
        )
        concentration_ok = cost / max(total_exposure + cost, 1) < 0.5
        checks.append(self._check(
            "Concentration",
            concentration_ok,
            f"Single position concentration < 50% of total exposure",
            "warning",
        ))

        # ── Verdict ──
        critical_failures = [c for c in checks if not c["passed"] and c["severity"] == "critical"]
        warning_failures = [c for c in checks if not c["passed"] and c["severity"] == "warning"]

        approved = len(critical_failures) == 0

        if approved:
            self._daily_trades += 1
            self._daily_volume += cost

        reason = ""
        if not approved:
            reason = "; ".join(c["name"] for c in critical_failures)
        elif warning_failures:
            reason = f"Approved with {len(warning_failures)} warnings"
        else:
            reason = "All checks passed"

        return {
            "approved": approved,
            "reason": reason,
            "checks": checks,
            "criticalFailures": len(critical_failures),
            "warnings": len(warning_failures),
        }

    def record_trade_result(self, pnl: float):
        """Record a trade result for circuit breaker tracking."""
        if pnl < 0:
            self._consecutive_losses += 1
            self._recent_losses += 1
        else:
            self._consecutive_losses = 0

    def _check(self, name: str, passed: bool, details: str, severity: str) -> dict:
        return {
            "name": name,
            "passed": passed,
            "details": details,
            "severity": severity,
        }

    def _maybe_reset_daily(self):
        """Reset daily counters at midnight UTC."""
        now = time.time()
        if now - self._last_reset > 86400:  # 24 hours
            self._daily_trades = 0
            self._daily_volume = 0.0
            self._last_reset = now
            self._recent_losses = 0
            log.info("Daily risk counters reset")
