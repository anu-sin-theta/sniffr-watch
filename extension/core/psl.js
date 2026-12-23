// Finds the part of an address somebody actually registered, using the Public Suffix List.
export function makePsl({ icann, shared }) {
  const real = new Set(icann), all = new Set([...icann, ...shared]);
  const reg = (host, rules = all) => {
    const p = host.split('.');
    for (let i = 0; i < p.length; i++) {
      if (rules.has(p.slice(i).join('.')) || rules.has('*.' + p.slice(i + 1).join('.'))) return i ? p.slice(i - 1).join('.') : null;
    }
    return p.length > 1 ? p.slice(-2).join('.') : null;
  };
  const icannReg = (host) => reg(host, real);
  return { reg, icannReg, isShared: (host) => reg(host) !== icannReg(host) };
}

export const cleanHost = (h) => h.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
export const isIp = (h) => /^[\d.]+$/.test(h) || h.includes(':');
export const isLocal = (h) => !h.includes('.') || isIp(h) && /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(h) || /\.(local|localhost|test|internal|lan|home\.arpa)$/.test(h);
