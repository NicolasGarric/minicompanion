import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionRow, sectionInfo, splitSections, tableCells, tableValue, chipsOf, isSection, type InfoLine } from '../../src/paint/hobby/cards.ts';
import { cleanRules } from '../../src/paint/hobby/rules.ts';
import {
  cardKeywords, cardLeads, cardTiers, choiceRows, glossaryIndex, listWarnings, offersOf, onlyKeywords, sizeOf, stratagemsFor,
  takeProblem, targetKeywords, termKey, tierCost, tierLabels, type ListUnit,
} from '../../src/paint/hobby/muster.ts';

// Invented game data only (no published rules)
const card = (name: string, kws: string, extra: InfoLine[] = []): InfoLine[] => [
  sectionRow('Profile', 'stats'), { l: 'Move', t: 't', v: '6"' }, { l: 'Toughness', t: 'n', v: 4 },
  sectionRow('Weapons', 'table', ['Range', 'A', 'Hit']), { l: 'Mist lance', t: 't', v: '24" | 2 | 3+\n[PIERCING 1] [STEADY]' },
  sectionRow('Keywords', 'chips'), { l: 'Keywords', t: 't', v: kws }, { l: 'Faction', t: 't', v: 'Fog Wardens' },
  ...extra,
];
const hero = card('Mist Captain', 'Infantry, Character, Captain', [sectionRow('Can lead', 'leads'), { l: 'Leader', t: 't', v: 'Fog Guard, Lamp Bearers' }, sectionRow('Costs', 'costs'), { l: '1 model', t: 'n', v: 60 }]);
const famous = card('Old Warden', 'Infantry, Character, Legend', [sectionRow('Costs', 'costs'), { l: '1 model', t: 'n', v: 90 }]);
const guard = card('Fog Guard', 'Infantry, Line', [sectionRow('Costs', 'costs'), { l: '5 models', t: 'n', v: 80 }, { l: '10 models', t: 'n', v: 150 }, { l: '5 models (3rd+)', t: 'n', v: 90 }, { l: '10 models (3rd+)', t: 'n', v: 170 }]);
const walker = card('Stone Walker', 'Vehicle, Walker', [sectionRow('Costs', 'costs'), { l: '1 model', t: 'n', v: 140 }]);

const rules = cleanRules({
  detachments: [
    { id: 'a', name: 'Mist Host', dp: 2, groups: [
      { title: 'Enhancements', items: [
        { kind: 'enhancement', name: 'Veil Cloak', cost: 20, only: 'FOG WARDENS model only', text: 'FOG WARDENS model only. Hidden.' },
        { kind: 'enhancement', name: 'Captain Seal', cost: 15, only: 'CAPTAIN model only', text: 'CAPTAIN model only.' },
      ] },
      { title: 'Stratagems', items: [
        { kind: 'stratagem', name: 'Deep Breath', cp: '1CP', when: 'Your turn.', target: 'One FOG WARDENS INFANTRY unit from your army.', effect: 'Heal.', text: '' },
        { kind: 'stratagem', name: 'Rumble', cp: '2CP', when: 'Any.', target: 'One WALKER unit from your army (excluding TITAN units).', effect: 'Stomp.', text: '' },
        { kind: 'stratagem', name: 'Plain', cp: '1CP', when: 'Any.', target: 'One unit from your army.', effect: 'Anything.', text: '' },
      ] },
    ] },
    { id: 'b', name: 'Lamp Host', dp: 1, unique: 'Lamps', groups: [{ title: 'Enhancements', items: [{ kind: 'upgrade', name: 'Bright Lamp', cost: 10, only: 'LINE unit only', text: '' }] }] },
    { id: 'c', name: 'Lamp Court', dp: 1, unique: 'Lamps', groups: [] },
    { id: 'd', name: 'Great Host', dp: 3, groups: [] },
  ],
  muster: { sizes: [{ name: 'Small', points: 1000, dp: 2, enh: 2, units: 2 }, { name: 'Big', points: 2000, dp: 3, enh: 4, units: 3 }], double: ['LINE'], single: ['LEGEND'], upgradeMax: 3 },
  glossary: [{ term: '[PIERCING]', text: 'Ignores some armour.' }, { term: 'Deep Breath', text: 'x' }],
});

