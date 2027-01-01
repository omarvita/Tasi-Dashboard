// D of sectors_prereg.md: companies whose sector label does not fit their business
(function () { const L = { 'Financial Services': [1182, 1183, 4081, 4082, 4083, 4280], Petrochemicals: [2060, 2250], Consumer: [2100], Transportation: [4260, 4261], Industrial: [3007], 'Building Materials': [2360, 2040] };
  for (const s in L) for (const c of L[s]) { const d = allData.find(x => x.ticker === c + '.SR'); if (!d) throw new Error('D: ' + c); d.sector = s; } })();
window.__post = X => ({ curves: Object.fromEntries((_btLabRun(Object.assign({}, X, { _real: true })).variants || []).filter(v => /^hold65t200(Main)?$/.test(v.id)).map(v => [v.id, v.curve])) });
