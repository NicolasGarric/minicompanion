/**
 * Live 40k game (owner decision 2026-12-03): one game followed on both players' phones. The shared
 * state (mode, mission deck, round, phase, whose turn, revealed dispositions, deployment, twist) is
 * written by both; each player writes their own side (CP, VP per round, secondary cards). Pure helpers,
 * unit-tested with plain Node.
 */
import { cleanDeck, drawSecondaries, newSecondaries, primaryFor, type MissionDeck, type SecondaryState, type Side } from './missionDeck.ts';
import { newSheet, setScore, type ScoreSheet } from './scoreSheet.ts';

export const MODES = {
  strike: { points: 2000, size: 'Strike Force' },
  incursion: { points: 1000, size: 'Incursion' },
  colosseum: { points: 600, size: 'colosseum' },
  narrative: { points: 0, size: '' },
} as const;
export type Mode = keyof typeof MODES;
export const PHASES = ['command', 'movement', 'shooting', 'charge', 'fight'] as const;
export type Phase = (typeof PHASES)[number];
export type Who = 'host' | 'guest';
export const ROUNDS = 5;
/** Limits of the latest mission pack: primary 50, secondary 40, painted army 10 */
export const CAPS = { primary: 50, secondary: 40, bonus: 10 } as const;

export interface Shared {
  v: 1;
  mode: Mode;
  deck?: MissionDeck;
  round: number;
  phase: Phase;
  /** Player whose turn it is, and the one who went first */
  turn: Who;
  first: Who;
  /** Attacker (uses the attacker secondaries) */
  attacker: Who;
  /** Force dispositions, written by reveal_play_picks() once both players picked */
  revealed?: { host: string; guest: string };
  deployment?: string;
  twist?: string;
  started?: boolean;
  done?: boolean;
  /** Options of the table: +1 CP to each player in each command phase; discard a secondary for 1 CP */
  cpAuto?: boolean;
  discardCp?: boolean;
  /** Chess clock: time used by each player (ms), who is running and since when */
  clock?: { host: number; guest: number; running?: Who; since?: number };
  /** Who holds each objective (null: nobody) */
  objectives?: (Who | null)[];
}

export interface SideState {
  v: 1;
  name: string;
  cp: number;
  primary: number[];
  secondary: number[];
  bonus: number;
  sec: SecondaryState;
  /** Name of the army list played (local list id stays on the device) */
  list?: string;
  /** Last command phase the automatic CP was taken in ("round-turn"), last turn a discard gave CP */
  cpAt?: string;
  discardAt?: string;
  /** Units of my list followed in the game: name, wounds, wounds lost, destroyed */
  units?: UnitTrack[];
}

export interface UnitTrack { k: string; name: string; w: number; lost: number; dead?: boolean }

export const newShared = (mode: Mode): Shared => ({ v: 1, mode, round: 1, phase: 'command', turn: 'host', first: 'host', attacker: 'host', cpAuto: true, objectives: Array(5).fill(null) });
export const newSide = (name: string): SideState => ({ v: 1, name, cp: 0, primary: Array(ROUNDS).fill(0), secondary: Array(ROUNDS).fill(0), bonus: 0, sec: newSecondaries() });

const n = (x: unknown, max = 999) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0);
const isWho = (x: unknown): x is Who => x === 'host' || x === 'guest';

export function cleanShared(x: unknown): Shared {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<Shared>;
  return {
    v: 1,
    mode: (Object.keys(MODES) as Mode[]).find((m) => m === o.mode) ?? 'strike',
    ...(o.deck ? { deck: cleanDeck(o.deck) } : null),
    round: Math.max(1, Math.min(ROUNDS, n(o.round) || 1)),
    phase: PHASES.find((p) => p === o.phase) ?? 'command',
    turn: isWho(o.turn) ? o.turn : 'host',
    first: isWho(o.first) ? o.first : 'host',
    attacker: isWho(o.attacker) ? o.attacker : 'host',
    ...(o.revealed && typeof o.revealed.host === 'string' && typeof o.revealed.guest === 'string' ? { revealed: { host: o.revealed.host, guest: o.revealed.guest } } : null),
    ...(typeof o.deployment === 'string' ? { deployment: o.deployment } : null),
    ...(typeof o.twist === 'string' ? { twist: o.twist } : null),
    ...(o.started ? { started: true } : null),
    ...(o.done ? { done: true } : null),
    ...(o.cpAuto ? { cpAuto: true } : null),
    ...(o.discardCp ? { discardCp: true } : null),
    ...(o.clock && typeof o.clock === 'object'
      ? { clock: { host: n(o.clock.host, 1e9), guest: n(o.clock.guest, 1e9), ...(isWho(o.clock.running) ? { running: o.clock.running, since: n(o.clock.since, 1e14) } : null) } }
      : null),
    ...(Array.isArray(o.objectives) ? { objectives: o.objectives.slice(0, 8).map((x) => (isWho(x) ? x : null)) } : null),
  };
}

