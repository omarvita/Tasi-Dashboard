// TEMPORARY probe #2 (removed after use): rate HISTORY for the backtest — BIS SAMA repo (monthly + daily since 2020),
// US 10-year yield history (US Treasury CSV, Yahoo ^TNX, OECD), IMF MFS_IR structure + Saudi series. Public data only.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json,text/csv,*/*' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (tag, url, opt) => {
  try { const res = await fetch(url, { headers: { ...UA, ...((opt && opt.headers) || {}) }, ...(opt || {}), signal: AbortSignal.timeout(30000) });
    const txt = await res.text(); console.log(`### ${tag} HTTP ${res.status} ${txt.length} bytes`); return { status: res.status, txt };
  } catch (e) { console.log(`### ${tag} ERR ${e.message}`); return { status: 0, txt: '' }; }
};
const out = (k, v) => console.log(`@@${k} ${JSON.stringify(v)}`);
// BIS repo: monthly since 2019 + daily change points since 2020
{
  const r = await get('BIS M', 'https://stats.bis.org/api/v1/data/WS_CBPOL/M.SA/all?startPeriod=2019&format=csv');
  if (r.status === 200) out('BIS_M', r.txt.trim().split('\n').slice(1).map(l => { const c = l.split(','); return [c[c.length - 5], +c[c.length - 4]]; }));
  const d = await get('BIS D', 'https://stats.bis.org/api/v1/data/WS_CBPOL/D.SA/all?startPeriod=2020-01-01&format=csv');
  if (d.status === 200) { const rows = d.txt.trim().split('\n').slice(1).map(l => { const c = l.split(','); return [c[c.length - 5], +c[c.length - 4]]; }); const steps = rows.filter((x, i) => i === 0 || x[1] !== rows[i - 1][1]); out('BIS_D_STEPS', steps); out('BIS_D_LAST', rows.slice(-3)); }
}
// US Treasury daily par yield curve CSV (official) — 10-year column, one file per year
for (const y of [2021, 2022, 2023, 2024, 2025, 2026]) {
  const u = `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`;
  const r = await get('UST ' + y, u);
  if (r.status === 200 && r.txt.includes(',')) { const L = r.txt.trim().split('\n'); const h = L[0].split(',').map(s => s.replace(/"/g, '')); const i10 = h.findIndex(x => /^10 Yr$/i.test(x.trim())); console.log('header', h.slice(0, 12).join('|'), 'i10', i10);
    const rows = L.slice(1).map(l => { const c = l.split(','); return [c[0].replace(/"/g, ''), +c[i10]]; }); out('UST_' + y, { n: rows.length, first: rows[rows.length - 1], last: rows[0], monthEnds: rows.filter((x, k) => k === 0 || x[0].slice(0, 2) !== rows[k - 1][0].slice(0, 2)).slice(0, 14) }); }
  await sleep(500);
}
// Yahoo ^TNX monthly history (with backoff)
for (const host of ['query2', 'query1']) {
  let ok = false;
  for (let k = 0; k < 3 && !ok; k++) {
    const r = await get(`Yahoo ${host} ^TNX try ${k}`, `https://${host}.finance.yahoo.com/v8/finance/chart/%5ETNX?range=10y&interval=1mo`);
    if (r.status === 200) { ok = true; try { const j = JSON.parse(r.txt).chart.result[0]; const t = j.timestamp, c = j.indicators.quote[0].close; out('TNX_' + host, t.map((s, i) => [new Date(s * 1000).toISOString().slice(0, 7), c[i]]).slice(-70)); } catch (e) { console.log(r.txt.slice(0, 200)); } }
    else await sleep(4000 * (k + 1));
  }
  if (ok) break;
}
// OECD long-term interest rate, USA monthly
{ const r = await get('OECD USA IRLT', 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_FINMARK,4.0/USA.M.IRLT.PA.....?startPeriod=2021-01&format=csvfilewithlabels'); if (r.status === 200) console.log(r.txt.trim().split('\n').slice(0, 3).join('\n').slice(0, 500)); }
// IMF MFS_IR: dimensions and a wildcard Saudi query
{
  const r = await get('IMF DSD', 'https://api.imf.org/external/sdmx/2.1/datastructure/IMF.STA/DSD_MFS_IR?references=codelist', { headers: { Accept: 'application/json' } });
  if (r.status === 200) { try { const j = JSON.parse(r.txt); const ds = j.data.dataStructures[0]; const dims = ds.dataStructureComponents.dimensionList.dimensions.map(x => x.id); console.log('dims', dims.join(',')); out('IMF_DIMS', dims);
      for (const cl of (j.data.codelists || [])) if (/INDICATOR|IR|TYPE/i.test(cl.id)) console.log('codelist', cl.id, (cl.codes || []).slice(0, 60).map(c => c.id + '=' + (c.name || c.names?.en || '')).join(' | ').slice(0, 3000));
      const key = 'SAU' + '.'.repeat(dims.length - 1);
      for (const u of [`https://api.imf.org/external/sdmx/2.1/data/MFS_IR/${key}?startPeriod=2021-01`, `https://api.imf.org/external/sdmx/2.1/data/IMF.STA,MFS_IR/${key}?startPeriod=2021-01`]) {
        const d = await get('IMF data ' + key, u, { headers: { Accept: 'application/json' } });
        if (d.status === 200) { const jj = JSON.parse(d.txt); const st = jj.data?.structures?.[0] || jj.data?.structure; const series = jj.data?.dataSets?.[0]?.series || {};
          const sdims = st?.dimensions?.series || []; const tdim = st?.dimensions?.observation?.[0]?.values || [];
          for (const [sk, s] of Object.entries(series)) { const ids = sk.split(':').map((v, i) => (sdims[i]?.values?.[+v]?.id) || v); const obs = Object.entries(s.observations || {}); const lastO = obs[obs.length - 1];
            console.log('series', ids.join('.'), 'n', obs.length, 'last', lastO ? [tdim[+lastO[0]]?.id, lastO[1][0]] : null); }
          break; }
      }
    } catch (e) { console.log('IMF parse', e.message, r.txt.slice(0, 300)); } }
}
