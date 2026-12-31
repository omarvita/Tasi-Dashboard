// P1 of misses_tests_prereg.md: a PEG that cannot be measured is left out (null) instead of 50.
(function () { const o = scorePEGFor; window.scorePEGFor = function (d) { const r = o(d); return r && r.peg == null ? { ...r, score: null } : r; }; })();
