#!/bin/bash
# ==========================================
# Start Polymarket Bridge Services
# ==========================================
# This starts:
#   1. Flask REST API (port 8899)
#   2. WebSocket server (port 8900)
#
# Prerequisites:
#   pip install -r requirements.txt
#   cp .env.example .env  # and fill in your values
# ==========================================

set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

echo "==========================================="
echo " Polymarket Bridge - AI Trading Bot Engine"
echo "==========================================="
echo ""

# Check Python
if ! command -v python3 &> /dev/null; then
    echo "ERROR: python3 not found. Install Python 3.9+"
    exit 1
fi

# Check dependencies
if ! python3 -c "import flask" 2>/dev/null; then
    echo "Installing dependencies..."
    pip3 install -r requirements.txt
fi

# Check .env
if [ ! -f .env ]; then
    echo "Creating .env from template..."
    cp .env.example .env
    echo "NOTE: Edit .env to add your Polymarket private key for live trading."
    echo "      Without a key, the bridge runs in SIMULATION mode."
    echo ""
fi

echo "Starting services..."
echo ""

# Start WebSocket server in background
echo "[1/2] Starting WebSocket server on ws://127.0.0.1:8900..."
python3 ws_server.py &
WS_PID=$!

# Start Flask API
echo "[2/2] Starting REST API on http://127.0.0.1:8899..."
echo ""
echo "Bridge is ready! Connect your Next.js app at http://localhost:3000/trading"
echo "Press Ctrl+C to stop."
echo ""

python3 server.py

# Cleanup
kill $WS_PID 2>/dev/null
