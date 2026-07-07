import YahooFinanceMod from 'yahoo-finance2';

const YahooFinance = YahooFinanceMod.default || YahooFinanceMod;
const yf = new YahooFinance({ suppressNotices: ['yahooSurvey', 'ripHistorical'] });

const DAY = 86400000;

// Run async tasks with bounded concurrency so a refresh doesn't fire 150 requests at once.
async function pool(items, limit, worker) {
  const results = [];
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

// Pick the close/nav at-or-before (now - nDays) from a points array sorted ascending by date.
function changePct(points, nDays) {
  if (!points.length) return null;
  const last = points[points.length - 1];
  const cutoff = last.t - nDays * DAY;
  let ref = points[0];
  for (const p of points) { if (p.t <= cutoff) ref = p; else break; }
  if (!ref || !ref.v) return null;
  return ((last.v - ref.v) / ref.v) * 100;
}

// Equity 7d/30d change via Yahoo daily chart.
async function equityChange(ticker) {
  try {
    const period1 = new Date(Date.now() - 50 * DAY);
    const c = await yf.chart(ticker, { period1, interval: '1d' });
    const points = (c.quotes || [])
      .filter((q) => q.close != null)
      .map((q) => ({ t: new Date(q.date).getTime(), v: q.close }));
    if (!points.length) return { change_7d: null, change_30d: null };
    return { change_7d: changePct(points, 7), change_30d: changePct(points, 30) };
  } catch {
    return { change_7d: null, change_30d: null };
  }
}

// Mutual fund 7d/30d NAV change via mfapi.in (free, keyed by AMFI scheme code).
async function fundChange(schemeCode) {
  if (!schemeCode) return { change_7d: null, change_30d: null };
  try {
    const r = await fetch(`https://api.mfapi.in/mf/${schemeCode}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`mfapi ${r.status}`);
    const j = await r.json();
    const points = (j.data || [])
      .map((d) => {
        const [dd, mm, yy] = d.date.split('-');
        return { t: new Date(+yy, mm - 1, +dd).getTime(), v: parseFloat(d.nav) };
      })
      .filter((p) => Number.isFinite(p.v))
      .sort((a, b) => a.t - b.t);
    if (!points.length) return { change_7d: null, change_30d: null };
    return { change_7d: changePct(points, 7), change_30d: changePct(points, 30) };
  } catch {
    return { change_7d: null, change_30d: null };
  }
}

// Compute 7d/30d change for a batch of holdings. Returns Map<id, {change_7d, change_30d}>.
// `schemeCodeFor(holding)` resolves an AMFI scheme code for funds (matched code for
// Groww, ISIN-derived code for Zerodha).
export async function fetchChanges(holdings, schemeCodeFor = (h) => h.matched_scheme_code) {
  const out = new Map();
  await pool(holdings, 8, async (h) => {
    const res = h.type === 'equity'
      ? await equityChange(h.ticker)
      : await fundChange(schemeCodeFor(h));
    out.set(h.id, res);
  });
  return out;
}
