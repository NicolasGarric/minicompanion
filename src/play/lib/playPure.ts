/** Pure helpers of Play (no imports: unit-tested with plain Node). */

/** Match settings of a game (owner decision 2026-12-03): mode, series and scoring, for every game. */
export const MATCH_MODES = ['classic', 'colosseum', 'custom'] as const;
export type MatchMode = (typeof MATCH_MODES)[number];
export interface GameMatch {
  mode?: MatchMode;
  /** Custom mode: its name */
  custom?: string;
  bestOf?: 1 | 3 | 5;
  preset?: 'standard' | 'colosseum' | 'simple';
}
export function cleanMatch(m: unknown): Required<Pick<GameMatch, 'mode' | 'bestOf' | 'preset'>> & { custom?: string } {
  const o = (m && typeof m === 'object' ? m : {}) as GameMatch;
  const mode = (MATCH_MODES as readonly string[]).includes(o.mode as string) ? o.mode! : 'classic';
  const bestOf = o.bestOf === 3 || o.bestOf === 5 ? o.bestOf : 1;
  const preset = o.preset === 'colosseum' || o.preset === 'simple' ? o.preset : mode === 'colosseum' ? 'colosseum' : 'standard';
  const custom = mode === 'custom' && typeof o.custom === 'string' && o.custom.trim() ? o.custom.trim().slice(0, 60) : undefined;
  return { mode, bestOf, preset, ...(custom ? { custom } : null) };
}

/* ---------- filtering by place and search (owner request 2026-12-03) ---------- */

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** True when the two words differ by at most one letter (typing mistakes: "tokio" finds "tokyo"). */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}

/** A word of the search matches a text: contained in it, or close to one of its words (4 letters or more). */
export function wordMatches(word: string, text: string): boolean {
  const w = fold(word);
  const hay = fold(text);
  if (!w || hay.includes(w)) return true;
  return w.length >= 4 && hay.split(/[^a-z0-9]+/).some((x) => x.length >= 3 && near(w, x));
}

/** Mentors of a country and a city, matching every word of the search (name, games, place, availability). */
export function filterMentors<M extends { display_name: string; handle: string; games: string; availability: string; area: string; country?: string | null; city?: string | null }>(list: M[], f: { country?: string; city?: string; q?: string }): M[] {
  return list.filter((m) => {
    if (f.country && m.country !== f.country) return false;
    if (f.city?.trim() && !wordMatches(f.city, `${m.city ?? ''} ${m.area}`)) return false;
    const words = (f.q ?? '').split(/\s+/).filter(Boolean);
    const text = `${m.display_name} ${m.handle} ${m.games} ${m.availability} ${m.area} ${m.city ?? ''}`;
    return words.every((w) => wordMatches(w, text));
  });
}
