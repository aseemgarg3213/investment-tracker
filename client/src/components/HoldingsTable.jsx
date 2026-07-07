import { useState } from 'react';
import { inr, gain } from '../format.js';
import HoldingNewsModal from './HoldingNewsModal.jsx';

const COLS = [
  { k: 'instrument_name', l: 'Holding', align: 'left' },
  { k: 'broker', l: 'Broker', align: 'left' },
  { k: 'type', l: 'Type', align: 'left' },
  { k: 'category', l: 'Category', align: 'left' },
  { k: 'quantity', l: 'Qty', align: 'right' },
  { k: 'last_price', l: 'Price', align: 'right' },
  { k: 'invested_value', l: 'Invested', align: 'right' },
  { k: 'current_value', l: 'Current', align: 'right' },
  { k: 'change_7d', l: '7D %', align: 'right' },
  { k: 'change_30d', l: '30D %', align: 'right' },
  { k: 'pnl', l: 'P&L (₹)', align: 'right' },
  { k: 'pnlPct', l: 'P&L (%)', align: 'right' },
  { k: 'portfolioPct', l: 'Portfolio %', align: 'right' },
];

const typeLabel = (t) => (t === 'mutual_fund' ? 'MF' : t === 'nps' ? 'NPS' : 'Equity');

// Exact ₹ value to 2 decimals — used as a hover tooltip so whole-rupee rounding
// in the cell doesn't make distinct values (e.g. ₹3,29,983.47 vs .20) look equal.
const exact = (n) =>
  n == null ? '' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Single-decimal percentage for the table columns (7D/30D/P&L %).
const pct1 = (n) => (n == null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`);

const changeCell = (v) =>
  v == null ? <span className="text-gray-300">—</span> : <span className={gain(v)}>{pct1(v)}</span>;

// Latest price: NSE last-traded price for equity, NAV per unit for funds/NPS.
const priceFmt = (n) =>
  n == null ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

// Short label for the portfolio marker chip, e.g. "Growth portfolio" -> "Growth".
const markerLabel = (m) => {
  if (!m) return '';
  const short = m.replace(/\s*portfolio\s*$/i, '').trim();
  return short || m;
};

export default function HoldingsTable({ holdings, markerTotals = {} }) {
  const [sort, setSort] = useState({ k: 'current_value', dir: -1 });
  const [newsHolding, setNewsHolding] = useState(null);

  // Derived P&L % (sortable independently), and Portfolio % — a marked stock's
  // share of its portfolio's total current value (null if unmarked).
  const rows = holdings.map((h) => ({
    ...h,
    pnlPct: h.invested_value ? (h.pnl / h.invested_value) * 100 : 0,
    portfolioPct: h.marker && markerTotals[h.marker]
      ? (h.current_value / markerTotals[h.marker]) * 100
      : null,
  }));

  const sorted = [...rows].sort((a, b) => {
    const va = a[sort.k], vb = b[sort.k];
    // Nulls (e.g. missing 7d/30d) always sort to the bottom.
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sort.dir;
    return String(va ?? '').localeCompare(String(vb ?? '')) * sort.dir;
  });

  const toggle = (k) => setSort((s) => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-gray-500 text-xs uppercase">
              {COLS.map((c) => (
                <th
                  key={c.k}
                  onClick={() => toggle(c.k)}
                  className={`px-3 py-2 cursor-pointer select-none whitespace-nowrap ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {c.l}{sort.k === c.k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((h) => (
              <tr key={h.id} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2 max-w-[280px] truncate">
                  <button
                    onClick={() => setNewsHolding(h)}
                    className="text-left text-blue-600 hover:underline truncate max-w-full"
                    title={`${h.instrument_name} — click for news`}
                  >
                    {h.instrument_name}
                  </button>
                  {h.type === 'mutual_fund' && h.broker === 'groww' && (h.match_confidence ?? 0) < 0.6 && (
                    <span className="ml-1 text-[10px] text-amber-600" title="Low-confidence AMFI match — review">⚠</span>
                  )}
                  {h.marker && (
                    <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200 align-middle" title={h.marker}>
                      {markerLabel(h.marker)}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 capitalize">{h.broker}</td>
                <td className="px-3 py-2">{typeLabel(h.type)}</td>
                <td className="px-3 py-2 text-gray-500 max-w-[160px] truncate" title={h.category}>{h.category || '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums" title={h.quantity?.toLocaleString('en-IN', { maximumFractionDigits: 4 })}>
                  {h.quantity != null ? Math.round(h.quantity).toLocaleString('en-IN') : '—'}
                </td>
                <td className="px-3 py-2 text-right tabular-nums" title={h.type === 'equity' ? 'NSE last traded price' : 'NAV per unit'}>
                  {priceFmt(h.last_price)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums" title={exact(h.invested_value)}>{inr(h.invested_value)}</td>
                <td className="px-3 py-2 text-right tabular-nums" title={exact(h.current_value)}>{inr(h.current_value)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{changeCell(h.change_7d)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{changeCell(h.change_30d)}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${gain(h.pnl)}`} title={exact(h.pnl)}>{inr(h.pnl)}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${gain(h.pnl)}`}>{pct1(h.pnlPct)}</td>
                <td className="px-3 py-2 text-right tabular-nums" title={h.marker ? `Share of ${h.marker} by current value` : ''}>
                  {h.portfolioPct != null ? `${h.portfolioPct.toFixed(1)}%` : ''}
                </td>
              </tr>
            ))}
            {!sorted.length && (
              <tr><td colSpan={COLS.length} className="px-3 py-8 text-center text-gray-400">No holdings match the filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {newsHolding && <HoldingNewsModal holding={newsHolding} onClose={() => setNewsHolding(null)} />}
    </div>
  );
}
