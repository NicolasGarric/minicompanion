/**
 * Matching imported units with the player's collection (owner request 2026-12-01): the same name
 * (case, accents, spaces ignored) is proposed first, then close names (shared words, plural, one name
 * inside the other). The player confirms or changes each line. Pure helpers, unit-tested with plain Node.
 */

export interface Candidate {
  id: string;
  name: string;
  /** Army (or other group) shown next to the name */
  group?: string;
}

export const normName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

const words = (s: string) => new Set(normName(s).split(' ').filter((w) => w.length > 1).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)));

/** 1 for the same name, 0.8 when every word of one is in the other, else the share of common words. */
export function similarity(a: string, b: string): number {
  if (normName(a) === normName(b)) return 1;
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  const common = [...x].filter((w) => y.has(w)).length;
  if (common === Math.min(x.size, y.size)) return 0.8;
  return common / new Set([...x, ...y]).size;
}

/**
 * Proposals for one imported name: the unit of the same name (in `prefer` group first), and up to
 * three close names (similarity ≥ 0.5), best first.
 */
export function proposals(name: string, cands: Candidate[], prefer?: string): { exact?: Candidate; similar: Candidate[] } {
  const same = cands.filter((c) => normName(c.name) === normName(name));
  const exact = same.find((c) => c.group === prefer) ?? same[0];
  const similar = cands
    .filter((c) => c !== exact && !same.includes(c))
    .map((c) => ({ c, s: similarity(name, c.name) }))
    .filter((x) => x.s >= 0.5)
    .sort((p, q) => q.s - p.s)
    .slice(0, 3)
    .map((x) => x.c);
  return { exact, similar };
}
