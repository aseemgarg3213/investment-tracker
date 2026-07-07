import xlsx from 'xlsx';
import { num, str, sheetToMatrix, findHeaderRow, columnIndex, col, isDataRow } from './common.js';

// Groww embeds the statement date as "HOLDINGS AS ON YYYY-MM-DD".
function readStatementDate(matrix) {
  for (const row of matrix) {
    for (const cell of row || []) {
      const s = str(cell);
      if (s && /as on/i.test(s)) {
        const m = s.match(/(\d{4}-\d{2}-\d{2})/);
        if (m) return m[1];
      }
    }
  }
  return null;
}

// Read the HOLDING SUMMARY block: a label row followed by a value row.
// Labels: Total Investments | Current Portfolio Value | Profit/Loss | Profit/Loss % | XIRR
function readSummary(matrix, headerRowIdx, statementDate) {
  for (let i = 0; i < headerRowIdx; i++) {
    const row = (matrix[i] || []).map((c) => str(c));
    if (!row.length) continue;
    const lower = row.map((c) => (c ? c.toLowerCase() : ''));
    const idxInvested = lower.findIndex((c) => c.includes('total investment'));
    const idxCurrent = lower.findIndex((c) => c.includes('current portfolio value'));
    if (idxInvested !== -1 && idxCurrent !== -1) {
      const valRow = matrix[i + 1] || [];
      const idxPnl = lower.findIndex((c) => c === 'profit/loss');
      const idxPct = lower.findIndex((c) => c.includes('profit/loss %') || c.includes('profit/loss%'));
      const idxXirr = lower.findIndex((c) => c.includes('xirr'));
      return {
        broker: 'groww',
        type: 'mutual_fund',
        invested_value: num(valRow[idxInvested]),
        current_value: num(valRow[idxCurrent]),
        pnl: idxPnl !== -1 ? num(valRow[idxPnl]) : null,
        pnl_pct: idxPct !== -1 ? num(valRow[idxPct]) : null,
        xirr: idxXirr !== -1 ? num(valRow[idxXirr]) : null,
        statement_date: statementDate,
      };
    }
  }
  return null;
}

export function parseGroww(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true });
  // Groww exports a single "Holdings" sheet (fall back to first sheet).
  const sheetName = wb.SheetNames.find((n) => /holding/i.test(n)) || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const matrix = sheetToMatrix(ws);

  const headerRowIdx = findHeaderRow(matrix, ['scheme name']);
  if (headerRowIdx === -1) return { holdings: [], summaries: [] };

  const statementDate = readStatementDate(matrix);

  const summary = readSummary(matrix, headerRowIdx, statementDate);
  const colMap = columnIndex(matrix[headerRowIdx]);

  const cScheme = col(colMap, 'scheme name');
  const cAmc = col(colMap, 'amc');
  const cCategory = col(colMap, 'category');
  const cSub = col(colMap, 'sub-category', 'sub category', 'subcategory');
  const cUnits = col(colMap, 'units');
  const cInvested = col(colMap, 'invested value');
  const cCurrent = col(colMap, 'current value');
  const cReturns = col(colMap, 'returns');
  const cXirr = col(colMap, 'xirr');

  // Groww lists the same scheme once per folio. Aggregate by (scheme + AMC) so
  // duplicates don't collide on a shared ISIN after matching, and so the table
  // shows total exposure per fund. Totals still reconcile with the summary block.
  const byScheme = new Map();
  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i] || [];
    if (!isDataRow(row, cScheme)) continue;
    const name = str(row[cScheme]);
    if (!name || name.toLowerCase() === 'scheme name') continue;

    const amc = str(row[cAmc]);
    const units = num(row[cUnits]) ?? 0;
    const invested = num(row[cInvested]) ?? 0;
    const current = num(row[cCurrent]) ?? 0;
    // Groww gives Returns (absolute P&L) directly; fall back to current-invested.
    const pnl = num(row[cReturns]) ?? current - invested;
    const xirr = num(row[cXirr]);

    const key = `${name}__${amc || ''}`;
    const agg = byScheme.get(key);
    if (agg) {
      agg.quantity += units;
      agg.invested_value += invested;
      agg.current_value += current;
      agg.pnl += pnl;
      if (xirr != null) { agg._xirrWeightSum += xirr * invested; agg._xirrInvested += invested; }
    } else {
      byScheme.set(key, {
        instrument_name: name,
        isin: null, // Groww has no ISIN; resolved later via AMFI fuzzy match
        type: 'mutual_fund',
        category: str(row[cCategory]),
        sub_category: cSub !== -1 ? str(row[cSub]) : null,
        amc,
        ticker: null,
        quantity: units,
        avg_price: null,
        invested_value: invested,
        current_value: current,
        pnl,
        xirr,
        broker: 'groww',
        last_price: null,
        last_price_source: 'broker',
        last_price_at: null,
        _xirrWeightSum: xirr != null ? xirr * invested : 0,
        _xirrInvested: xirr != null ? invested : 0,
      });
    }
  }

  const holdings = [...byScheme.values()].map((h) => {
    h.avg_price = h.quantity ? h.invested_value / h.quantity : null;
    h.last_price = h.quantity ? h.current_value / h.quantity : null;
    h.xirr = h._xirrInvested ? h._xirrWeightSum / h._xirrInvested : h.xirr;
    delete h._xirrWeightSum; delete h._xirrInvested;
    return h;
  });

  return { holdings, summaries: summary ? [summary] : [] };
}
