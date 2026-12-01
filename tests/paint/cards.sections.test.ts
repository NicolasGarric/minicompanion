import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanInfo, isSection, withSections, searchCards, sectionRow, splitSections, type InfoLine } from '../../src/paint/hobby/cards.ts';

const rows: InfoLine[] = [
  { l: 'Move', t: 'n', v: 6 },
  sectionRow('Ranged weapons'),
  { l: 'Fog rifle', t: 't', v: '24"' },
  sectionRow('Abilities'),
  { l: 'Veil', t: 't', v: 'Hidden' },
];

test('sections split the rows in the player order', () => {
  const { lead, sections } = splitSections(rows);
  assert.deepEqual(lead.map((x) => x.l), ['Move']);
  assert.deepEqual(sections.map((s) => [s.title, s.rows.map((x) => x.l)]), [['Ranged weapons', ['Fog rifle']], ['Abilities', ['Veil']]]);
});

test('a section is a plain text row: it survives cleaning and is not searched by its marker', () => {
  const kept = cleanInfo(rows);
  assert.equal(kept.filter(isSection).length, 2);
  assert.equal(searchCards([{ name: 'X', info: rows }], 'section').length, 0);
  assert.equal(searchCards([{ name: 'X', info: rows }], 'ranged').length, 1);
});

test('rows of older cards go under two renamable sections, cost and links stay on top', () => {
  const old: InfoLine[] = [{ l: 'Points', t: 'n', v: 90 }, { l: 'Warlord', t: 't', v: '' }, { l: 'Move', t: 'n', v: 5 }, sectionRow('Wargear'), { l: 'Shield', t: 't', v: '' }];
  const out = withSections(old, { stats: 'Profile', texts: 'Weapons & rules' }, (x) => x.l === 'Points');
  assert.deepEqual(out.map((x) => (isSection(x) ? `[${x.l}]` : x.l)), ['Points', '[Profile]', 'Move', '[Weapons & rules]', 'Warlord', '[Wargear]', 'Shield']);
  assert.equal(withSections(out, { stats: 'P', texts: 'W' }, (x) => x.l === 'Points'), out);
});
