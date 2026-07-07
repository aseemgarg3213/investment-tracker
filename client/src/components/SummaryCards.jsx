import { inr, pct, gain } from '../format.js';

function Stat({ label, value, sub, tone }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-gray-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${tone || 'text-gray-900'}`}>{value}</div>
      {sub && <div className={`text-sm mt-0.5 ${tone || 'text-gray-500'}`}>{sub}</div>}
    </div>
  );
}

export default function SummaryCards({ total }) {
  if (!total) return null;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Stat label="Invested" value={inr(total.invested, { compact: true })} sub={`${total.count} holdings`} />
      <Stat label="Current value" value={inr(total.current, { compact: true })} />
      <Stat label="Total P&L" value={inr(total.pnl, { compact: true })} tone={gain(total.pnl)} />
      <Stat label="Overall return" value={pct(total.pnlPct)} tone={gain(total.pnl)} />
    </div>
  );
}
