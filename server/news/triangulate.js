import { fetchAllFeeds } from './feeds.js';
import { getHoldings } from '../db.js';
import { clusterByEvent, summarizeCluster } from './cluster.js';

// ---- exposure matching ----
// Build keyword -> holdings index from the portfolio.
//  - equities: match the trading symbol AND the company long-name (e.g. "infosys").
//  - mutual funds: match the AMC name (so AMC-level news maps to all that AMC's funds).
// Deliberately conservative; limitations are surfaced in the UI/README.
function cleanPhrase(s) {
  return (s || '')
    .toLowerCase()
    .replace(/\b(limited|ltd|industries inc|inc|corporation|corp)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildExposureIndex(holdings) {
  const entries = [];
  for (const h of holdings) {
    if (h.type === 'equity') {
      const sym = (h.instrument_name || '').toLowerCase();
      if (sym.length >= 3) entries.push({ keyword: sym, holding: h });
      const name = cleanPhrase(h.long_name);
      if (name && name.length >= 4) entries.push({ keyword: name, holding: h });
    } else {
      const amcCore = cleanPhrase((h.amc || '').replace(/mutual fund|asset management|amc/gi, ''));
      if (amcCore) entries.push({ keyword: amcCore, holding: h });
    }
  }
  return entries;
}

function matchExposure(text, index) {
  const hay = ` ${(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  const matched = new Map();
  for (const e of index) {
    const re = new RegExp(`(^|\\s)${e.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
    if (re.test(hay)) matched.set(e.holding.id, e.holding);
  }
  const holdings = [...matched.values()].sort((a, b) => (b.invested_value || 0) - (a.invested_value || 0));
  const totalInvested = holdings.reduce((s, h) => s + (h.invested_value || 0), 0);
  return {
    holdings: holdings.map((h) => ({
      id: h.id,
      name: h.instrument_name,
      broker: h.broker,
      type: h.type,
      invested_value: h.invested_value,
    })),
    totalInvested,
  };
}

export async function getNews({ limit = 60 } = {}) {
  const { items, errors, sources } = await fetchAllFeeds();
  const holdings = getHoldings.all();
  const exposureIndex = buildExposureIndex(holdings);

  const clusters = clusterByEvent(items);

  const enrich = (cluster) => {
    const base = summarizeCluster(cluster);
    const combinedText = cluster.items.map((i) => `${i.title} ${i.snippet}`).join(' ');
    const { items: _omit, ...rest } = base;
    return { ...rest, exposure: matchExposure(combinedText, exposureIndex) };
  };

  const enriched = clusters.map(enrich);
  const triangulated = enriched.filter((c) => c.sourceCount >= 2);
  const singleSource = enriched.filter((c) => c.sourceCount < 2);

  // Triangulated: portfolio-relevant first (by invested exposure), then the rest by recency.
  const rank = (a, b) =>
    (b.exposure.totalInvested - a.exposure.totalInvested) ||
    (new Date(b.pubDate || 0) - new Date(a.pubDate || 0));
  triangulated.sort(rank);
  const singleSourceRelevant = singleSource
    .filter((c) => c.exposure.holdings.length > 0)
    .sort(rank);

  return {
    fetchedAt: new Date().toISOString(),
    sources,
    errors,
    triangulated: triangulated.slice(0, limit),
    singleSource: singleSourceRelevant.slice(0, limit),
    counts: {
      rawItems: items.length,
      clusters: clusters.length,
      triangulated: triangulated.length,
      singleSourceRelevant: singleSourceRelevant.length,
    },
  };
}
