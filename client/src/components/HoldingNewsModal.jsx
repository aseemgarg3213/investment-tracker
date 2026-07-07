import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { timeAgo } from '../format.js';

function NewsCard({ c, single }) {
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
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">✓ {c.sourceCount} sources corroborate</span>
        )}
        {c.sources.map((s, i) => (
          <a key={i} href={s.link} target="_blank" rel="noreferrer" className="text-[10px] text-blue-500 hover:underline">{s.name}</a>
        ))}
      </div>
    </div>
  );
}

// Slide-over panel showing triangulated web-search news for a single holding.
export default function HoldingNewsModal({ holding, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [showSingle, setShowSingle] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null); setData(null);
    api.holdingNews(holding.id)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setErr(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [holding.id]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/30" />
      <div
        className="relative bg-gray-50 w-full max-w-xl h-full overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-gray-200 px-4 py-3 flex justify-between items-start gap-3">
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wide">News for holding</div>
            <h2 className="font-bold text-gray-900">{holding.instrument_name}</h2>
            {holding.long_name && holding.long_name !== holding.instrument_name && (
              <div className="text-xs text-gray-500">{holding.long_name}</div>
            )}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
        </div>

        <div className="p-4 space-y-3">
          <div className="rounded-lg bg-blue-50 border border-blue-100 p-2.5 text-[11px] text-blue-800">
            Live web search via Google News, then triangulated: only stories corroborated by ≥2 independent
            sources are shown as verified. Single-source results are flagged separately.
            {data?.provider === 'credible_feeds' && (
              <div className="mt-1 text-amber-700">{data.note || 'Showing matches from credible feeds.'}</div>
            )}
          </div>

          {loading && <p className="text-sm text-gray-400">Searching the web & triangulating…</p>}
          {err && <p className="text-sm text-red-600">Search failed: {err}</p>}

          {data && (
            <>
              <div className="text-xs text-gray-400">
                {data.counts.triangulated} corroborated · {data.counts.singleSource} single-source · {data.counts.rawItems} results scanned
              </div>
              <div className="space-y-2">
                {data.triangulated.map((c, i) => <NewsCard key={i} c={c} />)}
              </div>
              {!data.triangulated.length && !loading && (
                <p className="text-sm text-gray-400">No corroborated stories found for this holding right now.</p>
              )}
              {data.singleSource.length > 0 && (
                <div>
                  <button onClick={() => setShowSingle((s) => !s)} className="text-sm text-amber-600 hover:underline">
                    {showSingle ? 'Hide' : 'Show'} {data.singleSource.length} single-source results
                  </button>
                  {showSingle && (
                    <div className="space-y-2 mt-2">
                      {data.singleSource.map((c, i) => <NewsCard key={i} c={c} single />)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
