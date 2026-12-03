import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanShared, cleanSide, drawFor, newShared, newSide, nextPhase, prevPhase, primaries, toScoreSheet, totals } from '../../src/play/lib/liveGame.ts';
import { cleanDeck } from '../../src/play/lib/missionDeck.ts';
import { gameTotal, seriesState } from '../../src/play/lib/scoreSheet.ts';

const deck = cleanDeck({
  name: 'd',
  cards: [
    { id: 'A', kind: 'disposition', name: 'Hold' }, { id: 'B', kind: 'disposition', name: 'Purge' },
    { id: 'p1', kind: 'primary', name: 'AA', disposition: 'A', vs: 'A' }, { id: 'p2', kind: 'primary', name: 'AB', disposition: 'A', vs: 'B' },
    { id: 'p3', kind: 'primary', name: 'BA', disposition: 'B', vs: 'A' }, { id: 'p4', kind: 'primary', name: 'BB', disposition: 'B', vs: 'B' },
    { id: 's1', kind: 'secondary', name: 'S1', side: 'attacker' }, { id: 's2', kind: 'secondary', name: 'S2', side: 'defender' },
    { id: 's3', kind: 'secondary', name: 'S3', side: 'attacker' }, { id: 's4', kind: 'secondary', name: 'S4', side: 'defender' },
  ],
});

test('phases go round by round, turn by turn, and back', () => {
  let s = { ...newShared('strike'), first: 'guest' as const, turn: 'guest' as const };
  for (let i = 0; i < 4; i++) s = nextPhase(s);
  assert.equal(s.phase, 'fight');
  s = nextPhase(s);
  assert.deepEqual([s.round, s.turn, s.phase], [1, 'host', 'command']);
  for (let i = 0; i < 5; i++) s = nextPhase(s);
  assert.deepEqual([s.round, s.turn, s.phase], [2, 'guest', 'command']);
  s = prevPhase(s);
  assert.deepEqual([s.round, s.turn, s.phase], [1, 'host', 'fight']);
  let end = { ...s, round: 5, phase: 'fight' as const, turn: 'host' as const };
  end = nextPhase(end);
  assert.equal(end.done, true);
  assert.equal(prevPhase(end).done, undefined);
});

test('each player gets the primary of their disposition against the other', () => {
  const s = { ...newShared('strike'), deck, revealed: { host: 'A', guest: 'B' } };
  const p = primaries(s)!;
  assert.equal(p.host?.name, 'AB');
  assert.equal(p.guest?.name, 'BA');
});

test('secondaries are drawn from the attacker or defender cards', () => {
  const s = { ...newShared('strike'), deck, attacker: 'guest' as const };
  const host = drawFor(s, 'host', newSide('Ana'));
  const guest = drawFor(s, 'guest', newSide('Ben'));
  assert.deepEqual([...host.sec.hand].sort(), ['s2', 's4']);
  assert.deepEqual([...guest.sec.hand].sort(), ['s1', 's3']);
});

test('totals are capped and the finished game becomes a score sheet', () => {
  const a = { ...newSide('Ana'), primary: [15, 15, 15, 15, 15], secondary: [10, 0, 0, 0, 0], bonus: 10 };
  assert.deepEqual(totals(a), { primary: 50, secondary: 10, bonus: 10, total: 70 });
  const b = { ...newSide('Ben'), primary: [5, 5, 5, 5, 5], secondary: [5, 5, 5, 5, 5], bonus: 0 };
  const s = { ...newShared('strike'), deck, revealed: { host: 'A', guest: 'B' }, first: 'guest' as const };
  const sheet = toScoreSheet(s, a, b, 'Game', (k) => k);
  assert.equal(gameTotal(sheet, sheet.games[0], 0), 70);
  assert.equal(gameTotal(sheet, sheet.games[0], 1), 50);
  assert.equal(seriesState(sheet).winner, 0);
  assert.equal(sheet.games[0].label, 'AB / BA');
  assert.equal(sheet.games[0].first, 1);
});

test('stored states are cleaned', () => {
  const s = cleanShared({ mode: 'x', round: 9, phase: 'nap', turn: 'me' });
  assert.deepEqual([s.mode, s.round, s.phase, s.turn], ['strike', 5, 'command', 'host']);
  const side = cleanSide({ cp: -3, primary: [1, 'x'], sec: { hand: ['a', 3] } }, 'Ana');
  assert.equal(side.cp, 0);
  assert.equal(side.name, 'Ana');
  assert.deepEqual(side.primary, [1, 0, 0, 0, 0]);
  assert.deepEqual(side.sec.hand, ['a']);
});
