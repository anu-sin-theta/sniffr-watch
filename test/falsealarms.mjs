// How often would real, ordinary sites get a warning? Runs the shipped checks on saved pages. Needs ml/data (not in the repo).
import fs from 'node:fs'; import { makePsl, cleanHost } from '../extension/core/psl.js'; import { makeLinkCheck } from '../extension/core/link.js'; import { makePageCheck } from '../extension/core/page.js'; import { fingerprint, parents, has } from '../extension/core/hash.js';
const J = (f) => JSON.parse(fs.readFileSync(f)), B = (f) => new Int8Array(fs.readFileSync(f)), psl = makePsl(J('extension/data/psl.json'));
const link = makeLinkCheck(J('ml/models/link.json'), B('ml/models/link.bin'), psl), score = makePageCheck(J('ml/models/page.json'), B('ml/models/page.bin'), J('ml/models/brands.json'), psl), list = new Uint8Array(fs.readFileSync('site/v1/all.bin'));
for (const set of ['web', 'indian']) {
  const T = J('ml/data/engine_check.json').filter((x) => x.set === set), out = { stopped: [], listed: [], banner: [] }; const hosts = new Set();
  for (const { page } of T) {
    const h = cleanHost(new URL(page.url).hostname), l = link(h); if (hosts.has(page.url)) continue; hosts.add(page.url);
    if (l.level === 'known') continue;
    if ((await Promise.all(parents(h, psl).map(fingerprint))).some((f) => has(list, f))) { out.listed.push(h); continue; }
    if (l.level === 'danger') { out.stopped.push(h); continue; }
    const p = score(page); if ((l.level === 'caution') + (p.level !== 'none') + !!(p.brand && p.asks) + !!(l.fake && p.login) >= 2) out.banner.push(`${h} (${page.title.slice(0, 40)})`);
  }
  console.log(set, hosts.size, 'pages', JSON.stringify(out, null, 1));
}
