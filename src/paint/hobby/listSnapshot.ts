/**
 * A list as published for the community (owner request 2026-12-01): a snapshot of the armies, units
 * and cards it uses, its scroll order, the rules of its armies and the detachments it plays. Copying
 * it builds new armies and a new list in the reader's pile; the publisher's pile is never touched.
 * Pure helpers, unit-tested with plain Node. Photos are not shared.
 */
import { cleanInfo, type Groups, type InfoLine } from './cards.ts';
import { cleanRules, type ArmyRules } from './rules.ts';
import { entryCard, unitOf, HIDE_MAX, type Entries } from './entries.ts';

const ROLES = ['leader', 'troop', 'elite', 'support', 'other'] as const;
type Role = (typeof ROLES)[number];

export interface SnapArmy {
  k: string;
  name: string;
  colour: string;
  costLabel?: string;
  rules?: ArmyRules;
}
export interface SnapUnit {
  /** Entry key in the list */
  k: string;
  army: string;
  name: string;
  role: Role;
  count: number;
  /** The unit's card (shared by its lists) */
  info: InfoLine[];
  /** This list's rows for the entry: cost, warlord, enhancement, wargear (snapshots from 2026-12-01 on) */
  rows?: InfoLine[];
  /** Rows and sections of the card hidden in this list (see entries.ts `hideKey`) */
  hide?: string[];
  /** List choices (2026-12-02): enhancement, cost tier, warlord */
  enh?: string;
  tier?: string;
  warlord?: boolean;
  /** Same value for two entries of one unit of the publisher's collection */
  src?: string;
  link?: string;
}
export interface ListSnapshot {
  v: 1;
  armies: SnapArmy[];
  units: SnapUnit[];
  groups: Groups;
  detachments: string[];
}

interface SrcUnit { id: string; name: string; role: string; count: number; info?: InfoLine[]; linkedTo?: string }
interface SrcArmy { id: string; name: string; colour: string; costLabel?: string; rules?: ArmyRules; units: SrcUnit[] }

/**
 * The snapshot of a list. `infoOf` gives a unit's rows (older units have none stored). With `rules`
 * false the armies' rules are left out; otherwise only the army groups and the detachments the list
 * plays are kept.
 */
export function buildSnapshot<U extends SrcUnit>(
  deck: { groups: Groups; detachments?: string[]; entries?: Entries },
  armies: (Omit<SrcArmy, 'units'> & { units: U[] })[],
  infoOf: (u: U) => InfoLine[],
  rules = true,
): ListSnapshot {
  const keys = deck.groups.flat();
  const ids = new Set(keys.map((k) => unitOf(k, deck.entries)));
  const picked = deck.detachments ?? [];
  const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
  const byId = new Map(used.flatMap((a) => a.units.map((u) => [u.id, { a, u }] as const)));
  // A leader links to the first entry of the unit it leads
  const firstKey = new Map<string, string>();
  for (const k of keys) if (!firstKey.has(unitOf(k, deck.entries))) firstKey.set(unitOf(k, deck.entries), k);
  const units: SnapUnit[] = keys.filter((k) => byId.has(unitOf(k, deck.entries))).map((k) => {
    const { a, u } = byId.get(unitOf(k, deck.entries))!;
    const rows = deck.entries?.[k]?.rows ?? [];
    const hide = deck.entries?.[k]?.hide ?? [];
    const e = deck.entries?.[k];
    const link = u.linkedTo ? firstKey.get(u.linkedTo) : undefined;
    return {
      k,
      army: a.id,
      name: u.name,
      role: (ROLES as readonly string[]).includes(u.role) ? (u.role as Role) : 'other',
      count: u.count,
      info: cleanInfo(infoOf(u)),
      ...(rows.length ? { rows: cleanInfo(rows) } : null),
      ...(hide.length ? { hide: hide.slice(0, HIDE_MAX) } : null),
      ...(e?.enh ? { enh: e.enh } : null),
      ...(e?.tier ? { tier: e.tier } : null),
      ...(e?.warlord ? { warlord: true } : null),
      src: u.id,
      ...(link ? { link } : null),
    };
  });
  return {
    v: 1,
    armies: used.map((a) => {
      const r = rules && a.rules ? cleanRules({ ...a.rules, detachments: a.rules.detachments.filter((d) => picked.includes(d.id)) }) : undefined;
      return { k: a.id, name: a.name, colour: a.colour, ...(a.costLabel ? { costLabel: a.costLabel } : null), ...(r && (r.groups.length || r.detachments.length) ? { rules: r } : null) };
    }),
    units,
    groups: deck.groups.map((g) => g.filter((id) => units.some((u) => u.k === id))).filter((g) => g.length),
    detachments: rules ? picked.filter((id) => used.some((a) => a.rules?.detachments.some((d) => d.id === id))) : [],
  };
}

