/**
 * List entries (owner decisions 2026-12-01): a unit of the collection has ONE card (stats, weapons,
 * abilities), shared by every list; a list holds entries, each pointing to a unit and carrying its own
 * list rows (cost, warlord, enhancement, chosen wargear). The same unit can be used twice in a list
 * (two squads), each entry with its rows. Pure helpers, unit-tested with plain Node.
 *
 * Storage keeps older lists valid: the scroll order (`groups`) holds entry keys. The first use of a
 * unit has the unit id as key (so lists made before keep working); a second use gets a new uuid with
 * `u` = the unit id. `entries` keeps the rows of each key (missing = no list rows).
 */
import { cleanInfo, isSection, splitSections, MAX_CARDS, MAX_LINES, type Groups, type InfoLine } from './cards.ts';

export interface Entry {
  /** The unit when the key is not the unit id itself (second use of a unit in the list) */
  u?: string;
  rows: InfoLine[];
  /** Rows and sections of the card hidden in this list (owner request 2026-12-01), see `hideKey` */
  hide?: string[];
  /** List choices (migration 36): enhancement or upgrade taken (rule name), cost tier (label of a costs row), warlord */
  enh?: string;
  tier?: string;
  warlord?: boolean;
}
export type Entries = Record<string, Entry>;

/** Hidden keys per entry and their length (migration 36: 120 keys of 170 characters, were 80 of 70) */
export const HIDE_MAX = 120;
export const HIDE_KEY_MAX = 170;

/** Unit of an entry key. */
export const unitOf = (key: string, entries?: Entries) => entries?.[key]?.u ?? key;

export const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const norm = (s: string) => s.trim().toLowerCase();
const same = (a: InfoLine, b: InfoLine) => a.t === b.t && norm(a.l) === norm(b.l);

/**
 * The card a list shows for an entry: the list rows come first and replace the card rows of the same
 * name (e.g. the list's "Points" over the card's), a list section replaces the card section of the
 * same title (e.g. "Wargear"), other card sections stay in their order.
 */
export function mergeEntryRows(card: InfoLine[], rows: InfoLine[]): InfoLine[] {
  if (!rows.length) return card;
  const c = splitSections(card);
  const r = splitSections(rows);
  const titles = new Set(r.sections.map((s) => norm(s.title)));
  return [
    ...r.lead,
    ...c.lead.filter((x) => !r.lead.some((y) => same(x, y))),
    ...c.sections.filter((s) => !titles.has(norm(s.title))).flatMap((s) => [s.head, ...s.rows]),
    ...r.sections.flatMap((s) => [s.head, ...s.rows]),
  ];
}

/**
 * Adds a unit to a list: its first use keeps the unit id as key, a second use gets a new key. A unit
 * linked to another one (hero with its squad) joins the group of that unit's first entry.
 * Returns the new groups, entries and the key added (null when the list is full).
 */
export function addEntry(g: Groups, entries: Entries, unitId: string, linkedTo?: string | null, rows: InfoLine[] = [], key?: string): { groups: Groups; entries: Entries; key: string | null } {
  if (g.flat().length >= MAX_CARDS) return { groups: g, entries, key: null };
  const used = g.some((grp) => grp.some((k) => unitOf(k, entries) === unitId));
  const k = key ?? (used ? newKey() : unitId);
  const nextEntries: Entries = { ...entries };
  if (k !== unitId || rows.length) nextEntries[k] = { ...(k !== unitId ? { u: unitId } : null), rows: cleanInfo(rows) };
  const gi = linkedTo ? g.findIndex((grp) => grp.some((x) => unitOf(x, entries) === linkedTo)) : -1;
  if (gi < 0) return { groups: [...g, [k]], entries: nextEntries, key: k };
  const out = g.slice();
  out[gi] = [...out[gi], k];
  return { groups: out, entries: nextEntries, key: k };
}

/** Takes an entry out of the list (its rows go too). */
export function removeEntry(g: Groups, entries: Entries, key: string): { groups: Groups; entries: Entries } {
  const { [key]: _, ...rest } = entries;
  return { groups: g.map((grp) => grp.filter((x) => x !== key)).filter((grp) => grp.length), entries: rest };
}

