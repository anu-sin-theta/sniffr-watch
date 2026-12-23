// The scam list holds short fingerprints of addresses, never the addresses themselves.
// A fingerprint is the first 5 bytes of SHA-256. Its first 3 hex characters pick one of 4,096 small files,
// so looking up a site only tells GitHub "one of the many sites in this file".
export const SIZE = 5;
export async function fingerprint(host) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(host))).slice(0, SIZE);
}
export const shardOf = (fp) => (fp[0] * 16 + (fp[1] >> 4)).toString(16).padStart(3, '0');

// Binary search in a sorted run of fixed-size rows.
export function has(bytes, fp, row = SIZE) {
  let lo = 0, hi = Math.floor(bytes.length / row) - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    let d = 0;
    for (let i = 0; i < SIZE && !d; i++) d = bytes[mid * row + i] - fp[i];
    if (!d) return true;
    if (d < 0) lo = mid + 1; else hi = mid - 1;
  }
  return false;
}

// evil.co.uk is checked for a.b.evil.co.uk too, but never the shared part (co.uk, blogspot.com).
export function parents(host, psl) {
  const top = psl.reg(host);
  if (!top) return [];
  const out = [host];
  while (out.at(-1) !== top && out.length < 5) out.push(out.at(-1).split('.').slice(1).join('.'));
  if (!out.includes(top)) out.push(top);
  return out;
}
