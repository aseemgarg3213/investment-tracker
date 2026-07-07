const TYPES = [
  { v: 'all', l: 'All types' },
  { v: 'equity', l: 'Equity' },
  { v: 'mutual_fund', l: 'Mutual Funds' },
  { v: 'nps', l: 'NPS' },
];
const BROKERS = [
  { v: 'all', l: 'All brokers' },
  { v: 'zerodha', l: 'Zerodha' },
  { v: 'groww', l: 'Groww' },
  { v: 'NPS', l: 'NPS' },
];

function Select({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  );
}

export default function Filters({ filters, setFilters, categories, markers = [] }) {
  const catOptions = [{ v: 'all', l: 'All categories' }, ...categories.map((c) => ({ v: c, l: c }))];
  const markerOptions = [{ v: 'all', l: 'All portfolios' }, ...markers.map((m) => ({ v: m, l: m }))];
  const dirty = filters.type !== 'all' || filters.broker !== 'all' || filters.category !== 'all' || filters.marker !== 'all' || filters.q;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={filters.type} onChange={(v) => setFilters({ ...filters, type: v })} options={TYPES} />
      <Select value={filters.broker} onChange={(v) => setFilters({ ...filters, broker: v })} options={BROKERS} />
      <Select value={filters.category} onChange={(v) => setFilters({ ...filters, category: v })} options={catOptions} />
      {markers.length > 0 && (
        <Select value={filters.marker} onChange={(v) => setFilters({ ...filters, marker: v })} options={markerOptions} />
      )}
      <input
        placeholder="Search holding…"
        value={filters.q}
        onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {dirty && (
        <button
          onClick={() => setFilters({ type: 'all', broker: 'all', category: 'all', marker: 'all', q: '' })}
          className="text-sm text-blue-600 hover:underline"
        >
          Clear
        </button>
      )}
    </div>
  );
}
