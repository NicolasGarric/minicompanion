import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanMatch, filterMentors, wordMatches } from '../../src/play/lib/playPure.ts';

const M = (o: Partial<{ display_name: string; handle: string; games: string; availability: string; area: string; country: string | null; city: string | null }>) =>
  ({ display_name: 'Ana', handle: 'ana', games: '40k', availability: 'weekends', area: 'Shibuya', country: 'JP', city: 'Tokyo', ...o });

test('mentors are filtered by country, city and words, with small typing mistakes', () => {
  const list = [M({}), M({ display_name: 'Ben', handle: 'ben', country: 'FR', city: 'Lyon', area: 'Part-Dieu', games: 'Kill Team' }), M({ display_name: 'Chloé', handle: 'chloe', city: 'Osaka', area: 'Namba' })];
  assert.deepEqual(filterMentors(list, { country: 'JP' }).map((m) => m.handle), ['ana', 'chloe']);
  assert.deepEqual(filterMentors(list, { city: 'tokio' }).map((m) => m.handle), ['ana'], 'one letter off');
  assert.deepEqual(filterMentors(list, { q: 'kill' }).map((m) => m.handle), ['ben']);
  assert.deepEqual(filterMentors(list, { q: 'chloe' }).map((m) => m.handle), ['chloe'], 'accents ignored');
  assert.deepEqual(filterMentors(list, { country: 'FR', q: '40k' }), []);
  assert.ok(wordMatches('weekend', 'weekends'));
  assert.ok(!wordMatches('xyzt', 'weekends'));
});

test('match settings are cleaned', () => {
  assert.deepEqual(cleanMatch({}), { mode: 'classic', bestOf: 1, preset: 'standard' });
  assert.deepEqual(cleanMatch({ mode: 'colosseum', bestOf: 3 }), { mode: 'colosseum', bestOf: 3, preset: 'colosseum' });
  assert.deepEqual(cleanMatch({ mode: 'custom', custom: '  Kill zone  ', bestOf: 4, preset: 'simple' }), { mode: 'custom', bestOf: 1, preset: 'simple', custom: 'Kill zone' });
});
