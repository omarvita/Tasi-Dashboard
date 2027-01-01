// B4 of sectors_prereg.md: insurers' book-value target from ROE, as for banks (the flat 1.5 × book otherwise)
(function () { const s = buildDCF.toString(), a = 'if (isBanking && d.roe != null && ke > 0) {'; if (s.split(a).length !== 2) throw new Error('B4 anchor'); window.buildDCF = (0, eval)('(' + s.replace(a, "if ((isBanking || d.sector === 'Insurance') && d.roe != null && ke > 0) {") + ')'); })();
window.__post = X => ({ curves: Object.fromEntries((_btLabRun(Object.assign({}, X, { _real: true })).variants || []).filter(v => /^hold65t200(Main)?$/.test(v.id)).map(v => [v.id, v.curve])) });
