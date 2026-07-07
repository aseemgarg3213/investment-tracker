import xlsx from 'xlsx';
import { num, str, sheetToMatrix, findHeaderRow, columnIndex, col, isDataRow } from './common.js';

// Zerodha "Instrument Type" for MFs arrives as "{Debt - Medium Duration true}".
// Strip the braces and trailing boolean to get a clean category.
// Zerodha appends a trading-series suffix to some symbols (e.g. "GOLDBETA-E",
// "SILVERIETF-E"). Strip a trailing "-<1-2 alnum>" to get the NSE ticker.
function toNseTicker(symbol) {
  return symbol.replace(/-[A-Z0-9]{1,2}$/i, '');
}

function cleanInstrumentType(v) {
  const s = str(v);
  if (!s) return null;
  return s.replace(/^\{/, '').replace(/\}$/, '').replace(/\s+(true|false)\s*$/i, '').trim() || null;
}

// Read the summary block (Invested Value / Present Value / Unrealized P&L / Pct)
// that sits above the table. Values are in the column to the right of the label.
function readSummary(matrix, headerRowIdx, statementDate) {
  const out = { invested_value: null, current_value: null, pnl: null, pnl_pct: null, statement_date: statementDate };
  for (let i = 0; i < headerRowIdx; i++) {
    const row = matrix[i] || [];
    for (let j = 0; j < row.length; j++) {
      const label = str(row[j]);
      if (!label) continue;
      const l = label.toLowerCase();
      const valCell = row[j + 1];
      if (l === 'invested value') out.invested_value = num(valCell);
      else if (l === 'present value') out.current_value = num(valCell);
      else if (l === 'unrealized p&l') out.pnl = num(valCell);
      else if (l.startsWith('unrealized p&l pct')) out.pnl_pct = num(valCell);
    }
  }
  return out;
}

function readStatementDate(matrix) {
  for (const row of matrix) {
    for (const cell of row || []) {
      const s = str(cell);
      if (s && /Holdings Statement as on/i.test(s)) {
        const m = s.match(/(\d{4}-\d{2}-\d{2})/);
        if (m) return m[1];
      }
    }
  }
  return null;
}

function parseSheet(ws, kind) {
  // kind: 'equity' | 'mutual_fund'
  const matrix = sheetToMatrix(ws);
  const headerRowIdx = findHeaderRow(matrix, ['symbol', 'isin']);
  if (headerRowIdx === -1) return { holdings: [], summary: null };

  const headerRow = matrix[headerRowIdx];
  const colMap = columnIndex(headerRow);

  const cSymbol = col(colMap, 'symbol');
  const cIsin = col(colMap, 'isin');
  const cSector = kind === 'equity' ? col(colMap, 'sector') : col(colMap, 'instrument type');
  const cQty = col(colMap, 'quantity available');
  const cAvg = col(colMap, 'average price');
  const cPrev = col(colMap, 'previous closing price');

  const statementDate = readStatementDate(matrix);
  const summary = readSummary(matrix, headerRowIdx, statementDate);

  const holdings = [];
  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i] || [];
    if (!isDataRow(row, cSymbol)) continue;
    const symbol = str(row[cSymbol]);
    if (!symbol || symbol.toLowerCase() === 'symbol') continue;

    const qty = num(row[cQty]);
    const avg = num(row[cAvg]);
    const prev = num(row[cPrev]);
    if (qty === null || qty === 0) continue;

    const invested = avg != null ? qty * avg : null;
    // Zerodha gives no current value; use last-known previous close until a live fetch updates it.
    const current = prev != null ? qty * prev : invested;
    const pnl = current != null && invested != null ? current - invested : 0;

    holdings.push({
      instrument_name: symbol,
      isin: str(row[cIsin]),
      type: kind,
      category: kind === 'equity' ? str(row[cSector]) : cleanInstrumentType(row[cSector]),
      sub_category: null,
      amc: null,
      ticker: kind === 'equity' ? `${toNseTicker(symbol)}.NS` : null,
      quantity: qty,
      avg_price: avg,
      invested_value: invested ?? 0,
      current_value: current ?? 0,
      pnl,
      xirr: null,
      broker: 'zerodha',
      last_price: prev,
      last_price_source: 'broker',
      last_price_at: statementDate ? new Date(statementDate).toISOString() : null,
    });
  }
  return { holdings, summary };
}

export function parseZerodha(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true });
  const result = { holdings: [], summaries: [], statementDate: null };

  const sheetByName = (re) => wb.SheetNames.find((n) => re.test(n));
  const equitySheet = sheetByName(/equity/i);
  const mfSheet = sheetByName(/mutual/i);

  if (equitySheet) {
    const { holdings, summary } = parseSheet(wb.Sheets[equitySheet], 'equity');
    result.holdings.push(...holdings);
    if (summary) result.summaries.push({ broker: 'zerodha', type: 'equity', ...summary, xirr: null });
    if (summary?.statement_date) result.statementDate = summary.statement_date;
  }
  if (mfSheet) {
    const { holdings, summary } = parseSheet(wb.Sheets[mfSheet], 'mutual_fund');
    result.holdings.push(...holdings);
    if (summary) result.summaries.push({ broker: 'zerodha', type: 'mutual_fund', ...summary, xirr: null });
    if (summary?.statement_date) result.statementDate = summary.statement_date;
  }

  return result;
}
