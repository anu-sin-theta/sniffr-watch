// Adds the famous names scammers copy to models/link.json, plus the real sites that also carry those names. Run after link_export.py.
import fs from 'node:fs'; import { makePsl, cleanHost } from '../../extension/core/psl.js'; import { copiedName } from '../../extension/core/link.js';
const at = (p) => new URL(p, import.meta.url), read = (p) => fs.readFileSync(at(p), 'utf8'), psl = makePsl(JSON.parse(read('../../extension/data/psl.json'))), meta = JSON.parse(read('../models/link.json')), risky = new RegExp(meta.risky_tlds);
const names = read('names.txt').split('\n').filter((l) => !l.startsWith('#')).join(' ').split(/\s+/).filter(Boolean);
const bad = new Set(read('../data/lists/phishdb.txt').split('\n').map((l) => { try { return psl.icannReg(cleanHost(l.trim())); } catch { return ''; } }));
// Busy sites are taken as real unless they have been reported. Less busy ones must also look plain.
const real = read('../data/lists/tranco.csv').trim().split('\n').map((l) => l.trim().split(',')).filter(([r, d]) => (+r <= 1e5 || (+r <= 3e5 && !d.includes('-') && !risky.test(d))) && copiedName(d, names) && !bad.has(d)).map(([, d]) => d).sort();
const lures = 'guard|rescue|help|online|fraud|alert|refund|unlock|restore|recover|confirm|security|desk|claim|bonus|notice|suspend|invoice|parcel|kyc|2fa|airdrop|customer|validat|authenti';
fs.writeFileSync(at('../models/link.json'), JSON.stringify({ ...meta, names, real, lures }, null, 1)); console.log(names.length, 'names,', real.length, 'real sites');
