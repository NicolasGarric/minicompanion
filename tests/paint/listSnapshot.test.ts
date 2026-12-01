import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot, readSnapshot, snapshotTotal } from '../../src/paint/hobby/listSnapshot.ts';

// Invented army only
const armies = [
  {
    id: 'a1', name: 'Mist wardens', colour: '#3b8f6b', costLabel: 'Crowns',
    rules: { groups: [{ title: 'Army rule', items: [{ name: 'Veil', text: 'Hidden.' }] }], detachments: [{ id: 'd1', name: 'Vanguard', groups: [] }, { id: 'd2', name: 'Bulwark', groups: [] }] },
    units: [
      { id: 'u1', name: 'Guardian', role: 'leader', count: 1, info: [{ l: 'Crowns', t: 'n' as const, v: 90 }], linkedTo: 'u2' },
      { id: 'u2', name: 'Lancers', role: 'troop', count: 10, info: [{ l: 'Crowns', t: 'n' as const, v: 150 }] },
      { id: 'u3', name: 'Not in the list', role: 'troop', count: 5 },
    ],
  },
  { id: 'a2', name: 'Unused', colour: '#000000', units: [{ id: 'x', name: 'X', role: 'troop', count: 1 }] },
];

test('the snapshot keeps only what the list uses, rules limited to the picked detachments', () => {
  const s = buildSnapshot({ groups: [['u2', 'u1']], detachments: ['d1'] }, armies, (u) => u.info ?? []);
  assert.deepEqual(s.armies.map((a) => a.name), ['Mist wardens']);
  assert.deepEqual(s.units.map((u) => u.name), ['Lancers', 'Guardian']);
  assert.equal(s.units[1].link, 'u2');
  assert.deepEqual(s.armies[0].rules?.detachments.map((d) => d.name), ['Vanguard']);
  assert.deepEqual(s.detachments, ['d1']);
  assert.equal(snapshotTotal(s, ['Points']), 240);
});

test('without rules nothing of them is shared', () => {
  const s = buildSnapshot({ groups: [['u1']], detachments: ['d1'] }, armies, (u) => u.info ?? [], false);
  assert.equal(s.armies[0].rules, undefined);
  assert.deepEqual(s.detachments, []);
});

test('a snapshot read from the server drops what is malformed', () => {
  const s = readSnapshot({
    armies: [{ k: 'a', name: 'A', colour: 'red' }, { name: 'no key' }],
    units: [{ k: 'u', army: 'a', name: 'U', role: 'boss', count: 5000, info: [{ l: 'M', t: 'n', v: 5 }], link: 'ghost' }, { k: 'v', army: 'zz', name: 'V' }],
    groups: [['u', 'v'], ['ghost']],
    detachments: ['nope'],
  });
  assert.equal(s.armies.length, 1);
  assert.equal(s.armies[0].colour, '#1d2a5b');
  assert.deepEqual(s.units.map((u) => [u.k, u.role, u.count, u.link]), [['u', 'other', 999, undefined]]);
  assert.deepEqual(s.groups, [['u']]);
  assert.deepEqual(s.detachments, []);
  assert.deepEqual(readSnapshot(null), { v: 1, armies: [], units: [], groups: [], detachments: [] });
});

test('a unit used twice gives two entries with their own list rows', () => {
  const s = buildSnapshot({ groups: [['u2'], ['k2']], entries: { k2: { u: 'u2', rows: [{ l: 'Crowns', t: 'n', v: 75 }] } } }, armies, (u) => u.info ?? []);
  assert.deepEqual(s.units.map((u) => [u.k, u.src, u.name]), [['u2', 'u2', 'Lancers'], ['k2', 'u2', 'Lancers']]);
  assert.equal(snapshotTotal(s, []), 150 + 75);
  const back = readSnapshot(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.units[1].rows, [{ l: 'Crowns', t: 'n', v: 75 }]);
});
