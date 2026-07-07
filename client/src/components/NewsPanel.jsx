import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { inr, timeAgo } from '../format.js';

function Item({ c, single }) {
  return (
    <div className={`rounded-lg border p-3 ${single ? 'border-amber-200 bg-amber-50/40' : 'border-gray-200 bg-white'}`}>
      <div className="flex justify-between gap-2 items-start">
        <a href={c.sources[0]?.link} target="_blank" rel="noreferrer" className="font-medium text-sm text-gray-900 hover:text-blue-700">
          {c.title}
        </a>
        <span className="text-[10px] text-gray-400 whitespace-nowrap">{timeAgo(c.pubDate)}</span>
      </div>
      {c.snippet && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{c.snippet}</p>}
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {single ? (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Single source — unverified</span>
        ) : (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
            ✓ {c.sourceCount} sources corroborate
          </span>
        )}
        {c.exposure.holdings.length > 0 && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
            Exposure {inr(c.exposure.totalInvested, { compact: true })}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-1.5">
        {c.sources.map((s, i) => (
          <a key={i} href={s.link} target="_blank" rel="noreferrer" className="text-[10px] text-blue-500 hover:underline">
            {s.name}
          </a>
        ))}
      </div>
      {c.exposure.holdings.length > 0 && (
        <div className="mt-2 pt-2 border-t border-gray-100">
          <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
            Holdings impacted
          </div>
          <div className="flex flex-wrap gap-1">
            {c.exposure.holdings.slice(0, 6).map((h) => (
              <span
                key={h.id}
                className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                title={`${h.name} · ${h.broker} · invested ${inr(h.invested_value, { compact: true })}`}
              >
                {h.name.length > 26 ? h.name.slice(0, 26) + '…' : h.name}
                <span className="text-slate-400"> · {inr(h.invested_value, { compact: true })}</span>
              </span>
            ))}
            {c.exposure.holdings.length > 6 && (
              <span className="text-[10px] px-1.5 py-0.5 text-slate-400">+{c.exposure.holdings.length - 6} more</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Match a news cluster against a free-text query across title, snippet,
// source names, and the names of the holdings it maps to.
function matchesQuery(c, q) {
  if (!q) return true;
  const hay = [
    c.title,
    c.snippet,
    ...c.sources.map((s) => s.name),
    ...c.exposure.holdings.map((h) => h.name),
  ].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((term) => hay.includes(term));
}

export default function NewsPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [showSingle, setShowSingle] = useState(false);
  const [query, setQuery] = useState('');

  async function load() {
    setLoading(true); setErr(null);
    try { setData(await api.news(60)); } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const triangulated = (data?.triangulated || []).filter((c) => matchesQuery(c, query));
  const singleSource = (data?.singleSource || []).filter((c) => matchesQuery(c, query));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-xs text-gray-500">
          {data && (
            <>
              {data.counts.triangulated} corroborated stories from {data.sources.length} sources ·{' '}
              {data.counts.rawItems} headlines scanned
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search news (stock, fund, AMC…)"
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {query && <button onClick={() => setQuery('')} className="text-sm text-blue-600 hover:underline">Clear</button>}
          <button onClick={load} className="text-sm text-blue-600 hover:underline">Reload</button>
        </div>
      </div>

      <div className="rounded-lg bg-gray-50 border border-gray-200 p-2.5 text-[11px] text-gray-500">
        <b>How this works:</b> Headlines are clustered by title similarity across credible business-news feeds.
        Only stories corroborated by ≥2 independent sources are shown as verified; single-source items are flagged.
        Items are ranked by your <b>exposure</b> — equities match on trading symbol, funds match on AMC name.
        Limitation: AMC-name matching can over-match (e.g. "HDFC Bank" news maps to HDFC funds), and symbol matching can miss company-name-only mentions.
      </div>

      {loading && <p className="text-sm text-gray-400">Fetching & triangulating…</p>}
      {err && <p className="text-sm text-red-600">News failed: {err}</p>}

      {data && (
        <>
          {query && (
            <p className="text-xs text-gray-400">
              {triangulated.length + singleSource.length} item(s) match “{query}”.
            </p>
          )}
          <div className="grid md:grid-cols-2 gap-2">
            {triangulated.map((c, i) => <Item key={i} c={c} />)}
          </div>
          {!triangulated.length && !loading && (
            <p className="text-sm text-gray-400">
              {query ? 'No corroborated stories match your search.' : 'No corroborated stories right now.'}
            </p>
          )}

          {singleSource.length > 0 && (
            <div>
              <button onClick={() => setShowSingle((s) => !s)} className="text-sm text-amber-600 hover:underline mt-2">
                {showSingle ? 'Hide' : 'Show'} {singleSource.length} single-source items{query ? ' matching' : ' touching your portfolio'}
              </button>
              {showSingle && (
                <div className="grid md:grid-cols-2 gap-2 mt-2">
                  {singleSource.map((c, i) => <Item key={i} c={c} single />)}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
