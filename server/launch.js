// Launcher: starts the server with Node's --use-system-ca flag when supported.
//
// Why: in corporate-proxy environments (e.g. Zscaler) outbound TLS is intercepted
// with a custom CA that lives in the OS trust store but NOT in Node's bundled CA
// list. Without --use-system-ca, fetches to some hosts (notably news.google.com)
// fail with "unable to get local issuer certificate". The flag must be passed at
// process start, so we re-exec index.js with it. On Node versions that don't
// support the flag (added in 22.15 / 23.2) we start normally and the per-holding
// web search transparently falls back to the credible RSS feeds.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const entry = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.js');

const probe = spawnSync(process.execPath, ['--use-system-ca', '-e', ''], { stdio: 'ignore' });
const flags = probe.status === 0 ? ['--use-system-ca'] : [];
if (!flags.length) {
  console.warn('[launch] --use-system-ca not supported on this Node (need 22.15+); ' +
    'per-holding web search may fall back to credible feeds in proxied networks.');
}

const child = spawnSync(process.execPath, [...flags, entry], { stdio: 'inherit' });
process.exit(child.status ?? 0);
