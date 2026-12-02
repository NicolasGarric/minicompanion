/**
 * Modules of the card editor (owner request 2026-12-02: "the module architecture of a CMS, simpler and
 * efficient functions, many modules that help make good stat sheets"). Like block patterns: a module
 * inserts one or several ready blocks, with neutral labels in the player's language (no game named,
 * nothing taken from a published sheet). Pure, unit-tested with plain Node.
 */
import { tableValue, type InfoLine, type SectionKind, type StatShape } from './cards.ts';
import type { Block } from './blocks.ts';

/** Content labels, resolved by the app in the player's language (keys `mod.c.*`). */
export type Label = (key: string) => string;

export const MODULE_GROUPS = ['sheets', 'stats', 'weapons', 'rules', 'org'] as const;
export type ModuleGroup = (typeof MODULE_GROUPS)[number];

export interface CardModule {
  id: string;
  group: ModuleGroup;
  icon: string;
  build: (L: Label) => Block[];
}

const T = (l: string, v = ''): InfoLine => ({ l, t: 't', v });
const N = (l: string, v = 0): InfoLine => ({ l, t: 'n', v });
const block = (title: string, kind: SectionKind, rows: InfoLine[], cols: string[] = [], shapes: Record<string, StatShape> = {}): Block => ({ title, kind, cols, shapes, rows });

const statLabels = (L: Label) => ['move', 'tough', 'save', 'wounds', 'lead', 'ctrl'].map((k) => L(`mod.c.${k}`));
const weaponCols = (L: Label) => ['range', 'attacks', 'hit', 'str', 'ap', 'dmg'].map((k) => L(`mod.c.${k}`));

const stats = (L: Label, title = L('mod.c.profile'), inv = false): Block => {
  const labels = statLabels(L);
  const rows = labels.map((l) => T(l));
  if (inv) rows.push(T(L('mod.c.inv')));
  return block(title, 'stats', rows, [], inv ? { [L('mod.c.inv').toLowerCase()]: 'shield' } : {});
};
const ranged = (L: Label): Block => block(L('mod.c.ranged'), 'table', [T(L('mod.c.weapon'), tableValue(weaponCols(L).map(() => '')))], weaponCols(L));
const melee = (L: Label): Block => block(L('mod.c.meleeWeapons'), 'table', [T(L('mod.c.weapon'), tableValue(weaponCols(L).map((_, i) => (i === 0 ? L('mod.c.melee') : ''))))], weaponCols(L));
const abilities = (L: Label): Block => block(L('mod.c.abilities'), 'text', [T(L('mod.c.core')), T(L('mod.c.faction')), T(L('mod.c.abilityName'))]);
const keywords = (L: Label): Block => block(L('mod.c.keywords'), 'chips', [T(L('mod.c.keywords')), T(L('mod.c.faction'))]);
const costOne = (L: Label): Block => block(L('mod.c.costs'), 'costs', [N(L('mod.c.oneModel'))]);
const costTiers = (L: Label): Block => block(L('mod.c.costs'), 'costs', [N(L('mod.c.fiveModels')), N(L('mod.c.tenModels'))]);
const costRising = (L: Label): Block => block(L('mod.c.costs'), 'costs', [N(L('mod.c.oneModel')), N(`${L('mod.c.oneModel')} (2nd+)`)]);
const leads = (L: Label): Block => block(L('mod.c.leads'), 'leads', [T(L('mod.c.leader'))]);
const damaged = (L: Label): Block => block(L('mod.c.damaged'), 'text', [T(L('mod.c.damaged'), L('mod.c.damagedText'))]);
const transport = (L: Label): Block => block(L('mod.c.transport'), 'text', [T(L('mod.c.transport'), L('mod.c.transportText'))]);
const composition = (L: Label): Block => block(L('mod.c.composition'), 'text', [T(L('mod.c.composition')), T(L('mod.c.options'))]);