export function cleanSide(x: unknown, fallbackName = ''): SideState {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<SideState>;
  const arr = (a: unknown) => Array.from({ length: ROUNDS }, (_, i) => n(Array.isArray(a) ? a[i] : 0));
  const s = (o.sec ?? {}) as Partial<SecondaryState>;
  const ids = (a: unknown) => (Array.isArray(a) ? a.filter((v): v is string => typeof v === 'string').slice(0, 100) : []);
  return {
    v: 1, name: typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 40) : fallbackName, cp: n(o.cp, 99),
    primary: arr(o.primary), secondary: arr(o.secondary), bonus: n(o.bonus, CAPS.bonus),
    sec: { seed: n(s.seed, 2 ** 31) || 1, taken: n(s.taken), hand: ids(s.hand), scored: ids(s.scored), discarded: ids(s.discarded), ...(s.fixed ? { fixed: ids(s.fixed) } : null) },
    ...(typeof o.list === 'string' && o.list ? { list: o.list.slice(0, 80) } : null),
    ...(typeof o.cpAt === 'string' ? { cpAt: o.cpAt.slice(0, 20) } : null),
    ...(typeof o.discardAt === 'string' ? { discardAt: o.discardAt.slice(0, 20) } : null),
    ...(Array.isArray(o.units)
      ? { units: o.units.slice(0, 60).filter((u) => u && typeof u.name === 'string').map((u) => ({ k: String(u.k ?? '').slice(0, 60), name: u.name.slice(0, 80), w: n(u.w, 99), lost: n(u.lost, 999), ...(u.dead ? { dead: true } : null) })) }
      : null),
  };
}

/** Marker of the current turn ("round-turn"), used for once-per-turn things. */
export const turnKey = (s: Shared) => `${s.round}-${s.turn}`;

/** +1 CP for this player at the start of each command phase (each player applies it to their own side). */
export function autoCp(s: Shared, side: SideState): SideState | null {
  if (!s.cpAuto || !s.started || s.done || s.phase !== 'command' || side.cpAt === turnKey(s)) return null;
  return { ...side, cp: side.cp + 1, cpAt: turnKey(s) };
}

/** Discarding a secondary: +1 CP once per turn when the table plays that option. */
export function discardFor(s: Shared, side: SideState, id: string): SideState {
  const sec = { ...side.sec, hand: side.sec.hand.filter((x) => x !== id), discarded: [...side.sec.discarded, id] };
  if (s.discardCp && side.discardAt !== turnKey(s)) return { ...side, sec, cp: side.cp + 1, discardAt: turnKey(s) };
  return { ...side, sec };
}

/** Fixed secondaries for the whole game (no drawing): they stay in hand. */
export const chooseFixed = (side: SideState, ids: string[]): SideState =>
  ({ ...side, sec: { ...side.sec, fixed: ids.slice(0, 2), hand: ids.slice(0, 2), taken: 0 } });
export const backToTactical = (side: SideState): SideState => ({ ...side, sec: { seed: side.sec.seed, taken: 0, hand: [], scored: [], discarded: [] } });

/* ---------- chess clock ---------- */

/** Time used by a player, the running part included. */
export const clockOf = (s: Shared, who: Who, now: number) =>
  (s.clock?.[who] ?? 0) + (s.clock?.running === who && s.clock.since ? Math.max(0, now - s.clock.since) : 0);

