import { cleanRefs, type RefLink } from '../../core/lib/refLinks';
import { supabase } from '../../core/auth/supabase';
import type { Lang } from '../../core/i18n';
import * as dev from '../../dev/devGames';

/** Local test games (src/dev/devGames.ts): every use sits behind import.meta.env.DEV, so production drops them */

/** Quick play: casual games hosted by players (see supabase/migrations/*_quick_play.sql). */
export type GameLevel = 'beginner' | 'casual' | 'competitive';
export type GameStatus = 'open' | 'full' | 'cancelled';
export type JoinStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn';
/** Language spoken at the table: any app language, or 'both' (Japanese and English). */
export type GameLanguage = Lang | 'both';

export interface Game {
  id: string;
  host_id: string;
  game_system: string;
  format: string | null;
  points: number | null;
  starts_at: string;
  duration_minutes: number;
  max_players: number;
  players_count: number;
  level: GameLevel;
  language: GameLanguage;
  country: string;
  city: string;
  area: string | null;
  store_id: string | null;
  note: string | null;
  status: GameStatus;
  league_id: string | null;
  /** Table map code (see tableCodec.ts), set by the host */
  table_map?: string | null;
  /** Reference links: mission pack, rules (migration 25; missing before it) */
  refs?: RefLink[] | null;
  /** Result, report, photos and comments visible to everyone (migration 27; missing before it = public) */
  is_public?: boolean;
  /** Set by the host after the start (migration 27) */
  finished_at?: string | null;
  /** Match settings chosen at creation (migration 39; missing before it) */
  match?: GameMatch | null;
  /** End of a period game (migration 40; null or missing = a fixed date) */
  ends_at?: string | null;
  /** Public open game: players join at once (migration 40) */
  open_join?: boolean;
  host?: { display_name: string; handle: string } | null;
  store?: { name: string } | null;
}

export { MATCH_MODES, cleanMatch, type MatchMode, type GameMatch } from './playPure.ts';
import { cleanMatch, type GameMatch } from './playPure.ts';

export interface GamePlayer {
  player_id: string;
  status: JoinStatus;
  message: string | null;
  created_at: string;
  profile?: { display_name: string; handle: string } | null;
}

export interface GameFilters {
  game?: string;
  format?: string;
  country?: string;
  city?: string;
  level?: GameLevel | '';
  openOnly?: boolean;
  /** Competitive games only (true), or every other public game (false, Quick play) */
  competitive?: boolean;
}

const GAME_COLUMNS = '*, host:profiles!games_host_id_fkey(display_name, handle), store:stores(name)';

const db = () => {
  if (!supabase) throw new Error('backend');
  return supabase;
};

