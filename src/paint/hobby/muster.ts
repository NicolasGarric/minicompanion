/**
 * List building (owner decisions 2026-12-02): what a list may take and what it breaks, read from the
 * cards and the army rules the player has (imported or typed). Open to every game: nothing here names
 * a game, every limit comes from the army's battle sizes, detachments and cards. Checks only warn,
 * a list is always saved. Pure helpers, unit-tested with plain Node.
 *
 * Read from a card (structured sections, see cards.ts): keywords (chips sections), the units it can
 * lead (leads sections), cost tiers (costs sections, "5 models (3rd+)" = from the third copy on).
 * Read from the rules (rules.ts): detachment points and unique tags, enhancements and upgrades with
 * their cost and restriction, stratagems with their target, battle sizes, glossary.
 */
import { chipsOf, splitSections, type InfoLine } from './cards.ts';
import type { Entry } from './entries.ts';
import type { ArmyRules, BattleSize, Detachment, GlossaryItem, Muster, RuleItem } from './rules.ts';

/** Upper case, no accents, single spaces: how keywords are compared. */
export const kw = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[’']/g, "'").replace(/[^A-Z0-9'+\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

const KEYWORD_LABEL = /keyword|faction|mot|schlüssel|palabra|parol|キーワード|关键|키워드/i;

/** Keywords of a card: chips sections (and text rows called Keywords / Faction anywhere), plus its name. */
export function cardKeywords(rows: InfoLine[], name = ''): Set<string> {
  const out = new Set<string>();
  const { lead, sections } = splitSections(rows);
  for (const s of sections) {
    for (const x of s.rows) if (x.t === 't' && (s.kind === 'chips' || KEYWORD_LABEL.test(x.l))) for (const c of chipsOf(x.v)) out.add(kw(c));
  }
  for (const x of lead) if (x.t === 't' && KEYWORD_LABEL.test(x.l)) for (const c of chipsOf(x.v)) out.add(kw(c));
  if (name.trim()) out.add(kw(name));
  out.delete('');
  return out;
}

/** Every word of the keywords (for targets such as "FOG WARDENS INFANTRY"). */
const wordsOf = (keys: Set<string>) => new Set([...keys].flatMap((k) => k.split(' ')));

/** Units a card can lead: leads sections, "Leader" and "Support" rows (comma separated names). */
export function cardLeads(rows: InfoLine[]): { leader: string[]; support: string[] } {
  const out = { leader: [] as string[], support: [] as string[] };
  for (const s of splitSections(rows).sections) {
    if (s.kind !== 'leads') continue;
    for (const x of s.rows) if (x.t === 't') (/support|soutien/i.test(x.l) ? out.support : out.leader).push(...chipsOf(x.v));
  }
  return out;
}

export interface Tier {
  /** Label without the copy suffix ("5 models") */
  label: string;
  cost: number;
  /** First copy of the unit this cost applies to (1 = always) */
  from: number;
}

const FROM = /\s*\((\d+)\s*(?:st|nd|rd|th|e|er|ème)?\s*\+\)\s*$/i;

/** Cost tiers of a card: number rows of its costs sections. */
export function cardTiers(rows: InfoLine[]): Tier[] {
  const out: Tier[] = [];
  for (const s of splitSections(rows).sections) {
    if (s.kind !== 'costs') continue;
    for (const x of s.rows) {
      if (x.t !== 'n') continue;
      const m = FROM.exec(x.l);
      out.push({ label: x.l.replace(FROM, '').trim(), cost: Number(x.v) || 0, from: m ? Math.max(1, Number(m[1])) : 1 });
    }
  }
  return out;
}

/** Distinct tier labels, in the card's order (what the player picks: "5 models", "10 models"). */
export const tierLabels = (tiers: Tier[]) => [...new Set(tiers.map((t) => t.label))];

/** Cost of a tier for the n-th copy of the unit in the list (1-based). */
export function tierCost(tiers: Tier[], label: string | undefined, copy: number): number | null {
  const want = label && tiers.some((t) => t.label === label) ? label : tiers[0]?.label;
  const options = tiers.filter((t) => t.label === want && t.from <= Math.max(1, copy)).sort((a, b) => b.from - a.from);
  return options.length ? options[0].cost : null;
}

/* ---------- Enhancements ---------- */

export interface Offer {
  item: RuleItem;
  /** Detachment it comes from */
  detachment: Detachment;
}

const ENH_GROUP = /enhanc|amélior|verbesser|mejora|miglior|melhor|強化|强化|강화|upgrade/i;

/** Enhancements and upgrades of the picked detachments (items of that kind, or with a cost in an enhancements group). */
export function offersOf(rules: (ArmyRules | undefined)[], picked: string[]): Offer[] {
  const out: Offer[] = [];
  for (const r of rules) {
    for (const d of r?.detachments ?? []) {
      if (!picked.includes(d.id)) continue;
      for (const g of d.groups) {
        for (const it of g.items) {
          if (it.kind === 'enhancement' || it.kind === 'upgrade' || (!it.kind && it.cost != null && ENH_GROUP.test(g.title))) out.push({ item: it, detachment: d });
        }
      }
    }
  }
  return out;
}

export const isUpgrade = (it: RuleItem) => it.kind === 'upgrade';

/** Keywords named by a restriction: "CAPTAIN model only" → [CAPTAIN]; "A or B unit only" → [A, B]. */
export function onlyKeywords(only?: string): string[] {
  if (!only) return [];
  const m = /^(.*?)\s+(?:models?|units?)\b/i.exec(only.trim());
  const head = (m ? m[1] : only).replace(/\bonly\b.*$/i, '');
  return head.split(/\s*(?:,|\bor\b|\/)\s*/i).map(kw).filter(Boolean);
}

/** True when the unit's keywords (or name) hold every word of one alternative. */
function covers(alts: string[], keys: Set<string>): boolean {
  if (!alts.length) return true;
  const w = wordsOf(keys);
  return alts.some((a) => keys.has(a) || a.split(' ').every((x) => w.has(x)));
}

export type TakeProblem = 'notCharacter' | 'epicHero' | 'only';

/**
 * Does a detachment item apply to this datasheet, by the lists of the source (`units` / `notUnits`)?
 * true / false when the item has a list, undefined when it has none (then keywords decide).
 */
export function appliesTo(it: RuleItem, unitName: string | undefined): boolean | undefined {
  if (!unitName || (!it.units && !it.notUnits)) return undefined;
  const n = kw(unitName);
  if (it.units) return it.units.some((u) => kw(u) === n);
  return !it.notUnits!.some((u) => kw(u) === n);
}

/** Why a unit cannot take this enhancement (null = it can, as far as its card says). */
export function takeProblem(it: RuleItem, keys: Set<string>, muster?: Muster, unitName?: string): TakeProblem | null {
  const listed = appliesTo(it, unitName);
  const single = (muster?.single ?? []).map(kw);
  if (!isUpgrade(it)) {
    if (!keys.has('CHARACTER') && keys.size > 1 && listed !== true) return 'notCharacter';
    if (single.some((s) => keys.has(s))) return 'epicHero';
  }
  if (listed !== undefined) return listed ? null : 'only';
  return covers(onlyKeywords(it.only), keys) ? null : 'only';
}

/* ---------- List rows written from the choices ---------- */

export interface ChoiceLabels {
  /** Cost row name of the army (Points…) */
  cost: string;
  enhancement: string;
  warlord: string;
}

/**
 * The list rows of an entry after its choices: the cost row = tier cost (or the card's cost) + the
 * enhancement's cost; an "Enhancement" text row naming it (so the card shows the rule); a "Warlord" row.
 * Other list rows (wargear…) stay. Returns the rows unchanged when there is nothing to write.
 */
export function choiceRows(rows: InfoLine[], choice: { price: number | null; enh?: RuleItem; warlord?: boolean }, labels: ChoiceLabels): InfoLine[] {
  const same = (x: InfoLine, l: string) => x.l.trim().toLowerCase() === l.trim().toLowerCase();
  const rest = rows.filter((x) => !(x.t === 'n' && same(x, labels.cost)) && !(x.t === 't' && (same(x, labels.enhancement) || same(x, labels.warlord))));
  const total = choice.price == null && !choice.enh?.cost ? null : (choice.price ?? 0) + (choice.enh?.cost ?? 0);
  return [
    ...(total != null ? [{ l: labels.cost, t: 'n' as const, v: total }] : rows.filter((x) => x.t === 'n' && same(x, labels.cost))),
    ...(choice.warlord ? [{ l: labels.warlord, t: 't' as const, v: '' }] : []),
    ...(choice.enh ? [{ l: labels.enhancement, t: 't' as const, v: choice.enh.name }] : []),
    ...rest,
  ];
}

/* ---------- Stratagems a unit can be the target of ---------- */

const CAPS = /[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ0-9'’\-]+(?:\s+[A-ZÀ-ÖØ-Þ0-9'’\-]+)*/g;

