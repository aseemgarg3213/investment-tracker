import { getHoldings, updateHoldingPrice, updateHoldingExtras, writeSnapshot, setMeta, getMeta } from '../db.js';
import { getNavByIsinIndex } from './amfi.js';
import { fetchEquityPrices } from './equity.js';
import { fetchChanges } from './history.js';

// Refresh current values for all holdings:
//  - mutual funds  -> AMFI NAV (by matched/native ISIN)
//  - equities      -> Yahoo Finance (by ticker)
// On any per-holding failure, keep last-known value. Always writes a snapshot
// afterwards so the value-over-time series advances even on partial success.
export async function refreshPrices() {
  const holdings = getHoldings.all();
  const now = new Date().toISOString();
  const result = {
    at: now,
    mf: { total: 0, updated: 0, failed: 0 },
    equity: { total: 0, updated: 0, failed: 0 },
    errors: [],
  };

  // --- Mutual funds via AMFI ---
  let navIdx = null;
  try {
    navIdx = await getNavByIsinIndex();
  } catch (e) {
    result.errors.push(`AMFI fetch failed: ${e.message}`);
  }

  for (const h of holdings) {
    if (h.type !== 'mutual_fund') continue;
    result.mf.total++;
    const isin = h.isin;
    const nav = navIdx && isin ? navIdx.get(isin) : null;
    if (nav && nav.nav != null && h.quantity) {
      const current = h.quantity * nav.nav;
      updateHoldingPrice.run({
        id: h.id,
        current_value: current,
        pnl: current - h.invested_value,
        last_price: nav.nav,
        last_price_source: 'amfi',
        last_price_at: now,
      });
      result.mf.updated++;
    } else {
      result.mf.failed++; // no ISIN / unmatched / AMFI down -> keep last-known
    }
  }

  // --- Equities via Yahoo ---
  const equities = holdings.filter((h) => h.type === 'equity' && h.ticker);
  result.equity.total = holdings.filter((h) => h.type === 'equity').length;
  let prices = new Map();
  if (equities.length) {
    try {
      prices = await fetchEquityPrices(equities.map((h) => h.ticker));
    } catch (e) {
      result.errors.push(`Equity fetch failed: ${e.message}`);
    }
  }
  const longNameByTicker = new Map();
  for (const h of equities) {
    const p = prices.get(h.ticker);
    if (p && p.price != null && h.quantity) {
      const current = h.quantity * p.price;
      updateHoldingPrice.run({
        id: h.id,
        current_value: current,
        pnl: current - h.invested_value,
        last_price: p.price,
        last_price_source: 'yahoo',
        last_price_at: now,
      });
      if (p.longName) longNameByTicker.set(h.ticker, p.longName);
      result.equity.updated++;
    } else {
      result.equity.failed++; // keep last-known
    }
  }

  // --- 7d / 30d change (equities via Yahoo chart, funds via mfapi.in) ---
  result.changes = { updated: 0, total: holdings.length };
  try {
    // Resolve an AMFI scheme code for each fund: matched code (Groww) or ISIN-derived (Zerodha).
    const codeFor = (h) => h.matched_scheme_code || (navIdx && h.isin ? navIdx.get(h.isin)?.code : null) || null;
    const changes = await fetchChanges(holdings, codeFor);
    for (const h of holdings) {
      const ch = changes.get(h.id) || { change_7d: null, change_30d: null };
      updateHoldingExtras.run({
        id: h.id,
        long_name: h.type === 'equity' ? (longNameByTicker.get(h.ticker) || null) : null,
        change_7d: ch.change_7d,
        change_30d: ch.change_30d,
      });
      if (ch.change_7d != null || ch.change_30d != null) result.changes.updated++;
    }
  } catch (e) {
    result.errors.push(`Change history failed: ${e.message}`);
  }

  // Snapshot the post-refresh state for the history line chart.
  try {
    writeSnapshot(now);
  } catch (e) {
    result.errors.push(`Snapshot failed: ${e.message}`);
  }
  setMeta('last_refresh_at', now);
  return result;
}

export function getLastRefresh() {
  return getMeta('last_refresh_at');
}