test('section kinds and table columns live in the marker; older markers stay text sections', () => {
  const t = sectionRow('Weapons', 'table', ['Range', 'A|B', '']);
  assert.equal(isSection(t), true);
  assert.deepEqual(sectionInfo(t), { kind: 'table', cols: ['Range', 'A B', ''], shapes: {}, opts: {} });
  assert.deepEqual(sectionInfo({ v: '§section' }), { kind: 'text', cols: [], shapes: {}, opts: {} });
  assert.equal(sectionInfo({ v: '§section:nonsense' }).kind, 'text');
  const { sections } = splitSections(hero);
  assert.deepEqual(sections.map((s) => s.kind), ['stats', 'table', 'chips', 'leads', 'costs']);
  assert.equal(sections[1].head, hero[3]);
});

test('table cells, chips and note round trip', () => {
  const v = tableValue(['24"', '2', '3+'], ['piercing 1', '[STEADY]'], 'One use');
  assert.equal(v, '24" | 2 | 3+\n[PIERCING 1] [STEADY]\nOne use');
  assert.deepEqual(tableCells(v), { cells: ['24"', '2', '3+'], chips: ['[PIERCING 1]', '[STEADY]'], note: 'One use' });
  assert.deepEqual(tableCells('plain'), { cells: ['plain'], chips: [], note: '' });
  assert.deepEqual(chipsOf('A, B;C'), ['A', 'B', 'C']);
});

test('keywords, leads and cost tiers are read from the card', () => {
  const k = cardKeywords(hero, 'Mist Captain');
  assert.ok(k.has('CHARACTER') && k.has('FOG WARDENS') && k.has('MIST CAPTAIN'));
  assert.deepEqual(cardLeads(hero), { leader: ['Fog Guard', 'Lamp Bearers'], support: [] });
  const tiers = cardTiers(guard);
  assert.deepEqual(tierLabels(tiers), ['5 models', '10 models']);
  assert.equal(tierCost(tiers, '10 models', 1), 150);
  assert.equal(tierCost(tiers, '10 models', 3), 170);
  assert.equal(tierCost(tiers, undefined, 2), 80);
  assert.equal(tierCost([], 'x', 1), null);
});

test('enhancements: offers of the picked detachments, restrictions, characters and legends', () => {
  assert.deepEqual(offersOf([rules], ['a']).map((o) => o.item.name), ['Veil Cloak', 'Captain Seal']);
  assert.deepEqual(onlyKeywords('FOG WARDENS model only'), ['FOG WARDENS']);
  assert.deepEqual(onlyKeywords('A or B unit only'), ['A', 'B']);
  const [veil, seal] = offersOf([rules], ['a']).map((o) => o.item);
  const up = offersOf([rules], ['b'])[0].item;
  assert.equal(takeProblem(veil, cardKeywords(hero, 'Mist Captain'), rules.muster), null);
  assert.equal(takeProblem(seal, cardKeywords(famous, 'Old Warden'), rules.muster), 'epicHero');
  assert.equal(takeProblem(veil, cardKeywords(guard, 'Fog Guard'), rules.muster), 'notCharacter');
  assert.equal(takeProblem(up, cardKeywords(guard, 'Fog Guard'), rules.muster), null);
  assert.equal(takeProblem(up, cardKeywords(walker, 'Stone Walker'), rules.muster), 'only');
});

test('choice rows: cost = tier + enhancement, warlord and enhancement rows, other rows kept', () => {
  const labels = { cost: 'Points', enhancement: 'Enhancement', warlord: 'Warlord' };
  const rows = choiceRows([{ l: 'Points', t: 'n', v: 1 }, { l: 'Gear', t: 't', v: 'lance' }, { l: 'Enhancement', t: 't', v: 'Old' }], { price: 60, enh: { name: 'Veil Cloak', cost: 20, text: '' }, warlord: true }, labels);
  assert.deepEqual(rows, [{ l: 'Points', t: 'n', v: 80 }, { l: 'Warlord', t: 't', v: '' }, { l: 'Enhancement', t: 't', v: 'Veil Cloak' }, { l: 'Gear', t: 't', v: 'lance' }]);
  assert.deepEqual(choiceRows([{ l: 'Points', t: 'n', v: 5 }], { price: null }, labels), [{ l: 'Points', t: 'n', v: 5 }]);
});

