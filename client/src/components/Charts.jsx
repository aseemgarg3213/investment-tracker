import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList,
  LineChart, Line,
} from 'recharts';
import { inr, pct } from '../format.js';

const COLORS = [
  '#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2',
  '#db2777', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#9333ea',
];
const GREEN = '#16a34a';
const RED = '#dc2626';

const prettyType = (t) => (t === 'mutual_fund' ? 'Mutual Funds' : t === 'equity' ? 'Equity' : t === 'nps' ? 'NPS' : t);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function Card({ title, children, subtitle }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <div className="mb-2">
        <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
        {subtitle && <p className="text-xs text-gray-400">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

// Invested vs Current per group, with the return % labelled on top of each pair.
// The visible gap between the two bars *is* the profit/loss — easy to read at a glance.
export function PerformanceByGroup({ title, groups, labeller = prettyType }) {
  const data = Object.entries(groups || {})
    .map(([name, v]) => ({
      name: labeller(name),
      Invested: Math.round(v.invested),
      Current: Math.round(v.current),
      returnPct: v.pnlPct ?? 0,
      pnl: Math.round(v.pnl),
    }))
    .sort((a, b) => b.Current - a.Current);

  return (
    <Card title={title} subtitle="Gap between bars = profit/loss · label = return %">
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 24, right: 10, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={(v) => inr(v, { compact: true })} tick={{ fontSize: 10 }} width={56} />
          <Tooltip
            formatter={(v, key) => [inr(v, { compact: true }), key]}
            labelFormatter={(l, p) => {
              const d = p?.[0]?.payload;
              return d ? `${l} · ${pct(d.returnPct)} · P&L ${inr(d.pnl, { compact: true })}` : l;
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="Invested" fill="#94a3b8" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Current" fill={GREEN} radius={[3, 3, 0, 0]}>
            {data.map((d, i) => <Cell key={i} fill={d.returnPct >= 0 ? GREEN : RED} />)}
            <LabelList
              dataKey="returnPct"
              position="top"
              formatter={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`}
              style={{ fontSize: 11, fontWeight: 600 }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

// Diverging bar: biggest gainers (green, top) and biggest losers (red, bottom) by ₹ P&L.
export function GainersLosers({ holdings }) {
  const sorted = [...(holdings || [])].sort((a, b) => b.pnl - a.pnl);
  const gainers = sorted.filter((h) => h.pnl > 0).slice(0, 6);
  const losers = sorted.filter((h) => h.pnl < 0).slice(-6);
  const data = [...gainers, ...losers]
    .map((h) => ({
      name: h.instrument_name.length > 22 ? h.instrument_name.slice(0, 22) + '…' : h.instrument_name,
      value: Math.round(h.pnl),
      retPct: h.invested_value ? (h.pnl / h.invested_value) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <Card title="Top gainers & losers" subtitle="By absolute P&L (₹)">
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} layout="vertical" margin={{ left: 10, right: 30 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={(v) => inr(v, { compact: true })} tick={{ fontSize: 10 }} />
          <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 10 }} />
          <Tooltip
            formatter={(v) => inr(v, { compact: true })}
            labelFormatter={(l, p) => (p?.[0] ? `${l} · ${pct(p[0].payload.retPct)}` : l)}
          />
          <Bar dataKey="value" radius={[0, 3, 3, 0]}>
            {data.map((d, i) => <Cell key={i} fill={d.value >= 0 ? GREEN : RED} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

// Allocation donut — kept for diversification ("where is my money").
export function AllocationPie({ title, data }) {
  const rows = Object.entries(data || {})
    .map(([name, v]) => ({ name, value: Math.round(v.current || 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  let shown = rows;
  if (rows.length > 8) {
    const top = rows.slice(0, 7);
    const others = rows.slice(7).reduce((s, r) => s + r.value, 0);
    shown = [...top, { name: 'Others', value: others }];
  }
  return (
    <Card title={title} subtitle="Allocation by current value">
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie data={shown} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={1}>
            {shown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v) => inr(v, { compact: true })} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </Card>
  );
}

// Absolute P&L contribution by category/sector — where gains/losses actually come from.
export function PnlByCategoryBar({ byCategory }) {
  const data = Object.entries(byCategory || {})
    .map(([name, v]) => ({ name: name.length > 18 ? name.slice(0, 18) + '…' : name, value: Math.round(v.pnl || 0), retPct: v.pnlPct ?? 0 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 14);
  return (
    <Card title="P&L contribution by category / sector" subtitle="Absolute ₹ P&L, largest first">
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={data} layout="vertical" margin={{ left: 10, right: 30 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={(v) => inr(v, { compact: true })} tick={{ fontSize: 10 }} />
          <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 10 }} />
          <Tooltip
            formatter={(v) => inr(v, { compact: true })}
            labelFormatter={(l, p) => (p?.[0] ? `${l} · ${pct(p[0].payload.retPct)}` : l)}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]}>
            {data.map((d, i) => <Cell key={i} fill={d.value >= 0 ? GREEN : RED} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

export function ValueOverTime({ series }) {
  const data = (series || []).map((s) => ({
    t: new Date(s.taken_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
    Current: Math.round(s.current),
    Invested: Math.round(s.invested),
  }));
  return (
    <Card title="Portfolio value over time" subtitle="History begins from first use — brokers don't provide daily history.">
      {data.length < 2 ? (
        <div className="h-[260px] flex items-center justify-center text-sm text-gray-400 text-center px-6">
          Only {data.length} snapshot so far. Hit <b className="mx-1">Refresh</b> on different days to build the trend line.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ left: 10, right: 20 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="t" tick={{ fontSize: 10 }} />
            <YAxis tickFormatter={(v) => inr(v, { compact: true })} tick={{ fontSize: 10 }} width={60} />
            <Tooltip formatter={(v) => inr(v, { compact: true })} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line type="monotone" dataKey="Invested" stroke="#9ca3af" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="Current" stroke="#2563eb" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

export { prettyType, cap };
