// Does the browser read a page the same way the training code did? Needs ml/data (not in the repo).
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import { makePsl } from '../extension/core/psl.js'; import { makePageCheck } from '../extension/core/page.js';
const J = (f) => JSON.parse(fs.readFileSync(f)), T = J('ml/data/browser_parity.json'), M = J('ml/models/page.json');
const check = makePageCheck(M, new Int8Array(fs.readFileSync('ml/models/page.bin')), J('ml/models/brands.json'), makePsl(J('extension/data/psl.json')));
const b = await puppeteer.launch(), p = await b.newPage(); await p.setOfflineMode(true); await p.evaluate(fs.readFileSync('extension/content/collect.js', 'utf8'));
const d = [], off = {}; let same = 0; const lvl = (z) => (z > M.thresholds.high ? 2 : z > M.thresholds.medium ? 1 : 0);
for (const t of T) {
  const html = t.html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const r = check(await p.evaluate((h, u) => sniffrCollect(new DOMParser().parseFromString(h, 'text/html'), u), html, t.url));
  d.push(Math.abs(r.score - t.z)); same += lvl(r.score) === lvl(t.z); M.features.forEach((n, i) => { if (Math.abs(r.features[i] - t.f[i]) > 0.02) off[n] = (off[n] || 0) + 1; });
}
await b.close(); d.sort((a, c) => a - c); console.log(T.length, 'pages | same level', same, '| score gap: median', d[d.length >> 1].toFixed(4), '95%', d[Math.floor(d.length * .95)].toFixed(3), 'max', d.at(-1).toFixed(2), '| features that differ', off);
