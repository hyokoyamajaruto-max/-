export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export interface RankedItem<T> {
  item: T;
  score: number;
}

export function rankBySimilarity<T>(
  queryVec: number[],
  items: { item: T; vector: number[] }[],
  limit = 4,
): RankedItem<T>[] {
  return items
    .map(({ item, vector }) => ({
      item,
      score: cosineSimilarity(queryVec, vector),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
