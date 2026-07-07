import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'portfolio.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS holdings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    instrument_name TEXT    NOT NULL,
    isin            TEXT,
    type            TEXT    NOT NULL,          -- equity | mutual_fund
    category        TEXT,                      -- sector (equity) or category (MF)
    sub_category    TEXT,
    amc             TEXT,                       -- mutual funds only
    ticker          TEXT,                       -- resolved equity ticker (e.g. INFY.NS)
    quantity        REAL    NOT NULL,
    avg_price       REAL,
    invested_value  REAL    NOT NULL,
    current_value   REAL    NOT NULL,
    pnl             REAL    NOT NULL,
    xirr            REAL,                        -- Groww only
    broker          TEXT    NOT NULL,           -- groww | zerodha
    -- price refresh metadata
    last_price          REAL,                    -- last fetched unit price / NAV
    last_price_source   TEXT,                    -- amfi | yahoo | broker
    last_price_at       TEXT,                    -- ISO timestamp of last successful fetch
    -- AMFI matching (Groww MFs without ISIN)
    matched_scheme_code TEXT,
    matched_scheme_name TEXT,
    match_confidence    REAL,                    -- 0..1
    match_confirmed     INTEGER DEFAULT 0,       -- user confirmed/corrected
    created_at      TEXT DEFAULT (datetime('now')),
    UNIQUE(broker, type, instrument_name, isin)
  );

  -- one row per holding per refresh; powers the value-over-time line chart
  CREATE TABLE IF NOT EXISTS snapshots (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    taken_at      TEXT NOT NULL,                 -- ISO timestamp
    holding_id    INTEGER NOT NULL,
    broker        TEXT NOT NULL,
    type          TEXT NOT NULL,
    invested_value REAL NOT NULL,
    current_value  REAL NOT NULL,
    pnl            REAL NOT NULL,
    FOREIGN KEY (holding_id) REFERENCES holdings(id) ON DELETE CASCADE
  );

  -- broker-reported summary block, for reconciliation sanity checks
  CREATE TABLE IF NOT EXISTS broker_summaries (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    broker        TEXT NOT NULL,
    type          TEXT,                          -- equity | mutual_fund | all
    invested_value REAL,
    current_value  REAL,
    pnl            REAL,
    pnl_pct        REAL,
    xirr           REAL,
    statement_date TEXT,
    imported_at    TEXT DEFAULT (datetime('now')),
    UNIQUE(broker, type)
  );

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  -- Non-market, manually-tracked assets: EPF, NPS, PPF, FDs, gold, etc.
  -- These have no live price; the user updates current_value periodically.
  CREATE TABLE IF NOT EXISTS other_assets (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    asset_class    TEXT NOT NULL,            -- EPF | NPS | PPF | FD | Gold | Real Estate | Other
    account_ref    TEXT,                      -- e.g. EPF member ID / PRAN (optional)
    invested_value REAL,                       -- nullable; if null, treated as = current (no P&L)
    current_value  REAL NOT NULL,
    as_of_date     TEXT,                       -- statement date for this value
    notes          TEXT,
    created_at     TEXT DEFAULT (datetime('now')),
    updated_at     TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_snap_holding ON snapshots(holding_id);
  CREATE INDEX IF NOT EXISTS idx_snap_taken ON snapshots(taken_at);
`);

// --- lightweight migrations: add columns to existing DBs if missing ---
const existingCols = new Set(db.prepare('PRAGMA table_info(holdings)').all().map((c) => c.name));
for (const [col, decl] of [
  ['long_name', 'TEXT'],
  ['change_7d', 'REAL'],
  ['change_30d', 'REAL'],
  ['marker', 'TEXT'],
]) {
  if (!existingCols.has(col)) db.exec(`ALTER TABLE holdings ADD COLUMN ${col} ${decl}`);
}

export function getMeta(key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : null;
}
export function setMeta(key, value) {
  db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, String(value));
}

const upsertHolding = db.prepare(`
  INSERT INTO holdings
    (instrument_name, isin, type, category, sub_category, amc, ticker,
     quantity, avg_price, invested_value, current_value, pnl, xirr, broker,
     last_price, last_price_source, last_price_at,
     matched_scheme_code, matched_scheme_name, match_confidence, match_confirmed)
  VALUES
    (@instrument_name, @isin, @type, @category, @sub_category, @amc, @ticker,
     @quantity, @avg_price, @invested_value, @current_value, @pnl, @xirr, @broker,
     @last_price, @last_price_source, @last_price_at,
     @matched_scheme_code, @matched_scheme_name, @match_confidence, @match_confirmed)
  ON CONFLICT(broker, type, instrument_name, isin) DO UPDATE SET
     category=excluded.category, sub_category=excluded.sub_category, amc=excluded.amc,
     ticker=excluded.ticker, quantity=excluded.quantity, avg_price=excluded.avg_price,
     invested_value=excluded.invested_value, current_value=excluded.current_value,
     pnl=excluded.pnl, xirr=excluded.xirr
`);

// Replace all holdings for a broker with a fresh import (idempotent re-upload).
export const replaceBrokerHoldings = db.transaction((broker, holdings) => {
  db.prepare('DELETE FROM holdings WHERE broker = ?').run(broker);
  for (const h of holdings) {
    upsertHolding.run({
      instrument_name: h.instrument_name,
      isin: h.isin ?? null,
      type: h.type,
      category: h.category ?? null,
      sub_category: h.sub_category ?? null,
      amc: h.amc ?? null,
      ticker: h.ticker ?? null,
      quantity: h.quantity,
      avg_price: h.avg_price ?? null,
      invested_value: h.invested_value,
      current_value: h.current_value,
      pnl: h.pnl,
      xirr: h.xirr ?? null,
      broker: h.broker,
      last_price: h.last_price ?? null,
      last_price_source: h.last_price_source ?? null,
      last_price_at: h.last_price_at ?? null,
      matched_scheme_code: h.matched_scheme_code ?? null,
      matched_scheme_name: h.matched_scheme_name ?? null,
      match_confidence: h.match_confidence ?? null,
      match_confirmed: h.match_confirmed ?? 0,
    });
  }
});

export const upsertBrokerSummary = db.prepare(`
  INSERT INTO broker_summaries (broker, type, invested_value, current_value, pnl, pnl_pct, xirr, statement_date)
  VALUES (@broker, @type, @invested_value, @current_value, @pnl, @pnl_pct, @xirr, @statement_date)
  ON CONFLICT(broker, type) DO UPDATE SET
    invested_value=excluded.invested_value, current_value=excluded.current_value,
    pnl=excluded.pnl, pnl_pct=excluded.pnl_pct, xirr=excluded.xirr,
    statement_date=excluded.statement_date, imported_at=datetime('now')
`);

export const getHoldings = db.prepare('SELECT * FROM holdings ORDER BY current_value DESC');
export const getHoldingsByBroker = db.prepare('SELECT * FROM holdings WHERE broker = ?');
export const getHoldingById = db.prepare('SELECT * FROM holdings WHERE id = ?');
export const getBrokerSummaries = db.prepare('SELECT * FROM broker_summaries');

export const updateHoldingPrice = db.prepare(`
  UPDATE holdings SET current_value=@current_value, pnl=@pnl,
    last_price=@last_price, last_price_source=@last_price_source, last_price_at=@last_price_at
  WHERE id=@id
`);

// Re-apply portfolio markers from config to all equity holdings (by symbol).
// Runs at startup so markers persist across re-imports and DB resets.
const setMarkerBySymbol = db.prepare('UPDATE holdings SET marker = ? WHERE instrument_name = ? AND type = ?');
export function reapplyMarkers(markerForSymbol) {
  const equities = db.prepare("SELECT id, instrument_name FROM holdings WHERE type = 'equity'").all();
  const tx = db.transaction(() => {
    for (const h of equities) setMarkerBySymbol.run(markerForSymbol(h.instrument_name), h.instrument_name, 'equity');
  });
  tx();
}

export const updateHoldingExtras = db.prepare(`
  UPDATE holdings SET
    long_name = COALESCE(@long_name, long_name),
    change_7d = @change_7d,
    change_30d = @change_30d
  WHERE id = @id
`);

export const updateHoldingMatch = db.prepare(`
  UPDATE holdings SET matched_scheme_code=@matched_scheme_code,
    matched_scheme_name=@matched_scheme_name, match_confidence=@match_confidence,
    isin=COALESCE(@isin, isin), match_confirmed=@match_confirmed
  WHERE id=@id
`);

const insertSnapshot = db.prepare(`
  INSERT INTO snapshots (taken_at, holding_id, broker, type, invested_value, current_value, pnl)
  VALUES (@taken_at, @holding_id, @broker, @type, @invested_value, @current_value, @pnl)
`);

export const writeSnapshot = db.transaction((takenAt) => {
  const holdings = getHoldings.all();
  for (const h of holdings) {
    insertSnapshot.run({
      taken_at: takenAt,
      holding_id: h.id,
      broker: h.broker,
      type: h.type,
      invested_value: h.invested_value,
      current_value: h.current_value,
      pnl: h.pnl,
    });
  }
  return holdings.length;
});

// Portfolio total value per snapshot timestamp (for the line chart).
export const getValueSeries = db.prepare(`
  SELECT taken_at,
         SUM(invested_value) AS invested,
         SUM(current_value)  AS current,
         SUM(pnl)            AS pnl
  FROM snapshots
  GROUP BY taken_at
  ORDER BY taken_at ASC
`);

// ---- other assets (non-market) CRUD ----
export const listOtherAssets = db.prepare('SELECT * FROM other_assets ORDER BY current_value DESC');
const insertOtherAsset = db.prepare(`
  INSERT INTO other_assets (name, asset_class, account_ref, invested_value, current_value, as_of_date, notes)
  VALUES (@name, @asset_class, @account_ref, @invested_value, @current_value, @as_of_date, @notes)
`);
export function createOtherAsset(a) {
  return insertOtherAsset.run({
    name: a.name, asset_class: a.asset_class, account_ref: a.account_ref ?? null,
    invested_value: a.invested_value ?? null, current_value: a.current_value,
    as_of_date: a.as_of_date ?? null, notes: a.notes ?? null,
  });
}
export const updateOtherAsset = db.prepare(`
  UPDATE other_assets SET
    name=@name, asset_class=@asset_class, account_ref=@account_ref,
    invested_value=@invested_value, current_value=@current_value,
    as_of_date=@as_of_date, notes=@notes, updated_at=datetime('now')
  WHERE id=@id
`);
export const deleteOtherAsset = db.prepare('DELETE FROM other_assets WHERE id = ?');

// Back up the entire DB (a consistent file copy) plus a human-readable JSON
// snapshot of holdings/other-assets, into data/backups/. Called before each
// import so the prior state is always retrievable.
export function backupDb(label = 'import') {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  // Flush WAL into the main db file so the plain copy is complete & consistent.
  try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* best effort */ }
  const dbDest = path.join(dir, `portfolio-${ts}-${label}.db`);
  fs.copyFileSync(DB_PATH, dbDest);
  const snapshot = {
    exportedAt: new Date().toISOString(),
    label,
    holdings: getHoldings.all(),
    other_assets: listOtherAssets.all(),
    broker_summaries: getBrokerSummaries.all(),
  };
  const jsonDest = path.join(dir, `holdings-${ts}-${label}.json`);
  fs.writeFileSync(jsonDest, JSON.stringify(snapshot, null, 2));
  return { db: dbDest, json: jsonDest, holdings: snapshot.holdings.length };
}

export default db;
