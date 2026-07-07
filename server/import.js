import { parseZerodha } from './parsers/zerodha.js';
import { parseGroww } from './parsers/groww.js';
import { matchScheme, CONFIDENCE_THRESHOLD } from './market/matcher.js';
import { getNavByIsinIndex } from './market/amfi.js';
import { replaceBrokerHoldings, upsertBrokerSummary, reapplyMarkers } from './db.js';
import { markerForSymbol } from './markers.js';
import xlsx from 'xlsx';

// Detect which broker a workbook came from by its sheet names.
export function detectBroker(filePath) {
  const wb = xlsx.readFile(filePath, { bookSheets: true });
  const names = wb.SheetNames.map((n) => n.toLowerCase());
  if (names.some((n) => n.includes('equity')) && names.some((n) => n.includes('mutual'))) {
    return 'zerodha';
  }
  if (names.some((n) => n.includes('holding'))) return 'groww';
  return 'unknown';
}

// Parse + persist a single uploaded file. For Groww, runs AMFI fuzzy matching
// to attach an ISIN/scheme code so NAV refresh works.
export async function importFile(filePath, brokerHint) {
  const broker = brokerHint && brokerHint !== 'auto' ? brokerHint : detectBroker(filePath);
  if (broker === 'zerodha') {
    const { holdings, summaries } = parseZerodha(filePath);
    replaceBrokerHoldings('zerodha', holdings);
    for (const s of summaries) upsertBrokerSummary.run(s);
    // Re-tag equities with portfolio markers (insert above doesn't carry the column).
    reapplyMarkers(markerForSymbol);
    return { broker, count: holdings.length, matched: null };
  }
  if (broker === 'groww') {
    const { holdings, summaries } = parseGroww(filePath);
    // Try to attach ISINs directly from AMFI by exact name later; first fuzzy-match.
    let navIdx = null;
    try { navIdx = await getNavByIsinIndex(); } catch { /* offline: skip */ }

    const matchReport = [];
    for (const h of holdings) {
      try {
        const m = await matchScheme(h.instrument_name, h.amc);
        if (m.scheme) {
          h.matched_scheme_code = m.scheme.code;
          h.matched_scheme_name = m.scheme.name;
          h.match_confidence = m.confidence;
          h.isin = m.scheme.isin1 || h.isin;
          h.match_confirmed = m.confidence >= 0.85 ? 1 : 0; // high confidence auto-confirmed
        }
        matchReport.push({
          name: h.instrument_name,
          amc: h.amc,
          matched: m.scheme ? m.scheme.name : null,
          isin: h.isin,
          confidence: m.confidence,
          needsReview: m.confidence < CONFIDENCE_THRESHOLD,
          alternatives: m.alternatives,
        });
      } catch {
        matchReport.push({ name: h.instrument_name, amc: h.amc, matched: null, confidence: 0, needsReview: true, alternatives: [] });
      }
    }
    replaceBrokerHoldings('groww', holdings);
    for (const s of summaries) upsertBrokerSummary.run(s);
    return {
      broker,
      count: holdings.length,
      matched: matchReport,
      needsReview: matchReport.filter((m) => m.needsReview).length,
    };
  }
  throw new Error('Could not detect broker from file. Expected Zerodha (Equity+Mutual Funds sheets) or Groww (Holdings sheet).');
}
