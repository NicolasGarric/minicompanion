/**
 * To Do list and gallery order (owner decisions 2026-12-03). Pure helpers, unit-tested with plain Node.
 * Goals are painting objectives tied to the pile of shame: a unit (or an army, or free text), the
 * stage to reach, a day on the calendar; the player validates them as the painting goes.
 */

export const GOAL_STAGES = ['built', 'primed', 'painted', 'based'] as const;
export type GoalStage = (typeof GOAL_STAGES)[number];

export interface Goal {
  id: string;
  title: string;
  /** Day of the goal, YYYY-MM-DD */
  day: string;
  armyId?: string;
  unitId?: string;
  /** Stage the unit should reach */
  stage?: GoalStage;
  /** Colour scheme (paint project) used for it */
  projectId?: string;
  /** Validated (date) */
  doneAt?: number;
  createdAt: number;
}

export const GOALS_MAX = 300;
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function cleanGoals(x: unknown): Goal[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  return x.flatMap((g): Goal[] => {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || seen.has(g.id) || !isDay(g.day)) return [];
    seen.add(g.id);
    const stage = (GOAL_STAGES as readonly string[]).includes(g.stage) ? (g.stage as GoalStage) : undefined;
    return [{
      id: g.id, title: typeof g.title === 'string' ? g.title.slice(0, 120) : '', day: g.day,
      ...(typeof g.armyId === 'string' ? { armyId: g.armyId } : null),
      ...(typeof g.unitId === 'string' ? { unitId: g.unitId } : null),
      ...(stage ? { stage } : null),
      ...(typeof g.projectId === 'string' ? { projectId: g.projectId } : null),
      ...(typeof g.doneAt === 'number' ? { doneAt: g.doneAt } : null),
      createdAt: typeof g.createdAt === 'number' ? g.createdAt : 0,
    }];
  }).slice(0, GOALS_MAX);
}

/** Weeks of a month for the calendar, Monday first: days of other months are null. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => dayOf(new Date(year, month, i + 1)))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** Goals to do (soonest first, late ones on top), then the ones done (latest first). */
export function sortGoals(goals: Goal[], today: string): { late: Goal[]; next: Goal[]; done: Goal[] } {
  const open = goals.filter((g) => !g.doneAt).sort((a, b) => a.day.localeCompare(b.day) || a.createdAt - b.createdAt);
  return {
    late: open.filter((g) => g.day < today),
    next: open.filter((g) => g.day >= today),
    done: goals.filter((g) => g.doneAt).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
  };
}

/** Share of the goals of a period that are done. */
export function goalProgress(goals: Goal[], from: string, to: string): { done: number; all: number } {
  const inside = goals.filter((g) => g.day >= from && g.day <= to);
  return { done: inside.filter((g) => g.doneAt).length, all: inside.length };
}

/** Stage order: a goal is reached when the unit is at its stage or later. */
const ORDER = ['box', 'built', 'primed', 'painted', 'based'];
export const stageReached = (unitStage: string, goal: GoalStage) => ORDER.indexOf(unitStage) >= ORDER.indexOf(goal);

/* ---------- gallery order ---------- */

export interface GalleryOrder {
  armies: string[];
  /** Unit ids per army, in the order the player chose */
  units: Record<string, string[]>;
}

/** The ids in the saved order, unknown ones dropped, new ones at the end in their natural order. */
export function ordered(ids: string[], saved: string[] = []): string[] {
  const known = new Set(ids);
  const kept = saved.filter((x) => known.has(x));
  const keptSet = new Set(kept);
  return [...kept, ...ids.filter((x) => !keptSet.has(x))];
}

/** Moves an id one step (or to an index) in a list. */
export function moveId(list: string[], id: string, to: number): string[] {
  const i = list.indexOf(id);
  if (i < 0) return list;
  const j = Math.max(0, Math.min(list.length - 1, to));
  const next = [...list];
  next.splice(i, 1);
  next.splice(j, 0, id);
  return next;
}
