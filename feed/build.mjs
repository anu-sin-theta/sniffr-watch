// Builds the public scam list. Runs every 6 hours on GitHub. No dependencies.
// node feed/build.mjs [outDir] [previousListUrl]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { makePsl, cleanHost, isIp } from '../extension/core/psl.js';
import { fingerprint, shardOf, has, SIZE } from '../extension/core/hash.js';

const out = process.argv[2] || 'site/v1', prevUrl = process.argv[3];
const psl = makePsl(JSON.parse(fs.readFileSync(new URL('../extension/data/psl.json', import.meta.url))));
const never = new Set(fs.readFileSync(new URL('never.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')));
const KEEP_DAYS = 9; // people without live lookup refresh the full list weekly, so "recent" must cover more than that

const SOURCES = [
  { name: 'Phishing.Database', license: 'MIT', home: 'https://github.com/Phishing-Database/Phishing.Database', min: 100000,
    parts: 'https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/HEAD/phishing-domains-ACTIVE/', read: (t) => t.split('\n') },
  { name: 'phishunt', license: 'CC0', home: 'https://phishunt.io', min: 50, fresh: true,
    url: 'https://phishunt.io/feed.txt', read: (t) => t.split('\n') },
  { name: 'MetaMask eth-phishing-detect', license: 'DBAD', home: 'https://github.com/MetaMask/eth-phishing-detect', min: 10000,
    url: 'https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json', read: (t) => JSON.parse(t).blacklist },
];

const LOCAL = process.env.LISTS_DIR; // a folder of already downloaded lists, for quick local runs
const get = async (url) => {
  if (LOCAL && !url.startsWith(prevUrl || '-')) return fs.readFileSync(`${LOCAL}/${url.split('/').pop()}`);
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(45000), headers: { 'user-agent': 'scam-list-builder/1.0' } });
      if (r.status === 404) return null;
      if (r.status === 403) throw Object.assign(new Error(`${url} refused us`), { stop: true });
      if (!r.ok) throw new Error(`${r.status} from ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i === 2 || e.stop) throw new Error(`Could not get ${url}: ${e.message}`); await new Promise((r) => setTimeout(r, 3000)); }
  }
};
// Phishing.Database splits its list into numbered files, named in a manifest.
async function getParts(dir) {
  const names = (await get(dir + 'phishing-domains-ACTIVE.manifest.txt')).toString().match(/phishing-domains-ACTIVE\d+\.txt/g);
  return Buffer.concat((await Promise.all([...new Set(names)].map((n) => get(dir + n)))).flatMap((b) => [b, Buffer.from('\n')]));
}
function host(line) {
  const s = line.trim();
  if (!s || s.startsWith('#')) return null;
  try { return cleanHost(new URL(s.includes('://') ? s : `http://${s}`).hostname); } catch { return null; }
}
// Never list a whole popular site, or a whole free-hosting service, because of one bad page on it.
function listable(h) {
  if (!h || isIp(h) || !h.includes('.') || !psl.reg(h)) return false;
  return psl.isShared(h) || !never.has(psl.icannReg(h));
}

const listed = new Map(), sources = [], fresh = new Set();
await Promise.all(SOURCES.map(async (s) => {
  const body = await (s.parts ? getParts(s.parts) : get(s.url));
  const hosts = new Set((body ? s.read(body.toString()) : []).map(host).filter(listable));
  if (hosts.size < s.min) throw new Error(`${s.name} only gave ${hosts.size} sites, so the old list stays up`);
  sources.push({ name: s.name, license: s.license, home: s.home, sites: hosts.size });
  for (const h of hosts) { listed.set(h, 0); if (s.fresh) fresh.add(h); }
}));

const rows = [], freshKeys = new Set();
for (const h of listed.keys()) { const b = Buffer.from(await fingerprint(h)); rows.push(b); if (fresh.has(h)) freshKeys.add(b.toString('hex')); }
rows.sort(Buffer.compare);
const uniq = rows.filter((r, i) => !i || !r.equals(rows[i - 1])), all = Buffer.concat(uniq);

// "recent" rows are a fingerprint plus the day it first showed up.
const today = Math.floor(Date.now() / 864e5), first = new Map();
const [oldAll, oldRecent] = prevUrl ? await Promise.all([get(prevUrl + 'all.bin'), get(prevUrl + 'recent.bin')]) : [];
if (oldAll && all.length < oldAll.length * 0.7) throw new Error('The new list is much smaller than the old one, so the old list stays up');
const ROW = SIZE + 2;
if (oldRecent) for (let i = 0; i + ROW <= oldRecent.length; i += ROW) first.set(oldRecent.toString('hex', i, i + SIZE), oldRecent.readUInt16BE(i + SIZE));
let added = 0;
const recent = [];
for (const r of uniq) {
  const k = r.toString('hex');
  let day = first.get(k);
  if (day === undefined && (oldAll ? !has(oldAll, r) : freshKeys.has(k))) { day = today; added++; }
  if (day !== undefined && today - day <= KEEP_DAYS) { const d = Buffer.alloc(2); d.writeUInt16BE(day); recent.push(r, d); }
}

const shards = Array.from({ length: 4096 }, () => []);
for (const r of uniq) shards[parseInt(shardOf(r), 16)].push(r);
fs.rmSync(`${out}/s`, { recursive: true, force: true });
fs.mkdirSync(`${out}/s`, { recursive: true });
shards.forEach((s, i) => fs.writeFileSync(`${out}/s/${i.toString(16).padStart(3, '0')}.bin`, Buffer.concat(s)));
fs.writeFileSync(`${out}/all.bin`, all);
fs.writeFileSync(`${out}/recent.bin`, Buffer.concat(recent));
// The app gets new models from here. The checksums let it refuse a broken download.
const repo = (f) => new URL(`../${f}`, import.meta.url), files = {};
fs.mkdirSync(`${out}/models`, { recursive: true });
for (const f of ['ml/models/link.json', 'ml/models/link.bin', 'extension/data/psl.json']) {
  const name = f.split('/').pop(), body = fs.readFileSync(repo(f));
  fs.writeFileSync(`${out}/models/${name}`, body);
  files[name] = { size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
}
fs.writeFileSync(`${out}/models/index.json`, JSON.stringify({ format: 1, files }, null, 1));
const info = { built: new Date().toISOString(), sites: uniq.length, added, recent: recent.length / 2, sources: sources.sort((a, b) => b.sites - a.sites) };
fs.writeFileSync(`${out}/info.json`, JSON.stringify(info, null, 1));
console.log(JSON.stringify(info));
