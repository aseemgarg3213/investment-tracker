import { getHoldings, getBrokerSummaries } from './db.js';

// Compare parsed holding totals against each broker's own summary block.
// Returns per-(broker,type) rows with the delta and a pass/fail flag.
export function reconcile() {
  const holdings = getHoldings.all();
  const summaries = getBrokerSummaries.all();
  const rows = [];

  for (const s of summaries) {
    const matching = holdings.filter(
      (h) => h.broker === s.broker && (s.type === 'all' || h.type === s.type)
    );
    const parsedInvested = matching.reduce((a, h) => a + (h.invested_value || 0), 0);
    const brokerInvested = s.invested_value ?? 0;
    const diff = parsedInvested - brokerInvested;
    const pct = brokerInvested ? Math.abs(diff) / brokerInvested * 100 : 0;
    rows.push({
      broker: s.broker,
      type: s.type,
      parsedInvested,
      brokerInvested,
      diff,
      diffPct: Number(pct.toFixed(3)),
      // tolerate sub-0.5% drift (rounding from broker avg-price precision)
      ok: pct < 0.5,
      holdingsCount: matching.length,
    });
  }
  return rows;
}
