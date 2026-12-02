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

test('one table system: a profile becomes a one-row table and back, older weapon texts become a table', async () => {
  const { convertSection, tableColumns, tableCells } = await import('../../src/paint/hobby/cards.ts');
  const prof = [{ l: 'Move', t: 't' as const, v: '6"' }, { l: 'Tough', t: 'n' as const, v: 4 }, { l: 'Save', t: 't' as const, v: '3+' }];
  const t = convertSection(prof, 'stats', 'table', [], 'Mist Captain');
  assert.deepEqual(t.cols, ['Move', 'Tough', 'Save']);
  assert.deepEqual(t.rows, [{ l: 'Mist Captain', t: 't', v: '6" | 4 | 3+' }]);
  const back = convertSection(t.rows, 'table', 'stats', t.cols, 'x');
  assert.deepEqual(back.rows, [{ l: 'Move', t: 't', v: '6"' }, { l: 'Tough', t: 'n', v: 4 }, { l: 'Save', t: 't', v: '3+' }]);
  const w = convertSection([
    { l: 'Mist lance', t: 't', v: 'Range 24" · A 2 · Hit 3+ · S 5\n[PIERCING 1]' },
    { l: 'Blade', t: 't', v: 'Melee · A 3 · Hit 3+ · S 4' },
  ], 'text', 'table', [], 'x');
  assert.deepEqual(w.cols, ['Range', 'A', 'Hit', 'S']);
  assert.deepEqual(tableCells(w.rows[0].v), { cells: ['24"', '2', '3+', '5'], chips: ['[PIERCING 1]'], note: '' });
  assert.deepEqual(tableCells(w.rows[1].v).cells, ['Melee', '3', '3+', '4']);
  const added = tableColumns(w.rows, w.cols, { add: 'D' });
  assert.deepEqual(added.cols, ['Range', 'A', 'Hit', 'S', 'D']);
  assert.equal(String(added.rows[0].v), '24" | 2 | 3+ | 5 | \n[PIERCING 1]');
  const removed = tableColumns(added.rows, added.cols, { remove: 1 });
  assert.deepEqual(removed.cols, ['Range', 'Hit', 'S', 'D']);
  assert.deepEqual(tableCells(removed.rows[1].v).cells, ['Melee', '3+', '4', '']);
  const moved = tableColumns(removed.rows, removed.cols, { move: 3, to: 0 });
  assert.deepEqual(moved.cols, ['D', 'Range', 'Hit', 'S']);
});

test('box shapes of a stats band are the player choice, stored in the band marker', async () => {
  const { sectionInfo, shapeOf, statsRow } = await import('../../src/paint/hobby/cards.ts');
  const plain = sectionInfo({ v: '§section:stats' });
  assert.equal(shapeOf(plain.shapes, 'Move'), 'box');
  assert.equal(shapeOf(plain.shapes, 'INV'), 'shield', 'an invulnerable save starts as a shield');
  const row = statsRow('Profile', { wounds: 'heart', inv: 'box', move: 'box' });
  assert.equal(row.v, '§section:stats:wounds=heart|inv=box', 'defaults are not written');
  const info = sectionInfo(row);
  assert.equal(info.kind, 'stats');
  assert.equal(shapeOf(info.shapes, 'Wounds'), 'heart');
  assert.equal(shapeOf(info.shapes, 'INV'), 'box', 'the player can undo the shield');
  assert.equal(shapeOf(sectionInfo({ v: '§section:stats:x=nonsense' }).shapes, 'x'), 'box');
});

test('block options live at the end of the marker, older markers read as before', async () => {
  const { sectionRow, sectionInfo, statsRow, isSection, writeOptions, readOptions } = await import('../../src/paint/hobby/cards.ts');
  const t = sectionRow('Weapons', 'table', ['Range', 'A'], { layout: 'stack', tone: 'alert', noHeader: true });
  assert.equal(t.v, '§section:table:Range|A~tone=alert,layout=stack,noHeader=1');
  assert.deepEqual(sectionInfo(t), { kind: 'table', cols: ['Range', 'A'], shapes: {}, opts: { tone: 'alert', layout: 'stack', noHeader: true } });
  const text = sectionRow('Rules', 'text', [], { text: 'inline', hideTitle: true });
  assert.equal(text.v, '§section:text~hideTitle=1,text=inline');
  assert.ok(isSection(text));
  assert.equal(sectionRow('Rules').v, '§section', 'no option: the older marker');
  const st = statsRow('Profile', { w: 'heart' }, { compact: true });
  assert.deepEqual(sectionInfo(st).opts, { compact: true });
  assert.deepEqual(sectionInfo(st).shapes, { w: 'heart' });
  assert.deepEqual(readOptions('tone=purple,layout=stack,bogus=1,filled=0'), { layout: 'stack' });
  assert.equal(writeOptions({}), '');
  assert.deepEqual(sectionInfo(sectionRow('A~B', 'table', ['x:y', 'p~q'])).cols, ['x y', 'p q'], 'columns cannot break the marker');
});
