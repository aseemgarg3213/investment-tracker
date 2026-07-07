import { inr } from '../format.js';

// Full-picture net worth: market holdings + non-market assets. Independent of the
// market filters below it (it's a fixed "where do I stand" indicator).
export default function NetWorth({ marketCurrent, otherAssets }) {
  const otherTotal = otherAssets.reduce((s, a) => s + (a.current_value || 0), 0);
  const net = marketCurrent + otherTotal;
  if (otherTotal === 0) return null;

  // Breakdown: Market + each asset class.
  const byClass = {};
  for (const a of otherAssets) byClass[a.asset_class] = (byClass[a.asset_class] || 0) + (a.current_value || 0);
  const chips = [['Market', marketCurrent], ...Object.entries(byClass).sort((a, b) => b[1] - a[1])];

  return (
    <div className="bg-gradient-to-r from-slate-800 to-slate-700 text-white rounded-xl p-4 shadow-sm">
      <div className="flex items-baseline justify-between flex-wrap gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-300">Net worth (all assets)</div>
          <div className="text-3xl font-bold">{inr(net, { compact: true })}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {chips.map(([label, val]) => (
            <span key={label} className="text-xs bg-white/10 rounded px-2 py-1">
              {label}: <b>{inr(val, { compact: true })}</b>
              <span className="text-slate-300"> · {((val / net) * 100).toFixed(0)}%</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
