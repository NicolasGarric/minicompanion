import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normName, proposals, similarity } from '../../src/paint/hobby/match.ts';

// Invented names only
const cands = [
  { id: '1', name: 'Gardien de la Brûme', group: 'A' },
  { id: '2', name: 'Lanciers de la Brume', group: 'A' },
  { id: '3', name: 'Gardien de la brume', group: 'B' },
  { id: '4', name: 'Iron Walkers with Heavy Lances', group: 'A' },
];

test('same name ignores case, accents and spaces', () => {
  assert.equal(normName('  Gardien  de la BRÛME '), 'gardien de la brume');
  assert.equal(similarity('Kâhl', 'kahl'), 1);
});

test('the same name in the preferred army comes first', () => {
  assert.equal(proposals('gardien de la brume', cands, 'B').exact?.id, '3');
  assert.equal(proposals('gardien de la brume', cands, 'A').exact?.id, '1');
});

test('close names are proposed: shared words, plural, one name inside the other', () => {
  assert.equal(similarity('Iron Walker', 'Iron Walkers with Heavy Lances'), 0.8);
  const p = proposals('Iron Walkers', cands);
  assert.equal(p.exact, undefined);
  assert.deepEqual(p.similar.map((c) => c.id), ['4']);
  assert.deepEqual(proposals('Something else', cands).similar, []);
});
