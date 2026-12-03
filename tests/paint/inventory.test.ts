import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitFacts } from '../../src/paint/hobby/inventory.ts';
import { sectionRow, statsRow, type InfoLine } from '../../src/paint/hobby/cards.ts';

const T = (l: string, v: string): InfoLine => ({ l, t: 't', v });
const N = (l: string, v: number): InfoLine => ({ l, t: 'n', v });

test('facts of a unit: gear from weapon tables, composition, profile', () => {
  const rows: InfoLine[] = [
    N('Points', 90),
    statsRow('Profile', {}), T('M', '5"'), N('T', 4), T('SV', '4+'),
    sectionRow('Ranged weapons', 'table', ['Range', 'A', 'BS', 'S', 'AP', 'D']), T('Autoch-pattern bolter', '24" | 2 | 4+ | 4 | 0 | 1'), T('Ion blaster', '24" | 1 | 4+ | 7 | -2 | 2'),
    sectionRow('Melee weapons', 'table', ['Range', 'A', 'WS', 'S', 'AP', 'D']), T('Close combat weapon', 'Melee | 1 | 4+ | 4 | 0 | 1'), T('autoch-pattern  bolter', '24" | 2 | 4+ | 4 | 0 | 1'),
    sectionRow('Wargear & composition'), T('Composition', '1 Theyn, 9 Warriors\nmore'),
  ];
  const f = unitFacts(rows);
  assert.deepEqual(f.gear, ['Autoch-pattern bolter', 'Ion blaster', 'Close combat weapon']);
  assert.equal(f.composition, '1 Theyn, 9 Warriors');
  assert.deepEqual(f.profile, [['M', '5"'], ['T', '4'], ['SV', '4+']]);
  assert.deepEqual(unitFacts([]), { gear: [], profile: [] });
});
