"""
Polymarket CLOB Client
======================
Wraps py-clob-client for real Polymarket CLOB trading.
Handles auth, order placement, position tracking, and market data.

CLOB = Central Limit Order Book (hybrid: off-chain matching, on-chain settlement)
Chain = Polygon (chain_id=137)
Settlement = USDC.e (bridged USDC on Polygon)
"""

import time
import logging
import requests
from typing import Optional

log = logging.getLogger("bridge.clob")

# Conditional import - graceful fallback if py-clob-client not installed
try:
    from py_clob_client.client import ClobClient
    from py_clob_client.clob_types import OrderArgs, OrderType

    HAS_CLOB_SDK = True
except ImportError:
    HAS_CLOB_SDK = False
    log.warning("py-clob-client not installed. Running in simulation mode.")


class PolymarketCLOB:
    """
    Interface to Polymarket's CLOB (Central Limit Order Book).

    Two modes:
    - LIVE: Uses py-clob-client with real wallet (requires private key)
    - SIM:  Simulates all operations locally (no wallet needed)
    """

    def __init__(
        self,
        private_key: str,
        clob_url: str = "https://clob.polymarket.com",
        gamma_url: str = "https://gamma-api.polymarket.com",
        chain_id: int = 137,
    ):
        self.clob_url = clob_url
        self.gamma_url = gamma_url
        self.chain_id = chain_id
        self._connected = False
        self._client = None
        self._sim_balance = 1.0
        self._sim_positions = []
        self._sim_orders = []
        self._sim_trades = []
        self._trade_counter = 0

        # Initialize real client if SDK available and key provided
        if HAS_CLOB_SDK and private_key and private_key != "0x_your_private_key_here":
            try:
                self._client = ClobClient(
                    host=clob_url,
                    chain_id=chain_id,
                    key=private_key,
                    signature_type=0,  # EOA wallet
                )
                # Derive API credentials
                self._client.set_api_creds(self._client.create_or_derive_api_creds())
                self._connected = True
                log.info("Connected to Polymarket CLOB (LIVE mode)")
            except Exception as e:
                log.error(f"CLOB connection failed: {e}. Falling back to SIM mode.")
                self._connected = False
        else:
            log.info("Running in SIM mode (no private key or SDK)")

    def is_connected(self) -> bool:
        return self._connected

    # ── Market Data (works without auth) ──────────────────────

    def get_markets(
        self,
        limit: int = 50,
        category: Optional[str] = None,
        active_only: bool = True,
    ) -> list:
        """Fetch markets from Gamma API (no auth required)."""
        try:
            params = {
                "limit": limit,
                "active": str(active_only).lower(),
                "closed": "false",
                "order": "volume24hr",
                "ascending": "false",
            }
            if category:
                params["tag"] = category

            resp = requests.get(
                f"{self.gamma_url}/markets",
                params=params,
                timeout=10,
            )
            resp.raise_for_status()
            raw_markets = resp.json()

            return [self._transform_market(m) for m in raw_markets if m.get("active")]
        except Exception as e:
            log.error(f"Gamma API error: {e}")
            return self._simulated_markets()

    def get_orderbook(self, token_id: str) -> dict:
        """Fetch orderbook for a token from CLOB API."""
        if self._connected and self._client:
            try:
                book = self._client.get_order_book(token_id)
                return {
                    "bids": [
                        {"price": float(b.price), "size": float(b.size)}
                        for b in book.bids
                    ],
                    "asks": [
                        {"price": float(a.price), "size": float(a.size)}
                        for a in book.asks
                    ],
                    "spread": self._calc_spread(book),
                    "midPrice": self._calc_mid(book),
                }
            except Exception as e:
                log.error(f"Orderbook error: {e}")

        # Fallback: fetch from REST API
        try:
            resp = requests.get(
                f"{self.clob_url}/book", params={"token_id": token_id}, timeout=10
            )
            resp.raise_for_status()
            return resp.json()
        except Exception:
            return {"bids": [], "asks": [], "spread": 0, "midPrice": 0.5}

    def get_price(self, token_id: str) -> float:
        """Get current mid price for a token."""
        if self._connected and self._client:
            try:
                price = self._client.get_price(token_id)
                return float(price)
            except Exception:
                pass

        try:
            resp = requests.get(
                f"{self.clob_url}/price",
                params={"token_id": token_id},
                timeout=5,
            )
            resp.raise_for_status()
            return float(resp.json().get("price", 0.5))
        except Exception:
            return 0.5

    # ── Order Management ──────────────────────────────────────

    def place_order(
        self,
        token_id: str,
        side: str,
        price: float,
        size: float,
        order_type: str = "GTC",
    ) -> dict:
        """
        Place an order on Polymarket CLOB.

        Args:
            token_id: The YES or NO token ID
            side: "BUY" or "SELL"
            price: Price per share (0.01 to 0.99)
            size: Number of shares
            order_type: GTC, GTD, FOK, or FAK
        """
        if self._connected and self._client:
            return self._place_live_order(token_id, side, price, size, order_type)
        return self._place_sim_order(token_id, side, price, size, order_type)

    def _place_live_order(
        self, token_id: str, side: str, price: float, size: float, order_type: str
    ) -> dict:
        """Place a real order via py-clob-client."""
        try:
            ot = {
                "GTC": OrderType.GTC,
                "FOK": OrderType.FOK,
            }.get(order_type, OrderType.GTC)

            order_args = OrderArgs(
                price=price,
                size=size,
                side=side,
                token_id=token_id,
            )

            signed_order = self._client.create_order(order_args)
            result = self._client.post_order(signed_order, ot)

            log.info(
                f"LIVE ORDER: {side} {size}x {token_id[:12]}... @ {price} -> {result}"
            )

            return {
                "orderId": result.get("orderID", ""),
                "status": "placed",
                "side": side,
                "price": price,
                "size": size,
                "tokenId": token_id,
                "mode": "live",
                "timestamp": time.time(),
            }
        except Exception as e:
            log.error(f"Live order failed: {e}")
            return {"error": str(e), "status": "failed"}

    def _place_sim_order(
        self, token_id: str, side: str, price: float, size: float, order_type: str
    ) -> dict:
        """Simulate order placement."""
        self._trade_counter += 1
        order_id = f"sim-{self._trade_counter}-{int(time.time())}"
        cost = price * size

        if side == "BUY" and cost > self._sim_balance:
            return {"error": "Insufficient balance", "status": "rejected"}

        if side == "BUY":
            self._sim_balance -= cost

        order = {
            "orderId": order_id,
            "status": "filled",  # Instant fill in sim
            "side": side,
            "price": price,
            "size": size,
            "tokenId": token_id,
            "cost": cost,
            "mode": "sim",
            "timestamp": time.time(),
        }

        self._sim_orders.append(order)
        self._sim_trades.append(order)

        # Track position
        self._update_sim_position(token_id, side, price, size)

        log.info(
            f"SIM ORDER: {side} {size}x @ ${price:.3f} = ${cost:.4f} | Balance: ${self._sim_balance:.4f}"
        )
        return order

    def cancel_order(self, order_id: str) -> dict:
        """Cancel a specific order."""
        if self._connected and self._client:
            try:
                result = self._client.cancel(order_id)
                return {"orderId": order_id, "status": "cancelled", "result": result}
            except Exception as e:
                return {"error": str(e)}

        # Sim mode
        self._sim_orders = [o for o in self._sim_orders if o["orderId"] != order_id]
        return {"orderId": order_id, "status": "cancelled", "mode": "sim"}

    def cancel_all_orders(self) -> dict:
        """Cancel all open orders."""
        if self._connected and self._client:
            try:
                result = self._client.cancel_all()
                return {"status": "all_cancelled", "result": result}
            except Exception as e:
                return {"error": str(e)}

        count = len(self._sim_orders)
        self._sim_orders = []
        return {"status": "all_cancelled", "count": count, "mode": "sim"}

    # ── Positions & Balance ───────────────────────────────────

    def get_positions(self) -> list:
        """Get all open positions."""
        if self._connected and self._client:
            try:
                raw = self._client.get_positions()
                return [
                    {
                        "tokenId": p.get("asset", {}).get("token_id", ""),
                        "size": float(p.get("size", 0)),
                        "avgPrice": float(p.get("avgPrice", 0)),
                        "side": p.get("side", "BUY"),
                        "market": p.get("title", ""),
                    }
                    for p in raw
                ]
            except Exception as e:
                log.error(f"Positions error: {e}")

        return self._sim_positions

    def get_balance(self) -> float:
        """Get USDC balance."""
        if self._connected and self._client:
            try:
                # py-clob-client doesn't have direct balance check
                # Use web3 to check USDC.e balance on Polygon
                return self._check_onchain_balance()
            except Exception:
                pass

        return round(self._sim_balance, 6)

    def get_trade_history(self, limit: int = 100) -> list:
        """Get recent trade history."""
        if self._connected and self._client:
            try:
                trades = self._client.get_trades()
                return trades[:limit]
            except Exception:
                pass

        return self._sim_trades[-limit:]

    # ── Helpers ────────────────────────────────────────────────

    def _transform_market(self, m: dict) -> dict:
        """Transform raw Gamma API market to our format."""
        outcomes = ["Yes", "No"]
        prices = [0.5, 0.5]

        try:
            raw_outcomes = m.get("outcomes", '["Yes","No"]')
            if isinstance(raw_outcomes, str):
                outcomes = __import__("json").loads(raw_outcomes)
            else:
                outcomes = raw_outcomes
        except Exception:
            pass

        try:
            raw_prices = m.get("outcomePrices", "[0.5,0.5]")
            if isinstance(raw_prices, str):
                parsed = __import__("json").loads(raw_prices)
            else:
                parsed = raw_prices
            prices = [float(p) for p in parsed]
        except Exception:
            pass

        return {
            "id": m.get("id", m.get("conditionId", "")),
            "question": m.get("question", ""),
            "description": m.get("description", "")[:500],
            "outcomes": outcomes,
            "outcomePrices": prices,
            "volume": float(m.get("volume", 0)),
            "volume24hr": float(m.get("volume24hr", 0)),
            "liquidity": float(m.get("liquidity", 0)),
            "endDate": m.get("endDate", ""),
            "active": m.get("active", True),
            "category": m.get("groupItemTitle", "general"),
            "conditionId": m.get("conditionId", ""),
            "tokenIds": {
                "yes": m.get("clobTokenIds", ["", ""])[0]
                if m.get("clobTokenIds")
                else "",
                "no": m.get("clobTokenIds", ["", ""])[1]
                if m.get("clobTokenIds") and len(m.get("clobTokenIds", [])) > 1
                else "",
            },
        }

    def _calc_spread(self, book) -> float:
        if book.asks and book.bids:
            best_ask = float(book.asks[0].price)
            best_bid = float(book.bids[0].price)
            return round(best_ask - best_bid, 4)
        return 0

    def _calc_mid(self, book) -> float:
        if book.asks and book.bids:
            return round((float(book.asks[0].price) + float(book.bids[0].price)) / 2, 4)
        return 0.5

    def _update_sim_position(self, token_id: str, side: str, price: float, size: float):
        existing = next(
            (p for p in self._sim_positions if p["tokenId"] == token_id), None
        )
        if existing:
            if side == "BUY":
                total_size = existing["size"] + size
                existing["avgPrice"] = (
                    existing["avgPrice"] * existing["size"] + price * size
                ) / total_size
                existing["size"] = total_size
            else:
                existing["size"] -= size
                if existing["size"] <= 0:
                    self._sim_positions.remove(existing)
        elif side == "BUY":
            self._sim_positions.append(
                {
                    "tokenId": token_id,
                    "size": size,
                    "avgPrice": price,
                    "side": "BUY",
                    "market": "",
                }
            )

    def _check_onchain_balance(self) -> float:
        """Check USDC.e balance on Polygon (requires web3)."""
        try:
            from web3 import Web3

            w3 = Web3(Web3.HTTPProvider("https://polygon-rpc.com"))
            usdc_address = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174"  # USDC.e on Polygon
            usdc_abi = [
                {
                    "constant": True,
                    "inputs": [{"name": "_owner", "type": "address"}],
                    "name": "balanceOf",
                    "outputs": [{"name": "balance", "type": "uint256"}],
                    "type": "function",
                }
            ]
            contract = w3.eth.contract(
                address=Web3.to_checksum_address(usdc_address), abi=usdc_abi
            )
            address = self._client._signer.address if self._client else ""
            balance = contract.functions.balanceOf(
                Web3.to_checksum_address(address)
            ).call()
            return balance / 1e6  # USDC has 6 decimals
        except Exception:
            return 0.0

    def _simulated_markets(self) -> list:
        """Fallback simulated markets when API is unavailable."""
        return [
            {
                "id": "sim-btc-100k",
                "question": "Will Bitcoin exceed $100,000 by end of Q2 2026?",
                "description": "Resolves YES if BTC/USD > $100,000 on any major exchange before July 1, 2026.",
                "outcomes": ["Yes", "No"],
                "outcomePrices": [0.72, 0.30],
                "volume": 15420000,
                "volume24hr": 892000,
                "liquidity": 2340000,
                "endDate": "2026-07-01",
                "active": True,
                "category": "Crypto",
                "tokenIds": {"yes": "sim-btc-yes", "no": "sim-btc-no"},
            },
            {
                "id": "sim-fed-rate",
                "question": "Will the Fed cut rates at the June 2026 meeting?",
                "description": "Resolves YES if the Federal Reserve reduces the federal funds rate at the June 2026 FOMC meeting.",
                "outcomes": ["Yes", "No"],
                "outcomePrices": [0.58, 0.44],
                "volume": 8750000,
                "volume24hr": 1230000,
                "liquidity": 1890000,
                "endDate": "2026-06-15",
                "active": True,
                "category": "Economics",
                "tokenIds": {"yes": "sim-fed-yes", "no": "sim-fed-no"},
            },
            {
                "id": "sim-world-cup",
                "question": "Will USA advance past group stage in 2026 World Cup?",
                "description": "Resolves YES if the US Men's National Team advances beyond the group stage.",
                "outcomes": ["Yes", "No"],
                "outcomePrices": [0.73, 0.29],
                "volume": 18900000,
                "volume24hr": 3400000,
                "liquidity": 4500000,
                "endDate": "2026-07-19",
                "active": True,
                "category": "Sports",
                "tokenIds": {"yes": "sim-wc-yes", "no": "sim-wc-no"},
            },
        ]
