/**
 * Score sheets (owner request 2026-12-02): a match between two players as a series (best of 1, 3 or 5),
 * each game scored battle round by battle round with the categories the players use (by default
 * primary and secondary points, plus a bonus once per game), as tournament score sheets do. The
 * winner of each game is the player with more points, the series ends when one player reaches the
 * wins needed. Open to every game: categories, rounds and caps are set by the players or a preset.
 * Pure helpers, unit-tested with plain Node.
 */

export interface ScoreCategory {
  name: string;
  /** Points a player can score in this category each round (none = no cap) */
  perRound?: number;
  /** Points a player can score in this category over the game (none = no cap) */
  perGame?: number;
  /** Scored once per game, not per round (e.g. a painting bonus) */
  once?: boolean;
}

export interface SheetGame {
  /** Mission, deployment, twist… as the players note them */
  label?: string;
  /** Player who took the first turn: 0 or 1 */
  first?: 0 | 1;
  /** scores[player][category][round] (a category scored once uses round 0) */
  scores: number[][][];
  /** Battle round reached when the game ended (1-based); the game is over when `done` */
  done?: boolean;
  note?: string;
}

export interface ScoreSheet {
  v: 1;
  title: string;
  players: [string, string];
  /** Best of 1, 3 or 5 */
  bestOf: 1 | 3 | 5;
  rounds: number;
  categories: ScoreCategory[];
  games: SheetGame[];
  /** Preset the sheet started from (shown, never required) */
  preset?: string;
}

export const SHEET_MAX = { title: 80, player: 40, rounds: 8, categories: 6, label: 80, note: 300, points: 999 } as const;

/** Presets the app offers; names are resolved in the player's language by their key. */
interface PresetCat { key: string; perRound?: number; perGame?: number; once?: boolean }
export const SHEET_PRESETS: Record<'standard' | 'colosseum' | 'simple', { rounds: number; categories: PresetCat[] }> = {
  // Limits of the latest published mission pack (primary 50, secondary 40, painted army 10); a cap per
  // round depends on the mission, so none by default. The players can change every limit.
  standard: { rounds: 5, categories: [{ key: 'primary', perGame: 50 }, { key: 'secondary', perGame: 40 }, { key: 'bonus', once: true, perGame: 10 }] },
  colosseum: { rounds: 5, categories: [{ key: 'primary', perGame: 50 }, { key: 'secondary', perGame: 40 }, { key: 'bonus', once: true, perGame: 10 }] },
  simple: { rounds: 5, categories: [{ key: 'points' }] },
};
export type PresetId = keyof typeof SHEET_PRESETS;

const emptyScores = (rounds: number, cats: ScoreCategory[]) => [0, 1].map(() => cats.map((c) => Array.from({ length: c.once ? 1 : rounds }, () => 0)));

export function newGame(sheet: Pick<ScoreSheet, 'rounds' | 'categories'>): SheetGame {
  return { scores: emptyScores(sheet.rounds, sheet.categories) };
}

export function newSheet(o: { title: string; players: [string, string]; bestOf: 1 | 3 | 5; preset: PresetId; names: (key: string) => string }): ScoreSheet {
  const p = SHEET_PRESETS[o.preset];
  const categories: ScoreCategory[] = p.categories.map((c) => ({
    name: o.names(c.key), ...(c.perRound ? { perRound: c.perRound } : null), ...(c.perGame ? { perGame: c.perGame } : null), ...(c.once ? { once: true } : null),
  }));
  const sheet: ScoreSheet = { v: 1, title: o.title, players: o.players, bestOf: o.bestOf, rounds: p.rounds, categories, games: [], preset: o.preset };
  return { ...sheet, games: [newGame(sheet)] };
}

const num = (x: unknown, max: number = SHEET_MAX.points) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');

