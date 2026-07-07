import Parser from 'rss-parser';
import { getHoldingById } from '../db.js';
import { clusterByEvent, summarizeCluster } from './cluster.js';
import { fetchAllFeeds } from './feeds.js';

const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LocalInvestDashboard/1.0)' },
});

// Google News RSS appends " - SourceName" to each item title. Split it off.
function splitSource(title) {
  const idx = title.lastIndexOf(' - ');
  if (idx > 0 && idx > title.length - 60) {
    return { title: title.slice(0, idx).trim(), source: title.slice(idx + 3).trim() };
  }
  return { title: title.trim(), source: null };
}

function queryFor(holding) {
  if (holding.type === 'equity') {
    const name = holding.long_name || holding.instrument_name;
    return `"${name}" share price OR stock`;
  }
  const scheme = holding.matched_scheme_name || holding.instrument_name;
  const amc = holding.amc ? ` ${holding.amc}` : '';
  return `"${scheme}"${amc} mutual fund`;
}

// Keywords used to filter the global credible feeds when Google News is unreachable.
function keywordsFor(holding) {
  const kws = [];
  const clean = (s) => (s || '').toLowerCase().replace(/\b(limited|ltd|inc|corporation|corp)\b/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (holding.type === 'equity') {
    const sym = (holding.instrument_name || '').toLowerCase();
    if (sym.length >= 3) kws.push(sym);
    const name = clean(holding.long_name);
    if (name) {
      kws.push(name);                       // full phrase, e.g. "titan company"
      const first = name.split(' ')[0];
      if (first && first.length >= 4) kws.push(first); // distinctive first word, e.g. "titan"
    }
  } else {
    const amc = clean((holding.amc || '').replace(/mutual fund|asset management|amc/gi, ''));
    if (amc) kws.push(amc);
    // distinctive scheme words (drop generic fund words)
    const generic = new Set(['fund', 'direct', 'plan', 'growth', 'regular', 'mutual', 'scheme', 'cap', 'the']);
    for (const w of clean(holding.matched_scheme_name || holding.instrument_name).split(' ')) {
      if (w.length >= 4 && !generic.has(w)) kws.push(w);
    }
  }
  return [...new Set(kws)];
}

function matchesHolding(text, keywords) {
  const hay = ` ${(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  return keywords.some((kw) => new RegExp(`(^|\\s)${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(hay));
}

async function fromGoogleNews(holding) {
  const q = queryFor(holding);
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const feed = await parser.parseURL(url);
  const items = (feed.items || []).map((it) => {
    const { title, source } = splitSource(it.title || '');
    return {
      title,
      source: source || 'Unknown',
      link: it.link || '',
      snippet: (it.contentSnippet || '').trim().slice(0, 300),
      pubDate: it.isoDate || it.pubDate || null,
    };
  });
  return { items, query: q };
}

async function fromGlobalFeeds(holding) {
  const { items } = await fetchAllFeeds();
  const kws = keywordsFor(holding);
  const matched = items.filter((it) => matchesHolding(`${it.title} ${it.snippet}`, kws));
  return { items: matched, query: kws.join(' / ') };
}

// Fetch + triangulate news for one holding. Primary: Google News web search.
// Fallback: filter the credible global feeds by the holding's keywords.
export async function getHoldingNews(id, { limit = 25 } = {}) {
  const holding = getHoldingById.get(Number(id));
  if (!holding) throw new Error('Holding not found');

  let raw = [];
  let query = '';
  let provider = 'google_news';
  let note = null;

  try {
    const g = await fromGoogleNews(holding);
    raw = g.items;
    query = g.query;
  } catch (e) {
    note = `Web search unavailable (${e.message}); showing matches from credible feeds instead.`;
  }

  if (!raw.length) {
    try {
      const f = await fromGlobalFeeds(holding);
      raw = f.items;
      query = f.query;
      provider = 'credible_feeds';
      if (!note) note = 'No web-search results; showing matches from credible feeds instead.';
    } catch (e) {
      note = (note || '') + ` Feed fallback also failed (${e.message}).`;
    }
  }

  // Restrict to the last 3 months. Items without a parseable date are kept
  // (Google News always supplies one; this only drops clearly-dated old items).
  const cutoff = Date.now() - 90 * 86400000;
  raw = raw.filter((it) => {
    if (!it.pubDate) return true;
    const t = new Date(it.pubDate).getTime();
    return Number.isNaN(t) || t >= cutoff;
  });

  const clusters = clusterByEvent(raw).map(summarizeCluster);
  const triangulated = clusters.filter((c) => c.sourceCount >= 2);
  const singleSource = clusters.filter((c) => c.sourceCount < 2);
  const rank = (a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0);
  triangulated.sort(rank);
  singleSource.sort(rank);

  return {
    holding: {
      id: holding.id,
      name: holding.instrument_name,
      long_name: holding.long_name,
      type: holding.type,
      broker: holding.broker,
    },
    query,
    provider,
    note,
    fetchedAt: new Date().toISOString(),
    counts: { rawItems: raw.length, triangulated: triangulated.length, singleSource: singleSource.length },
    triangulated: triangulated.slice(0, limit),
    singleSource: singleSource.slice(0, limit),
  };
}
