// One-off data collector for the gold study (2026-12-22): ran on a GitHub runner (workflow gold-data.yml, removed afterwards — see commit 738f71e; the
// sandbox reaches none of these hosts) and writes
// scripts/lab/gold_macro.json — public monthly series only. Each source may fail on its own; the log says what arrived.
//   { fetched, wb: { gold, silver, platinum, oil: [[ym, v]] }, usdNeer / usdReer: [[ym, v]] (BIS narrow, monthly average), ff: [[ym, %]] (BIS US policy
//     rate, month end), real10: [[ym, %]] (US Treasury 10-year real yield, month end), cot: [[date, ncLong, ncShort, oi]] (CFTC legacy, gold futures, weekly) }
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36' }, out = { fetched: new Date().toISOString() };
const get = async (u, h = {}) => { const r = await fetch(u, { headers: { ...UA, ...h }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; };
const step = async (n, f) => { try { const v = await f(); console.log(`✓ ${n}: ${v}`); } catch (e) { console.log(`✗ ${n}: ${e.message}`); } };
const csv = t => t.split(/\r?\n/).filter(Boolean).map(l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(x => x.replace(/,$/, '').replace(/^"|"$/g, '')));
await step('World Bank commodity prices', async () => {
  const page = await (await get('https://www.worldbank.org/en/research/commodity-markets')).text().catch(() => '');
  const urls = [...new Set([...(page.match(/https?:[^"' ]+CMO-Historical-Data-Monthly\.xlsx/g) || []), 'https://thedocs.worldbank.org/en/doc/18675f1d1639c7a34d463f59263ba0a2-0050012025/related/CMO-Historical-Data-Monthly.xlsx', 'https://thedocs.worldbank.org/en/doc/5d903e848db1d1b83e0ec8f744e55570-0350012021/related/CMO-Historical-Data-Monthly.xlsx'])];
  const { default: X } = await import('xlsx'); let err = null;
  for (const u of urls) try { const wb = X.read(Buffer.from(await (await get(u)).arrayBuffer())); const rows = X.utils.sheet_to_json(wb.Sheets['Monthly Prices'], { header: 1 });
    const h = rows.findIndex(r => r.some(c => /^Gold/i.test(String(c)))), col = re => rows[h].findIndex(c => re.test(String(c))), C = { gold: col(/^Gold/i), silver: col(/^Silver/i), platinum: col(/^Platinum/i), oil: col(/^Crude oil, average/i) }; out.wb = {};
    for (const [k, c] of Object.entries(C)) out.wb[k] = rows.filter(r => /^\d{4}M\d{2}$/.test(String(r[0])) && Number(r[c]) > 0).map(r => [r[0].replace('M', '-'), +Number(r[c]).toFixed(3)]);
    return `${u.slice(-60)} gold ${out.wb.gold[0]} → ${out.wb.gold.at(-1)}, silver ${out.wb.silver.length}, platinum ${out.wb.platinum.length}`; } catch (e) { err = e; }
  throw err || new Error('no url'); });
const bis = async (flow, key, start) => { const t = await (await get(`https://stats.bis.org/api/v2/data/dataflow/BIS/${flow}/1.0/${key}?startPeriod=${start}&format=csv`, { Accept: 'text/csv' })).text(), r = csv(t), p = r[0].indexOf('TIME_PERIOD'), v = r[0].indexOf('OBS_VALUE'); return r.slice(1).filter(x => x[v] !== '' && Number.isFinite(+x[v])).map(x => [x[p], +x[v]]); };
await step('BIS US dollar effective exchange rate (narrow, nominal)', async () => { out.usdNeer = await bis('WS_EER', 'M.N.N.US', '1964-01'); return `${out.usdNeer.length} · ${out.usdNeer[0]} → ${out.usdNeer.at(-1)}`; });
await step('BIS US dollar effective exchange rate (narrow, real)', async () => { out.usdReer = await bis('WS_EER', 'M.R.N.US', '1964-01'); return `${out.usdReer.length} · ${out.usdReer.at(-1)}`; });
await step('BIS US policy rate', async () => { out.ff = await bis('WS_CBPOL', 'M.US', '1954-01'); return `${out.ff.length} · ${out.ff[0]} → ${out.ff.at(-1)}`; });
await step('US Treasury 10-year real yield', async () => { const m = new Map(); for (let y = 2003; y <= new Date().getUTCFullYear(); y++) { const r = csv(await (await get(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_real_yield_curve&field_tdr_date_value=${y}&page&_format=csv`)).text()), c = r[0].findIndex(x => /10 ?YR/i.test(x)); for (const x of r.slice(1)) { const [mm, dd, yy] = x[0].split('/'); if (!(+x[c] || +x[c] === 0) || !yy) continue; const k = `${yy}-${mm}`, d = +dd; if (!m.has(k) || m.get(k)[0] < d) m.set(k, [d, +x[c]]); } } out.real10 = [...m].sort().map(([k, v]) => [k, v[1]]); return `${out.real10.length} · ${out.real10[0]} → ${out.real10.at(-1)}`; });
await step('CFTC gold futures positions', async () => { const rows = new Map(), Y = new Date().getUTCFullYear(), add = t => { const r = csv(t), H = r[0], ix = re => H.findIndex(x => re.test(x)), d = ix(/As of Date in Form YYYY-MM-DD/i), n = ix(/Market and Exchange Names/i), oi = ix(/^Open Interest \(All\)/i), l = ix(/Noncommercial Positions-Long \(All\)/i), s = ix(/Noncommercial Positions-Short \(All\)/i); for (const x of r.slice(1)) if (/^GOLD - COMMODITY EXCHANGE/i.test(x[n])) rows.set(x[d], [x[d], +x[l], +x[s], +x[oi]]); };
  for (const u of ['https://www.cftc.gov/files/dea/history/deacot1986_2016.zip', ...Array.from({ length: Y - 2016 }, (_, i) => `https://www.cftc.gov/files/dea/history/deacot${2017 + i}.zip`)]) try { writeFileSync('/tmp/c.zip', Buffer.from(await (await get(u)).arrayBuffer())); add(execSync('unzip -p /tmp/c.zip', { maxBuffer: 1 << 30 }).toString()); } catch (e) { console.log('  ' + u.slice(-24) + ' ' + e.message.slice(0, 90)); }
  out.cot = [...rows.values()].filter(x => x[3] > 0).sort((a, b) => a[0].localeCompare(b[0])); return `${out.cot.length} weeks · ${out.cot[0]} → ${out.cot.at(-1)}`; });
writeFileSync('scripts/lab/gold_macro.json', JSON.stringify(out)); console.log('wrote', Math.round(JSON.stringify(out).length / 1024), 'KB');
