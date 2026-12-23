// Scores a page from its hashed words (unique bucket ids) and structure features.
export function makePageScorer(meta, weights) {
  const walk = (n, x) => { while (Array.isArray(n)) n = x[n[0]] <= n[1] ? n[2] : n[3]; return n; };
  return (buckets, features) => {
    let s = 0; for (const j of buckets) s += weights[j];
    const x = [(s * meta.scale) / Math.sqrt(Math.max(buckets.length, 1)) + meta.bias, ...features];
    return meta.trees.reduce((a, t) => a + walk(t, x), 0);
  };
}
