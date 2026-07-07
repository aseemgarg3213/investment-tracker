import YahooFinanceMod from 'yahoo-finance2';

const YahooFinance = YahooFinanceMod.default || YahooFinanceMod;
const yf = new YahooFinance({ suppressNotices: ['yahooSurvey', 'ripHistorical'] });

// Fetch latest prices for a list of NSE tickers (e.g. "INFY.NS").
// Returns Map<ticker, { price, currency, longName }>. Never throws; missing tickers omitted.
export async function fetchEquityPrices(tickers) {
  const out = new Map();
  const unique = [...new Set(tickers.filter(Boolean))];
  if (!unique.length) return out;

  // Query in chunks to stay friendly to the free endpoint.
  const CHUNK = 25;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const batch = unique.slice(i, i + CHUNK);
    try {
      const res = await yf.quote(batch);
      const arr = Array.isArray(res) ? res : [res];
      for (const q of arr) {
        const price = q.regularMarketPrice ?? q.postMarketPrice ?? q.preMarketPrice;
        if (q.symbol && price != null) out.set(q.symbol, { price, currency: q.currency, longName: q.longName || q.shortName || null });
      }
    } catch {
      // Try one-by-one so a single bad ticker doesn't sink the batch.
      for (const t of batch) {
        try {
          const q = await yf.quote(t);
          const price = q?.regularMarketPrice;
          if (q?.symbol && price != null) out.set(q.symbol, { price, currency: q.currency, longName: q.longName || q.shortName || null });
        } catch { /* leave missing -> last-known retained */ }
      }
    }
  }
  return out;
}
