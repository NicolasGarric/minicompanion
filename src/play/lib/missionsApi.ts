/**
 * Mission decks and live games storage (migration 38). Mission decks need an account; live games too
 * (both players follow the same game from their own phone).
 */
import { supabase } from '../../core/auth/supabase';
import { cleanDeck, type MissionDeck } from './missionDeck';
import { cleanShared, cleanSide, type Shared, type SideState, type Who } from './liveGame';
import * as dev from '../../dev/devGames';

/** Local test live games (src/dev/devGames.ts): every use sits behind import.meta.env.DEV */

const db = () => {
  if (!supabase) throw new Error('backend');
  return supabase;
};

/* ---------- mission decks ---------- */

export interface StoredDeck { id: string; owner_id: string; is_public: boolean; deck: MissionDeck; updated_at: string }
interface DeckRow { id: string; owner_id: string; is_public: boolean; data: unknown; updated_at: string }
const deckOf = (r: DeckRow): StoredDeck => ({ id: r.id, owner_id: r.owner_id, is_public: r.is_public, deck: cleanDeck(r.data), updated_at: r.updated_at });

/** My decks and, when asked, the public decks of other players. */
export async function listDecks(o: { mine?: string; publicToo?: boolean }): Promise<StoredDeck[]> {
  let q = db().from('mission_decks').select('id, owner_id, is_public, data, updated_at').order('updated_at', { ascending: false }).limit(100);
  if (o.mine && !o.publicToo) q = q.eq('owner_id', o.mine);
  if (!o.mine) q = q.eq('is_public', true);
  const r = await q;
  if (r.error) throw r.error;
  return (r.data as DeckRow[]).map(deckOf);
}

export async function getDeck(id: string): Promise<StoredDeck | null> {
  const r = await db().from('mission_decks').select('id, owner_id, is_public, data, updated_at').eq('id', id).maybeSingle();
  if (r.error) throw r.error;
  return r.data ? deckOf(r.data as DeckRow) : null;
}

export async function createDeck(deck: MissionDeck): Promise<string> {
  const clean = cleanDeck(deck);
  const r = await db().from('mission_decks').insert({ name: clean.name, data: clean }).select('id').single();
  if (r.error) throw r.error;
  return (r.data as { id: string }).id;
}

export async function saveDeck(id: string, deck: MissionDeck, isPublic?: boolean): Promise<void> {
  const clean = cleanDeck(deck);
  const r = await db().from('mission_decks').update({ name: clean.name, data: clean, ...(isPublic != null ? { is_public: isPublic } : null) }).eq('id', id);
  if (r.error) throw r.error;
}

export async function deleteDeck(id: string): Promise<void> {
  const r = await db().from('mission_decks').delete().eq('id', id);
  if (r.error) throw r.error;
}

/* ---------- live games ---------- */

export interface LiveGame {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  title: string;
  shared: Shared;
  updated_at: string;
}
interface SessionRow { id: string; code: string; host_id: string; guest_id: string | null; title: string; data: unknown; updated_at: string }
const gameOf = (r: SessionRow): LiveGame => ({ id: r.id, code: r.code, host_id: r.host_id, guest_id: r.guest_id, title: r.title, shared: cleanShared(r.data), updated_at: r.updated_at });
const COLS = 'id, code, host_id, guest_id, title, data, updated_at';

export async function myLiveGames(): Promise<LiveGame[]> {
  if (import.meta.env.DEV && dev.devGamesOn()) return [...dev.devLiveMine(), ...(await myLiveGamesOnline().catch(() => []))];
  return myLiveGamesOnline();
}
async function myLiveGamesOnline(): Promise<LiveGame[]> {
  const r = await db().from('play_sessions').select(COLS).order('updated_at', { ascending: false }).limit(50);
  if (r.error) throw r.error;
  return (r.data as SessionRow[]).map(gameOf);
}

export async function createLiveGame(title: string, shared: Shared): Promise<string> {
  if (import.meta.env.DEV && dev.devGamesOn()) return dev.devLiveCreate(title, shared);
  const r = await db().from('play_sessions').insert({ title: title.slice(0, 80), data: shared }).select('id').single();
  if (r.error) throw r.error;
  return (r.data as { id: string }).id;
}

export async function joinLiveGame(code: string): Promise<string> {
  const local = import.meta.env.DEV ? dev.devLiveJoin(code) : null;
  if (local) return local;
  const r = await db().rpc('join_play_session', { p_code: code });
  if (r.error) throw r.error;
  return r.data as string;
}

/* ---------- offline (2026-12-03): last copy kept on the device, changes queued until the network is back ---------- */

const CACHE = (id: string) => `cf.live.cache.${id}`;
const PENDING = (id: string) => `cf.live.pending.${id}`;
type Pending = { shared?: Shared; side?: SideState };
const readJson = <T,>(key: string): T | null => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const writeJson = (key: string, v: unknown) => {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked */
  }
};
/** A failure that means "no network" (then the change waits), not a refusal of the server. */
const offlineError = (e: unknown) => !navigator.onLine || /fetch|network|load failed/i.test(String((e as { message?: string })?.message ?? e));

