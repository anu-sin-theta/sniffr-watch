// Scores a web address on this device: simple brand rules plus a tiny model trained on known scam addresses.
import { cleanHost } from './psl.js';
import { pretty } from './names.js';

const TRUSTED_ENDINGS = /\.(bank|gov|nic)\.in$/;

export function makeLinkCheck(meta, weights, psl) {
  const allow = new Set(meta.allow), mask = (1 << meta.bits) - 1;
  const words = new RegExp(meta.words), risky = new RegExp(meta.risky_tlds);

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
    const z = host.replaceAll('-', '').replaceAll('0', 'o').replaceAll('1', 'l');
    return meta.brands.find((b) => z.includes(b));
  };
  const rule = (host, brand) => 2 * !!brand + words.test(host) + risky.test(host) + (host.split('-').length > 2) + 0.5 * psl.isShared(host);

  const known = (host) => TRUSTED_ENDINGS.test(host) || allow.has(psl.icannReg(host)) && (host === psl.icannReg(host) || !psl.isShared(host));

  return (rawHost) => {
    const host = cleanHost(rawHost);
    if (known(host)) return { level: 'known', reasons: [] };
    const brand = brandIn(host), r = rule(host, brand), m = model(host), t = meta.thresholds;
    const level = r > t.high.rule || m > t.high.model ? 'danger' : r > t.medium.rule || m > t.medium.model ? 'caution' : 'ok';
    const reasons = [];
    if (level !== 'ok') {
      // Short brand names turn up inside ordinary words, so only name them when they stand alone.
      if (brand && (brand.length > 4 || host.split(/[.-]/).includes(brand))) reasons.push(`The address uses the name ${pretty(brand)}, but it isn’t one of the official ${pretty(brand)} sites we know.`);
      if (m > t.medium.model) reasons.push('The address is written like ones scammers use.');
      if (risky.test(host)) reasons.push(`Scammers often use addresses ending in ${host.match(risky)[0]}`);
      if (psl.isShared(host)) reasons.push('It sits on a service where anyone can put up a page.');
      if (!reasons.length) reasons.push('Several parts of the address look unusual.');
    }
    return { level, reasons, model: m, rule: r };
  };
}
