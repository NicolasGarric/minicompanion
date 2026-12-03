import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colosseumWarnings, toughnessOf } from '../../src/play/lib/colosseum.ts';
import type { InfoLine } from '../../src/paint/hobby/cards.ts';

const card = (keys: string, t?: number): InfoLine[] => [
  ...(t != null ? [{ l: 'T', t: 'n' as const, v: String(t) }] : []),
  { l: 'Keywords', t: 't' as const, v: keys },
];
const unit = (name: string, keys: string, t?: number, i = 0) => ({ key: `${name}${i}`, name, rows: card(keys, t), group: i });

test('toughness is read from the card', () => {
  assert.equal(toughnessOf(card('INFANTRY', 6)), 6);
  assert.equal(toughnessOf(card('INFANTRY')), null);
});

test('a legal 600-point list has no warning', () => {
  const units = [unit('Captain', 'INFANTRY, CHARACTER', 4), unit('Intercessors', 'INFANTRY, BATTLELINE', 4, 1), unit('Intercessors', 'INFANTRY, BATTLELINE', 4, 2), unit('Rhino', 'VEHICLE, DEDICATED TRANSPORT', 9, 3)];
  assert.deepEqual(colosseumWarnings(units, 1), []);
});

test('detachments, character, infantry, epic heroes, toughness and copies are checked', () => {
  const units = [
    unit('Hero', 'MONSTER, CHARACTER, EPIC HERO', 10),
    unit('Tank', 'VEHICLE', 9, 1), unit('Tank', 'VEHICLE', 9, 2), unit('Walker', 'VEHICLE', 9, 3),
  ];
  const codes = colosseumWarnings(units, 2).map((w) => w.code).sort();
  assert.deepEqual(codes, ['coloDetachment', 'coloEpic', 'coloInfantry', 'coloT9', 'coloTough', 'copies']);
  assert.ok(colosseumWarnings([unit('Tank', 'VEHICLE', 9)], 1).some((w) => w.code === 'coloCharacter'));
});
