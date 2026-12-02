#!/usr/bin/env node
// TEMPORARY PROBE (branch only): can a GitHub runner reach the statement sources the
// "Retrieve All Financial Statements" button uses (Yahoo/Argaam/Saudi Exchange/Mubasher via CORS proxies)?
// Opens the real page headless WITH network, force-fetches quarterly statements for stocks whose latest
// quarter is behind, and prints before/after dates + per-host response counts. Public data only.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8795;
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname); const f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
});
await new Promise(ok => srv.listen(PORT, '127.0.0.1', ok));
const { chromium } = await import('playwright');
const b = await chromium.launch(); const ctx = await b.newContext();
await ctx.addInitScript(() => localStorage.setItem('tasi_disc', '1'));
const hosts = {};
const p = await ctx.newPage();
p.on('response', r => { try { const u = new URL(r.url()); if (u.hostname === '127.0.0.1') return;
  let tgt = u.hostname; const inner = u.searchParams.get('url') || u.searchParams.get('quest'); if (inner) tgt += ' → ' + new URL(inner).hostname;
  const k = tgt; hosts[k] = hosts[k] || {}; hosts[k][r.status()] = (hosts[k][r.status()] || 0) + 1; } catch (e) {} });
p.on('requestfailed', r => { try { const u = new URL(r.url()); if (u.hostname === '127.0.0.1') return; let tgt = u.hostname; const inner = u.searchParams.get('url') || u.searchParams.get('quest'); if (inner) tgt += ' → ' + new URL(inner).hostname; hosts[tgt] = hosts[tgt] || {}; hosts[tgt].fail = (hosts[tgt].fail || 0) + 1; } catch (e) {} });
await p.goto(`http://127.0.0.1:${PORT}/TASI_Dashboard.html`);
await p.waitForFunction(() => typeof allData !== 'undefined' && allData.filter(d => d.rawTwelveData?.quarterly).length > 150, null, { timeout: 120000 });
await p.waitForTimeout(5000);
for (const k of Object.keys(hosts)) delete hosts[k];
const res = await p.evaluate(async () => {
  const lq = latestExpectedQuarter();
  const behind = allData.filter(d => d.ticker?.endsWith('.SR') && d.rawTwelveData?.quarterly && latestQuarterlyDate(d) < lq);
  const pick = behind.slice(0, 12); const out = [];
  for (const d of pick) {
    const before = latestQuarterlyDate(d); const t0 = Date.now();
    try { await Promise.race([buildFinancials(d, 'quarterly', true), new Promise(r => setTimeout(r, 30000))]); } catch (e) {}
    out.push({ tk: d.ticker, before, after: latestQuarterlyDate(d), s: Math.round((Date.now() - t0) / 1000) });
    await new Promise(r => setTimeout(r, 800));
  }
  return { latestExpected: lq, behindTotal: behind.length, out };
});
console.log('LATEST EXPECTED QUARTER', res.latestExpected, '· stocks behind', res.behindTotal);
for (const r of res.out) console.log(`  ${r.tk.padEnd(8)} ${r.before} → ${r.after}  ${r.after > r.before ? 'UPDATED' : 'no change'} (${r.s}s)`);
console.log('UPDATED', res.out.filter(r => r.after > r.before).length, 'of', res.out.length);
console.log('HOST RESPONSES:'); for (const [h, c] of Object.entries(hosts).sort()) console.log('  ', h, JSON.stringify(c));
await b.close(); srv.close();
