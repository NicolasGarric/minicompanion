import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDeck, deckProblems, discardCard, drawSecondaries, matrix, newSecondaries, primaryFor, remaining, scoreCard, shuffle, type MissionDeck } from '../../src/play/lib/missionDeck.ts';

const deck: MissionDeck = cleanDeck({
  name: 'Test',
  cards: [
    { id: 'A', kind: 'disposition', name: 'Hold' },
    { id: 'B', kind: 'disposition', name: 'Purge' },
    { id: 'p1', kind: 'primary', name: 'Dominance', disposition: 'A', vs: 'A' },
    { id: 'p2', kind: 'primary', name: 'Immovable', disposition: 'A', vs: 'B' },
    { id: 'p3', kind: 'primary', name: 'Unstoppable', disposition: 'B', vs: 'A' },
    { id: 's1', kind: 'secondary', name: 'One', side: 'attacker' },
    { id: 's2', kind: 'secondary', name: 'Two', side: 'defender' },
    { id: 's3', kind: 'secondary', name: 'Three' },
    { id: 's4', kind: 'secondary', name: 'Four', side: 'attacker' },
    { id: 'x', kind: 'weird', name: '', type: 'Event' },
  ],
});

test('cleaning keeps known kinds and fills names', () => {
  assert.equal(deck.cards.length, 10);
  const x = deck.cards.find((c) => c.id === 'x')!;
  assert.equal(x.kind, 'custom');
  assert.equal(x.name, '—');
  assert.equal(x.type, 'Event');
  assert.deepEqual(cleanDeck({ cards: [{ id: 'a', kind: 'twist' }, { id: 'a', kind: 'twist' }] }).cards.map((c) => c.id), ['a', 'a-1']);
});

test('the primary comes from the pair of dispositions', () => {
  assert.equal(primaryFor(deck, 'A', 'B')?.name, 'Immovable');
  assert.equal(primaryFor(deck, 'B', 'A')?.name, 'Unstoppable');
  assert.equal(primaryFor(deck, 'B', 'B'), undefined);
  const m = matrix(deck);
  assert.equal(m.cells[0][0]?.name, 'Dominance');
  assert.deepEqual(deckProblems(deck), [{ code: 'missingPrimary', a: 'Purge', b: 'Purge' }]);
});

test('shuffling is the same for the same seed', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], 42), shuffle([1, 2, 3, 4, 5], 42));
  assert.deepEqual([...shuffle([1, 2, 3, 4, 5], 7)].sort(), [1, 2, 3, 4, 5]);
});

test('drawing fills the hand to two from the side\'s cards, scoring and discarding empty it', () => {
  let st = drawSecondaries(deck, 'attacker', newSecondaries(9));
  assert.equal(st.hand.length, 2);
  assert.ok(st.hand.every((id) => ['s1', 's3', 's4'].includes(id)));
  assert.equal(remaining(deck, 'attacker', st), 1);
  st = scoreCard(st, st.hand[0]);
  st = drawSecondaries(deck, 'attacker', st);
  assert.equal(st.hand.length, 2);
  assert.equal(remaining(deck, 'attacker', st), 0);
  st = discardCard(st, st.hand[0]);
  st = drawSecondaries(deck, 'attacker', st);
  assert.equal(st.hand.length, 1, 'pile empty');
  assert.equal(st.scored.length + st.discarded.length + st.hand.length, 3);
});
