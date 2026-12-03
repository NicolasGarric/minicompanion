import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanGoals, goalProgress, monthGrid, moveId, ordered, sortGoals, stageReached } from '../../src/paint/hobby/planner.ts';

test('month grid starts on Monday and holds every day', () => {
  const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(g[0][0], null);
  assert.equal(g[0][1], '2026-12-01');
  assert.equal(g.flat().filter(Boolean).length, 31);
  assert.ok(g.every((w) => w.length === 7));
});

test('goals are cleaned and sorted into late, next and done', () => {
  const goals = cleanGoals([
    { id: 'a', title: 'Prime', day: '2026-12-01', createdAt: 1 },
    { id: 'b', title: 'Paint', day: '2026-12-10', createdAt: 2, stage: 'painted' },
    { id: 'c', title: 'Base', day: '2026-12-02', createdAt: 3, doneAt: 5 },
    { id: 'a', title: 'dup', day: '2026-12-01' },
    { id: 'd', title: 'bad day', day: 'tomorrow' },
    { id: 'e', title: 'x', day: '2026-12-05', stage: 'shiny' },
  ]);
  assert.deepEqual(goals.map((g) => g.id), ['a', 'b', 'c', 'e']);
  assert.equal(goals[3].stage, undefined);
  const s = sortGoals(goals, '2026-12-03');
  assert.deepEqual(s.late.map((g) => g.id), ['a']);
  assert.deepEqual(s.next.map((g) => g.id), ['e', 'b']);
  assert.deepEqual(s.done.map((g) => g.id), ['c']);
  assert.deepEqual(goalProgress(goals, '2026-12-01', '2026-12-31'), { done: 1, all: 4 });
  assert.ok(stageReached('based', 'painted'));
  assert.ok(!stageReached('primed', 'painted'));
});

test('gallery order keeps the saved order and adds new cards at the end', () => {
  assert.deepEqual(ordered(['a', 'b', 'c', 'd'], ['c', 'x', 'a']), ['c', 'a', 'b', 'd']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'a', 9), ['b', 'c', 'a']);
});
