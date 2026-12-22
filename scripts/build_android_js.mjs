// The Android app runs the SAME alert rules as the dashboard: this puts scripts/lib/signals_diff.mjs + app/alerts_core.mjs into one plain script
// (android/app/src/main/assets/alerts.js, made at build time, not committed) with one entry point the app calls in a JavaScript sandbox:
//   TasiAlerts.run(feedText, prevSnapText, prefsText, logText, nowMs, base) → JSON { first, unsupported, snap, notes: [{ title, body, tag, url }], alerts }
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export function buildAndroidJs() {
  const need = readFileSync(join(ROOT, 'app/alerts_core.mjs'), 'utf8').match(/^import \{([^}]+)\} from '\.\.\/scripts\/lib\/signals_diff\.mjs'/m)[1].trim();
  const plain = f => readFileSync(join(ROOT, f), 'utf8').replace(/^import .*?;\s*$/gm, '').replace(/^export default .*$/gm, '').replace(/^export (?=(const|let|function|class|async))/gm, '');
  // each file keeps its own scope (they have private helpers of the same name)
  const names = f => [...readFileSync(join(ROOT, f), 'utf8').matchAll(/^export (?:async )?(?:const|let|function|class) (\w+)/gm)].map(m => m[1]), D = 'scripts/lib/signals_diff.mjs';
  const js = `"use strict";\nvar TasiDiff = (function () {\n${plain(D)}\nreturn { ${names(D).join(', ')} };\n})();\nvar TasiAlerts = (function () {\nconst { ${need} } = TasiDiff;\n${plain('app/alerts_core.mjs')}\nreturn { run: function (feed, prev, prefs, log, now, base) {\n  const r = computeAlerts(prev ? JSON.parse(prev) : null, JSON.parse(feed), JSON.parse(prefs || '{}'), { log: JSON.parse(log || '[]'), nowMs: now });\n  return JSON.stringify({ first: !!r.first, unsupported: r.unsupported || null, snap: r.snap, notes: notificationPlan(r.alerts, base), alerts: r.alerts.map(a => ({ tk: a.tk, type: a.type, dir: a.dir || null, msg: a.msg, t: new Date(now).toISOString() })) });\n} };\n})();\n`;
  if (/^\s*(import|export)\b/m.test(js)) throw new Error('import / export left in the Android script');
  return js;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const d = join(ROOT, 'android/app/src/main/assets'); mkdirSync(d, { recursive: true }); const js = buildAndroidJs(); writeFileSync(join(d, 'alerts.js'), js); console.log(`android alerts.js ${(js.length / 1024).toFixed(0)} KB`); }
