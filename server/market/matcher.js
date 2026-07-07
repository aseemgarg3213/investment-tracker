import { getAmfiSchemes } from './amfi.js';

// Groww scheme names: "Navi Nifty Midcap 150 Index Fund Direct Growth"
// AMFI names:         "Navi Nifty Midcap 150 Index Fund - Direct Plan - Growth"
// Strategy: (1) restrict AMFI candidates to the holding's AMC, (2) keep only
// Direct+Growth plans, (3) score by token-set (Dice) similarity on a normalized
// core name. Confidence = Dice coefficient (interpretable 0..1).

const STOPWORDS = new Set([
  'direct', 'regular', 'plan', 'growth', 'idcw', 'dividend', 'payout',
  'reinvestment', 'option', 'fund', 'scheme', 'the', 'of', 'an', 'a',
]);

function normalizeName(name) {
  let s = (name || '').toLowerCase();
  s = s.replace(/&/g, ' and ');
  s = s.replace(/[^a-z0-9\s]/g, ' ');
  // collapse common cap phrases so "mid cap" == "midcap"
  s = s.replace(/\bmid\s+cap\b/g, 'midcap')
       .replace(/\bsmall\s+cap\b/g, 'smallcap')
       .replace(/\blarge\s+cap\b/g, 'largecap')
       .replace(/\bmulti\s+cap\b/g, 'multicap')
       .replace(/\bflexi\s+cap\b/g, 'flexicap');
  return s.split(/\s+/).filter((t) => t && !STOPWORDS.has(t));
}

function normalizeAmc(amc) {
  return (amc || '')
    .toLowerCase()
    .replace(/mutual fund|asset management|amc|limited|ltd|company|co\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function diceCoefficient(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  return (2 * inter) / (setA.size + setB.size);
}

function isDirectGrowth(amfiName) {
  const n = amfiName.toLowerCase();
  return n.includes('direct') && !/(idcw|dividend|payout|reinvest|bonus)/.test(n);
}

let prepared = null; // { byAmc: Map<amcNorm, candidate[]>, all: candidate[], amcKeys: [] }

async function prepare(opts) {
  const { schemes } = await getAmfiSchemes(opts);
  const all = schemes
    .filter((s) => s.nav != null && isDirectGrowth(s.name))
    .map((s) => ({ ...s, _tokens: normalizeName(s.name), _amc: normalizeAmc(s.amc) }));
  const byAmc = new Map();
  for (const c of all) {
    if (!byAmc.has(c._amc)) byAmc.set(c._amc, []);
    byAmc.get(c._amc).push(c);
  }
  return { byAmc, all, amcKeys: [...byAmc.keys()] };
}

// Resolve the Groww AMC string to the closest AMFI AMC bucket.
function resolveAmcBucket(prep, amc) {
  const target = normalizeAmc(amc);
  if (!target) return null;
  if (prep.byAmc.has(target)) return prep.byAmc.get(target);
  const targetTokens = target.split(' ').filter(Boolean);
  let best = null, bestScore = 0;
  for (const key of prep.amcKeys) {
    const score = diceCoefficient(targetTokens, key.split(' ').filter(Boolean));
    if (score > bestScore) { bestScore = score; best = key; }
  }
  return bestScore >= 0.5 ? prep.byAmc.get(best) : null;
}

export async function matchScheme(holdingName, amc, opts) {
  if (!prepared || opts?.force) prepared = await prepare(opts);
  const prep = prepared;

  const queryTokens = normalizeName(holdingName);
  const bucket = resolveAmcBucket(prep, amc);
  // Search within the AMC bucket if found, else fall back to the full universe.
  const pool = bucket && bucket.length ? bucket : prep.all;

  const scored = pool.map((c) => ({ item: c, confidence: diceCoefficient(queryTokens, c._tokens) }));
  scored.sort((a, b) => b.confidence - a.confidence);
  if (!scored.length) return { scheme: null, confidence: 0, alternatives: [] };

  const best = scored[0];
  return {
    scheme: best.item,
    confidence: Number(best.confidence.toFixed(3)),
    scopedToAmc: Boolean(bucket && bucket.length),
    alternatives: scored.slice(0, 5).map((s) => ({
      code: s.item.code,
      name: s.item.name,
      isin: s.item.isin1,
      nav: s.item.nav,
      date: s.item.date,
      confidence: Number(s.confidence.toFixed(3)),
    })),
  };
}

export const CONFIDENCE_THRESHOLD = 0.6; // below this = surface for manual review
