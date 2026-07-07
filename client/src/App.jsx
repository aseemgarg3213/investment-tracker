import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { inr, timeAgo } from './format.js';
import SummaryCards from './components/SummaryCards.jsx';
import Filters from './components/Filters.jsx';
import HoldingsTable from './components/HoldingsTable.jsx';
import UploadPanel from './components/UploadPanel.jsx';
import MatchReview from './components/MatchReview.jsx';
import Reconciliation from './components/Reconciliation.jsx';
import NewsPanel from './components/NewsPanel.jsx';
import DataFreshness from './components/DataFreshness.jsx';
import NetWorth from './components/NetWorth.jsx';
import OtherAssets from './components/OtherAssets.jsx';
import { AllocationPie, PerformanceByGroup, GainersLosers, PnlByCategoryBar, ValueOverTime, cap } from './components/Charts.jsx';

const TABS = ['Overview', 'Holdings', 'Other Assets', 'News', 'Data & Matches'];

export default function App() {
  const [summary, setSummary] = useState(null);
  const [holdings, setHoldings] = useState([]);
  const [history, setHistory] = useState([]);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [tab, setTab] = useState('Overview');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState(null);
  const [filters, setFilters] = useState({ type: 'all', broker: 'all', category: 'all', marker: 'all', q: '' });
  const [markers, setMarkers] = useState([]);
  const [otherAssets, setOtherAssets] = useState([]);

  async function loadAll() {
    const [s, h, hist, oa] = await Promise.all([api.summary(), api.holdings(), api.history(), api.otherAssets()]);
    setSummary(s);
    setHoldings(h.holdings);
    setMarkers(h.markers || []);
    setHistory(hist.series);
    setLastRefresh(s.lastRefresh);
    setOtherAssets(oa.assets || []);
  }
  useEffect(() => { loadAll().catch(() => {}); }, []);

  async function doRefresh() {
    setRefreshing(true); setRefreshMsg(null);
    try {
      const r = await api.refresh();
      setRefreshMsg(
        `MF ${r.mf.updated}/${r.mf.total}, Equity ${r.equity.updated}/${r.equity.total} updated` +
        (r.errors.length ? ` · ${r.errors.join('; ')}` : '')
      );
      await loadAll();
    } catch (e) {
      setRefreshMsg(`Refresh failed: ${e.message}`);
    } finally {
      setRefreshing(false);
    }
  }

  const categories = useMemo(
    () => [...new Set(holdings.map((h) => h.category).filter(Boolean))].sort(),
    [holdings]
  );

  const filtered = useMemo(() => holdings.filter((h) => {
    if (filters.type !== 'all' && h.type !== filters.type) return false;
    if (filters.broker !== 'all' && h.broker !== filters.broker) return false;
    if (filters.category !== 'all' && h.category !== filters.category) return false;
    if (filters.marker !== 'all' && h.marker !== filters.marker) return false;
    if (filters.q && !h.instrument_name.toLowerCase().includes(filters.q.toLowerCase())) return false;
    return true;
  }), [holdings, filters]);

  // Recompute summary aggregates from the filtered set so charts react to filters.
  const filteredSummary = useMemo(() => {
    const agg = (rows) => {
      const invested = rows.reduce((a, h) => a + (h.invested_value || 0), 0);
      const current = rows.reduce((a, h) => a + (h.current_value || 0), 0);
      const pnl = current - invested;
      return { invested, current, pnl, pnlPct: invested ? (pnl / invested) * 100 : 0, count: rows.length };
    };
    const group = (key) => {
      const m = {};
      for (const h of filtered) { const k = h[key] || 'Unknown'; (m[k] ||= []).push(h); }
      return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, agg(v)]));
    };
    return { total: agg(filtered), byType: group('type'), byBroker: group('broker'), byCategory: group('category') };
  }, [filtered]);

  // Full (unfiltered) market value + cross-asset allocation for the net-worth view.
  const marketCurrentFull = useMemo(
    () => holdings.reduce((s, h) => s + (h.current_value || 0), 0),
    [holdings]
  );
  // Total current value per marked portfolio (from ALL holdings, so each stock's
  // share is relative to the whole portfolio regardless of table filters).
  const markerTotals = useMemo(() => {
    const m = {};
    for (const h of holdings) {
      if (h.marker) m[h.marker] = (m[h.marker] || 0) + (h.current_value || 0);
    }
    return m;
  }, [holdings]);

  const assetAllocation = useMemo(() => {
    const m = {};
    for (const h of holdings) {
      const k = h.type === 'equity' ? 'Equity' : h.type === 'nps' ? 'NPS' : 'Mutual Funds';
      (m[k] ||= { current: 0 }).current += h.current_value || 0;
    }
    for (const a of otherAssets) {
      (m[a.asset_class] ||= { current: 0 }).current += a.current_value || 0;
    }
    return m;
  }, [holdings, otherAssets]);

  const hasData = holdings.length > 0 || otherAssets.length > 0;

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Investment Dashboard</h1>
            <p className="text-xs text-gray-400">Local · Groww + Zerodha · data stays on your machine</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400">Prices: {timeAgo(lastRefresh)}</span>
            <button
              onClick={doRefresh}
              disabled={refreshing || !hasData}
              className="bg-blue-600 text-white text-sm rounded-lg px-4 py-1.5 hover:bg-blue-700 disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : 'Refresh prices'}
            </button>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 flex gap-1">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-2 text-sm border-b-2 -mb-px ${tab === t ? 'border-blue-600 text-blue-600 font-medium' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-5 space-y-5">
        {refreshMsg && <div className="text-xs text-gray-500 bg-gray-100 rounded px-3 py-1.5">{refreshMsg}</div>}
        {hasData && <DataFreshness brokerSummaries={summary?.brokerSummaries} />}

        {!hasData && (
          <div className="space-y-3">
            <UploadPanel onImported={loadAll} />
            <p className="text-sm text-gray-400 text-center">Upload your broker exports to begin.</p>
          </div>
        )}

        {hasData && tab === 'Overview' && (
          <>
            <NetWorth marketCurrent={marketCurrentFull} otherAssets={otherAssets} />
            {otherAssets.length > 0 && (
              <div className="grid lg:grid-cols-3 gap-4">
                <AllocationPie title="Net worth by asset class" data={assetAllocation} />
                <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-center">
                  <p className="text-xs text-gray-400">
                    The cards and charts below cover your <b>market portfolio</b> (stocks + mutual funds) and respond to the
                    filters. Non-market assets (EPF, NPS, PPF…) are managed in the <b>Other Assets</b> tab and are included
                    in the net-worth figure above and the allocation donut.
                  </p>
                </div>
              </div>
            )}
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide pt-1">Market portfolio</div>
            <SummaryCards total={filteredSummary.total} />
            <Filters filters={filters} setFilters={setFilters} categories={categories} markers={markers} />
            <div className="grid lg:grid-cols-2 gap-4">
              <PerformanceByGroup title="Performance by type" groups={filteredSummary.byType} />
              <PerformanceByGroup title="Performance by broker" groups={filteredSummary.byBroker} labeller={cap} />
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
              <GainersLosers holdings={filtered} />
              <AllocationPie title="Allocation by category / sector" data={filteredSummary.byCategory} />
            </div>
            <PnlByCategoryBar byCategory={filteredSummary.byCategory} />
            <ValueOverTime series={history} />
          </>
        )}

        {hasData && tab === 'Other Assets' && <OtherAssets onChanged={loadAll} />}

        {hasData && tab === 'Holdings' && (
          <>
            <Filters filters={filters} setFilters={setFilters} categories={categories} markers={markers} />
            <div className="text-xs text-gray-400">{filtered.length} of {holdings.length} holdings · {inr(filteredSummary.total.current, { compact: true })} current value · click a holding name for its triangulated news</div>
            <HoldingsTable holdings={filtered} markerTotals={markerTotals} />
          </>
        )}

        {hasData && tab === 'News' && <NewsPanel />}

        {hasData && tab === 'Data & Matches' && (
          <div className="space-y-5">
            <UploadPanel onImported={loadAll} />
            <Reconciliation rows={summary?.reconciliation} />
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2">Groww → AMFI match review</h3>
              <MatchReview onChanged={loadAll} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
