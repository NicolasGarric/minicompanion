import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addChild, cleanTemplate, countNodes, duplicateNode, fieldValue, findNode, indentNode, moveNode, newNode, outdentNode, parentOf,
  presetTemplate, removeNode, setStyle, tableEdit, wrapNode, PRESETS, TEMPLATE_MAX, type TNode,
} from '../../src/paint/hobby/template.ts';
import { sectionRow, statsRow, type InfoLine } from '../../src/paint/hobby/cards.ts';

test('blocks nest, move, wrap, duplicate and leave their container', () => {
  let root: TNode = newNode('col');
  const row = newNode('row');
  const a = newNode('text', { text: 'A' });
  const b = newNode('text', { text: 'B' });
  root = addChild(root, root.id, row);
  root = addChild(root, row.id, a);
  root = addChild(root, row.id, b);
  assert.equal(countNodes(root), 4);
  root = moveNode(root, b.id, -1);
  assert.deepEqual(findNode(root, row.id)!.children!.map((c) => c.text), ['B', 'A']);
  root = wrapNode(root, a.id, 'box');
  const box = parentOf(root, a.id)!.parent;
  assert.equal(box.kind, 'box');
  root = outdentNode(root, a.id);
  assert.equal(parentOf(root, a.id)!.parent.id, row.id, 'out of the box, back in the row');
  root = indentNode(root, a.id);
  assert.equal(parentOf(root, a.id)!.parent.kind, 'box', 'into the container before it');
  root = duplicateNode(root, row.id);
  assert.equal(root.children!.length, 2);
  assert.notEqual(root.children![1].id, row.id);
  root = removeNode(root, row.id);
  assert.equal(root.children!.length, 1);
  root = setStyle(root, root.id, { bg: 'army', pad: 2 });
  assert.deepEqual(root.style, { bg: 'army', pad: 2 });
  root = setStyle(root, root.id, { bg: undefined });
  assert.deepEqual(root.style, { pad: 2 });
});

test('stored templates are cleaned: kinds, colours, depth and size capped', () => {
  let deep: unknown = { kind: 'text', text: 'leaf' };
  for (let i = 0; i < 20; i++) deep = { kind: 'box', children: [deep] };
  const t = cleanTemplate({ name: '  Mine  ', ratio: 'odd', root: { kind: 'col', style: { bg: '#12abef', color: 'javascript:x', pad: 9 }, children: [{ kind: 'nope' }, deep, { kind: 'table', cells: [['a', 5]] }] } });
  assert.equal(t.name, 'Mine');
  assert.equal(t.ratio, 'card');
  assert.deepEqual(t.root.style, { bg: '#12abef' });
  assert.equal(t.root.children!.length, 2);
  assert.ok(countNodes(t.root) <= TEMPLATE_MAX.depth + 3);
  assert.deepEqual(t.root.children![1].cells, [['a', '']]);
  const wide = cleanTemplate({ root: { kind: 'col', children: Array.from({ length: 500 }, () => ({ kind: 'text' })) } });
  assert.equal(countNodes(wide.root), TEMPLATE_MAX.nodes);
  assert.equal(cleanTemplate({ root: { kind: 'text', text: 'x' } }).root.kind, 'col', 'the root is always a container');
});

test('spreadsheet: rows and columns', () => {
  let c = [['A', 'B']];
  c = tableEdit(c, { addRow: true });
  c = tableEdit(c, { addCol: true });
  c = tableEdit(c, { set: [1, 2, 'x'] });
  assert.deepEqual(c, [['A', 'B', ''], ['', '', 'x']]);
  c = tableEdit(c, { delCol: 0 });
  assert.deepEqual(c, [['B', ''], ['', 'x']]);
});

test('fields read the unit card', () => {
  const T = (l: string, v: string): InfoLine => ({ l, t: 't', v });
  const N = (l: string, v: number): InfoLine => ({ l, t: 'n', v });
  const rows: InfoLine[] = [
    N('Points', 70), statsRow('Profile', {}), T('M', '5"'), N('T', 5), T('SV', '4+'),
    sectionRow('Ranged weapons', 'table', ['Range', 'A']), T('Bolter', '24" | 2'),
    sectionRow('Melee weapons', 'table', ['Range', 'A']), T('Axe', 'Melee | 3'),
    sectionRow('Abilities'), T('Stubborn', 'Never gives up'),
    sectionRow('Keywords', 'chips'), T('Keywords', 'Infantry, Hearthkyn'),
  ];
  const u = { name: 'Warriors', army: 'Votann', role: 'troop', cost: 90, models: 10, painted: 4, rows };
  assert.deepEqual(fieldValue('name', u), { type: 'text', label: 'name', text: 'Warriors' });
  assert.deepEqual(fieldValue('stat:SV', u), { type: 'text', label: 'SV', text: '4+' });
  const r = fieldValue('ranged', u);
  assert.equal(r?.type, 'table');
  assert.deepEqual(r?.type === 'table' && r.rows, [['Bolter', '24"', '2']]);
  assert.equal(fieldValue('melee', u)?.type, 'table');
  assert.equal(fieldValue('abilities', u)?.type, 'list');
  assert.deepEqual(fieldValue('keywords', u), { type: 'text', label: 'keywords', text: 'Infantry, Hearthkyn' });
  assert.equal(fieldValue('gear', u)?.type === 'text' && (fieldValue('gear', u) as { text: string }).text, 'Bolter, Axe');
  assert.equal(fieldValue('section:melee weapons', u)?.type, 'table');
  assert.equal(fieldValue('composition', u), null);
});

test('every starter template is valid once cleaned', () => {
  for (const p of PRESETS) {
    const t = presetTemplate(p, p);
    assert.deepEqual(cleanTemplate(JSON.parse(JSON.stringify(t))).root.children!.length, t.root.children!.length, p);
  }
});

import { templateBlocks, templateFields } from '../../src/paint/hobby/template.ts';

test('a template prepares the blocks its fields need, once', () => {
  const t = presetTemplate('character', 'C');
  const fields = templateFields(t.root);
  assert.ok(fields.includes('ranged') && fields.includes('stat:SV'));
  const L = { profile: 'Profile', ranged: 'Ranged weapons', melee: 'Melee weapons', abilities: 'Abilities', keywords: 'Keywords', composition: 'Composition', costs: 'Costs', rule: 'Rule', tier: '1 model', range: 'Range', attacks: 'A', skillRanged: 'BS', skillMelee: 'WS' };
  const blocks = templateBlocks(t, [], L);
  assert.deepEqual(blocks.map((b) => b.kind), ['stats', 'table', 'table', 'text', 'costs', 'chips']);
  assert.deepEqual(blocks[0].rows.map((r) => r.l), ['M', 'T', 'SV', 'W', 'LD', 'OC']);
  const rows = [sectionRow('Melee weapons', 'table', ['Range', 'A']), { l: 'Axe', t: 't' as const, v: 'Melee | 3' }];
  assert.ok(!templateBlocks(t, rows, L).some((b) => b.title === 'Melee weapons'), 'already on the card');
});
