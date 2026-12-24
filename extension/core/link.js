// Scores a web address on this device: simple brand rules plus a tiny model trained on known scam addresses.
import { cleanHost } from './psl.js';
import { pretty } from './names.js';

const TRUSTED_ENDINGS = /\.(bank|gov|nic)\.in$/;

const plain = (s) => s.replaceAll('-', '').replaceAll('0', 'o').replaceAll('1', 'l');
// Finds a famous name in the address. A name listed as "!name" must start a word, because it also turns up inside others.
export const copiedName = (host, names) => names.find((n) => (n[0] === '!'
  ? host.split('.').some((l) => l.split('-').some((w, i, all) => plain(all.slice(i).join('')).startsWith(n.slice(1))))
  : plain(host).includes(n)))?.replace('!', '');

export function makeLinkCheck(meta, weights, psl) {
  const allow = new Set(meta.allow), mask = (1 << meta.bits) - 1;
  const words = new RegExp(meta.words), risky = new RegExp(meta.risky_tlds);
  const names = meta.names || [], real = new Set(meta.real), lures = meta.lures && new RegExp(meta.lures);

  const model = (host) => {
    const r = psl.reg(host) || host, sub = host.length > r.length ? host.slice(0, -r.length - 1) : '';
    const s = new TextEncoder().encode('^' + (sub ? sub + '|' : '') + r + '$'), seen = new Set();
    for (const n of meta.ngrams) for (let i = 0; i + n <= s.length; i++) {
      let h = (2166136261 ^ n) >>> 0;
      for (let k = 0; k < n; k++) h = Math.imul(h ^ s[i + k], 16777619) >>> 0;
      seen.add((h ^ (h >>> 15)) & mask);
    }
    let sum = 0;
    for (const j of seen) sum += weights[j];
    return (sum * meta.scale) / Math.sqrt(Math.max(seen.size, 1)) + meta.bias;
  };

  const brandIn = (host) => {
    const z = plain(host);
    return meta.brands.find((b) => z.includes(b));
  };
  const rule = (host, brand) => 2 * !!brand + words.test(host) + risky.test(host) + (host.split('-').length > 2) + 0.5 * psl.isShared(host);

  const known = (host) => TRUSTED_ENDINGS.test(host) || allow.has(psl.icannReg(host)) && (host === psl.icannReg(host) || !psl.isShared(host));

  // A famous name on a site that isn't one of the real ones.
  const fake = (host) => {
    const r = psl.icannReg(host) || host, shared = psl.isShared(host);
    if (real.has(r) && !shared) return undefined;
    const n = copiedName(host, names);
    return n && plain(r.split('.')[0]) === n && !shared && !risky.test(host) ? undefined : n; // probably the brand's own site in another country
  };

  return (rawHost) => {
    const host = cleanHost(rawHost);
    if (known(host)) return { level: 'known', reasons: [] };
    const brand = brandIn(host), r = rule(host, brand), m = model(host), t = meta.thresholds;
    const f = fake(host), rest = f ? plain(host).replace(f, ' ') : '';
    const lured = !!f && (m > t.medium.model || (!psl.isShared(host) && (words.test(rest) || lures?.test(rest) || risky.test(host))));
    const level = r > t.high.rule || m > t.high.model || lured ? 'danger' : r > t.medium.rule || m > t.medium.model || f ? 'caution' : 'ok';
    const reasons = [];
    if (level !== 'ok') {
      // Short brand names turn up inside ordinary words, so only name them when they stand alone.
      const named = f || brand;
      if (named && (f || brand.length > 4 || host.split(/[.-]/).includes(brand))) reasons.push(`The address uses the name ${pretty(named)}, but it isn’t one of the official ${pretty(named)} sites we know.`);
      if (m > t.medium.model) reasons.push('The address is written like ones scammers use.');
      if (risky.test(host)) reasons.push(`Scammers often use addresses ending in ${host.match(risky)[0]}`);
      if (psl.isShared(host)) reasons.push('It sits on a service where anyone can put up a page.');
      if (!reasons.length) reasons.push('Several parts of the address look unusual.');
    }
    return { level, reasons, fake: f, model: m, rule: r };
  };
}
