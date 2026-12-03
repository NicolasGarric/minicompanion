/**
 * Local test games (owner request 2026-12-03: "create games in different states, only for the local
 * version, so I can test as a user; all of it must stay local"). Dev server only: `games.ts` and
 * `missionsApi.ts` call these functions behind `import.meta.env.DEV`, so they are absent from the
 * production build. Turned on by the DEV button; everything lives in this browser's localStorage,
 * nothing is written to the database. The other players are invented.
 */
import { useSession } from '../core/auth/session';
import type { Game, GameMatch, GamePlayer, JoinStatus, NewGame } from '../play/lib/games';
import type { LiveGame } from '../play/lib/missionsApi';
import { cardsOf } from '../play/lib/missionDeck';
import { cleanShared, cleanSide, newShared, newSide, type Shared, type SideState } from '../play/lib/liveGame';

const ON = 'cf.dev.games';
const GAMES = 'cf.dev.games.data';
const LIVE = 'cf.dev.live';
const PREFIX = '00000000-0000-4000-8000-';

const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

export const devGamesOn = () => {
  try {
    return localStorage.getItem(ON) === '1';
  } catch {
    return false;
  }
};
export const isDevGame = (id: unknown) => typeof id === 'string' && id.startsWith(PREFIX);
export const isDevLive = (id: unknown) => typeof id === 'string' && id.startsWith('local-live-');
const me = () => useSession.getState().session?.user.id ?? 'dev-me';
const myName = () => useSession.getState().profile?.display_name ?? 'Moi';

/* ---------- invented players ---------- */
const P = (n: number, name: string) => ({ id: `${PREFIX}9${String(n).padStart(11, '0')}`, name, handle: name.toLowerCase().replace(/\W+/g, '_').slice(0, 20) });
const people = () => ({ ANA: P(1, 'Ana (test)'), BEN: P(2, 'Ben (test)'), CHLOE: P(3, 'Chloé (test)'), DAN: P(4, 'Dan (test)'), EVA: P(5, 'Eva (test)'), FAY: P(6, 'Fay (test)'), GUS: P(7, 'Gus (test)') });

interface DevGame { game: Game; players: GamePlayer[]; address: string; live: { session: string | null; code: string | null }; code?: string }

const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
let n = 0;
function make(o: { host: { id: string; name: string; handle: string }; starts: number; title: string; format?: string; points?: number; level?: Game['level']; match?: GameMatch; isPublic?: boolean; status?: Game['status']; finished?: boolean; max?: number }, players: [{ id: string; name: string; handle: string }, JoinStatus][] = [], note = ''): DevGame {
  n++;
  const accepted = players.filter(([, s]) => s === 'accepted').length;
  const max = o.max ?? 2;
  const game: Game = {
    id: `${PREFIX}${String(n).padStart(12, '0')}`, host_id: o.host.id, game_system: o.title, format: o.format ?? null, points: 'points' in o ? o.points ?? null : 2000,
    starts_at: hours(o.starts), duration_minutes: 180, max_players: max, players_count: 1 + accepted, level: o.level ?? 'casual', language: 'fr',
    country: 'FR', city: 'Lyon', area: 'Boutique test', store_id: null, note: note || null,
    status: o.status ?? (1 + accepted >= max ? 'full' : 'open'), league_id: null, table_map: null, refs: [], is_public: o.isPublic ?? true,
    finished_at: o.finished ? hours(o.starts + 3) : null, match: o.match ?? { mode: 'classic', bestOf: 1, preset: 'standard' },
    host: { display_name: o.host.name, handle: o.host.handle }, store: null,
  };
  return {
    game,
    players: players.map(([p, status], i) => ({ player_id: p.id, status, message: status === 'pending' ? 'Partant pour une partie ?' : null, created_at: hours(-48 + i), profile: { display_name: p.name, handle: p.handle } })),
    address: '12 rue des Tests, Lyon', live: { session: null, code: null },
  };
}

