/**
 * King of the Colosseum list checks (11th edition version, see play/data/colosseum.ts): picked as the
 * battle size "colosseum" of a list. Warnings never block, like the other list warnings.
 */
import type { InfoLine } from '../../paint/hobby/cards.ts';
import { cardKeywords, kw, type ListUnit, type ListWarning } from '../../paint/hobby/muster.ts';

/** Value stored in a list's meta.size for this mode. */
export const COLOSSEUM_SIZE = 'colosseum';
export const COLOSSEUM_POINTS = 600;

/** Toughness written on a card (row "T" or "Toughness"), or null. */
export function toughnessOf(rows: InfoLine[]): number | null {
  const r = rows.find((x) => /^(t|toughness|endurance|e)$/i.test(x.l.trim()) && /^\d+$/.test(String(x.v).trim()));
  return r ? Number(String(r.v).trim()) : null;
}

export function colosseumWarnings(units: ListUnit[], detachments: number): ListWarning[] {
  const out: ListWarning[] = [];
  if (!units.length) return out;
  if (detachments !== 1) out.push({ code: 'coloDetachment', n: detachments });
  const keys = new Map(units.map((u) => [u.key, cardKeywords(u.rows, u.name)]));
  const has = (u: ListUnit, k: string) => keys.get(u.key)!.has(k);
  if (!units.some((u) => has(u, 'CHARACTER'))) out.push({ code: 'coloCharacter' });
  const infantry = units.filter((u) => has(u, 'INFANTRY')).length;
  if (infantry < 2) out.push({ code: 'coloInfantry', n: infantry });
  const count = new Map<string, ListUnit[]>();
  for (const u of units) count.set(kw(u.name), [...(count.get(kw(u.name)) ?? []), u]);
  let t9 = 0;
  for (const [, list] of count) {
    const u = list[0];
    const max = has(u, 'BATTLELINE') || has(u, 'DEDICATED TRANSPORT') ? 2 : 1;
    if (list.length > max) out.push({ code: 'copies', unit: u.name, n: list.length, max });
    if (has(u, 'EPIC HERO')) out.push({ code: 'coloEpic', unit: u.name });
    const tough = toughnessOf(u.rows);
    if (tough != null && tough > 9) out.push({ code: 'coloTough', unit: u.name, n: tough });
    if (tough === 9) t9++;
  }
  if (t9 > 1) out.push({ code: 'coloT9', n: t9 });
  return out;
}
