const base = '/api';

async function j(path, opts) {
  const res = await fetch(base + path, opts);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json()).error || msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  summary: () => j('/summary'),
  holdings: () => j('/holdings'),
  history: () => j('/history'),
  reconcile: () => j('/reconcile'),
  news: (limit = 60) => j(`/news?limit=${limit}`),
  holdingNews: (id) => j(`/holdings/${id}/news`),
  refresh: () => j('/refresh', { method: 'POST' }),
  reviewMatches: () => j('/matches/review'),
  candidates: (id) => j(`/matches/${id}/candidates`),
  confirmMatch: (id, body) =>
    j(`/matches/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  otherAssets: () => j('/other-assets'),
  createOtherAsset: (body) =>
    j('/other-assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  updateOtherAsset: (id, body) =>
    j(`/other-assets/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  deleteOtherAsset: (id) => j(`/other-assets/${id}`, { method: 'DELETE' }),
  import: (files, broker = 'auto') => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    fd.append('broker', broker);
    return j('/import', { method: 'POST', body: fd });
  },
};
