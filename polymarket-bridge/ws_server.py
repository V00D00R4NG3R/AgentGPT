"""
WebSocket Price Feed Server
============================
Streams real-time price data from Polymarket and data sources
to the Next.js frontend via WebSocket.

Channels:
  - prices:    Real-time Polymarket token prices
  - orderbook: Live orderbook depth updates
  - signals:   Trade signals from the execution engine
  - pipeline:  Data pipeline feed updates
  - trades:    Trade execution notifications
"""

import asyncio
import json
import time
import logging
import threading
from datetime import datetime
import websockets
import aiohttp

log = logging.getLogger("bridge.ws")

# Connected clients by channel
clients: dict[str, set] = {
    "prices": set(),
    "orderbook": set(),
    "signals": set(),
    "pipeline": set(),
    "trades": set(),
    "all": set(),
}


async def register(websocket, channel: str = "all"):
    clients.setdefault(channel, set()).add(websocket)
    clients["all"].add(websocket)
    log.info(f"Client connected to [{channel}] ({len(clients['all'])} total)")


async def unregister(websocket):
    for ch in clients.values():
        ch.discard(websocket)


async def broadcast(channel: str, data: dict):
    """Broadcast message to all clients subscribed to a channel."""
    message = json.dumps({"channel": channel, "data": data, "ts": time.time()})
    targets = clients.get(channel, set()) | clients.get("all", set())
    if targets:
        await asyncio.gather(
            *[ws.send(message) for ws in targets],
            return_exceptions=True,
        )


# ── Polymarket WebSocket Feed ──────────────────────────────────

async def polymarket_price_stream():
    """
    Connect to Polymarket's real-time WebSocket for price updates.
    Endpoint: wss://ws-subscriptions-clob.polymarket.com/ws/
    """
    ws_url = "wss://ws-subscriptions-clob.polymarket.com/ws/"

    while True:
        try:
            async with websockets.connect(ws_url, ping_interval=5) as ws:
                log.info("Connected to Polymarket WebSocket")

                # Subscribe to market channels
                # (In production, subscribe to specific token_ids)
                subscribe_msg = {
                    "type": "subscribe",
                    "channel": "market",
                    "assets_id": [],  # Empty = all markets
                }
                await ws.send(json.dumps(subscribe_msg))

                async for message in ws:
                    try:
                        data = json.loads(message)
                        await broadcast("prices", {
                            "type": "price_update",
                            "source": "polymarket",
                            "payload": data,
                        })
                    except json.JSONDecodeError:
                        continue
        except Exception as e:
            log.warning(f"Polymarket WS disconnected: {e}. Reconnecting in 5s...")
            await asyncio.sleep(5)


# ── Binance WebSocket Feed ─────────────────────────────────────

async def binance_price_stream():
    """
    Stream real-time crypto prices from Binance.
    FREE, <100ms latency.
    """
    symbols = ["btcusdt", "ethusdt", "solusdt", "maticusdt"]
    streams = "/".join(f"{s}@ticker" for s in symbols)
    ws_url = f"wss://stream.binance.com:9443/stream?streams={streams}"

    while True:
        try:
            async with websockets.connect(ws_url) as ws:
                log.info("Connected to Binance WebSocket")

                async for message in ws:
                    try:
                        data = json.loads(message)
                        stream_data = data.get("data", {})
                        symbol = stream_data.get("s", "")
                        price = float(stream_data.get("c", 0))
                        volume = float(stream_data.get("v", 0))
                        change_pct = float(stream_data.get("P", 0))

                        await broadcast("prices", {
                            "type": "crypto_price",
                            "source": "binance",
                            "symbol": symbol,
                            "price": price,
                            "volume24h": volume,
                            "changePct24h": change_pct,
                        })
                    except (json.JSONDecodeError, ValueError):
                        continue
        except Exception as e:
            log.warning(f"Binance WS disconnected: {e}. Reconnecting in 3s...")
            await asyncio.sleep(3)


# ── Signal Broadcast ──────────────────────────────────────────

async def broadcast_signal(signal: dict):
    """Broadcast a new trade signal to connected clients."""
    await broadcast("signals", {
        "type": "new_signal",
        "signal": signal,
    })


async def broadcast_trade(trade: dict):
    """Broadcast a trade execution to connected clients."""
    await broadcast("trades", {
        "type": "trade_executed",
        "trade": trade,
    })


async def broadcast_pipeline_update(source: str, data: dict):
    """Broadcast data pipeline update."""
    await broadcast("pipeline", {
        "type": "feed_update",
        "source": source,
        "data": data,
    })


# ── Client Handler ────────────────────────────────────────────

async def handler(websocket, path=""):
    """Handle incoming WebSocket connections from the frontend."""
    channel = "all"

    try:
        # First message should be subscription
        async for message in websocket:
            try:
                data = json.loads(message)
                msg_type = data.get("type", "")

                if msg_type == "subscribe":
                    channel = data.get("channel", "all")
                    await register(websocket, channel)
                    await websocket.send(json.dumps({
                        "type": "subscribed",
                        "channel": channel,
                        "ts": time.time(),
                    }))

                elif msg_type == "ping":
                    await websocket.send(json.dumps({
                        "type": "pong",
                        "ts": time.time(),
                    }))

                elif msg_type == "unsubscribe":
                    channel = data.get("channel", "all")
                    clients.get(channel, set()).discard(websocket)

            except json.JSONDecodeError:
                continue
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        await unregister(websocket)
        log.info(f"Client disconnected ({len(clients['all'])} remaining)")


# ── Server Startup ────────────────────────────────────────────

async def start_ws_server(host: str = "127.0.0.1", port: int = 8900):
    """Start the WebSocket server and all feed connections."""
    log.info(f"WebSocket server starting on ws://{host}:{port}")

    server = await websockets.serve(handler, host, port)

    # Start feed streams in background
    await asyncio.gather(
        server.wait_closed(),
        polymarket_price_stream(),
        binance_price_stream(),
    )


def run_ws_server(host: str = "127.0.0.1", port: int = 8900):
    """Run the WebSocket server (blocking, for use in a thread)."""
    asyncio.run(start_ws_server(host, port))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run_ws_server()
