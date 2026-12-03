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

import { cardsFromText, duplicateCard, mergeDecks, moveCard, searchCards } from '../../src/play/lib/missionDeck.ts';

test('duplicate, move within a kind, search', () => {
  let d = duplicateCard(deck, 's1');
  assert.equal(d.cards.length, deck.cards.length + 1);
  assert.equal(d.cards[d.cards.findIndex((c) => c.id === 's1') + 1].name, 'One');
  d = moveCard(deck, 's2', -1);
  const sec = d.cards.filter((c) => c.kind === 'secondary').map((c) => c.id);
  assert.deepEqual(sec.slice(0, 2), ['s2', 's1']);
  assert.deepEqual(moveCard(deck, 'A', -1).cards.map((c) => c.id), deck.cards.map((c) => c.id), 'first of its kind stays');
  assert.deepEqual(searchCards(deck.cards, 'thr').map((c) => c.id), ['s3']);
});

test('cards from pasted text', () => {
  const cards = cardsFromText('Beacon\nWhen drawn: pick a unit\nScore 3VP\n\nPlunder\nScore 5VP', 'secondary');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].when, 'pick a unit');
  assert.equal(cards[0].text, 'Score 3VP');
  assert.equal(cards[1].kind, 'secondary');
});

test('merging decks keeps the primaries tied to dispositions of the same name', () => {
  const other = cleanDeck({ cards: [{ id: 'X', kind: 'disposition', name: 'hold' }, { id: 'q', kind: 'primary', name: 'New', disposition: 'X', vs: 'X' }, { id: 't', kind: 'twist', name: 'Night' }] });
  const m = mergeDecks(deck, other);
  assert.equal(m.cards.filter((c) => c.kind === 'disposition').length, 2, 'Hold not duplicated');
  const q = m.cards.find((c) => c.name === 'New')!;
  assert.equal(q.disposition, 'A');
  assert.ok(m.cards.some((c) => c.name === 'Night'));
});
