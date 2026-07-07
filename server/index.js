import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import db, {
  getHoldings, getBrokerSummaries, getValueSeries, getHoldingById,
  updateHoldingMatch, getMeta, reapplyMarkers,
  listOtherAssets, createOtherAsset, updateOtherAsset, deleteOtherAsset, backupDb,
} from './db.js';
import { markerForSymbol, MARKER_NAMES } from './markers.js';
import { importFile } from './import.js';
import { refreshPrices, getLastRefresh } from './market/refresh.js';
import { reconcile } from './reconcile.js';
import { getNews } from './news/triangulate.js';
import { getHoldingNews } from './news/holdingNews.js';
import { matchScheme } from './market/matcher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT, 'data', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 20 * 1024 * 1024 } });
const app = express();
app.use(express.json());

// ---------- API ----------
const api = express.Router();

api.get('/health', (_req, res) => res.json({ ok: true }));

// Upload one or more broker files (field name: "files"). brokerHint optional per request.
api.post('/import', upload.array('files', 4), async (req, res) => {
  try {
    if (!req.files?.length) return res.status(400).json({ error: 'No files uploaded' });
    const hint = req.body.broker || 'auto';
    // Archive the current holdings before overwriting, so prior state is retrievable.
    let backup = null;
    try { backup = backupDb('pre-import'); } catch (e) { console.error('backup failed', e.message); }
    const results = [];
    for (const f of req.files) {
      try {
        const r = await importFile(f.path, hint);
        results.push({ file: f.originalname, ...r });
      } catch (e) {
        results.push({ file: f.originalname, error: e.message });
      } finally {
        fs.unlink(f.path, () => {}); // never retain the raw upload
      }
    }
    res.json({ results, backup });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

api.get('/holdings', (_req, res) => {
  res.json({ holdings: getHoldings.all(), lastRefresh: getLastRefresh(), markers: MARKER_NAMES });
});

api.get('/summary', (_req, res) => {
  const holdings = getHoldings.all();
  const agg = (rows) => {
    const invested = rows.reduce((a, h) => a + (h.invested_value || 0), 0);
    const current = rows.reduce((a, h) => a + (h.current_value || 0), 0);
    const pnl = current - invested;
    return { invested, current, pnl, pnlPct: invested ? (pnl / invested) * 100 : 0, count: rows.length };
  };
  const byKey = (key) => {
    const map = {};
    for (const h of holdings) {
      const k = h[key] || 'Unknown';
      (map[k] ||= []).push(h);
    }
    return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, agg(v)]));
  };
  res.json({
    total: agg(holdings),
    byType: byKey('type'),
    byBroker: byKey('broker'),
    byCategory: byKey('category'),
    brokerSummaries: getBrokerSummaries.all(),
    reconciliation: reconcile(),
    lastRefresh: getLastRefresh(),
  });
});

api.get('/history', (_req, res) => {
  res.json({ series: getValueSeries.all() });
});

api.post('/refresh', async (_req, res) => {
  try {
    const result = await refreshPrices();
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

api.get('/reconcile', (_req, res) => res.json({ rows: reconcile() }));

api.get('/news', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 60, 120);
    res.json(await getNews({ limit }));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Per-holding news via Google News search + triangulation.
api.get('/holdings/:id/news', async (req, res) => {
  try {
    res.json(await getHoldingNews(req.params.id, { limit: 25 }));
  } catch (e) {
    res.status(e.message === 'Holding not found' ? 404 : 500).json({ error: e.message });
  }
});

// Holdings that need manual AMFI match review (low confidence / unmatched MFs).
api.get('/matches/review', (_req, res) => {
  const rows = getHoldings.all().filter(
    (h) => h.type === 'mutual_fund' && h.broker === 'groww' &&
      (!h.match_confirmed || (h.match_confidence ?? 0) < 0.6)
  );
  res.json({ rows });
});

// Get candidate AMFI schemes for a holding (for the correction UI).
api.get('/matches/:id/candidates', async (req, res) => {
  const h = getHoldingById.get(Number(req.params.id));
  if (!h) return res.status(404).json({ error: 'Holding not found' });
  const m = await matchScheme(h.instrument_name, h.amc);
  res.json({ holding: h, alternatives: m.alternatives });
});

// Confirm / correct a match. Body: { scheme_code, scheme_name, isin, confidence? }
api.post('/matches/:id/confirm', (req, res) => {
  const h = getHoldingById.get(Number(req.params.id));
  if (!h) return res.status(404).json({ error: 'Holding not found' });
  const { scheme_code, scheme_name, isin, confidence } = req.body || {};
  updateHoldingMatch.run({
    id: h.id,
    matched_scheme_code: scheme_code ?? h.matched_scheme_code,
    matched_scheme_name: scheme_name ?? h.matched_scheme_name,
    match_confidence: confidence ?? 1,
    isin: isin ?? null,
    match_confirmed: 1,
  });
  res.json({ ok: true });
});

// ---- other (non-market) assets ----
api.get('/other-assets', (_req, res) => res.json({ assets: listOtherAssets.all() }));

api.post('/other-assets', (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.asset_class || b.current_value == null) {
    return res.status(400).json({ error: 'name, asset_class and current_value are required' });
  }
  const info = createOtherAsset(b);
  res.json({ id: info.lastInsertRowid });
});

api.put('/other-assets/:id', (req, res) => {
  const b = req.body || {};
  updateOtherAsset.run({
    id: Number(req.params.id),
    name: b.name, asset_class: b.asset_class, account_ref: b.account_ref ?? null,
    invested_value: b.invested_value ?? null, current_value: b.current_value,
    as_of_date: b.as_of_date ?? null, notes: b.notes ?? null,
  });
  res.json({ ok: true });
});

api.delete('/other-assets/:id', (req, res) => {
  deleteOtherAsset.run(Number(req.params.id));
  res.json({ ok: true });
});

app.use('/api', api);

// ---------- static client ----------
const CLIENT_DIST = path.join(ROOT, 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
} else {
  app.get('/', (_req, res) =>
    res.send('<h2>Backend running.</h2><p>Build the client: <code>npm --prefix client install && npm --prefix client run build</code>, or run <code>npm run client:dev</code> for hot reload.</p>'));
}

// Optional once-daily auto-refresh (only if data exists).
const AUTO = process.env.AUTO_REFRESH === '1';
if (AUTO) {
  setInterval(async () => {
    try {
      if (getHoldings.all().length) { await refreshPrices(); console.log('[auto] prices refreshed'); }
    } catch (e) { console.error('[auto] refresh failed', e.message); }
  }, 24 * 60 * 60 * 1000);
}

// Apply portfolio markers from data/markers.json (if present) to imported holdings.
try { reapplyMarkers(markerForSymbol); } catch (e) { console.error('marker apply failed', e.message); }

const PORT = process.env.PORT || 4173;
app.listen(PORT, '127.0.0.1', () => {
  console.log(`Investment dashboard running at http://127.0.0.1:${PORT}`);
  if (!fs.existsSync(CLIENT_DIST)) console.log('(client not built yet — see message at /)');
});

export default app;