/** Upcoming games, soonest first. Text filters are case-insensitive "contains". */
export async function listGames(f: GameFilters = {}): Promise<Game[]> {
  if ((import.meta.env.DEV && dev.devGamesOn())) {
    const real = await listGamesOnline(f).catch(() => [] as Game[]);
    return [...dev.devList(f), ...real].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
  return listGamesOnline(f);
}

async function listGamesOnline(f: GameFilters): Promise<Game[]> {
  const r = await listGamesQuery(f, true);
  // Before migration 40 there is no ends_at column: fixed dates only
  if (r.error && /ends_at/.test(r.error.message ?? '')) {
    const old = await listGamesQuery(f, false);
    if (old.error) throw old.error;
    return old.data as Game[];
  }
  if (r.error) throw r.error;
  return r.data as Game[];
}

function listGamesQuery(f: GameFilters, periods: boolean) {
  const now = new Date().toISOString();
  // Upcoming games, and period games not over yet
  let q = (periods ? db().from('games').select(GAME_COLUMNS).or(`starts_at.gte.${now},ends_at.gte.${now}`) : db().from('games').select(GAME_COLUMNS).gte('starts_at', now)).neq('status', 'cancelled');
  const like = (s: string) => `%${s.trim().replace(/[%_]/g, '')}%`;
  if (f.game?.trim()) q = q.ilike('game_system', like(f.game));
  if (f.format?.trim()) q = q.ilike('format', like(f.format));
  if (f.country) q = q.eq('country', f.country);
  if (f.city?.trim()) q = q.ilike('city', like(f.city));
  if (f.level) q = q.eq('level', f.level);
  if (f.openOnly) q = q.eq('status', 'open');
  if (f.competitive === true) q = q.eq('level', 'competitive');
  // Quick play lists the public games that are not competitive (private ones are reached by their link)
  if (f.competitive === false) q = q.neq('level', 'competitive').not('is_public', 'is', false);
  return q.order('starts_at').limit(100);
}

export async function getGame(id: string): Promise<{ game: Game; players: GamePlayer[]; address: string | null; live: { session: string | null; code: string | null } } | null> {
  if (import.meta.env.DEV && dev.isDevGame(id)) return dev.devGet(id);
  const { data, error } = await db().from('games').select(GAME_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [players, priv] = await Promise.all([
    db()
      .from('game_players')
      .select('player_id, status, message, created_at, profile:profiles!game_players_player_id_fkey(display_name, handle)')
      .eq('game_id', id)
      .order('created_at'),
    // Only the host and accepted players get a row back (RLS).
    db().from('game_private').select('*').eq('game_id', id).maybeSingle(),
  ]);
  if (players.error) throw players.error;
  const p = priv.data as { address?: string; live_session?: string | null; live_code?: string | null } | null;
  return { game: data as Game, players: (players.data ?? []) as unknown as GamePlayer[], address: p?.address ?? null, live: { session: p?.live_session ?? null, code: p?.live_code ?? null } };
}

/** Games the user hosts or asked to join (upcoming and past). */
export async function myGames(userId: string): Promise<{ hosted: Game[]; joined: (Game & { my_status: JoinStatus })[] }> {
  if ((import.meta.env.DEV && dev.devGamesOn())) {
    const d = dev.devMine(userId);
    const real = await myGamesOnline(userId).catch(() => ({ hosted: [] as Game[], joined: [] as (Game & { my_status: JoinStatus })[] }));
    return { hosted: [...d.hosted, ...real.hosted], joined: [...d.joined, ...real.joined] };
  }
  return myGamesOnline(userId);
}

async function myGamesOnline(userId: string): Promise<{ hosted: Game[]; joined: (Game & { my_status: JoinStatus })[] }> {
  const hosted = await db().from('games').select(GAME_COLUMNS).eq('host_id', userId).order('starts_at', { ascending: false }).limit(100);
  if (hosted.error) throw hosted.error;
  const mine = await db().from('game_players').select('game_id, status').eq('player_id', userId).neq('status', 'withdrawn');
  if (mine.error) throw mine.error;
  const status = new Map((mine.data ?? []).map((r) => [r.game_id as string, r.status as JoinStatus]));
  let joined: (Game & { my_status: JoinStatus })[] = [];
  if (status.size) {
    const g = await db().from('games').select(GAME_COLUMNS).in('id', [...status.keys()]).order('starts_at', { ascending: false });
    if (g.error) throw g.error;
    joined = (g.data as Game[]).map((x) => ({ ...x, my_status: status.get(x.id)! }));
  }
  return { hosted: hosted.data as Game[], joined };
}

export interface NewGame {
  game_system: string;
  format: string;
  points: number | null;
  starts_at: string;
  duration_minutes: number;
  max_players: number;
  level: GameLevel;
  language: GameLanguage;
  country: string;
  city: string;
  area: string;
  address: string;
  store_id: string | null;
  note: string;
  league_id: string | null;
}

export async function createGame(g: NewGame): Promise<string> {
  // With the local test games on, new games stay in this browser too
  if ((import.meta.env.DEV && dev.devGamesOn())) return dev.devCreate(g);
  const { data, error } = await db().rpc('create_game', {
    p_game_system: g.game_system,
    p_format: g.format,
    p_points: g.points,
    p_starts_at: g.starts_at,
    p_duration_minutes: g.duration_minutes,
    p_max_players: g.max_players,
    p_level: g.level,
    p_language: g.language,
    p_country: g.country,
    p_city: g.city,
    p_area: g.area,
    p_address: g.address,
    p_store: g.store_id,
    p_note: g.note,
    p_league: g.league_id,
  });
  if (error) throw error;
  return data as string;
}

const call = async (fn: string, args: Record<string, unknown>) => {
  if (import.meta.env.DEV && dev.isDevGame(args.p_game)) return dev.devAction(fn, args);
  if (import.meta.env.DEV && fn === 'join_game_with_code' && dev.devGamesOn()) {
    const id = dev.devJoinCode(String(args.p_code));
    if (id) return id;
  }
  const { data, error } = await db().rpc(fn, args);
  if (error) throw error;
  return data;
};
export const requestJoin = (id: string, message: string) => call('request_join_game', { p_game: id, p_message: message });
export const respondJoin = (id: string, player: string, accept: boolean) => call('respond_join_game', { p_game: id, p_player: player, p_accept: accept });
export const leaveGame = (id: string) => call('leave_game', { p_game: id });
export const cancelGame = (id: string) => call('cancel_game', { p_game: id });
/** Host (or admin): delete the game for good, played or not; a confirmed result leaves the ratings too. */
export const deleteGame = (id: string) => call('delete_game', { p_game: id });
/** Host only: attach a table map to the game, or remove it with null. */
export const setGameMap = (id: string, map: string | null) => call('set_game_map', { p_game: id, p_map: map });
/** Host only: show the result, report and comments to everyone, or to the players only. */
export const setGamePublic = (id: string, isPublic: boolean) => call('set_game_public', { p_game: id, p_public: isPublic });
/** Host only, after the start: mark the game finished (players are told to add the result), or undo. */
export const setGameFinished = (id: string, finished: boolean) => call('set_game_finished', { p_game: id, p_finished: finished });
/** Host only: match settings (migration 39). */
export const setGameMatch = (id: string, match: GameMatch) => call('set_game_match', { p_game: id, p_match: cleanMatch(match) });
/** Host only: the live game that follows this game (migration 39), readable by the table with its code. */
export const setGameLive = (id: string, session: string | null) => call('set_game_live', { p_game: id, p_session: session });
/** Host: public open game or private with a code, and the end of a period game (migration 40). */
export const setGameAccess = (id: string, o: { private: boolean; open: boolean; ends: string | null }) =>
  call('set_game_access', { p_game: id, p_private: o.private, p_open: o.open, p_ends: o.ends });
/** Host only: the code of a private game, to give to the opponent. */
export const gameJoinCode = async (id: string) => (await call('game_join_code', { p_game: id })) as string | null;
/** Joins a private game with its code; returns the game id. */
export const joinGameWithCode = async (code: string) => (await call('join_game_with_code', { p_code: code })) as string;
export const setGameRefs = (id: string, refs: RefLink[]) => call('set_game_refs', { p_game: id, p_refs: cleanRefs(refs) });

/** What players typed most (games, or formats of one game), for the form suggestions. */
export async function popularTexts(game?: string): Promise<{ game_system: string; format: string | null; games: number }[]> {
  if (!supabase) return [];
  const { data } = await supabase.rpc('popular_game_texts', { p_game: game?.trim() || null });
  return (data ?? []) as { game_system: string; format: string | null; games: number }[];
}

export async function listStores(): Promise<{ id: string; name: string; city: string }[]> {
  if (!supabase) return [];
  const { data } = await supabase.from('stores').select('id, name, city').order('name');
  return data ?? [];
}

/**
 * Error code for the UI: a code raised by the SQL functions (e.g. "game_full"), "not_installed"
 * when the database misses the PLAY migrations, or null. Nothing is written to the console: the UI shows the message.
 */
export function playError(e: unknown): string | null {
  const err = e as { message?: string; code?: string };
  const m = err?.message ?? '';
  // PostgREST: unknown table / function (schema cache), Postgres: undefined table / function
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(err?.code ?? '') || m.includes('schema cache')) return 'not_installed';
  const known = [
    'not_authenticated', 'starts_in_past', 'too_many_games', 'not_open', 'is_host', 'not_host', 'no_request', 'game_full',
    'registration_closed', 'not_participant', 'not_played_yet', 'already_confirmed', 'bad_results', 'bad_photos', 'no_report',
    'no_opponent', 'rate_limited', 'not_league_member', 'not_organiser', 'bad_status', 'not_enough_players',
    'round_not_finished', 'all_rounds_played', 'bad_pairings', 'no_match', 'not_in_match', 'match_closed',
    'nothing_to_confirm', 'no_active_round', 'matches_pending', 'not_registered', 'list_locked', 'forbidden',
    'contest_closed', 'own_entry', 'email_not_confirmed', 'no_entry', 'rights_required',
    'challenge_closed', 'own_mentor', 'no_mentor', 'already_mentored', 'bad_step', 'campaign_exists', 'not_member',
    'no_conquest', 'no_territory', 'already_yours', 'bad_pick', 'own_match', 'prediction_closed', 'no_post', 'suspended',
    'photo_quota', 'bad_comment', 'no_comment', 'not_competitive', 'bad_invite', 'too_many_templates', 'code_required', 'bad_code',
  ];
  return known.find((k) => m.includes(k)) ?? null;
}
export const gameError = playError;
