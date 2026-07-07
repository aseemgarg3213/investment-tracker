// Shared text-clustering + triangulation helpers used by both the global news
// feed and per-holding Google News search.

const TITLE_STOP = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'as', 'at',
  'is', 'are', 'be', 'with', 'by', 'from', 'up', 'down', 'after', 'over',
  'stocks', 'stock', 'shares', 'share', 'market', 'markets', 'sensex', 'nifty',
  'today', 'live', 'news', 'update', 'updates', 'rs', 'cr', 'crore',
]);

export function tokens(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !TITLE_STOP.has(t));
}

export function dice(a, b) {
  const sa = new Set(a), sb = new Set(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  return (2 * inter) / (sa.size + sb.size);
}

// Cluster items ({title,...}) by title similarity into event groups.
export function clusterByEvent(items, threshold = 0.42) {
  const withTokens = items.map((it) => ({ ...it, _tok: tokens(it.title) }));
  const clusters = [];
  for (const it of withTokens) {
    if (!it._tok.length) continue;
    let placed = false;
    for (const c of clusters) {
      if (dice(it._tok, c._tok) >= threshold) {
        c.items.push(it);
        c._tok = [...new Set([...c._tok, ...it._tok])];
        placed = true;
        break;
      }
    }
    if (!placed) clusters.push({ _tok: [...it._tok], items: [it] });
  }
  return clusters;
}

// Reduce a cluster to a display object with distinct sources + representative item.
export function summarizeCluster(cluster) {
  const distinctSources = [...new Set(cluster.items.map((i) => i.source).filter(Boolean))];
  const rep = cluster.items.slice().sort((a, b) =>
    new Date(b.pubDate || 0) - new Date(a.pubDate || 0))[0];
  return {
    title: rep.title,
    snippet: rep.snippet || '',
    pubDate: rep.pubDate || null,
    sourceCount: distinctSources.length,
    sources: cluster.items
      .filter((i, idx, arr) => arr.findIndex((x) => x.source === i.source) === idx)
      .map((i) => ({ name: i.source, link: i.link })),
    items: cluster.items,
  };
}
