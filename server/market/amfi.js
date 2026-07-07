import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(__dirname, '..', '..', 'data', 'amfi-nav.json');
const AMFI_URL = 'https://www.amfiindia.com/spages/NAVAll.txt';

// NAVs publish once/day; don't re-download within this window.
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

let cache = null; // { fetchedAt, schemes: [{code, isin1, isin2, name, amc, nav, date}] }

function parseNavText(text) {
  const schemes = [];
  let currentAmc = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    const parts = line.split(';');
    if (parts.length >= 6 && /^\d/.test(parts[0].trim())) {
      const [code, isin1, isin2, name, nav, date] = parts;
      const navNum = Number(String(nav).trim());
      schemes.push({
        code: code.trim(),
        isin1: isin1.trim() && isin1.trim() !== '-' ? isin1.trim() : null,
        isin2: isin2.trim() && isin2.trim() !== '-' ? isin2.trim() : null,
        name: name.trim(),
        amc: currentAmc,
        nav: Number.isFinite(navNum) ? navNum : null,
        date: date.trim(),
      });
    } else if (line.includes('Mutual Fund') && !line.includes(';')) {
      // AMC header line (e.g. "Aditya Birla Sun Life Mutual Fund")
      currentAmc = line.trim();
    }
  }
  return schemes;
}

function loadDiskCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const obj = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      if (obj && Array.isArray(obj.schemes)) return obj;
    }
  } catch { /* ignore corrupt cache */ }
  return null;
}

export async function getAmfiSchemes({ force = false } = {}) {
  if (!cache) cache = loadDiskCache();
  const fresh = cache && Date.now() - new Date(cache.fetchedAt).getTime() < MAX_AGE_MS;
  if (cache && fresh && !force) return cache;

  try {
    const res = await fetch(AMFI_URL, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`AMFI HTTP ${res.status}`);
    const text = await res.text();
    const schemes = parseNavText(text);
    if (!schemes.length) throw new Error('AMFI returned no schemes');
    cache = { fetchedAt: new Date().toISOString(), schemes };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
    return cache;
  } catch (err) {
    // On failure keep last-known cache rather than crashing.
    if (cache) {
      cache.stale = true;
      cache.error = err.message;
      return cache;
    }
    throw err;
  }
}

// Build a fast ISIN -> { nav, date, name, code } index.
export async function getNavByIsinIndex(opts) {
  const { schemes } = await getAmfiSchemes(opts);
  const idx = new Map();
  for (const s of schemes) {
    if (s.isin1) idx.set(s.isin1, s);
    if (s.isin2) idx.set(s.isin2, s);
  }
  return idx;
}
