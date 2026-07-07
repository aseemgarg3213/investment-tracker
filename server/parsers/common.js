import xlsx from 'xlsx';

const NA_VALUES = new Set(['', '-', 'n/a', 'na', 'null', 'none', '—', '–']);

// Coerce a cell that may be a number, a numeric string ("35998.22"),
// a percentage string ("6.11%"), or a junk/NA value into a number or null.
export function num(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (NA_VALUES.has(s.toLowerCase())) return null;
  s = s.replace(/%$/, '').replace(/,/g, '').replace(/[₹$]/g, '').trim();
  if (NA_VALUES.has(s.toLowerCase())) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function str(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (NA_VALUES.has(s.toLowerCase())) return null;
  return s;
}

// Read a sheet into a dense 2D array of rows (1-based logical rows preserved by index).
export function sheetToMatrix(ws) {
  return xlsx.utils.sheet_to_json(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
}

// Find the header row index (0-based) where ALL of the given tokens appear
// (case-insensitive substring match) in the same row. Returns -1 if not found.
export function findHeaderRow(matrix, requiredTokens) {
  const tokens = requiredTokens.map((t) => t.toLowerCase());
  for (let i = 0; i < matrix.length; i++) {
    const cells = (matrix[i] || []).map((c) => (c == null ? '' : String(c).toLowerCase()));
    const joined = cells.join('');
    if (tokens.every((t) => cells.some((c) => c.includes(t)) || joined.includes(t))) {
      return i;
    }
  }
  return -1;
}

// Build a map { normalizedHeaderToken -> columnIndex } from a header row.
export function columnIndex(headerRow) {
  const map = {};
  headerRow.forEach((cell, idx) => {
    if (cell == null) return;
    const key = String(cell).trim().toLowerCase();
    if (key && !(key in map)) map[key] = idx;
  });
  return map;
}

// Look up a column index by trying several candidate header names (exact then includes).
export function col(colMap, ...candidates) {
  for (const c of candidates) {
    const key = c.toLowerCase();
    if (key in colMap) return colMap[key];
  }
  // fall back to substring match
  for (const c of candidates) {
    const key = c.toLowerCase();
    for (const [k, v] of Object.entries(colMap)) {
      if (k.includes(key)) return v;
    }
  }
  return -1;
}

// A row is "real data" if it has a non-empty value in the given anchor column.
export function isDataRow(row, anchorIdx) {
  if (!row) return false;
  const v = row[anchorIdx];
  return str(v) !== null;
}
