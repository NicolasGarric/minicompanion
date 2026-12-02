import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchUnits, mergeCard, normName, parseArmyFile } from '../../src/paint/hobby/armyImport.ts';
import { isSection, sectionRow, type InfoLine } from '../../src/paint/hobby/cards.ts';

// Invented army only
const file = JSON.stringify({
  format: 'minicompanion-army', version: 1, name: 'Mist wardens',
  rules: { groups: [{ title: 'Army rule', items: [{ name: 'Veil', text: 'Hidden.' }] }], detachments: [{ id: 'v', name: 'Vanguard', groups: [] }] },
  units: [
    { name: 'Gardien de la Brûme', sections: [{ title: 'Profile', rows: [{ l: 'M', t: 'n', v: 5 }] }, { title: 'Ranged weapons', rows: [{ l: 'Lance-éclair', t: 't', v: 'Range 18"' }] }] },
    { name: 'Lost scout', sections: [] },
    { nope: 1 },
  ],
});

test('a file is read, anything else is refused', () => {
  const f = parseArmyFile(file);
  assert.equal(f.name, 'Mist wardens');
  assert.equal(f.units.length, 2);
  assert.equal(f.rules?.detachments[0].name, 'Vanguard');
  assert.throws(() => parseArmyFile('{"format":"other"}'), /format/);
  assert.throws(() => parseArmyFile('not json'), /format/);
});

test('units match by name, case and accents ignored', () => {
  assert.equal(normName('  Gardien  de la BRÛME '), 'gardien de la brume');
  const f = parseArmyFile(file);
  const { matched, unmatched } = matchUnits([{ id: 'u1', name: 'gardien de la brume' }, { id: 'u2', name: 'Other' }], f.units);
  assert.deepEqual(matched.map((m) => m.unit.id), ['u1']);
  assert.deepEqual(unmatched.map((u) => u.name), ['Lost scout']);
});

test('the card keeps the player rows, imported sections replace those of the same title', () => {
  const f = parseArmyFile(file);
  const rows: InfoLine[] = [{ l: 'Points', t: 'n', v: 90 }, { l: 'Warlord', t: 't', v: '' }, sectionRow('Wargear'), { l: '1x Shield', t: 't', v: '' }, sectionRow('profile'), { l: 'M', t: 'n', v: 4 }];
  const { rows: out, dropped } = mergeCard(rows, f.units[0]);
  assert.equal(dropped, 0);
  assert.deepEqual(out.map((x) => (isSection(x) ? `[${x.l}]` : `${x.l}=${x.v}`)), ['Points=90', 'Warlord=', '[Wargear]', '1x Shield=', '[Profile]', 'M=5', '[Ranged weapons]', 'Lance-éclair=Range 18"']);
  // importing again changes nothing
  assert.deepEqual(mergeCard(out, f.units[0]).rows, out);
});

test('a card never goes over 80 rows', () => {
  const big = { name: 'X', sections: [{ title: 'A', kind: 'text' as const, cols: [], rows: Array.from({ length: 85 }, (_, i): InfoLine => ({ l: `r${i}`, t: 'n', v: i })) }] };
  const { rows, dropped } = mergeCard([], big);
  assert.equal(rows.length, 80);
  assert.equal(dropped, 6);
});

test('completing a card only adds what it does not have', async () => {
  const { completeCard } = await import('../../src/paint/hobby/armyImport.ts');
  const mine: InfoLine[] = [{ l: 'Points', t: 'n', v: 90 }, sectionRow('Profile'), { l: 'M', t: 'n', v: 6 }];
  const other: InfoLine[] = [{ l: 'Points', t: 'n', v: 80 }, sectionRow('profile'), { l: 'M', t: 'n', v: 5 }, { l: 'T', t: 'n', v: 4 }, sectionRow('Abilities'), { l: 'Veil', t: 't', v: 'x' }];
  assert.deepEqual(completeCard(mine, other).map((x) => (isSection(x) ? `[${x.l}]` : `${x.l}=${x.v}`)), ['Points=90', '[Profile]', 'M=6', 'T=4', '[Abilities]', 'Veil=x']);
});