test('stratagems fit units by the keywords of their target, exclusions respected', () => {
  const items = rules.detachments[0].groups[1].items;
  assert.deepEqual(targetKeywords('One ALPHA BETA or GAMMA unit (excluding DELTA units)'), { alts: ['ALPHA BETA', 'GAMMA'], not: ['DELTA'] });
  assert.deepEqual(stratagemsFor(cardKeywords(guard, 'Fog Guard'), items).map((s) => s.name), ['Deep Breath', 'Plain']);
  assert.deepEqual(stratagemsFor(cardKeywords(walker, 'Stone Walker'), items).map((s) => s.name), ['Rumble', 'Plain']);
});

test('glossary terms match chips with values', () => {
  assert.equal(termKey('[PIERCING 1]'), 'PIERCING');
  assert.equal(termKey('Deadly Demise D6'), 'DEADLY DEMISE');
  assert.equal(termKey('[ANTI-VEHICLE 4+]'), 'ANTI');
  assert.equal(termKey('Scouts 9"'), 'SCOUTS');
  assert.equal(glossaryIndex(rules.glossary).get(termKey('[PIERCING 1]'))?.text, 'Ignores some armour.');
});

const unit = (key: string, name: string, rows: InfoLine[], group: number, entry?: ListUnit['entry']): ListUnit => ({ key, name, rows, group, entry });

test('a legal list has no warning', () => {
  const units = [unit('g', 'Fog Guard', guard, 0), unit('h', 'Mist Captain', hero, 0, { rows: [], enh: 'Veil Cloak', warlord: true })];
  const size = sizeOf(rules.muster, 'Small');
  assert.deepEqual(listWarnings({ units, rules: [rules], picked: ['a'], total: 230, size }), []);
});

test('list warnings: points, detachment points and unique tags, copies, enhancements, warlord, leaders', () => {
  const size = sizeOf(rules.muster, undefined, 1000);
  assert.equal(size?.name, 'Small');
  const units = [
    unit('g1', 'Fog Guard', guard, 0), unit('h', 'Mist Captain', hero, 0, { rows: [], enh: 'Veil Cloak' }), unit('h2', 'Mist Captain', hero, 0, { rows: [], enh: 'Veil Cloak' }),
    unit('w1', 'Stone Walker', walker, 1, { rows: [], enh: 'Bright Lamp' }), unit('w2', 'Stone Walker', walker, 2), unit('w3', 'Stone Walker', walker, 3),
    unit('o1', 'Old Warden', famous, 4, { rows: [], enh: 'Captain Seal', warlord: true }), unit('o2', 'Old Warden', famous, 5, { rows: [], warlord: true }),
    unit('l', 'Mist Captain', hero, 6), unit('x', 'Stone Walker', walker, 6),
  ];
  const codes = listWarnings({ units, rules: [rules], picked: ['a', 'b', 'c'], total: 1200, size }).map((w) => w.code);
  for (const c of ['points', 'dp', 'unique', 'copies', 'enhTwice', 'enhOnly', 'enhEpicHero', 'enhMax', 'oneEnh', 'warlordMany', 'lead', 'leadTwo']) assert.ok(codes.includes(c as never), c);
  // A lone detachment over the budget is allowed (e.g. a 3 point one in a 2 point game)
  assert.ok(!listWarnings({ units: [], rules: [rules], picked: ['d'], total: 0, size }).some((w) => w.code === 'dp'));
  assert.ok(listWarnings({ units: [unit('h', 'Mist Captain', hero, 0)], rules: [rules], picked: [], total: 0 }).some((w) => w.code === 'warlordNone'));
});