/** The test games, each in another state, seen by the signed-in player. */
export function seedDevGames() {
  n = 0;
  const { ANA, BEN, CHLOE, DAN, EVA, FAY, GUS } = people();
  const M = { id: me(), name: myName(), handle: 'moi' };
  const list: DevGame[] = [
    make({ host: M, starts: 30, title: 'Warhammer 40,000', format: 'Strike Force', match: { mode: 'classic', bestOf: 1, preset: 'standard' } }, [[BEN, 'pending']], "Je l'héberge : une demande en attente"),
    make({ host: CHLOE, starts: 2, title: 'Warhammer 40,000', format: 'King of the Colosseum', points: 600, match: { mode: 'colosseum', bestOf: 3, preset: 'colosseum' } }, [[M, 'accepted']], 'Je suis accepté : partie en direct prête à rejoindre'),
    make({ host: DAN, starts: 50, title: 'Warhammer 40,000', format: 'Incursion', points: 1000 }, [[M, 'pending']], "J'ai demandé à jouer"),
    make({ host: EVA, starts: 72, title: 'Kill Team', format: 'Kill Team', points: undefined, level: 'beginner' }, [], 'Partie ouverte : je peux demander à jouer'),
    make({ host: FAY, starts: 96, title: 'Warhammer 40,000', format: 'Strike Force', level: 'competitive', match: { mode: 'classic', bestOf: 3, preset: 'standard' } }, [], 'Partie compétitive (BO3)'),
    make({ host: GUS, starts: 26, title: 'Warhammer 40,000', format: 'Strike Force', max: 2 }, [[ANA, 'accepted']], 'Partie complète'),
    { ...make({ host: M, starts: 120, title: 'Warhammer 40,000', format: 'Kill zone', isPublic: false, match: { mode: 'custom', custom: 'Kill zone', bestOf: 5, preset: 'simple' } }, [], 'Partie privée avec code (je l’héberge), mode personnalisé, BO5'), code: 'K1LL20' },
    { ...make({ host: DAN, starts: 6, title: 'Warhammer 40,000', format: 'Strike Force', isPublic: false }, [], 'Partie privée d’un autre joueur : entre le code 0DAN40'), code: '0DAN40' },
    (() => { const x = make({ host: EVA, starts: 1, title: 'Warhammer 40,000', format: 'Incursion', points: 1000 }, [], 'Partie publique ouverte : on rejoint directement'); x.game.open_join = true; return x; })(),
    (() => { const x = make({ host: FAY, starts: -24, title: 'Warhammer 40,000', format: 'Ligue de quartier' }, [], 'Partie sur une période de deux semaines, déjà commencée'); x.game.ends_at = hours(14 * 24); return x; })(),
    make({ host: M, starts: -26, title: 'Warhammer 40,000', format: 'Strike Force', finished: true }, [[BEN, 'accepted']], 'Partie terminée hier'),
    make({ host: ANA, starts: 48, title: 'Warhammer 40,000', format: 'Strike Force', status: 'cancelled' }, [[M, 'accepted']], 'Partie annulée'),
  ];
  // The Colosseum game already has its live session, started by its host
  const live = createLive('Colosseum', { ...newShared('colosseum') }, { host: CHLOE, guest: { id: M.id, name: M.name } });
  list[1].live = { session: live.game.id, code: live.game.code };
  write(GAMES, list);
  localStorage.setItem(ON, '1');
}
export function clearDevGames() {
  localStorage.removeItem(ON);
  localStorage.removeItem(GAMES);
  for (const id of Object.keys(read<Record<string, unknown>>(LIVE, {}))) localStorage.removeItem(`cf.live.cache.${id}`);
  localStorage.removeItem(LIVE);
}

const all = () => read<DevGame[]>(GAMES, []);
const save = (list: DevGame[]) => write(GAMES, list);

/* ---------- what games.ts asks ---------- */

export function devList(f: { game?: string; format?: string; country?: string; city?: string; level?: string; openOnly?: boolean; competitive?: boolean }): Game[] {
  const has = (a: string | null | undefined, b?: string) => !b?.trim() || (a ?? '').toLowerCase().includes(b.trim().toLowerCase());
  return all().map((x) => x.game).filter((g) =>
    new Date(g.ends_at ?? g.starts_at) >= new Date() && g.status !== 'cancelled'
    && has(g.game_system, f.game) && has(g.format, f.format) && (!f.country || g.country === f.country) && has(g.city, f.city)
    && (!f.level || g.level === f.level) && (!f.openOnly || g.status === 'open')
    && (f.competitive === true ? g.level === 'competitive' : f.competitive === false ? g.level !== 'competitive' && g.is_public !== false : true));
}

