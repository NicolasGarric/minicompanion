/**
 * Inventory of the miniatures (owner decisions 2026-12-03): technical facts of a unit read from its
 * card: models, equipment (weapon tables and wargear), profile. Pure helpers, unit-tested with Node.
 */
import { splitSections, tableCells, type InfoLine } from './cards.ts';

export interface UnitFacts {
  /** Weapons and wargear names, without duplicates */
  gear: string[];
  /** Composition text when the card has one ("1 Kâhl, 9 Warriors") */
  composition?: string;
  /** Profile values (M, T, SV, W…) of the first stats section */
  profile: [string, string][];
  /** First line of the costs section ("5 models", 90), for imported cards without a cost row */
  cost?: { label: string; value: number };
}

const GEAR_TITLE = /weapon|arme|wargear|équipement|equipment|armas|waffen|armi|武器|装備|武装|무기/i;
const COMPOSITION = /composition|wargear|équipement|equipment/i;

export function unitFacts(rows: InfoLine[]): UnitFacts {
  const { sections } = splitSections(rows);
  const gear: string[] = [];
  const add = (name: string) => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (n && !gear.some((g) => g.toLowerCase() === n.toLowerCase())) gear.push(n);
  };
  let composition: string | undefined;
  for (const s of sections) {
    if (s.kind === 'table' && (GEAR_TITLE.test(s.title) || s.cols.some((c) => /range|portée|^a$/i.test(c)))) {
      for (const r of s.rows) if (r.l.trim() && tableCells(r.v).cells.length) add(r.l);
    } else if (s.kind === 'text' && COMPOSITION.test(s.title)) {
      for (const r of s.rows) {
        if (/composition/i.test(r.l) && typeof r.v === 'string') composition = r.v.split('\n')[0].trim();
      }
    }
  }
  const stats = sections.find((s) => s.kind === 'stats');
  const profile = (stats?.rows ?? []).filter((r) => r.l.trim()).slice(0, 8).map((r): [string, string] => [r.l.trim(), String(r.v)]);
  const c = sections.find((x) => x.kind === 'costs')?.rows.find((r) => typeof r.v === 'number');
  return { gear, ...(composition ? { composition } : null), profile, ...(c ? { cost: { label: c.l, value: c.v as number } } : null) };
}