export const MODULES: CardModule[] = [
  // Whole sheets in one click
  { id: 'heroSheet', group: 'sheets', icon: 'star', build: (L) => [stats(L, undefined, true), ranged(L), melee(L), abilities(L), costOne(L), leads(L), keywords(L)] },
  { id: 'squadSheet', group: 'sheets', icon: 'grid', build: (L) => [stats(L), ranged(L), melee(L), abilities(L), composition(L), costTiers(L), keywords(L)] },
  { id: 'vehicleSheet', group: 'sheets', icon: 'layers', build: (L) => [stats(L), ranged(L), melee(L), abilities(L), damaged(L), transport(L), costRising(L), keywords(L)] },
  { id: 'monsterSheet', group: 'sheets', icon: 'trophy', build: (L) => [stats(L), melee(L), abilities(L), damaged(L), costOne(L), keywords(L)] },
  { id: 'minimalSheet', group: 'sheets', icon: 'label', build: (L) => [block(L('mod.c.profile'), 'stats', [T('#1'), T('#2'), T('#3'), T('#4')]), abilities(L)] },
  // Characteristics
  { id: 'statsBasic', group: 'stats', icon: 'chart', build: (L) => [stats(L)] },
  { id: 'statsInv', group: 'stats', icon: 'chart', build: (L) => [stats(L, undefined, true)] },
  { id: 'statsMulti', group: 'stats', icon: 'chart', build: (L) => [stats(L, `${L('mod.c.profile')} – ${L('mod.c.modelA')}`), stats(L, `${L('mod.c.profile')} – ${L('mod.c.modelB')}`)] },
  { id: 'statsTable', group: 'stats', icon: 'grid', build: (L) => [block(L('mod.c.profile'), 'table', [T(L('mod.c.modelA'), tableValue(statLabels(L).map(() => '')))], statLabels(L))] },
  { id: 'statsFree', group: 'stats', icon: 'chart', build: (L) => [block(L('mod.c.profile'), 'stats', [T('#1'), T('#2'), T('#3'), T('#4')])] },
  // Weapons
  { id: 'ranged', group: 'weapons', icon: 'grid', build: (L) => [ranged(L)] },
  { id: 'melee', group: 'weapons', icon: 'grid', build: (L) => [melee(L)] },
  { id: 'weaponsBoth', group: 'weapons', icon: 'grid', build: (L) => [ranged(L), melee(L)] },
  { id: 'weaponModes', group: 'weapons', icon: 'grid', build: (L) => [block(L('mod.c.ranged'), 'table', [T(`${L('mod.c.weapon')} – ${L('mod.c.mode1')}`, tableValue(weaponCols(L).map(() => ''))), T(`${L('mod.c.weapon')} – ${L('mod.c.mode2')}`, tableValue(weaponCols(L).map(() => '')))], weaponCols(L))] },
  { id: 'freeTable', group: 'weapons', icon: 'grid', build: (L) => [block(L('mod.c.table'), 'table', [T(L('mod.c.item'), tableValue(['', '', '']))], ['', '', ''])] },
  // Rules
  { id: 'abilities', group: 'rules', icon: 'book', build: (L) => [abilities(L)] },
  { id: 'coreChips', group: 'rules', icon: 'label', build: (L) => [block(L('mod.c.coreAbilities'), 'chips', [T(L('mod.c.core'))])] },
  { id: 'wargearAbilities', group: 'rules', icon: 'book', build: (L) => [block(L('mod.c.wargearAbilities'), 'text', [T(L('mod.c.abilityName'))])] },
  { id: 'aura', group: 'rules', icon: 'target', build: (L) => [block(L('mod.c.abilities'), 'text', [T(L('mod.c.aura'), L('mod.c.auraText'))])] },
  { id: 'damaged', group: 'rules', icon: 'trash', build: (L) => [damaged(L)] },
  // Organisation
  { id: 'keywords', group: 'org', icon: 'label', build: (L) => [keywords(L)] },
  { id: 'costOne', group: 'org', icon: 'star', build: (L) => [costOne(L)] },
  { id: 'costTiers', group: 'org', icon: 'star', build: (L) => [costTiers(L)] },
  { id: 'costRising', group: 'org', icon: 'star', build: (L) => [costRising(L)] },
  { id: 'composition', group: 'org', icon: 'book', build: (L) => [composition(L)] },
  { id: 'leads', group: 'org', icon: 'link', build: (L) => [leads(L)] },
  { id: 'transport', group: 'org', icon: 'layers', build: (L) => [transport(L)] },
];

/** Rows a module adds (to keep a card under its row limit). */
export const moduleSize = (blocks: Block[]) => blocks.reduce((n, b) => n + 1 + b.rows.length, 0);
