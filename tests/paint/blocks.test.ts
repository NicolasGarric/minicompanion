import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionRow, statsRow, type InfoLine } from '../../src/paint/hobby/cards.ts';
import { blankBlock, blockTemplates, copyBlock, fromBlocks, moveItem, tierLabel, tierParts, toBlocks, typedValue } from '../../src/paint/hobby/blocks.ts';

// Invented card only
const card: InfoLine[] = [
  { l: 'Points', t: 'n', v: 60 },
  statsRow('Profile', { wounds: 'heart' }), { l: 'Move', t: 't', v: '6"' }, { l: 'Wounds', t: 'n', v: 4 },
  sectionRow('Weapons', 'table', ['Range', 'A']), { l: 'Mist lance', t: 't', v: '24" | 2\n[PIERCING 1]' },
  sectionRow('Abilities'), { l: 'Fog walk', t: 't', v: 'Moves through walls.' },
];
const keepCost = (x: InfoLine) => x.t === 'n' && x.l === 'Points';
const titles = { stats: 'Profile', texts: 'Rules' };

test('a card becomes blocks and back without change', () => {
  const { lead, blocks } = toBlocks(card, keepCost, titles);
  assert.deepEqual(lead, [{ l: 'Points', t: 'n', v: 60 }]);
  assert.deepEqual(blocks.map((b) => [b.title, b.kind]), [['Profile', 'stats'], ['Weapons', 'table'], ['Abilities', 'text']]);
  assert.deepEqual(blocks[0].shapes, { wounds: 'heart' });
  assert.deepEqual(blocks[1].cols, ['Range', 'A']);
  assert.deepEqual(fromBlocks(lead, blocks), card);
});

test('older loose rows get blocks of their own, numbers then texts', () => {
  const { blocks } = toBlocks([{ l: 'Tough', t: 'n', v: 4 }, { l: 'Brave', t: 't', v: 'x' }], () => false, titles);
  assert.deepEqual(blocks.map((b) => [b.title, b.kind, b.rows.length]), [['Profile', 'stats', 1], ['Rules', 'text', 1]]);
});

test('blocks move, are made empty, copied with or without content', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  const labels = { leader: 'Leader', keywords: 'Keywords', rule: 'Rule', tier: '1 model' };
  assert.equal(blankBlock('table', 'T', labels).cols.length, 3);
  assert.deepEqual(blankBlock('costs', 'C', labels).rows, [{ l: '1 model', t: 'n', v: 0 }]);
  const { blocks } = toBlocks(card, keepCost, titles);
  const structure = copyBlock(blocks[0], false);
  assert.deepEqual(structure.rows, [{ l: 'Move', t: 't', v: '' }, { l: 'Wounds', t: 'n', v: 0 }]);
  assert.deepEqual(structure.shapes, { wounds: 'heart' });
  assert.deepEqual(copyBlock(blocks[1], false).rows, []);
  assert.deepEqual(copyBlock(blocks[1], false).cols, ['Range', 'A']);
  const full = copyBlock(blocks[1], true);
  full.rows[0].l = 'changed';
  assert.equal(blocks[1].rows[0].l, 'Mist lance', 'a copy never touches the source');
});

test('templates come from other cards, one per title, kind and columns', () => {
  const t = blockTemplates([{ name: 'A', info: card }, { name: 'B', info: card }, { name: 'C' }], 'Z');
  assert.deepEqual(t.map((x) => `${x.unit}:${x.block.title}`), ['A:Profile', 'A:Weapons', 'A:Abilities']);
  assert.deepEqual(blockTemplates([{ name: 'A', info: card }], 'A'), []);
});

test('values are typed, cost tiers read and written', () => {
  assert.deepEqual(typedValue('T', ' 5 '), { l: 'T', t: 'n', v: 5 });
  assert.deepEqual(typedValue('SV', '3+'), { l: 'SV', t: 't', v: '3+' });
  assert.deepEqual(tierParts('5 models (3rd+)'), ['5 models', 3]);
  assert.deepEqual(tierParts('1 model'), ['1 model', 1]);
  assert.equal(tierLabel('10 models', 2), '10 models (2nd+)');
  assert.equal(tierLabel('10 models', 4), '10 models (4th+)');
  assert.equal(tierLabel('1 model', 1), '1 model');
});

test('quick entry: values, table rows and abilities pasted', async () => {
  const { pasteValues, pasteRows, pasteEntries } = await import('../../src/paint/hobby/blocks.ts');
  assert.deepEqual(pasteValues('6" 4 3+ 5  6+ 1'), ['6"', '4', '3+', '5', '6+', '1']);
  assert.deepEqual(pasteValues('6" | 4 | 3+'), ['6"', '4', '3+']);
  assert.deepEqual(pasteRows('Mist lance 24" 3 2+ 6 -2 2 [PIERCING 1]\nBlade Melee 3 3+ 4 0 1', 6), [
    { name: 'Mist lance', cells: ['24"', '3', '2+', '6', '-2', '2'], chips: ['[PIERCING 1]'] },
    { name: 'Blade', cells: ['Melee', '3', '3+', '4', '0', '1'], chips: [] },
  ]);
  assert.deepEqual(pasteRows('Big gun | 36" | D6', 3), [{ name: 'Big gun', cells: ['36"', 'D6'], chips: [] }]);
  assert.deepEqual(pasteEntries('Fog walk: moves through walls.\nand mist.\nBrave: never flees'), [['Fog walk', 'moves through walls. and mist.'], ['Brave', 'never flees']]);
});