export function devGet(id: string) {
  const x = all().find((y) => y.game.id === id);
  if (!x) return null;
  const mine = x.game.host_id === me() || x.players.some((p) => p.player_id === me() && p.status === 'accepted');
  return { game: x.game, players: x.players, address: mine ? x.address : null, live: mine ? x.live : { session: null, code: null } };
}

export function devMine(uid: string) {
  const list = all();
  return {
    hosted: list.filter((x) => x.game.host_id === uid).map((x) => x.game),
    joined: list.flatMap((x) => {
      const p = x.players.find((y) => y.player_id === uid && y.status !== 'withdrawn');
      return p ? [{ ...x.game, my_status: p.status }] : [];
    }),
  };
}

export function devCreate(g: NewGame): string {
  const list = all();
  n = Math.max(0, ...list.map((y) => Number(y.game.id.slice(PREFIX.length)) || 0));
  const x = make({ host: { id: me(), name: myName(), handle: 'moi' }, starts: 0, title: g.game_system, format: g.format, points: g.points ?? undefined, level: g.level });
  x.game = { ...x.game, starts_at: g.starts_at, duration_minutes: g.duration_minutes, max_players: g.max_players, language: g.language, country: g.country, city: g.city, area: g.area || null, note: g.note || null, status: 'open', players_count: 1 };
  x.address = g.address;
  save([...list, x]);
  return x.game.id;
}

/** RPC calls of games.ts on a test game. */
export function devAction(fn: string, a: Record<string, unknown>): unknown {
  const list = all();
  const x = list.find((y) => y.game.id === a.p_game);
  if (!x) throw new Error('not found');
  const recount = () => {
    const acc = x.players.filter((p) => p.status === 'accepted').length;
    x.game.players_count = 1 + acc;
    if (x.game.status !== 'cancelled') x.game.status = x.game.players_count >= x.game.max_players ? 'full' : 'open';
  };
  switch (fn) {
    case 'set_game_access': {
      x.game.is_public = !a.p_private;
      x.game.open_join = !a.p_private && !!a.p_open;
      x.game.ends_at = (a.p_ends as string | null) ?? null;
      x.code = a.p_private ? x.code ?? Math.random().toString(16).slice(2, 8).toUpperCase() : undefined;
      break;
    }
    case 'game_join_code': return x.game.host_id === me() ? x.code ?? null : null;
    case 'request_join_game': {
      if (x.game.host_id === me()) throw new Error('is_host');
      if (x.code) throw new Error('code_required');
      const p = x.players.find((y) => y.player_id === me());
      if (p) { p.status = 'pending'; p.message = (a.p_message as string) || null; } else x.players.push({ player_id: me(), status: 'pending', message: (a.p_message as string) || null, created_at: new Date().toISOString(), profile: { display_name: myName(), handle: 'moi' } });
      if (x.game.open_join) { x.players.find((y) => y.player_id === me())!.status = 'accepted'; recount(); }
      break;
    }
    case 'respond_join_game': {
      const p = x.players.find((y) => y.player_id === a.p_player);
      if (p) p.status = a.p_accept ? 'accepted' : 'declined';
      recount();
      break;
    }
    case 'leave_game': {
      const p = x.players.find((y) => y.player_id === me());
      if (p) p.status = 'withdrawn';
      recount();
      break;
    }
    case 'cancel_game': x.game.status = 'cancelled'; break;
    case 'delete_game': save(list.filter((y) => y !== x)); return null;
    case 'set_game_map': x.game.table_map = (a.p_map as string) ?? null; break;
    case 'set_game_public': x.game.is_public = a.p_public !== false; break;
    case 'set_game_finished': x.game.finished_at = a.p_finished ? new Date().toISOString() : null; break;
    case 'set_game_refs': x.game.refs = a.p_refs as Game['refs']; break;
    case 'set_game_match': x.game.match = a.p_match as GameMatch; break;
    case 'set_game_live': {
      const id = a.p_session as string | null;
      x.live = { session: id, code: id ? liveAll()[id]?.game.code ?? null : null };
      break;
    }
    default: throw new Error(`dev: ${fn} is not simulated`);
  }
  save(list);
  return null;
}

