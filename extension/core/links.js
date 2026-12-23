// Pulls web links out of pasted text, and unwraps the redirect links that mail and chat apps add.
const WRAPPERS = [
  [/(^|\.)google\.[a-z.]+$/, /^\/url$/, ['q', 'url']],
  [/^(l|lm)\.(facebook|instagram|messenger)\.com$/, /^\/(l\.php)?$/, ['u']],
  [/safelinks\.protection\.outlook\.com$/, /./, ['url']],
  [/^(www\.)?linkedin\.com$/, /^\/(safety\/go|redir\/redirect)/, ['url']],
];
export const SHORT = new Set('bit.ly tinyurl.com t.co goo.gl is.gd cutt.ly rb.gy ow.ly buff.ly shorturl.at t.ly tiny.cc s.id rebrand.ly bl.ink v.gd lnkd.in surl.li'.split(' '));

export function toUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  for (const [h, p, keys] of WRAPPERS) {
    if (!h.test(u.hostname) || !p.test(u.pathname)) continue;
    for (const k of keys) {
      const inner = u.searchParams.get(k);
      if (inner && /^https?:\/\//.test(inner)) { try { return new URL(inner); } catch { /* keep the outer link */ } }
    }
  }
  return u;
}

export function findLinks(text) {
  const found = text.match(/\bhttps?:\/\/[^\s<>"']+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:[/?#][^\s<>"']*)?/gi) || [];
  const out = new Map();
  for (const f of found) {
    const clean = f.replace(/[.,;:!?)\]}'"]+$/, ''), u = toUrl(/^https?:/i.test(clean) ? clean : `http://${clean}`);
    if (u && u.hostname.includes('.')) out.set(u.href, u);
  }
  return [...out.values()].slice(0, 20);
}
