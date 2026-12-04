import test from 'node:test';
import assert from 'node:assert/strict';
import { cosineSimilarity, rankBySimilarity } from './similarity';

test('cosineSimilarity returns 1 for identical vectors and 0 for orthogonal', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-6);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], [1, 2]), 0);
});

test('rankBySimilarity orders items by descending cosine similarity', () => {
  const ranked = rankBySimilarity(
    [1, 0, 0],
    [
      { item: 'distant', vector: [0, 1, 0] },
      { item: 'exact', vector: [1, 0, 0] },
      { item: 'partial', vector: [0.8, 0.6, 0] },
    ],
    2,
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].item, 'exact');
  assert.equal(ranked[1].item, 'partial');
});