/** A private test game joined with its code. */
export function devJoinCode(code: string): string | null {
  const list = all();
  const x = list.find((y) => y.code && y.code === code.trim().toUpperCase());
  if (!x) return null;
  if (x.game.host_id !== me() && !x.players.some((p) => p.player_id === me() && p.status === 'accepted')) {
    x.players = x.players.filter((p) => p.player_id !== me());
    x.players.push({ player_id: me(), status: 'accepted', message: null, created_at: new Date().toISOString(), profile: { display_name: myName(), handle: 'moi' } });
    x.game.players_count += 1;
    if (x.game.players_count >= x.game.max_players) x.game.status = 'full';
    save(list);
  }
  return x.game.id;
}

/* ---------- live games of the test games (missionsApi) ---------- */

interface DevLive { game: LiveGame; sides: Record<string, SideState>; picks: Record<string, string> }
const liveAll = () => read<Record<string, DevLive>>(LIVE, {});
const liveSave = (m: Record<string, DevLive>) => {
  write(LIVE, m);
  // The live page keeps its offline copy here too: keep it in step
  for (const [id, x] of Object.entries(m)) write(`cf.live.cache.${id}`, { game: x.game, sides: x.sides });
};

function createLive(title: string, shared: Shared, who?: { host: { id: string; name: string }; guest?: { id: string; name: string } }): DevLive {
  const id = `local-live-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const host = who?.host ?? { id: me(), name: myName() };
  // Played against an invented opponent who joins at once
  const { BEN } = people();
  const guest = who?.guest ?? { id: BEN.id, name: BEN.name };
  const x: DevLive = {
    game: { id, code: Math.random().toString(36).slice(2, 8).toUpperCase(), host_id: host.id, guest_id: guest.id, title, shared, updated_at: new Date().toISOString() },
    sides: { [host.id]: newSide(host.name), [guest.id]: { ...newSide(guest.name), cp: 1 } },
    picks: {},
  };
  liveSave({ ...liveAll(), [id]: x });
  return x;
}

export const devLiveCreate = (title: string, shared: Shared) => createLive(title, shared).game.id;
export function devLiveLoad(id: string) {
  const x = liveAll()[id];
  return x ? { game: { ...x.game, shared: cleanShared(x.game.shared) }, sides: Object.fromEntries(Object.entries(x.sides).map(([k, v]) => [k, cleanSide(v)])) } : null;
}
export const devLiveMine = (): LiveGame[] => Object.values(liveAll()).filter((x) => x.game.host_id === me() || x.game.guest_id === me()).map((x) => x.game);
export function devLiveJoin(code: string): string | null {
  const m = liveAll();
  const x = Object.values(m).find((y) => y.game.code === code.toUpperCase());
  if (!x) return null;
  if (x.game.host_id !== me() && x.game.guest_id !== me()) {
    x.game.guest_id = me();
    x.sides[me()] = newSide(myName());
    liveSave(m);
  }
  return x.game.id;
}
export function devLiveSaveShared(id: string, shared: Shared) {
  const m = liveAll();
  if (m[id]) { m[id].game = { ...m[id].game, shared, updated_at: new Date().toISOString() }; liveSave(m); }
}
export function devLiveSaveSide(id: string, side: SideState) {
  const m = liveAll();
  if (m[id]) { m[id].sides[me()] = side; liveSave(m); }
}
export function devLiveDelete(id: string) {
  const m = liveAll();
  delete m[id];
  liveSave(m);
  localStorage.removeItem(`cf.live.cache.${id}`);
}
/** My secret disposition; the invented opponent picks one of the deck at once, then both are revealed. */
export function devLivePick(id: string, pick: string): boolean {
  const m = liveAll();
  const x = m[id];
  if (!x) return false;
  x.picks[me()] = pick;
  const other = x.game.host_id === me() ? x.game.guest_id! : x.game.host_id;
  const options = x.game.shared.deck ? cardsOf(x.game.shared.deck, 'disposition').map((c) => c.id) : [pick];
  x.picks[other] = x.picks[other] ?? options[Math.floor(Math.random() * options.length)] ?? pick;
  x.game.shared = { ...x.game.shared, revealed: { host: x.picks[x.game.host_id], guest: x.picks[x.game.guest_id!] } };
  liveSave(m);
  return true;
}
export const devLiveMyPick = (id: string) => liveAll()[id]?.picks[me()] ?? null;
export const devLivePicks = (id: string) => Object.keys(liveAll()[id]?.picks ?? {}).length;
