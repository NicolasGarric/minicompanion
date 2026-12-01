import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeCards, linkedRules } from '../../src/paint/hobby/gameMode.ts';
import { sectionRow, type InfoLine } from '../../src/paint/hobby/cards.ts';

// Invented units and rules only
const squad = (id: string, pts: number, gun = 'Fog rifle'): { id: string; name: string; rows: InfoLine[] } =>
  ({ id, name: 'Lancers', rows: [{ l: 'Points', t: 'n', v: pts }, sectionRow('Ranged weapons'), { l: gun, t: 't', v: 'A2' }] });

test('perfect duplicates become one card ×n with the summed cost, different ones stay', () => {
  const hero = { id: 'h', name: 'Warden', rows: [{ l: 'Points', t: 'n' as const, v: 90 }], links: [['a', 'Lancers'], ['b', 'Lancers']] as [string, string][] };
  const r = dedupeCards([squad('a', 100), hero, squad('b', 110), squad('c', 100, 'Plasma')], [['a', 'h'], ['b'], ['c']], ['Points']);
  assert.deepEqual(r.cards.map((c) => [c.id, c.count]), [['a', 2], ['h', 1], ['c', 1]]);
  assert.equal(r.cards[0].rows[0].v, 210);
  assert.deepEqual(r.groups, [['a', 'h'], ['c']]);
  assert.deepEqual(r.cards[1].links, [['a', 'Lancers']]);
});

test('rules named on a card are found, short or absent names are not', () => {
  const rules = [
    { name: 'Bastion Shield', text: 'Tougher.', from: 'Vanguard · Enhancements' },
    { name: 'Veil', text: 'Hidden.', from: 'Army rule' },
    { name: 'Quick step', text: 'Move.', from: 'Vanguard · Stratagems' },
  ];
  const rows: InfoLine[] = [{ l: 'Enhancements', t: 't', v: 'Bastion shield' }, { l: 'Warlord', t: 't', v: '' }, sectionRow('Abilities'), { l: 'Veil', t: 't', v: 'Units are hidden' }];
  assert.deepEqual(linkedRules(rows, rules).map((r) => r.name), ['Bastion Shield', 'Veil']);
});