/** Keeps what the database accepts and the app can show; anything unreadable becomes a fresh sheet. */
export function cleanSheet(x: unknown): ScoreSheet {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<ScoreSheet>;
  const rounds = Math.max(1, Math.min(SHEET_MAX.rounds, Math.round(Number(o.rounds) || 5)));
  const categories: ScoreCategory[] = (Array.isArray(o.categories) ? o.categories : [])
    .slice(0, SHEET_MAX.categories)
    .map((c) => {
      const perRound = typeof c?.perRound === 'number' && c.perRound > 0 ? num(c.perRound) : undefined;
      const perGame = typeof c?.perGame === 'number' && c.perGame > 0 ? num(c.perGame) : undefined;
      return { name: str(c?.name, 30).trim() || '—', ...(perRound ? { perRound } : null), ...(perGame ? { perGame } : null), ...(c?.once ? { once: true } : null) };
    });
  if (!categories.length) categories.push({ name: '—' });
  const bestOf = ([1, 3, 5] as const).find((b) => b === o.bestOf) ?? 1;
  const players = [0, 1].map((i) => str(o.players?.[i], SHEET_MAX.player).trim() || `#${i + 1}`) as [string, string];
  const games: SheetGame[] = (Array.isArray(o.games) ? o.games : []).slice(0, bestOf).map((g) => ({
    ...(str(g?.label, SHEET_MAX.label).trim() ? { label: str(g?.label, SHEET_MAX.label).trim() } : null),
    ...(g?.first === 0 || g?.first === 1 ? { first: g.first } : null),
    scores: [0, 1].map((p) => categories.map((c, ci) => Array.from({ length: c.once ? 1 : rounds }, (_, r) => num(g?.scores?.[p]?.[ci]?.[r])))),
    ...(g?.done ? { done: true } : null),
    ...(str(g?.note, SHEET_MAX.note).trim() ? { note: str(g?.note, SHEET_MAX.note).trim() } : null),
  }));
  const sheet: ScoreSheet = { v: 1, title: str(o.title, SHEET_MAX.title).trim() || '—', players, bestOf, rounds, categories, games, ...(typeof o.preset === 'string' ? { preset: o.preset.slice(0, 20) } : null) };
  if (!games.length) sheet.games.push(newGame(sheet));
  return sheet;
}

/** A player's points in a category over the game, its caps applied. */
export function categoryTotal(sheet: Pick<ScoreSheet, 'categories'>, g: SheetGame, player: 0 | 1, ci: number): number {
  const c = sheet.categories[ci];
  const raw = (g.scores[player]?.[ci] ?? []).reduce((s, v) => s + Math.min(v, c.perRound && !c.once ? c.perRound : v), 0);
  return c.perGame ? Math.min(raw, c.perGame) : raw;
}

export const gameTotal = (sheet: Pick<ScoreSheet, 'categories'>, g: SheetGame, player: 0 | 1) =>
  sheet.categories.reduce((s, _, ci) => s + categoryTotal(sheet, g, player, ci), 0);

/** Points of a player in one battle round (categories scored per round). */
export const roundTotal = (sheet: Pick<ScoreSheet, 'categories'>, g: SheetGame, player: 0 | 1, r: number) =>
  sheet.categories.reduce((s, c, ci) => s + (c.once ? 0 : Math.min(g.scores[player]?.[ci]?.[r] ?? 0, c.perRound ?? Infinity)), 0);

/** Winner of a finished game: 0, 1, 'draw', or null while it is being played. */
export function gameWinner(sheet: Pick<ScoreSheet, 'categories'>, g: SheetGame): 0 | 1 | 'draw' | null {
  if (!g.done) return null;
  const a = gameTotal(sheet, g, 0);
  const b = gameTotal(sheet, g, 1);
  return a === b ? 'draw' : a > b ? 0 : 1;
}

/**
 * The series: wins of each player, wins needed (2 of 3, 3 of 5), its winner, and whether another game
 * is to be played. A drawn game counts for nobody; when every game is played without a winner, the
 * series is a draw.
 */
export function seriesState(sheet: ScoreSheet) {
  const need = Math.floor(sheet.bestOf / 2) + 1;
  const wins: [number, number] = [0, 0];
  let draws = 0;
  for (const g of sheet.games) {
    const w = gameWinner(sheet, g);
    if (w === 0 || w === 1) wins[w]++;
    else if (w === 'draw') draws++;
  }
  const winner: 0 | 1 | null = wins[0] >= need ? 0 : wins[1] >= need ? 1 : null;
  const played = sheet.games.filter((g) => g.done).length;
  const over = winner !== null || played >= sheet.bestOf;
  const draw = over && winner === null;
  const vp: [number, number] = [0, 1].map((p) => sheet.games.reduce((s, g) => s + gameTotal(sheet, g, p as 0 | 1), 0)) as [number, number];
  const canAddGame = !over && sheet.games.length < sheet.bestOf && sheet.games.every((g) => g.done);
  return { need, wins, draws, winner, over, draw, played, vp, canAddGame };
}

/** Sets one score (capped by the category's per-round limit). */
export function setScore(sheet: ScoreSheet, gi: number, player: 0 | 1, ci: number, r: number, value: number): ScoreSheet {
  const c = sheet.categories[ci];
  const cap = c.once ? c.perGame : c.perRound;
  const v = Math.max(0, Math.min(cap ?? SHEET_MAX.points, Math.round(Number(value) || 0)));
  const games = sheet.games.map((g, i) => {
    if (i !== gi) return g;
    const scores = g.scores.map((ps, p) => (p !== player ? ps : ps.map((cs, k) => (k !== ci ? cs : cs.map((x, j) => (j === r ? v : x))))));
    return { ...g, scores };
  });
  return { ...sheet, games };
}
