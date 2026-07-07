import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { inr } from '../format.js';

// Surfaces Groww funds whose AMFI match is low-confidence so they can be
// confirmed or corrected. Confirming attaches the ISIN used for NAV refresh.
export default function MatchReview({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [candidates, setCandidates] = useState({}); // id -> alternatives[]
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try { setRows((await api.reviewMatches()).rows); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function openCandidates(id) {
    if (candidates[id]) { setCandidates((c) => ({ ...c, [id]: null })); return; }
    const { alternatives } = await api.candidates(id);
    setCandidates((c) => ({ ...c, [id]: alternatives }));
  }

  async function confirm(id, alt) {
    await api.confirmMatch(id, {
      scheme_code: alt.code, scheme_name: alt.name, isin: alt.isin, confidence: 1,
    });
    await load();
    onChanged?.();
  }

  if (loading) return <p className="text-sm text-gray-400">Loading…</p>;
  if (!rows.length)
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6 text-center text-sm text-emerald-600 shadow-sm">
        ✓ All Groww funds are matched with high confidence. Nothing to review.
      </div>
    );

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        {rows.length} fund(s) matched with low confidence. Confirm the correct AMFI scheme so NAV refresh works.
      </p>
      {rows.map((h) => (
        <div key={h.id} className="bg-white rounded-xl border border-amber-200 p-4 shadow-sm">
          <div className="flex justify-between items-start gap-3 flex-wrap">
            <div>
              <div className="font-medium">{h.instrument_name}</div>
              <div className="text-xs text-gray-500">{h.amc} · {inr(h.invested_value, { compact: true })} invested</div>
              <div className="text-xs mt-1">
                Current best: <span className="text-gray-700">{h.matched_scheme_name || 'none'}</span>{' '}
                <span className="text-amber-600">({Math.round((h.match_confidence ?? 0) * 100)}%)</span>
              </div>
            </div>
            <button onClick={() => openCandidates(h.id)} className="text-sm text-blue-600 hover:underline">
              {candidates[h.id] ? 'Hide options' : 'Choose match'}
            </button>
          </div>
          {candidates[h.id] && (
            <div className="mt-3 border-t border-gray-100 pt-2 space-y-1">
              {candidates[h.id].map((alt) => (
                <div key={alt.code} className="flex justify-between items-center gap-2 text-sm py-1">
                  <span className="flex-1">{alt.name} <span className="text-gray-400">· NAV {alt.nav} ({alt.date})</span></span>
                  <span className="text-xs text-gray-400">{Math.round(alt.confidence * 100)}%</span>
                  <button onClick={() => confirm(h.id, alt)} className="text-xs bg-blue-600 text-white rounded px-2 py-1 hover:bg-blue-700">
                    Use this
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
