import test from 'node:test';
import assert from 'node:assert/strict';
import { schemeText } from '../../src/core/gallery/schemeText.ts';

test('colour codes as text: zones with hex and paint, then the other paints, then the link', () => {
  const text = schemeText('Blue knight', [
    { zone: 'Armour', hex: '#1f3a93', name: 'Deep Blue', brand: 'Brand A' },
    { zone: 'Cloth', hex: '#aa2211', name: 'Red', brand: 'Brand B', near: true },
    { zone: 'Skin', hex: '#e0b090', name: '', brand: '' },
    { hex: '#222222', name: 'Dark wash', brand: 'Brand A' },
  ], 'Also used', 'https://example.test/s');
  assert.equal(text, [
    'Blue knight',
    '• Armour: #1F3A93 — Deep Blue (Brand A)',
    '• Cloth: #AA2211 — ≈ Red (Brand B)',
    '• Skin: #E0B090',
    'Also used:',
    '• #222222 — Dark wash (Brand A)',
    '',
    'https://example.test/s',
    'MiniCompanion',
  ].join('\n'));
});

test('older items without zones list their paints only', () => {
  assert.equal(schemeText('Old', [{ hex: '#ffffff', name: 'White', brand: 'X' }], 'Also used'), 'Old\n• #FFFFFF — White (X)\nMiniCompanion');
});
