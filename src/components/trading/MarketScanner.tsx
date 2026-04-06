// ==========================================
// Market Scanner - Shows live prediction markets
// ==========================================

import React from "react";
import type { MarketData } from "../../utils/trading-types";
import PopIn from "../motions/popin";

interface MarketScannerProps {
  markets: MarketData[];
  selectedMarkets: Set<string>;
  onToggleMarket: (id: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}

const MarketScanner: React.FC<MarketScannerProps> = ({
  markets,
  selectedMarkets,
  onToggleMarket,
  onSelectAll,
  onDeselectAll,
}) => {
  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-bold text-white">
          Market Scanner
          <span className="ml-2 text-sm font-normal text-white/40">
            {markets.length} markets
          </span>
        </h3>
        <div className="flex gap-2">
          <button
            onClick={onSelectAll}
            className="rounded-md border border-white/10 px-2 py-1 text-xs text-white/60 hover:bg-white/5"
          >
            Select All
          </button>
          <button
            onClick={onDeselectAll}
            className="rounded-md border border-white/10 px-2 py-1 text-xs text-white/60 hover:bg-white/5"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="max-h-[400px] overflow-y-auto pr-1">
        {markets.map((market, i) => (
          <PopIn key={market.id} delay={0.05 * Math.min(i, 10)}>
            <MarketRow
              market={market}
              selected={selectedMarkets.has(market.id)}
              onToggle={() => onToggleMarket(market.id)}
            />
          </PopIn>
        ))}
      </div>
    </div>
  );
};

interface MarketRowProps {
  market: MarketData;
  selected: boolean;
  onToggle: () => void;
}

const MarketRow: React.FC<MarketRowProps> = ({ market, selected, onToggle }) => {
  const yesPrice = market.outcomePrices[0] || 0.5;
  const noPrice = market.outcomePrices[1] || 0.5;
  const priceSum = yesPrice + noPrice;
  const hasArb = Math.abs(priceSum - 1.0) > 0.02;

  return (
    <div
      onClick={onToggle}
      className={`mb-1 flex cursor-pointer items-center gap-3 rounded-lg border p-2 transition-all hover:bg-white/5 ${
        selected
          ? "border-blue-500/40 bg-blue-500/10"
          : "border-white/5 bg-white/[0.02]"
      }`}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggle}
        className="h-4 w-4 rounded border-white/20 bg-zinc-800"
        onClick={(e) => e.stopPropagation()}
      />

      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-white/90">
          {market.question}
        </div>
        <div className="flex gap-3 text-xs text-white/40">
          <span className="rounded bg-white/5 px-1">{market.category}</span>
          <span>Vol: ${formatCompact(market.volume)}</span>
          <span>24h: ${formatCompact(market.volume24hr)}</span>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1">
        <div className="flex gap-2">
          <PriceChip label="YES" price={yesPrice} />
          <PriceChip label="NO" price={noPrice} />
        </div>
        {hasArb && (
          <span className="rounded-full bg-yellow-500/20 px-2 py-0.5 text-[10px] font-bold text-yellow-400">
            ARB {((Math.abs(priceSum - 1.0)) * 100).toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
};

const PriceChip: React.FC<{ label: string; price: number }> = ({
  label,
  price,
}) => {
  const isHigh = price > 0.7;
  const isLow = price < 0.3;
  const color = isHigh
    ? "text-green-400 bg-green-500/10"
    : isLow
    ? "text-red-400 bg-red-500/10"
    : "text-white/70 bg-white/5";

  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-mono font-bold ${color}`}>
      {label} {(price * 100).toFixed(0)}c
    </span>
  );
};

function formatCompact(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(0)}K`;
  return num.toFixed(0);
}

export default MarketScanner;
