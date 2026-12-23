// Asks the public domain registry when a site was registered. Scam sites are often only days old.
const cache = new Map();
export async function ageInDays(domain) {
  if (cache.has(domain)) return cache.get(domain);
  let days = null;
  try {
    const r = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(5000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (r.ok) {
      const when = (await r.json()).events?.find((e) => e.eventAction === 'registration')?.eventDate;
      const t = Date.parse(when);
      if (t) days = Math.max(0, Math.floor((Date.now() - t) / 864e5));
    }
  } catch { return null; }
  if (cache.size > 300) cache.clear();
  cache.set(domain, days);
  return days;
}
