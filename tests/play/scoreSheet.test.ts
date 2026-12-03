import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryTotal, cleanSheet, gameTotal, gameWinner, newGame, newSheet, roundTotal, seriesState, setScore, type ScoreSheet } from '../../src/play/lib/scoreSheet.ts';

const names = (k: string) => k;
const base = () => newSheet({ title: 'Final', players: ['Ana', 'Ben'], bestOf: 3, preset: 'standard', names });

test('a new sheet: one empty game, rounds and categories from the preset', () => {
  const s = base();
  assert.equal(s.games.length, 1);
  assert.deepEqual(s.categories.map((c) => c.name), ['primary', 'secondary', 'bonus']);
  assert.equal(s.games[0].scores[0][0].length, 5);
  assert.equal(s.games[0].scores[0][2].length, 1, 'a bonus is scored once');
});

test('scores are capped per round and per game, totals add up', () => {
  let s = base();
  s.categories[0] = { ...s.categories[0], perRound: 15 };
  s = setScore(s, 0, 0, 0, 0, 99);
  assert.equal(s.games[0].scores[0][0][0], 15, 'per round cap');
  for (let r = 1; r < 5; r++) s = setScore(s, 0, 0, 0, r, 15);
  assert.equal(categoryTotal(s, s.games[0], 0, 0), 50, 'per game cap');
  s = setScore(s, 0, 0, 2, 0, 12);
  assert.equal(s.games[0].scores[0][2][0], 10, 'bonus capped');
  assert.equal(gameTotal(s, s.games[0], 0), 60);
  assert.equal(roundTotal(s, s.games[0], 0, 1), 15);
});

test('game winner only once the game is over, draws count for nobody', () => {
  let s = base();
  s = setScore(s, 0, 1, 1, 0, 8);
  assert.equal(gameWinner(s, s.games[0]), null);
  s.games[0].done = true;
  assert.equal(gameWinner(s, s.games[0]), 1);
  const d: ScoreSheet = { ...s, games: [{ ...newGame(s), done: true }] };
  assert.equal(gameWinner(d, d.games[0]), 'draw');
});

test('best of 3: two wins end the series; another game only when the previous one is over', () => {
  let s = base();
  assert.equal(seriesState(s).canAddGame, false);
  s = setScore(s, 0, 0, 0, 0, 10);
  s.games[0].done = true;
  let st = seriesState(s);
  assert.deepEqual(st.wins, [1, 0]);
  assert.equal(st.canAddGame, true);
  s.games.push({ ...newGame(s) });
  s = setScore(s, 1, 0, 0, 0, 5);
  s.games[1].done = true;
  st = seriesState(s);
  assert.equal(st.winner, 0);
  assert.equal(st.over, true);
  assert.equal(st.canAddGame, false);
  assert.deepEqual(st.vp, [15, 0]);
});

test('best of 5 needs three wins; all games played without a winner is a draw', () => {
  const s5 = newSheet({ title: 'x', players: ['A', 'B'], bestOf: 5, preset: 'simple', names });
  assert.equal(seriesState(s5).need, 3);
  const s1 = newSheet({ title: 'x', players: ['A', 'B'], bestOf: 1, preset: 'simple', names });
  s1.games[0].done = true;
  const st = seriesState(s1);
  assert.equal(st.draw, true);
  assert.equal(st.over, true);
});

test('unreadable or oversized data is cleaned', () => {
  const s = cleanSheet({ title: 'x'.repeat(200), players: ['', 'B'], bestOf: 7, rounds: 40, categories: [{ name: 'P', perRound: -3 }], games: [{ scores: [[[1, 2, 'z']], [[5000]]], done: true, first: 3 }] });
  assert.equal(s.title.length, 80);
  assert.deepEqual(s.players, ['#1', 'B']);
  assert.equal(s.bestOf, 1);
  assert.equal(s.rounds, 8);
  assert.deepEqual(s.categories, [{ name: 'P' }]);
  assert.deepEqual(s.games[0].scores[0][0].slice(0, 3), [1, 2, 0]);
  assert.equal(s.games[0].scores[1][0][0], 999);
  assert.equal('first' in s.games[0], false);
  assert.equal(cleanSheet(null).games.length, 1);
});
