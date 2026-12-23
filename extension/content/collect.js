// Reads the parts of a page the scam check needs. Never reads what you type.
globalThis.khatkaCollect = (doc, url) => {
  const attr = (n, k) => Element.prototype.getAttribute.call(n, k) || ''; // forms can hide the normal method
  const all = (q) => [...doc.querySelectorAll(q)];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE']);
  let text = '';
  if (doc.body) {
    const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) =>
      n.nodeType === 1 ? (SKIP.has(n.tagName.toUpperCase()) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT);
    const parts = [];
    for (let size = 0; size < 60000 && walk.nextNode();) { parts.push(walk.currentNode.data); size += walk.currentNode.data.trim().length; }
    text = [...parts.join(' ').replace(/\s+/g, ' ')].slice(0, 6000).join('');
  }
  const metas = all('meta');
  return {
    url, text,
    title: [...(all('title').find((t) => !t.closest('svg'))?.textContent || '')].slice(0, 200).join(''),
    inputs: all('input,select,textarea').slice(0, 400).map((i) => [attr(i, 'type').toLowerCase(), ['name', 'id', 'placeholder', 'autocomplete', 'aria-label'].map((k) => attr(i, k).slice(0, 200)).join(' ')]),
    actions: all('form').slice(0, 50).map((f) => attr(f, 'action').slice(0, 500)),
    links: all('a[href]').slice(0, 1500).map((a) => attr(a, 'href').slice(0, 500)),
    icons: all('link[rel*=icon]').map((l) => attr(l, 'href').slice(0, 500)),
    refresh: metas.some((m) => attr(m, 'http-equiv').toLowerCase() === 'refresh'),
    noindex: metas.some((m) => attr(m, 'content').toLowerCase().includes('noindex')),
  };
};
