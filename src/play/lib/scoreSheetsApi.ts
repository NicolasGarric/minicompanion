/**
 * Score sheets storage (migration 37): on the account when signed in (shared with the players of the
 * game it is tied to), on this device otherwise. Sheets made on the device stay there until the player
 * saves them to the account.
 */
import { supabase } from '../../core/auth/supabase';
import { cleanSheet, type ScoreSheet } from './scoreSheet';
import { isDevGame } from '../../dev/devGames';

/** Test games of the dev server keep their sheets on the device (src/dev/devGames.ts, behind import.meta.env.DEV) */

export interface StoredSheet {
  id: string;
  /** Local sheets start with "local-" */
  local: boolean;
  owner_id?: string;
  game_id: string | null;
  sheet: ScoreSheet;
  updated_at: string;
}

const KEY = 'cf.scoreSheets';
const readLocal = (): StoredSheet[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.map((x) => ({ ...x, local: true, sheet: cleanSheet(x.sheet) })) : [];
  } catch {
    return [];
  }
};
const writeLocal = (list: StoredSheet[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* storage full or blocked: kept for this visit only */
  }
};

const db = () => {
  if (!supabase) throw new Error('backend');
  return supabase;
};

interface Row { id: string; owner_id: string; game_id: string | null; data: unknown; updated_at: string }
const fromRow = (r: Row): StoredSheet => ({ id: r.id, local: false, owner_id: r.owner_id, game_id: r.game_id, sheet: cleanSheet(r.data), updated_at: r.updated_at });

/** My sheets: the account's (when signed in) and the device's. */
export async function listSheets(signedIn: boolean): Promise<StoredSheet[]> {
  const local = readLocal();
  if (!signedIn || !supabase) return local;
  const r = await db().from('score_sheets').select('id, owner_id, game_id, data, updated_at').order('updated_at', { ascending: false }).limit(100);
  if (r.error) throw r.error;
  return [...(r.data as Row[]).map(fromRow), ...local];
}

/** Sheets tied to a game (the host's and the players'). */
export async function sheetsOfGame(gameId: string): Promise<StoredSheet[]> {
  if ((import.meta.env.DEV && isDevGame(gameId))) return readLocal().filter((x) => x.game_id === gameId);
  if (!supabase) return [];
  const r = await db().from('score_sheets').select('id, owner_id, game_id, data, updated_at').eq('game_id', gameId).order('updated_at', { ascending: false });
  if (r.error) throw r.error;
  return (r.data as Row[]).map(fromRow);
}

export async function getSheet(id: string): Promise<StoredSheet | null> {
  if (id.startsWith('local-')) return readLocal().find((x) => x.id === id) ?? null;
  const r = await db().from('score_sheets').select('id, owner_id, game_id, data, updated_at').eq('id', id).maybeSingle();
  if (r.error) throw r.error;
  return r.data ? fromRow(r.data as Row) : null;
}

/** Creates a sheet (on the account when signed in) and returns its id. */
export async function createSheet(sheet: ScoreSheet, o: { signedIn: boolean; gameId?: string | null }): Promise<string> {
  if (!o.signedIn || !supabase || (import.meta.env.DEV && isDevGame(o.gameId))) {
    const id = `local-${Math.random().toString(36).slice(2, 10)}`;
    writeLocal([{ id, local: true, game_id: (import.meta.env.DEV && isDevGame(o.gameId)) ? o.gameId! : null, sheet, updated_at: new Date().toISOString() }, ...readLocal()]);
    return id;
  }
  const r = await db().from('score_sheets').insert({ title: sheet.title, data: sheet, game_id: o.gameId ?? null }).select('id').single();
  if (r.error) throw r.error;
  return (r.data as { id: string }).id;
}

export async function saveSheet(id: string, sheet: ScoreSheet): Promise<void> {
  const clean = cleanSheet(sheet);
  if (id.startsWith('local-')) {
    writeLocal(readLocal().map((x) => (x.id === id ? { ...x, sheet: clean, updated_at: new Date().toISOString() } : x)));
    return;
  }
  const r = await db().from('score_sheets').update({ title: clean.title, data: clean }).eq('id', id);
  if (r.error) throw r.error;
}

export async function deleteSheet(id: string): Promise<void> {
  if (id.startsWith('local-')) return writeLocal(readLocal().filter((x) => x.id !== id));
  const r = await db().from('score_sheets').delete().eq('id', id);
  if (r.error) throw r.error;
}

/** Puts a sheet of this device on the account (then removes the device copy). */
export async function moveToAccount(id: string): Promise<string> {
  const s = readLocal().find((x) => x.id === id);
  if (!s) throw new Error('not_found');
  const newId = await createSheet(s.sheet, { signedIn: true });
  writeLocal(readLocal().filter((x) => x.id !== id));
  return newId;
}