/** Starts the clock for a player (stopping the other), or pauses it (null). */
export function runClock(s: Shared, who: Who | null, now: number): Shared {
  const host = clockOf(s, 'host', now);
  const guest = clockOf(s, 'guest', now);
  return { ...s, clock: who ? { host, guest, running: who, since: now } : { host, guest } };
}

export const fmtClock = (ms: number) => {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
};

/** Next phase, the clock following the player whose turn starts. */
export function nextPhaseClock(s: Shared, now: number): Shared {
  const next = nextPhase(s);
  if (s.clock?.running && next.turn !== s.turn) return runClock(next, next.done ? null : next.turn, now);
  if (next.done && s.clock?.running) return runClock(next, null, now);
  return next;
}

/** Objective holder cycles: nobody → host → guest → nobody. */
export function cycleObjective(s: Shared, i: number): Shared {
  const objs = [...(s.objectives ?? Array(5).fill(null))];
  objs[i] = objs[i] === null ? 'host' : objs[i] === 'host' ? 'guest' : null;
  return { ...s, objectives: objs };
}

export const other = (w: Who): Who => (w === 'host' ? 'guest' : 'host');

/** Next phase; after the fight phase the other player's turn, and after both turns the next round. */
export function nextPhase(s: Shared): Shared {
  const i = PHASES.indexOf(s.phase);
  if (i < PHASES.length - 1) return { ...s, phase: PHASES[i + 1] };
  if (s.turn === s.first) return { ...s, phase: 'command', turn: other(s.turn) };
  if (s.round >= ROUNDS) return { ...s, done: true };
  return { ...s, phase: 'command', turn: s.first, round: s.round + 1 };
}

/** Previous phase (to fix a click too many). */
export function prevPhase(s: Shared): Shared {
  if (s.done) return { ...s, done: undefined };
  const i = PHASES.indexOf(s.phase);
  if (i > 0) return { ...s, phase: PHASES[i - 1] };
  if (s.turn !== s.first) return { ...s, phase: 'fight', turn: s.first };
  if (s.round > 1) return { ...s, phase: 'fight', turn: other(s.first), round: s.round - 1 };
  return s;
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export function totals(side: SideState) {
  const primary = Math.min(CAPS.primary, sum(side.primary));
  const secondary = Math.min(CAPS.secondary, sum(side.secondary));
  const bonus = Math.min(CAPS.bonus, side.bonus);
  return { primary, secondary, bonus, total: primary + secondary + bonus };
}

/** The secondaries side of a player (attacker / defender), when the deck uses sides. */
export const secondarySide = (s: Shared, who: Who): Side => (s.attacker === who ? 'attacker' : 'defender');

/** Each player's primary mission, once the dispositions are revealed. */
export function primaries(s: Shared) {
  if (!s.deck || !s.revealed) return null;
  return { host: primaryFor(s.deck, s.revealed.host, s.revealed.guest), guest: primaryFor(s.deck, s.revealed.guest, s.revealed.host) };
}

/** Draw up to two secondaries for a player (start of their command phase in matched play). */
export const drawFor = (s: Shared, who: Who, side: SideState): SideState =>
  s.deck ? { ...side, sec: drawSecondaries(s.deck, secondarySide(s, who), side.sec, 2) } : side;

/** The finished game as a single-game score sheet (primary, secondary per round, painted army once). */
export function toScoreSheet(s: Shared, host: SideState, guest: SideState, title: string, names: (key: string) => string): ScoreSheet {
  let sheet = newSheet({ title, players: [host.name, guest.name], bestOf: 1, preset: s.mode === 'colosseum' ? 'colosseum' : 'standard', names });
  [host, guest].forEach((side, p) => {
    for (let r = 0; r < ROUNDS; r++) {
      sheet = setScore(sheet, 0, p as 0 | 1, 0, r, side.primary[r]);
      sheet = setScore(sheet, 0, p as 0 | 1, 1, r, side.secondary[r]);
    }
    sheet = setScore(sheet, 0, p as 0 | 1, 2, 0, side.bonus);
  });
  const p = primaries(s);
  const label = [p?.host?.name, p?.guest?.name].filter(Boolean).join(' / ');
  sheet.games[0] = { ...sheet.games[0], done: true, first: s.first === 'host' ? 0 : 1, ...(label ? { label } : null) };
  return sheet;
}
