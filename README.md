# Investment Tracker (Local, Single-User)

A private, self-hosted dashboard to track your investments across **Zerodha** and
**Groww** in one place. You export holdings as Excel from each broker and upload
them; the app parses both into a unified schema, fetches live prices/NAVs from
free public sources, reconciles against each broker's own summary, and charts
your portfolio and net worth.

> **Privacy first.** Everything runs on your machine and persists in a local
> SQLite file. The only outbound calls fetch **public** market data (AMFI, Yahoo
> Finance) and **public** news feeds — your holdings never leave your computer.
> Groww's personal details (Name / Mobile / PAN) are ignored at parse time and
> never stored. The repo ships with **no data**; you populate it with your own files.

## Features

- **Unified holdings** from Zerodha (equity + MF) and Groww (MF), auto-detected on upload.
- **Reconciliation** of parsed totals against each broker's own summary block (sanity check).
- **Live values** — MF/NPS NAVs from AMFI + mfapi, equity prices from NSE via Yahoo Finance, with **7-day / 30-day** change columns.
- **Overview**: net worth (market + non-market assets), asset-class allocation, performance by type/broker, top gainers/losers, P&L by category, value-over-time.
- **Other Assets** tab for non-market holdings (EPF, PPF, FDs, gold, etc.) with add/edit/delete.
- **Portfolio markers** — tag stocks into named portfolios and see each stock's share + combined performance (see below).
- **Triangulated news** — global feed + per-holding web search, showing only stories corroborated by ≥2 credible sources, ranked by your exposure.
- **AMFI fuzzy-matching** for Groww funds (no ISIN), with a manual review/correct UI.
- **Auto-backup** — every import archives the prior state to `data/backups/` (DB copy + JSON) so nothing is ever lost.

## Setup & run

Requirements: **Node.js 20+** (Node 22.15+ recommended — see proxy note below).

```bash
git clone https://github.com/<your-username>/investment-tracker.git
cd investment-tracker

# 1. Install backend + client deps and build the UI
npm run setup          # = npm install && npm --prefix client install && npm --prefix client run build

# 2. Start the app
npm start              # serves UI + API at http://127.0.0.1:4173
```

Open **http://localhost:4173** and upload your broker Excel files from the **Data & Matches** tab.

> **Corporate networks (proxy/Zscaler):** `npm start` runs through `server/launch.js`,
> which starts Node with `--use-system-ca` when supported (Node 22.15+). This makes
> outbound HTTPS (notably the per-holding Google News search) trust your OS/proxy CA
> store, avoiding "unable to get local issuer certificate" errors. On older Node the
> per-holding web search transparently falls back to the credible RSS feeds.

### Development (hot-reload UI)

```bash
npm start                 # terminal 1 — backend on :4173
npm run client:dev        # terminal 2 — Vite dev server on :5173 (proxies /api)
```

## How to use

1. **Data & Matches → drop files.** Upload the Zerodha workbook (Equity + Mutual
   Funds + Combined sheets) and/or the Groww `Holdings_Statement_*.xlsx`. Broker
   is auto-detected; re-uploading replaces that broker's holdings (idempotent).
2. **Check reconciliation** — parsed totals vs each broker's summary block. Rows should read **OK** (< 0.5% drift).
3. **Refresh prices** (top-right) — MFs from AMFI NAV, equities from Yahoo, plus 7D/30D changes. A snapshot is saved each time to build the trend line.
4. **Overview / Holdings / Other Assets / News** — filter by type, broker, category, portfolio, or search.

## Portfolio markers (optional)

Tag stocks into named portfolios to see each stock's share of that portfolio and
its combined performance. Markers are personal, so they live in **`data/markers.json`**
(gitignored). Create it as a map of portfolio name → NSE symbols:

```json
{
  "My Growth Picks": ["INFY", "TCS", "HDFCBANK"],
  "Core Portfolio":  ["ITC", "RELIANCE", "LT"]
}
```

Restart the app (or re-import) and the tags apply automatically. A **Portfolio %**
column and a portfolio filter appear in Holdings/Overview.

## AMFI name-matching for Groww funds

Groww exports **no ISIN**, so funds are matched to AMFI by name in three steps:
scope candidates to the fund's **AMC**, keep only **Direct + Growth** plans, then
score by **token-set (Dice) similarity** on a normalized name. High-confidence
matches (≥ 0.85) auto-confirm; anything below 0.6 is surfaced in **Data & Matches
→ AMFI match review**, where you pick the right scheme from ranked candidates.

## News: triangulation & exposure ranking (and limits)

Headlines from credible business-news feeds are clustered by title similarity; a
story is shown as **verified** only if **≥ 2 independent sources** corroborate it.
Each story is ranked by your **exposure** (equities matched by symbol/name, funds
by AMC). **Limitations:** AMC-name matching can over-match (e.g. "HDFC Bank" news
maps to HDFC *funds*); symbol matching can miss company-name-only mentions;
clustering is title-similarity based.

## Data sources

| Data | Source | Cadence |
|------|--------|---------|
| MF / NPS NAV | AMFI `NAVAll.txt`, mfapi.in | once/day (cached) |
| Equity price & history | Yahoo Finance (`SYMBOL.NS`, NSE) | on-demand |
| News | Business-news RSS + Google News search | on-demand |

On any fetch failure the app keeps last-known values rather than crashing.

## Project layout

```
investment-tracker/
├── server/
│   ├── index.js         # Express API + serves client build
│   ├── db.js            # SQLite schema, holdings, other-assets, backups
│   ├── import.js        # detect broker, parse + persist, AMFI matching
│   ├── markers.js       # loads portfolio markers from data/markers.json
│   ├── reconcile.js     # parsed totals vs broker summary blocks
│   ├── parsers/         # zerodha.js, groww.js, common.js
│   ├── market/          # amfi.js, matcher.js, equity.js, history.js, refresh.js
│   └── news/            # feeds.js, triangulate.js, holdingNews.js, cluster.js
├── client/              # React + Vite + Tailwind + Recharts
└── data/                # SQLite DB, backups, NAV cache, markers.json (all gitignored)
```

## Disclaimer

This is a personal-use tool, not financial advice. Values depend on the files you
upload and free public data sources, which may be delayed or incomplete. Verify
against your broker before making decisions.

## License

MIT — see [LICENSE](LICENSE).
