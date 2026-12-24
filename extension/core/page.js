// Turns what the content script saw into numbers, then scores them on this device.
// This must match ml/src/page_feat.py and ml/src/page_train.py exactly; test/browser.mjs checks that.
const FNV = (s, bits) => {
  let h = 2166136261;
  for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 16777619) >>> 0;
  return (h ^ (h >>> 15)) & ((1 << bits) - 1);
};
const words = (s) => s.toLowerCase().match(/[\p{L}\p{Nl}\p{No}]{2,}/gu) || [];
const cut = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(''));

const signIn = /log ?in|sign ?in|qr code|verif|password|link a device/i;

export function makePageCheck(meta, weights, own, psl) {
  const brands = Object.entries(own).map(([name, sites]) => ({
    name, sites: new Set(sites), re: new RegExp(`(?<![a-z])${name}(?![a-z])`, 'i'),
  }));
  const secret = /otp|one.?time|cvv|cvc|card.?(num|no)|expir|\bpin\b|mpin|upi|ssn|aadhaar|\bpan\b|seed|phrase|private.?key|recovery|passcode/i;
  const regOf = (u, base) => {
    try { const h = new URL(u, base).hostname.toLowerCase(); return psl.icannReg(h) || h; } catch { return ''; }
  };

  const features = (p) => {
    const dom = regOf(p.url), out = (u) => /^(http|\/\/)/.test(u);
    const off = (u) => { const r = out(u) && regOf(u, p.url); return !!r && r !== dom; };
    const isOwn = (b) => b.sites.has(dom) || dom.split('.')[0] === b.name;
    const inTitle = brands.filter((b) => b.re.test(p.title)), inText = brands.filter((b) => b.re.test(cut(p.text, 1500)));
    const seen = [...new Set([...inTitle, ...inText])];
    const linked = p.links.slice(0, 300).filter(out).map((l) => regOf(l, p.url));
    const n = Math.max(p.links.length, 1), type = p.inputs.map((i) => i[0]), shown = type.filter((t) => t !== 'hidden');
    const f = {
      brand_title_mismatch: inTitle.some((b) => !isOwn(b)),
      brand_text_mismatch: inText.some((b) => !isOwn(b)),
      brand_matches_domain: seen.some(isOwn),
      password: type.includes('password'),
      email_in: p.inputs.some(([t, l]) => (t + l.toLowerCase()).includes('mail')),
      tel_in: type.includes('tel'),
      secret_in: p.inputs.some(([t, l]) => t !== 'hidden' && secret.test(l)),
      n_inputs: Math.min(shown.length, 30),
      n_forms: Math.min(p.actions.length, 10),
      form_offsite: p.actions.some(off),
      form_noaction: p.actions.some((a) => ['', '#'].includes(a.trim())),
      form_mail: p.actions.some((a) => a.startsWith('mailto')),
      pct_links_off: p.links.filter(off).length / n,
      pct_links_dead: p.links.filter((l) => ['', '#', 'javascript:void(0)', 'javascript:;'].includes(l.trim())).length / n,
      n_links: Math.min(p.links.length, 200),
      links_to_brand: seen.some((b) => linked.some((d) => d !== dom && b.sites.has(d))),
      favicon_off: p.icons.some(off),
      meta_refresh: p.refresh,
      hidden_in: Math.min(type.filter((t) => t === 'hidden').length, 20),
      short_text: [...p.text].length < 200,
      noindex: p.noindex,
    };
    const brand = inTitle.find((b) => !isOwn(b))?.name;
    // The page says it is a brand, the address imitates that brand, and it wants a login. QR code scams have no password box.
    let host = ''; try { host = new URL(p.url).hostname.replaceAll('-', '').replaceAll('0', 'o').replaceAll('1', 'l'); } catch { /* no address */ }
    return { f, brand, copies: !!brand && brand.length > 5 && host.includes(brand) && signIn.test(p.title + ' ' + cut(p.text, 1500)) };
  };

  const buckets = (p) => {
    const labels = cut(p.inputs.filter((i) => i[0] !== 'hidden').map((i) => i[1]).join(' '), 500), s = new Set();
    for (const [pre, t] of [['t:', p.title], ['b:', cut(p.text, 3000)], ['i:', labels]]) {
      const w = words(t).slice(0, 400);
      w.forEach((a, i) => { s.add(FNV(pre + a, meta.bits)); if (i) s.add(FNV(`${pre}${w[i - 1]}_${a}`, meta.bits)); });
    }
    return [...s];
  };

  const walk = (n, x) => { while (Array.isArray(n)) n = x[n[0]] <= n[1] ? n[2] : n[3]; return n; };

  return (p) => {
    const { f, brand, copies } = features(p), b = buckets(p);
    const w = (b.reduce((a, j) => a + weights[j], 0) * meta.scale) / Math.sqrt(Math.max(b.length, 1)) + meta.bias;
    const x = [w, ...meta.features.slice(1).map((k) => Number(f[k]))];
    const score = meta.trees.reduce((a, t) => a + walk(t, x), 0), t = meta.thresholds;
    return { score, features: x, brand, copies, asks: f.password || f.secret_in, level: score > t.high ? 'high' : score > t.medium ? 'medium' : 'none' };
  };
}