/** Keyword phrases of a target text: alternatives and exclusions ("(excluding VEHICLE units)"). */
export function targetKeywords(target: string): { alts: string[]; not: string[] } {
  const i = target.search(/\(?\bexcluding\b/i);
  const main = i >= 0 ? target.slice(0, i) : target;
  const ex = i >= 0 ? target.slice(i) : '';
  const runs = (s: string) => (s.match(CAPS) ?? []).map(kw).filter((x) => x.length > 1 && !/^(CP|YP|D\d|AP)$/.test(x));
  return { alts: runs(main), not: runs(ex) };
}

/**
 * Stratagems a unit can be the target of: by the source's datasheet lists when the item has one,
 * else when the target fits the unit's keywords (a target naming no keyword fits every unit).
 */
export function stratagemsFor(keys: Set<string>, items: RuleItem[], unitName?: string): RuleItem[] {
  const w = wordsOf(keys);
  return items.filter((it) => {
    if (it.kind !== 'stratagem') return false;
    const listed = appliesTo(it, unitName);
    if (listed !== undefined) return listed;
    if (!it.target) return false;
    const { alts, not } = targetKeywords(it.target);
    if (not.some((n) => keys.has(n) || n.split(' ').every((x) => w.has(x)))) return false;
    return covers(alts, keys);
  });
}

/**
 * Detachment rules that apply to a unit (played detachments): the rules listed for its datasheet, and
 * the ones without a list (they apply to the whole army).
 */
export function detachmentRulesFor(items: RuleItem[], unitName?: string): RuleItem[] {
  return items.filter((it) => (it.kind == null || it.kind === 'rule') && appliesTo(it, unitName) !== false);
}

/* ---------- Glossary ---------- */

/** "[SUSTAINED HITS 1]" → "SUSTAINED HITS"; "Deadly Demise D6" → "DEADLY DEMISE"; "[ANTI-VEHICLE 4+]" → "ANTI". */
export function termKey(s: string): string {
  let k = kw(s.replace(/[[\]]/g, ' '));
  k = k.replace(/(\s+(D?\d+\+?|D\d+(\+\d+)?|\d+\+|\d+"?|\d+''?))+$/g, '').trim();
  if (/^ANTI-/.test(k)) k = 'ANTI';
  return k.replace(/"/g, '').trim();
}

export function glossaryIndex(items: GlossaryItem[] | undefined): Map<string, GlossaryItem> {
  const m = new Map<string, GlossaryItem>();
  for (const g of items ?? []) {
    const k = termKey(g.term);
    if (k && !m.has(k)) m.set(k, g);
  }
  return m;
}

/* ---------- Warnings ---------- */

export interface ListUnit {
  key: string;
  name: string;
  /** Card rows as the list shows them (card + list rows) */
  rows: InfoLine[];
  entry?: Entry;
  /** Index of its group (attached units share one) */
  group: number;
}

export interface ListWarning {
  code:
    | 'points' | 'dp' | 'unique' | 'copies' | 'enhMax' | 'enhTwice' | 'upgradeMax' | 'enhNotCharacter' | 'enhEpicHero'
    | 'enhOnly' | 'enhUnknown' | 'oneEnh' | 'warlordNone' | 'warlordMany' | 'warlordNotCharacter' | 'lead' | 'leadTwo'
    | 'coloDetachment' | 'coloCharacter' | 'coloInfantry' | 'coloEpic' | 'coloTough' | 'coloT9';
  name?: string;
  unit?: string;
  n?: number;
  max?: number;
}

/** Battle size picked by name, else the smallest one at least as large as the limit. */
export function sizeOf(muster: Muster | undefined, name?: string, limit?: number): BattleSize | undefined {
  const sizes = muster?.sizes ?? [];
  return sizes.find((s) => s.name === name) ?? (limit ? [...sizes].sort((a, b) => a.points - b.points).find((s) => s.points >= limit) : undefined);
}

/** The battle sizes, keyword limits and upgrade cap the list's armies give (the first army that says). */
export function musterOf(rules: (ArmyRules | undefined)[]): Muster | undefined {
  return rules.find((r) => r?.muster?.sizes.length)?.muster;
}

export function listWarnings(input: {
  units: ListUnit[];
  rules: (ArmyRules | undefined)[];
  picked: string[];
  total: number;
  limit?: number;
  size?: BattleSize;
}): ListWarning[] {
  const { units, rules, picked, total, size } = input;
  const muster = musterOf(rules);
  const out: ListWarning[] = [];
  const limit = size?.points ?? input.limit;
  if (limit && total > limit) out.push({ code: 'points', n: total, max: limit });

  // Detachments: points and unique tags
  const dets = rules.flatMap((r) => r?.detachments ?? []).filter((d) => picked.includes(d.id));
  const dp = dets.reduce((s, d) => s + (d.dp ?? 0), 0);
  if (size?.dp != null && dets.some((d) => d.dp != null)) {
    // A single detachment worth more than the budget is allowed alone (e.g. a 3 DP one in a 2 DP game)
    const alone = dets.length === 1;
    if (dp > size.dp && !alone) out.push({ code: 'dp', n: dp, max: size.dp });
  }
  const tags = new Map<string, string[]>();
  for (const d of dets) if (d.unique) tags.set(kw(d.unique), [...(tags.get(kw(d.unique)) ?? []), d.name]);
  for (const [, names] of tags) if (names.length > 1) out.push({ code: 'unique', name: names.join(', ') });

  // Copies of the same unit
  const keysOf = new Map(units.map((u) => [u.key, cardKeywords(u.rows, u.name)]));
  if (size?.units) {
    const count = new Map<string, { n: number; unit: ListUnit }>();
    for (const u of units) {
      const k = kw(u.name);
      count.set(k, { n: (count.get(k)?.n ?? 0) + 1, unit: count.get(k)?.unit ?? u });
    }
    for (const [, { n, unit }] of count) {
      const keys = keysOf.get(unit.key)!;
      const max = (muster?.single ?? []).some((s) => keys.has(kw(s))) ? 1 : (muster?.double ?? []).some((s) => keys.has(kw(s))) ? size.units * 2 : size.units;
      if (n > max) out.push({ code: 'copies', unit: unit.name, n, max });
    }
  }

  // Enhancements
  const offers = offersOf(rules, picked);
  const findOffer = (name: string) => offers.find((o) => kw(o.item.name) === kw(name));
  const allEnh = rules.flatMap((r) => r?.detachments ?? []).flatMap((d) => d.groups.flatMap((g) => g.items));
  const taken = units.filter((u) => u.entry?.enh);
  const byName = new Map<string, number>();
  let counted = 0;
  for (const u of taken) {
    const name = u.entry!.enh!;
    const o = findOffer(name);
    const it = o?.item ?? allEnh.find((x) => kw(x.name) === kw(name));
    const n = (byName.get(kw(name)) ?? 0) + 1;
    byName.set(kw(name), n);
    if (!o) out.push({ code: 'enhUnknown', name, unit: u.name });
    if (!it) continue;
    if (isUpgrade(it)) {
      if (n === 1) counted++;
      const max = muster?.upgradeMax ?? 3;
      if (n === max + 1) out.push({ code: 'upgradeMax', name: it.name, max });
    } else {
      counted++;
      if (n === 2) out.push({ code: 'enhTwice', name: it.name });
    }
    const why = takeProblem(it, keysOf.get(u.key)!, muster, u.name);
    if (why === 'notCharacter') out.push({ code: 'enhNotCharacter', name: it.name, unit: u.name });
    if (why === 'epicHero') out.push({ code: 'enhEpicHero', name: it.name, unit: u.name });
    if (why === 'only') out.push({ code: 'enhOnly', name: it.name, unit: u.name });
  }
  if (size?.enh != null && counted > size.enh) out.push({ code: 'enhMax', n: counted, max: size.enh });
  const groups = new Map<number, ListUnit[]>();
  for (const u of units) groups.set(u.group, [...(groups.get(u.group) ?? []), u]);
  for (const [, g] of groups) {
    if (g.length > 1 && g.filter((u) => u.entry?.enh).length > 1) out.push({ code: 'oneEnh', unit: g.map((u) => u.name).join(' + ') });
  }

  // Warlord
  const lords = units.filter((u) => u.entry?.warlord);
  if (units.length && !lords.length && units.some((u) => keysOf.get(u.key)!.has('CHARACTER'))) out.push({ code: 'warlordNone' });
  if (lords.length > 1) out.push({ code: 'warlordMany', n: lords.length });
  for (const u of lords) if (!keysOf.get(u.key)!.has('CHARACTER') && keysOf.get(u.key)!.size > 1) out.push({ code: 'warlordNotCharacter', unit: u.name });

  // Attached units: each leader must be able to lead the unit, one leader and one support at most
  for (const [, g] of groups) {
    if (g.length < 2) continue;
    const leads = g.map((u) => ({ u, ...cardLeads(u.rows) }));
    const leaders = leads.filter((x) => x.leader.length);
    const supports = leads.filter((x) => x.support.length && !x.leader.length);
    const bodyguards = leads.filter((x) => !x.leader.length && !x.support.length);
    for (const x of [...leaders, ...supports]) {
      const can = [...x.leader, ...x.support].map(kw);
      const others = g.filter((o) => o !== x.u);
      if (!others.some((o) => can.includes(kw(o.name)))) out.push({ code: 'lead', name: x.u.name, unit: others.map((o) => o.name).join(' + ') });
    }
    if (bodyguards.length >= 1 && leaders.length > 1) out.push({ code: 'leadTwo', unit: bodyguards.map((b) => b.u.name).join(' + ') });
  }
  return out;
}

/* ---------- Costs written from the choices, for every entry of a list ---------- */

export interface EntrySource {
  name: string;
  /** The unit's card (shared by its lists) */
  card: InfoLine[];
  /** Cost row name of its army */
  costLabel: string;
}

/**
 * Rewrites the list rows of every entry that has choices (tier, enhancement, warlord): the cost row is
 * the tier's cost for that copy of the unit (2nd, 3rd… copies may cost more), or the card's cost, plus
 * the enhancement's cost. Entries without choices keep what the player typed.
 */
export function applyChoices(
  keys: string[],
  entries: Record<string, Entry>,
  sourceOf: (key: string) => EntrySource | undefined,
  enhancements: RuleItem[],
  labels: { enhancement: string; warlord: string },
): Record<string, Entry> {
  const out: Record<string, Entry> = { ...entries };
  const copies = new Map<string, number>();
  for (const key of keys) {
    const src = sourceOf(key);
    if (!src) continue;
    const copy = (copies.get(kw(src.name)) ?? 0) + 1;
    copies.set(kw(src.name), copy);
    const e = entries[key];
    if (!e || (!e.tier && !e.enh && !e.warlord)) continue;
    const tiers = cardTiers(src.card);
    const own = src.card.find((x) => x.t === 'n' && x.l.trim().toLowerCase() === src.costLabel.trim().toLowerCase());
    const base = tiers.length ? tierCost(tiers, e.tier, copy) : own ? Number(own.v) : null;
    const found = e.enh ? enhancements.find((it) => kw(it.name) === kw(e.enh!)) ?? { name: e.enh, text: '' } : undefined;
    // No known base cost (card without cost rows): the cost row typed or imported stays as it is
    const enh = found && base == null ? { ...found, cost: undefined } : found;
    out[key] = { ...e, rows: choiceRows(e.rows, { price: base, enh, warlord: e.warlord }, { cost: src.costLabel, ...labels }) };
  }
  return out;
}

/* ---------- Linking older lists with new datasheets ---------- */

const WARLORD_ROW = /^(warlord|seigneur de guerre)$/i;
const ENH_ROW = /^(enhancements?|améliorations?)$/i;

/**
 * An entry of an older list (typed or imported rows) linked with its unit's card (owner request
 * 2026-12-02): "Warlord" and "Enhancement(s): X" rows become choices, and the size tier is the one
 * whose cost matches the entry's cost (else its number of models, else the only tier). Rows written
 * from choices are then rebuilt by `applyChoices`.
 */
export function relinkEntry(e: Entry, card: InfoLine[], opts: { models: number; costLabel: string; copy?: number; labels?: { enhancement: string; warlord: string } }): Entry {
  const isW = (x: InfoLine) => x.t === 't' && (WARLORD_ROW.test(x.l.trim()) || (!!opts.labels && x.l.trim() === opts.labels.warlord));
  const isE = (x: InfoLine) => x.t === 't' && String(x.v).trim() !== '' && (ENH_ROW.test(x.l.trim()) || (!!opts.labels && x.l.trim() === opts.labels.enhancement));
  const warlord = e.warlord || e.rows.some(isW);
  const enh = e.enh ?? (e.rows.find(isE)?.v as string | undefined)?.trim();
  const rows = e.rows.filter((x) => !isW(x) && !isE(x));
  let tier = e.tier;
  const tiers = cardTiers(card);
  if (!tier && tiers.length) {
    const names = tierLabels(tiers);
    const own = e.rows.find((x) => x.t === 'n' && x.l.trim().toLowerCase() === opts.costLabel.trim().toLowerCase());
    const byCost = own ? names.find((l) => tierCost(tiers, l, opts.copy ?? 1) === Number(own.v)) : undefined;
    const byCount = names.find((l) => new RegExp(`^${opts.models}\\b`).test(l));
    tier = byCost ?? byCount ?? (names.length === 1 ? names[0] : names[0]);
  }
  return { ...e, rows, ...(warlord ? { warlord: true } : null), ...(enh ? { enh: enh.slice(0, 80) } : null), ...(tier ? { tier } : null) };
}
