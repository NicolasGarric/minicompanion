import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appliesTo, detachmentRulesFor, stratagemsFor, takeProblem } from '../../src/paint/hobby/muster.ts';
import { cleanRules, type RuleItem } from '../../src/paint/hobby/rules.ts';

const char = new Set(['CHARACTER', 'INFANTRY', 'CAPTAIN']);
const wolves: RuleItem = { kind: 'enhancement', name: 'Wolf-Touched', text: '', units: ['Wolf Guard Battle Leader', 'Captain'] };
const notDread: RuleItem = { kind: 'stratagem', name: 'Impetuosity', text: '', target: 'One INFANTRY unit', notUnits: ['Redemptor Dreadnought'] };

test('the datasheet lists of the source decide when they exist', () => {
  assert.equal(appliesTo(wolves, 'captain'), true);
  assert.equal(appliesTo(wolves, 'Lieutenant'), false);
  assert.equal(appliesTo(notDread, 'Redemptor Dreadnought'), false);
  assert.equal(appliesTo(notDread, 'Intercessor Squad'), true);
  assert.equal(appliesTo({ name: 'x', text: '' }, 'Captain'), undefined);
});

test('enhancements: listed datasheets only, keywords otherwise', () => {
  assert.equal(takeProblem(wolves, char, undefined, 'Captain'), null);
  assert.equal(takeProblem(wolves, new Set(['CHARACTER', 'LIEUTENANT']), undefined, 'Lieutenant'), 'only');
  assert.equal(takeProblem({ kind: 'enhancement', name: 'x', text: '', only: 'CAPTAIN model only' }, char, undefined, 'Captain'), null);
});

test('stratagems: by list, else by target keywords', () => {
  const kw = { kind: 'stratagem' as const, name: 'Armour of Contempt', text: '', target: 'One VEHICLE unit' };
  assert.deepEqual(stratagemsFor(new Set(['VEHICLE']), [notDread, kw], 'Redemptor Dreadnought').map((s) => s.name), ['Armour of Contempt']);
  assert.deepEqual(stratagemsFor(new Set(['INFANTRY']), [notDread, kw], 'Intercessor Squad').map((s) => s.name), ['Impetuosity']);
});

test('detachment rules: the listed ones and the army-wide ones', () => {
  const rules: RuleItem[] = [
    { name: 'Legendary Slayers', text: '', units: ['Wulfen'] },
    { name: 'Saga', text: '' },
    { kind: 'stratagem', name: 'S', text: '' },
  ];
  assert.deepEqual(detachmentRulesFor(rules, 'Wulfen').map((r) => r.name), ['Legendary Slayers', 'Saga']);
  assert.deepEqual(detachmentRulesFor(rules, 'Captain').map((r) => r.name), ['Saga']);
});

test('the lists survive the rules cleaning', () => {
  const r = cleanRules({ groups: [], detachments: [{ id: 'd', name: 'D', groups: [{ title: 'Enhancements', items: [wolves, { ...notDread }] }] }] });
  const items = r.detachments[0].groups[0].items;
  assert.deepEqual(items[0].units, ['Wolf Guard Battle Leader', 'Captain']);
  assert.deepEqual(items[1].notUnits, ['Redemptor Dreadnought']);
});
