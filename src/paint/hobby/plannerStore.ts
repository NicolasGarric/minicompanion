import { create } from 'zustand';
import { cleanGoals, GOALS_MAX, type GalleryOrder, type Goal } from './planner';

/**
 * To Do goals and gallery order, kept on this device like the painting sessions (owner decisions
 * 2026-12-03). Stored apart from the pile, so syncing the pile with the account never drops them.
 */
const TODO = 'cf.todo';
const GALLERY = 'cf.gallery';
const read = (k: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null');
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: kept for this visit */
  }
};
const cleanOrder = (x: unknown): GalleryOrder => {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<GalleryOrder>;
  const ids = (a: unknown) => (Array.isArray(a) ? a.filter((v): v is string => typeof v === 'string').slice(0, 1000) : []);
  return { armies: ids(o.armies), units: Object.fromEntries(Object.entries(o.units && typeof o.units === 'object' ? o.units : {}).map(([k, v]) => [k, ids(v)])) };
};
const gid = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

interface PlannerState {
  goals: Goal[];
  gallery: GalleryOrder;
  addGoal: (g: Omit<Goal, 'id' | 'createdAt'>) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  removeGoal: (id: string) => void;
  setGallery: (o: GalleryOrder) => void;
}

export const usePlanner = create<PlannerState>((set, get) => ({
  goals: cleanGoals(read(TODO)),
  gallery: cleanOrder(read(GALLERY)),
  addGoal: (g) => {
    const goals = [...get().goals, { ...g, id: gid(), createdAt: Date.now() }].slice(-GOALS_MAX);
    write(TODO, goals);
    set({ goals });
  },
  updateGoal: (id, patch) => {
    const goals = get().goals.map((g) => (g.id === id ? { ...g, ...patch } : g));
    write(TODO, goals);
    set({ goals });
  },
  removeGoal: (id) => {
    const goals = get().goals.filter((g) => g.id !== id);
    write(TODO, goals);
    set({ goals });
  },
  setGallery: (gallery) => {
    write(GALLERY, gallery);
    set({ gallery });
  },
}));
