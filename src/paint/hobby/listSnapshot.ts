/**
 * A list as published for the community (owner request 2026-12-01): a snapshot of the armies, units
 * and cards it uses, its scroll order, the rules of its armies and the detachments it plays. Copying
 * it builds new armies and a new list in the reader's pile; the publisher's pile is never touched.
 * Pure helpers, unit-tested with plain Node. Photos are not shared.
 */
import { cleanInfo, type Groups, type InfoLine } from './cards.ts';
import { cleanRules, type ArmyRules } from './rules.ts';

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
  k: string;
  army: string;
  name: string;
  role: Role;
  count: number;
  info: InfoLine[];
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
  deck: { groups: Groups; detachments?: string[] },
  armies: (Omit<SrcArmy, 'units'> & { units: U[] })[],
  infoOf: (u: U) => InfoLine[],
  rules = true,
): ListSnapshot {
  const ids = new Set(deck.groups.flat());
  const picked = deck.detachments ?? [];
  const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
  const units: SnapUnit[] = used.flatMap((a) =>
    a.units.filter((u) => ids.has(u.id)).map((u) => ({
      k: u.id,
      army: a.id,
      name: u.name,
      role: (ROLES as readonly string[]).includes(u.role) ? (u.role as Role) : 'other',
      count: u.count,
      info: cleanInfo(infoOf(u)),
      ...(u.linkedTo && ids.has(u.linkedTo) ? { link: u.linkedTo } : null),
    })),
  );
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
    const row = u.info.find((x) => x.t === 'n' && want.has(x.l.trim().toLowerCase()));
    total += row ? Number(row.v) || 0 : 0;
  }
  return total;
}
