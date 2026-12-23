// Marks risky links inside mail and chat sites. Reads link addresses only, not your messages.
(() => {
  const api = globalThis.browser ?? chrome, known = new Map();
  let timer;
  const paint = (a) => {
    const level = known.get(a.href);
    if (level && a.dataset.khatka !== level) { a.dataset.khatka = level; a.title = level === 'danger' ? 'Khatka: likely a scam. Don’t open this.' : 'Khatka: be careful with this link.'; }
    else if (!level && a.dataset.khatka) { delete a.dataset.khatka; a.removeAttribute('title'); }
  };
  const scan = async () => {
    timer = 0;
    const links = [...document.querySelectorAll('a[href^="http"]')].filter((a) => a.hostname !== location.hostname);
    const fresh = [...new Set(links.map((a) => a.href))].filter((h) => !known.has(h)).slice(0, 100);
    if (fresh.length) {
      try {
        const { value } = await api.runtime.sendMessage({ do: 'links', urls: fresh });
        if (known.size > 3000) known.clear();
        for (const h of fresh) known.set(h, value?.[h] || '');
      } catch { return watch.disconnect(); } // the extension was updated or removed
    }
    links.forEach(paint);
  };
  const later = () => { timer ||= setTimeout(scan, 700); };
  const watch = new MutationObserver(later);
  watch.observe(document.documentElement, { childList: true, subtree: true });
  later();
})();