/** Reads a snapshot from the server; anything malformed is dropped. */
export function readSnapshot(x: unknown): ListSnapshot {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<ListSnapshot>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const armies: SnapArmy[] = (Array.isArray(o.armies) ? o.armies : [])
    .filter((a) => a && typeof a === 'object' && typeof a.k === 'string')
    .slice(0, 20)
    .map((a) => ({
      k: a.k,
      name: str(a.name, 60).trim() || '—',
      colour: /^#[0-9a-f]{6}$/i.test(String(a.colour)) ? a.colour : '#1d2a5b',
      ...(a.costLabel ? { costLabel: str(a.costLabel, 20) } : null),
      ...(a.rules ? { rules: cleanRules(a.rules) } : null),
    }));
  const armyKeys = new Set(armies.map((a) => a.k));
  const units: SnapUnit[] = (Array.isArray(o.units) ? o.units : [])
    .filter((u) => u && typeof u === 'object' && typeof u.k === 'string' && armyKeys.has(u.army))
    .slice(0, 60)
    .map((u) => ({
      k: u.k,
      army: u.army,
      name: str(u.name, 60).trim() || '—',
      role: (ROLES as readonly string[]).includes(u.role) ? u.role : 'other',
      count: Number.isFinite(u.count) ? Math.max(1, Math.min(999, Math.round(u.count))) : 1,
      info: cleanInfo(Array.isArray(u.info) ? u.info : []),
      ...(Array.isArray(u.rows) && u.rows.length ? { rows: cleanInfo(u.rows) } : null),
      ...(Array.isArray(u.hide) ? { hide: u.hide.filter((h): h is string => typeof h === 'string').slice(0, HIDE_MAX) } : null),
      ...(typeof u.enh === 'string' && u.enh.trim() ? { enh: u.enh.trim().slice(0, 80) } : null),
      ...(typeof u.tier === 'string' && u.tier.trim() ? { tier: u.tier.trim().slice(0, 80) } : null),
      ...(u.warlord === true ? { warlord: true } : null),
      ...(typeof u.src === 'string' ? { src: u.src.slice(0, 40) } : null),
      ...(typeof u.link === 'string' ? { link: u.link } : null),
    }));
  const unitKeys = new Set(units.map((u) => u.k));
  const groups = (Array.isArray(o.groups) ? o.groups : [])
    .map((g) => (Array.isArray(g) ? g.filter((id): id is string => typeof id === 'string' && unitKeys.has(id)) : []))
    .filter((g) => g.length);
  const known = new Set(armies.flatMap((a) => a.rules?.detachments.map((d) => d.id) ?? []));
  return {
    v: 1,
    armies,
    units: units.map((u) => (u.link && !unitKeys.has(u.link) ? { ...u, link: undefined } : u)),
    groups,
    detachments: (Array.isArray(o.detachments) ? o.detachments : []).filter((d): d is string => typeof d === 'string' && known.has(d)),
  };
}

/** Total of the cost rows of the list (labels as the publisher named them, or Points). */
export function snapshotTotal(s: ListSnapshot, costLabels: string[]): number {
  const labelsOf = (army: string) => {
    const a = s.armies.find((x) => x.k === army);
    return new Set([...(a?.costLabel ? [a.costLabel] : []), ...costLabels].map((l) => l.trim().toLowerCase()));
  };
  let total = 0;
  for (const u of s.units) {
    const want = labelsOf(u.army);
    const row = snapCard(u).find((x) => x.t === 'n' && want.has(x.l.trim().toLowerCase()));
    total += row ? Number(row.v) || 0 : 0;
  }
  return total;
}

/** The card a snapshot entry shows: the unit's card with the list rows on top. */
export const snapCard = (u: SnapUnit) => entryCard(u.info, { rows: u.rows ?? [], hide: u.hide });