export const pendingOf = (id: string) => readJson<Pending>(PENDING(id));
const queue = (id: string, patch: Pending) => writeJson(PENDING(id), { ...(pendingOf(id) ?? {}), ...patch });

/** Sends what waited while offline; true when nothing is left. */
export async function flushPending(id: string): Promise<boolean> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return true;
  const p = pendingOf(id);
  if (!p) return true;
  try {
    if (p.shared) await sendShared(id, p.shared);
    if (p.side) await sendSide(id, p.side);
    writeJson(PENDING(id), null);
    return true;
  } catch {
    return false;
  }
}

export async function loadLiveGame(id: string): Promise<{ game: LiveGame; sides: Record<string, SideState>; offline?: boolean } | null> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return dev.devLiveLoad(id);
  try {
    const r = await loadLiveGameOnline(id);
    if (r) writeJson(CACHE(id), r);
    return r;
  } catch (e) {
    const cached = readJson<{ game: LiveGame; sides: Record<string, SideState> }>(CACHE(id));
    if (cached && offlineError(e)) return { game: { ...cached.game, shared: cleanShared(cached.game.shared) }, sides: cached.sides, offline: true };
    throw e;
  }
}

async function loadLiveGameOnline(id: string): Promise<{ game: LiveGame; sides: Record<string, SideState> } | null> {
  const [g, s] = await Promise.all([
    db().from('play_sessions').select(COLS).eq('id', id).maybeSingle(),
    db().from('play_session_sides').select('player_id, data').eq('session_id', id),
  ]);
  if (g.error) throw g.error;
  if (!g.data) return null;
  if (s.error) throw s.error;
  const sides: Record<string, SideState> = {};
  for (const row of s.data as { player_id: string; data: unknown }[]) sides[row.player_id] = cleanSide(row.data);
  return { game: gameOf(g.data as SessionRow), sides };
}

async function sendShared(id: string, shared: Shared): Promise<void> {
  const r = await db().from('play_sessions').update({ data: shared }).eq('id', id);
  if (r.error) throw r.error;
}

async function sendSide(id: string, side: SideState): Promise<void> {
  const uid = (await db().auth.getSession()).data.session?.user.id;
  const r = await db().from('play_session_sides').upsert({ session_id: id, player_id: uid, data: side }, { onConflict: 'session_id,player_id' });
  if (r.error) throw r.error;
}

/** Saves the shared state; offline, it waits on the device ('queued') and is sent when the network is back. */
export async function saveShared(id: string, shared: Shared): Promise<'saved' | 'queued'> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) { dev.devLiveSaveShared(id, shared); return 'saved'; }
  try {
    await sendShared(id, shared);
    return 'saved';
  } catch (e) {
    if (!offlineError(e)) throw e;
    queue(id, { shared });
    return 'queued';
  }
}

export async function saveSide(id: string, side: SideState): Promise<'saved' | 'queued'> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) { dev.devLiveSaveSide(id, side); return 'saved'; }
  try {
    await sendSide(id, side);
    return 'saved';
  } catch (e) {
    if (!offlineError(e)) throw e;
    queue(id, { side });
    return 'queued';
  }
}

export async function deleteLiveGame(id: string): Promise<void> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return dev.devLiveDelete(id);
  const r = await db().from('play_sessions').delete().eq('id', id);
  if (r.error) throw r.error;
}

/** Secret force disposition: written for me only, then both revealed at once when both picked. */
export async function pickDisposition(id: string, pick: string): Promise<boolean> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return dev.devLivePick(id, pick);
  const uid = (await db().auth.getUser()).data.user?.id;
  const w = await db().from('play_session_picks').upsert({ session_id: id, player_id: uid, pick }, { onConflict: 'session_id,player_id' });
  if (w.error) throw w.error;
  const r = await db().rpc('reveal_play_picks', { p_session: id });
  if (r.error) throw r.error;
  return !!r.data;
}

export async function myPick(id: string): Promise<string | null> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return dev.devLiveMyPick(id);
  const r = await db().from('play_session_picks').select('pick').eq('session_id', id).maybeSingle();
  if (r.error) throw r.error;
  return (r.data as { pick: string } | null)?.pick ?? null;
}

export async function picksCount(id: string): Promise<number> {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return dev.devLivePicks(id);
  const r = await db().rpc('play_picks_count', { p_session: id });
  if (r.error) throw r.error;
  return Number(r.data) || 0;
}

/** Live updates of a game (both tables); returns the unsubscribe. */
export function watchLiveGame(id: string, onChange: () => void): () => void {
  if ((import.meta.env.DEV && dev.isDevLive(id))) return () => {};
  const client = supabase;
  if (!client) return () => {};
  const channel = client
    .channel(`play:${id}:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'play_sessions', filter: `id=eq.${id}` }, () => onChange())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'play_session_sides', filter: `session_id=eq.${id}` }, () => onChange())
    .subscribe();
  return () => {
    client.removeChannel(channel);
  };
}

export const whoAmI = (g: LiveGame, uid: string | null): Who | null => (uid === g.host_id ? 'host' : uid && uid === g.guest_id ? 'guest' : null);
