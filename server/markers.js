// Named stock portfolios ("markers"). Purely additive metadata: a marker tags a
// holding so it can be filtered/aggregated, without changing any of its values.
//
// Markers are PERSONAL, so they live in data/markers.json (gitignored), not in
// the repo. Format — map a portfolio name to its NSE symbols:
//   {
//     "My Growth Picks": ["INFY", "TCS", "HDFCBANK"],
//     "Core Portfolio":  ["ITC", "RELIANCE"]
//   }
// If the file is absent, no markers are applied.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, '..', 'data', 'markers.json');

function loadMarkers() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const obj = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (obj && typeof obj === 'object') return obj;
    }
  } catch { /* ignore malformed config */ }
  return {};
}

export const MARKERS = loadMarkers();

const SYMBOL_TO_MARKER = new Map();
for (const [marker, symbols] of Object.entries(MARKERS)) {
  for (const s of symbols || []) SYMBOL_TO_MARKER.set(String(s).toUpperCase(), marker);
}

// Zerodha symbols may carry a trading-series suffix (e.g. "GOLDBETA-E"); strip it.
export function markerForSymbol(symbol) {
  if (!symbol) return null;
  const base = symbol.toUpperCase().replace(/-[A-Z0-9]{1,2}$/, '');
  return SYMBOL_TO_MARKER.get(symbol.toUpperCase()) || SYMBOL_TO_MARKER.get(base) || null;
}

export const MARKER_NAMES = Object.keys(MARKERS);
