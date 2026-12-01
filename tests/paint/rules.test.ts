import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPicks, cleanRules, hasRules, listRules, matchRule, RULES_MAX } from '../../src/paint/hobby/rules.ts';

// Invented rules only (no published game text)
const rules = cleanRules({
  groups: [{ title: 'Army rule', items: [{ name: 'Mist veil', text: 'Units are hidden at night.' }] }],
  detachments: [
    { id: 'a', name: 'Vanguard', groups: [{ title: 'Tricks', items: [{ name: 'Quick step', tag: '1 token', text: 'Move again.' }] }] },
    { id: 'b', name: 'Bulwark', groups: [] },
  ],
  updated: 5,
});

test('rules are cleaned: empty rules dropped, sizes capped, unreadable input becomes empty', () => {
  const r = cleanRules({ groups: [{ title: 'X'.repeat(200), items: [{ name: '', text: '  ' }, { name: 'Ok', text: 'y'.repeat(9000), tag: '' }] }], detachments: 'no' });
  assert.equal(r.groups[0].title.length, RULES_MAX.title);
  assert.equal(r.groups[0].items.length, 1);
  assert.equal(r.groups[0].items[0].text.length, RULES_MAX.text);
  assert.equal('tag' in r.groups[0].items[0], false);
  assert.deepEqual(r.detachments, []);
  assert.deepEqual(cleanRules(null), { groups: [], detachments: [] });
  assert.equal(hasRules(cleanRules(null)), false);
  assert.equal(hasRules(rules), true);
});

test('detachment ids stay unique', () => {
  const r = cleanRules({ detachments: [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }] });
  assert.notEqual(r.detachments[0].id, r.detachments[1].id);
});

test('a list shows the army groups and its picked detachments only', () => {
  const blocks = listRules(rules, ['a']);
  assert.deepEqual(blocks.map((b) => b.title), ['', 'Vanguard']);
  assert.deepEqual(listRules(rules, []).map((b) => b.title), ['']);
  assert.deepEqual(listRules(undefined, ['a']), []);
});

test('search looks at name, tag and text, every word', () => {
  const it = rules.detachments[0].groups[0].items[0];
  assert.equal(matchRule(it, 'token move'), true);
  assert.equal(matchRule(it, 'token fly'), false);
  assert.equal(matchRule(it, ''), true);
});

test('a list keeps only detachments that still exist', () => {
  assert.deepEqual(cleanPicks(['a', 'zz', 'a', 3], [{ rules }]), ['a']);
  assert.deepEqual(cleanPicks('a', [{ rules }]), []);
});
