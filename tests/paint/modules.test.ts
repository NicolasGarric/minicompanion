import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, MODULE_GROUPS, moduleSize } from '../../src/paint/hobby/modules.ts';
import { fromBlocks, toBlocks } from '../../src/paint/hobby/blocks.ts';
import { cleanInfo, sectionInfo, tableCells, MAX_LINES } from '../../src/paint/hobby/cards.ts';

const L = (k: string) => k.replace('mod.c.', '');

test('every module builds blocks that fit a card and survive a save', () => {
  const ids = new Set<string>();
  for (const m of MODULES) {
    assert.ok(!ids.has(m.id), m.id);
    ids.add(m.id);
    assert.ok((MODULE_GROUPS as readonly string[]).includes(m.group));
    const blocks = m.build(L);
    assert.ok(blocks.length >= 1, m.id);
    assert.ok(moduleSize(blocks) <= MAX_LINES, m.id);
    const rows = fromBlocks([], blocks);
    // Saved rows keep their blocks (rows without a name are dropped by the save, only in tables)
    const back = toBlocks(cleanInfo(rows), () => false, { stats: 'p', texts: 'r' }).blocks;
    assert.deepEqual(back.map((b) => [b.title, b.kind]), blocks.map((b) => [b.title, b.kind]), m.id);
    for (const b of blocks) if (b.kind === 'table') for (const r of b.rows) assert.equal(tableCells(r.v).cells.length, b.cols.length, m.id);
  }
});

test('the special save starts as a shield, weapon tables share their columns', () => {
  const [inv] = MODULES.find((m) => m.id === 'statsInv')!.build(L);
  assert.equal(inv.shapes.inv, 'shield');
  const [r, m] = MODULES.find((x) => x.id === 'weaponsBoth')!.build(L);
  assert.deepEqual(r.cols, m.cols);
  assert.equal(tableCells(m.rows[0].v).cells[0], 'melee');
  assert.equal(sectionInfo({ v: '§section:stats' }).kind, 'stats');
});
