import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, cleanEntries, dropUnits, mergeEntryRows, removeEntry, unitOf } from '../../src/paint/hobby/entries.ts';
import { isSection, sectionRow, type InfoLine } from '../../src/paint/hobby/cards.ts';

const show = (rows: InfoLine[]) => rows.map((x) => (isSection(x) ? `[${x.l}]` : `${x.l}=${x.v}`));

test('list rows come first and replace the card rows and sections of the same name', () => {
  const card: InfoLine[] = [{ l: 'Points', t: 'n', v: 80 }, sectionRow('Profile'), { l: 'M', t: 'n', v: 5 }, sectionRow('Wargear'), { l: 'Shield', t: 't', v: '' }];
  const rows: InfoLine[] = [{ l: 'points', t: 'n', v: 90 }, { l: 'Warlord', t: 't', v: '' }, sectionRow('wargear'), { l: 'Axe', t: 't', v: '' }];
  assert.deepEqual(show(mergeEntryRows(card, rows)), ['points=90', 'Warlord=', '[Profile]', 'M=5', '[wargear]', 'Axe=']);
  assert.equal(mergeEntryRows(card, []), card);
});

test('the first use of a unit keeps its id, a second use gets its own key and rows', () => {
  let s = addEntry([], {}, 'u1');
  assert.deepEqual(s.groups, [['u1']]);
  assert.deepEqual(s.entries, {});
  s = addEntry(s.groups, s.entries, 'u1', null, [{ l: 'Points', t: 'n', v: 100 }]);
  const k = s.key!;
  assert.notEqual(k, 'u1');
  assert.equal(unitOf(k, s.entries), 'u1');
  assert.deepEqual(s.groups, [['u1'], [k]]);
  // a hero linked to u1 joins the group of its first entry
  s = addEntry(s.groups, s.entries, 'hero', 'u1');
  assert.deepEqual(s.groups, [['u1', 'hero'], [k]]);
  // removing an entry removes its rows
  const r = removeEntry(s.groups, s.entries, k);
  assert.deepEqual(r.groups, [['u1', 'hero']]);
  assert.deepEqual(r.entries, {});
});

test('deleting a unit takes all its entries out of the list', () => {
  let s = addEntry([], {}, 'u1');
  s = addEntry(s.groups, s.entries, 'u1');
  s = addEntry(s.groups, s.entries, 'u2');
  const r = dropUnits(s.groups, s.entries, new Set(['u1']));
  assert.deepEqual(r.groups, [['u2']]);
  assert.deepEqual(r.entries, {});
});

test('entries are cleaned: unknown keys and empty ones dropped', () => {
  const e = cleanEntries([['a', 'b']], { a: { rows: [] }, b: { u: 'x', rows: [{ l: '', t: 't', v: '' }] }, zz: { rows: [{ l: 'P', t: 'n', v: 1 }] } });
  assert.deepEqual(e, { b: { u: 'x', rows: [] } });
});

test('a list hides rows and whole sections of the card, the card keeps them', async () => {
  const { applyHide, entryCard, hideKey } = await import('../../src/paint/hobby/entries.ts');
  const card: InfoLine[] = [sectionRow('Ranged weapons'), { l: 'Bolt rifle', t: 't', v: 'A2' }, { l: 'Plasma', t: 't', v: 'A1' }, sectionRow('Abilities'), { l: 'Veil', t: 't', v: '' }];
  const hide = [hideKey({ l: 'Plasma', t: 't', v: 'A1' }, 'Ranged weapons'), hideKey(sectionRow('abilities'))];
  assert.deepEqual(show(applyHide(card, hide)), ['[Ranged weapons]', 'Bolt rifle=A2']);
  assert.deepEqual(show(entryCard(card, { rows: [{ l: 'Points', t: 'n', v: 90 }], hide })), ['Points=90', '[Ranged weapons]', 'Bolt rifle=A2']);
  assert.equal(card.length, 5);
  assert.deepEqual(cleanEntries([['a']], { a: { rows: [], hide: [hide[0], hide[0]] } }), { a: { rows: [], hide: [hide[0]] } });
});

test('a leader is attached to the unit it leads, and taken out again', async () => {
  const { attachEntry } = await import('../../src/paint/hobby/entries.ts');
  const g = [['a'], ['b'], ['c']];
  assert.deepEqual(attachEntry(g, 'c', 'a'), [['a', 'c'], ['b']]);
  assert.deepEqual(attachEntry([['a', 'c'], ['b']], 'c', null), [['a'], ['c'], ['b']]);
  assert.deepEqual(attachEntry([['a', 'c'], ['b']], 'c', 'b'), [['a'], ['b', 'c']]);
  assert.deepEqual(attachEntry(g, 'b', null), g);
  assert.deepEqual(attachEntry(g, 'a', 'zz'), g);
});
