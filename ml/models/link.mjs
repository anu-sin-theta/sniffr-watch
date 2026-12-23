// Scores a marked hostname ("^sub|registrable$") with the exported n-gram model.
export function makeLinkScorer(meta, weights) {
  const mask = (1 << meta.bits) - 1;
  return (marked) => {
    const s = new TextEncoder().encode(marked); const seen = new Set();
    for (const n of meta.ngrams) for (let i = 0; i + n <= s.length; i++) {
      let h = (2166136261 ^ n) >>> 0;
      for (let k = 0; k < n; k++) h = Math.imul(h ^ s[i + k], 16777619) >>> 0;
      h = (h ^ (h >>> 15)) >>> 0; seen.add(h & mask);
    }
    let sum = 0; for (const j of seen) sum += weights[j];
    return (sum * meta.scale) / Math.sqrt(Math.max(seen.size, 1)) + meta.bias;
  };
}
