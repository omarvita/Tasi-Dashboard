// TEMPORARY probe v2 (removed after use): decode the quarterly series of the two sources that answered.
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; tasi-dashboard-probe)', Accept: 'application/json' };
const get = async u => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); return { status: r.status, txt: await r.text() }; };
for (const u of ['https://api.worldbank.org/v2/country/SAU/indicator/NYGDPMKTPSACN?source=15&frequency=Q&format=json&per_page=400',
                 'https://api.worldbank.org/v2/sources/15/country/SAU/series/NYGDPMKTPSACN/time/all?format=json&per_page=400']) {
  try { const { status, txt } = await get(u); console.log(`\n### WB ${u}\n${status} ${txt.length}`);
    try { const j = JSON.parse(txt); const rows = Array.isArray(j) ? j[1] : (j.source && j.source[0] && j.source[0].data) || j;
      const flat = (Array.isArray(rows) ? rows : []).map(r => [r.date || (r.variable && r.variable.find(v => v.concept === 'Time')?.id), r.value]).filter(x => x[1] != null);
      console.log('points', flat.length, 'first', JSON.stringify(flat.slice(-3)), 'latest', JSON.stringify(flat.slice(0, 8)));
    } catch (e) { console.log(txt.slice(0, 400)); } } catch (e) { console.log('ERR', e.message); }
}
try {
  const { status, txt } = await get('https://api.imf.org/external/sdmx/2.1/data/QNEA/SAU..?startPeriod=2023');
  console.log(`\n### IMF QNEA SAU\n${status} ${txt.length}`);
  const j = JSON.parse(txt), st = j.structure || (j.data && j.data.structure), ds = (j.dataSets || (j.data && j.data.dataSets))[0];
  const sd = st.dimensions.series, od = st.dimensions.observation[0].values.map(v => v.id);
  console.log('series dims:', sd.map(d => d.id + '=[' + d.values.map(v => v.id + ':' + (v.name || '')).join(', ') + ']').join(' || ').slice(0, 3000));
  for (const [k, s] of Object.entries(ds.series)) {
    const idx = k.split(':').map(Number), label = idx.map((i, n) => sd[n].values[i].id).join('.');
    const obs = Object.entries(s.observations || {}).map(([t, v]) => [od[+t], v[0]]).sort();
    console.log(label, '→', obs.length, 'obs, last:', JSON.stringify(obs.slice(-5)));
  }
} catch (e) { console.log('IMF ERR', e.message); }
