import { inr } from '../format.js';

const typeLabel = (t) => (t === 'mutual_fund' ? 'Mutual Funds' : t === 'equity' ? 'Equity' : t);

// Sanity check: parsed totals vs each broker's own summary block.
export default function Reconciliation({ rows }) {
  if (!rows?.length) return null;
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-gray-700 mb-2">Reconciliation vs broker summaries</h3>
      <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[460px]">
        <thead>
          <tr className="text-gray-400 text-xs uppercase text-left">
            <th className="py-1">Broker</th><th>Segment</th>
            <th className="text-right">Parsed</th><th className="text-right">Broker says</th>
            <th className="text-right">Diff</th><th className="text-right">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-gray-100">
              <td className="py-1.5 capitalize">{r.broker}</td>
              <td>{typeLabel(r.type)}</td>
              <td className="text-right tabular-nums">{inr(r.parsedInvested, { compact: true })}</td>
              <td className="text-right tabular-nums">{inr(r.brokerInvested, { compact: true })}</td>
              <td className="text-right tabular-nums">{r.diffPct}%</td>
              <td className="text-right">
                <span className={r.ok ? 'text-emerald-600' : 'text-red-600'}>{r.ok ? '✓ OK' : '✗ check'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