test('rules keep their structured fields, battle sizes and glossary', () => {
  const r = cleanRules({
    version: '2nd printing', muster: { sizes: [{ name: 'X', points: 'no' }, { name: 'Y', points: 500, dp: 1 }], double: ['line'] },
    glossary: [{ term: 'A', text: 'b' }, { term: 'a', text: 'dup' }, { term: '', text: 'x' }],
    detachments: [{ id: 'z', name: 'Z', dp: 2.4, unique: 'Tag', groups: [{ title: 'S', items: [{ kind: 'stratagem', name: 'S1', cp: '1CP', when: 'w', target: 't', effect: 'e', phases: ['Fight'], text: '', bogus: 1 }, { kind: 'nope', name: 'R', text: 'r' }] }] }],
  });
  assert.equal(r.version, '2nd printing');
  assert.deepEqual(r.muster, { sizes: [{ name: 'Y', points: 500, dp: 1 }], double: ['LINE'] });
  assert.deepEqual(r.glossary, [{ term: 'A', text: 'b' }]);
  assert.equal(r.detachments[0].dp, 2);
  assert.equal(r.detachments[0].unique, 'Tag');
  assert.deepEqual(r.detachments[0].groups[0].items[0], { name: 'S1', text: '', kind: 'stratagem', cp: '1CP', phases: ['Fight'], when: 'w', target: 't', effect: 'e' });
  assert.equal('kind' in r.detachments[0].groups[0].items[1], false);
});

test('choices write each entry cost: tier for its copy, plus the enhancement', async () => {
  const { applyChoices } = await import('../../src/paint/hobby/muster.ts');
  const src = (k: string) => (k.startsWith('g') ? { name: 'Fog Guard', card: guard, costLabel: 'Points' } : k === 'h' ? { name: 'Mist Captain', card: hero, costLabel: 'Points' } : undefined);
  const enh = offersOf([rules], ['a']).map((o) => o.item);
  const labels = { enhancement: 'Enhancement', warlord: 'Warlord' };
  const out = applyChoices(['g1', 'g2', 'g3', 'h', 'x'], {
    g1: { rows: [], tier: '10 models' }, g2: { rows: [], tier: '5 models' }, g3: { rows: [], tier: '10 models' },
    h: { rows: [{ l: 'Gear', t: 't', v: 'axe' }], enh: 'Veil Cloak', warlord: true }, x: { rows: [{ l: 'Points', t: 'n', v: 7 }] },
  }, src, enh, labels);
  assert.equal(out.g1.rows[0].v, 150);
  assert.equal(out.g2.rows[0].v, 80);
  assert.equal(out.g3.rows[0].v, 170, 'third copy costs more');
  assert.deepEqual(out.h.rows, [{ l: 'Points', t: 'n', v: 80 }, { l: 'Warlord', t: 't', v: '' }, { l: 'Enhancement', t: 't', v: 'Veil Cloak' }, { l: 'Gear', t: 't', v: 'axe' }]);
  assert.deepEqual(out.x.rows, [{ l: 'Points', t: 'n', v: 7 }], 'no choice: rows untouched');
});

test('older list entries are linked with the new card: warlord, enhancement, tier by cost then by models', async () => {
  const { relinkEntry } = await import('../../src/paint/hobby/muster.ts');
  const e = relinkEntry({ rows: [{ l: 'Points', t: 'n', v: 150 }, sectionRow('Wargear'), { l: 'Warlord', t: 't', v: '' }, { l: 'Enhancements', t: 't', v: 'Veil Cloak' }, { l: '9x Rifle', t: 't', v: '' }] }, guard, { models: 1, costLabel: 'Points' });
  assert.equal(e.tier, '10 models', 'the cost tells the size even when the model count is wrong');
  assert.equal(e.warlord, true);
  assert.equal(e.enh, 'Veil Cloak');
  assert.deepEqual(e.rows.map((x) => x.l), ['Points', 'Wargear', '9x Rifle']);
  assert.equal(relinkEntry({ rows: [] }, guard, { models: 5, costLabel: 'Points' }).tier, '5 models');
  assert.equal(relinkEntry({ rows: [], tier: '10 models' }, guard, { models: 5, costLabel: 'Points' }).tier, '10 models', 'a chosen tier stays');
  assert.equal(relinkEntry({ rows: [] }, hero, { models: 1, costLabel: 'Points' }).tier, '1 model');
});