/** Removes every entry of these units (units deleted from the collection). */
export function dropUnits(g: Groups, entries: Entries, units: Set<string>): { groups: Groups; entries: Entries } {
  const gone = new Set(g.flat().filter((k) => units.has(unitOf(k, entries))));
  const rest: Entries = {};
  for (const [k, e] of Object.entries(entries)) if (!gone.has(k) && !units.has(e.u ?? k)) rest[k] = e;
  return { groups: g.map((grp) => grp.filter((k) => !gone.has(k))).filter((grp) => grp.length), entries: rest };
}

/** Keeps entries of keys still in the list, with rows the database accepts. */
export function cleanEntries(g: Groups, entries: Entries | undefined): Entries {
  const keys = new Set(g.flat());
  const out: Entries = {};
  for (const [k, e] of Object.entries(entries ?? {})) {
    if (!keys.has(k) || !e || typeof e !== 'object') continue;
    const rows = cleanInfo(Array.isArray(e.rows) ? e.rows : []).slice(0, MAX_LINES);
    const u = typeof e.u === 'string' && e.u !== k ? e.u : undefined;
    const hide = [...new Set((Array.isArray(e.hide) ? e.hide : []).filter((h): h is string => typeof h === 'string' && !!h).map((h) => h.slice(0, HIDE_KEY_MAX)))].slice(0, HIDE_MAX);
    const enh = typeof e.enh === 'string' && e.enh.trim() ? e.enh.trim().slice(0, 80) : undefined;
    const tier = typeof e.tier === 'string' && e.tier.trim() ? e.tier.trim().slice(0, 80) : undefined;
    const warlord = e.warlord === true ? true : undefined;
    if (u || rows.length || hide.length || enh || tier || warlord) {
      out[k] = { ...(u ? { u } : null), rows, ...(hide.length ? { hide } : null), ...(enh ? { enh } : null), ...(tier ? { tier } : null), ...(warlord ? { warlord } : null) };
    }
  }
  return out;
}

/**
 * Hiding in a list (owner request 2026-12-01): a card keeps every weapon profile and ability; each list
 * hides what it does not use, so changing wargear is a tick, not a retype. Keys: "§:title" for a whole
 * section, "title§t:label" for a row (its section title, empty before the first section).
 */
export const hideKey = (x: InfoLine, section = '') => (isSection(x) ? `§:${norm(x.l)}` : `${norm(section)}§${x.t}:${norm(x.l)}`);

/** The rows left once the hidden rows and sections are taken out. */
export function applyHide(rows: InfoLine[], hide?: string[]): InfoLine[] {
  if (!hide?.length) return rows;
  const h = new Set(hide);
  const out: InfoLine[] = [];
  let section = '';
  let skip = false;
  for (const x of rows) {
    if (isSection(x)) {
      section = x.l;
      skip = h.has(hideKey(x));
      if (!skip) out.push(x);
      continue;
    }
    if (!skip && !h.has(hideKey(x, section))) out.push(x);
  }
  return out;
}

/** The card of an entry as the list shows it: list rows on top, hidden rows and sections taken out. */
export const entryCard = (card: InfoLine[], e?: Entry) => applyHide(mergeEntryRows(card, e?.rows ?? []), e?.hide);

/**
 * Attaches an entry to another one's group (a leader joins the unit it leads), or takes it out of its
 * group when `target` is null. The group keeps the bodyguard first.
 */
export function attachEntry(g: Groups, key: string, target: string | null): Groups {
  if (key === target) return g;
  const without = g.map((grp) => grp.filter((k) => k !== key)).filter((grp) => grp.length);
  if (!target) {
    const at = g.findIndex((grp) => grp.includes(key));
    if (at < 0 || g[at].length === 1) return g;
    const out = without.slice();
    const pos = out.findIndex((grp) => grp.includes(g[at].find((k) => k !== key)!));
    out.splice(pos + 1, 0, [key]);
    return out;
  }
  const ti = without.findIndex((grp) => grp.includes(target));
  if (ti < 0) return g;
  const out = without.slice();
  out[ti] = [...out[ti], key];
  return out;
}
