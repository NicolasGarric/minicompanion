import { useEffect, useMemo, useState } from 'react';
import { k, useLang, useT } from '../../core/i18n';
import { backendConfigured } from '../../core/auth/supabase';
import { BackendNotice } from '../../core/auth/BackendNotice';
import { useSession } from '../../core/auth/session';
import { Icon } from '../../core/ui/ui';
import { GameCard } from '../components/GameCard';
import { listGames, playError, popularTexts, type Game, type GameFilters } from '../lib/games';
import { countryName, sortedCountries } from '../lib/countries';
import { LfgPanel } from '../components/LfgPanel';
import { formatWhen } from '../components/GameCard';
import { recentResults, type RecentResult } from '../lib/social';
import { PlayHome } from './PlayHome';
import { myLiveGames, type LiveGame } from '../lib/missionsApi';
import { joinGameWithCode } from '../lib/games';
import { navigate } from '../../core/router';

/**
 * Quick play: upcoming public games that are not competitive, filtered by game, format and place.
 * Competitive (owner decisions 2026-12-03) is the same list for competitive games, with a second tab
 * for the events (tournaments planned or running); only players who signed up for it host or join.
 */
export function QuickPlay({ competitive = false, initial }: { competitive?: boolean; initial?: 'events' }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const session = useSession((s) => s.session);
  const [filters, setFilters] = useState<GameFilters>({ country: '', openOnly: false });
  const [games, setGames] = useState<Game[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [popular, setPopular] = useState<string[]>([]);
  const [formats, setFormats] = useState<string[]>([]);
  const countries = useMemo(() => sortedCountries(lang), [lang]);
  const [view, setView] = useState<'games' | 'lfg' | 'events'>(() => initial ?? (location.search.includes('view=lfg') ? 'lfg' : location.search.includes('view=events') ? 'events' : 'games'));

  useEffect(() => {
    if (!backendConfigured) return;
    popularTexts().then((r) => setPopular(r.map((x) => x.game_system)));
  }, []);

  // Formats of the chosen game, as chips (what players typed for it).
  useEffect(() => {
    if (!backendConfigured || !filters.game?.trim()) return setFormats([]);
    const id = setTimeout(() => popularTexts(filters.game).then((r) => setFormats(r.map((x) => x.format).filter((f): f is string => !!f))), 300);
    return () => clearTimeout(id);
  }, [filters.game]);

  useEffect(() => {
    if (!backendConfigured) return;
    const id = setTimeout(() => {
      listGames({ ...filters, competitive }).then(setGames, (e) => setError(playError(e) ?? 'generic'));
    }, 250);
    return () => clearTimeout(id);
  }, [filters, competitive]);

  if (!backendConfigured) return <BackendNotice />;
  const set = (p: Partial<GameFilters>) => setFilters((f) => ({ ...f, ...p }));

  return (
    <div className="narrow quick-play">
      <div className="page-head">
        <div>
          <h1>{t(competitive ? 'comp.title' : 'quick.title')}</h1>
          <p className="lead">{t(competitive ? 'comp.lead' : 'quick.lead')}</p>
        </div>
        <a className="btn primary" href={session ? (competitive ? '/play/new?competitive=1' : '/play/new') : '/signin'}>
          <Icon name="plus" size={16} /> {t('quick.create')}
        </a>
      </div>

      <div className="segmented view-switch" role="tablist">
        {(competitive ? (['games', 'events'] as const) : (['games', 'lfg'] as const)).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
            {t(v === 'games' ? 'quick.viewGames' : v === 'lfg' ? 'quick.viewLfg' : 'comp.events')}
          </button>
        ))}
      </div>
      {competitive && <CompetitiveSignup />}
      {view === 'events' ? <PlayHome embedded /> : (<>

      <div className="game-filters">
        <input className="text-input" list="popular-games" placeholder={t('quick.gamePlaceholder')} value={filters.game ?? ''} onChange={(e) => set({ game: e.target.value, format: '' })} aria-label={t('games.game')} />
        <datalist id="popular-games">{popular.map((g) => <option key={g} value={g} />)}</datalist>
        <select className="select" value={filters.country} onChange={(e) => set({ country: e.target.value })} aria-label={t('games.country')}>
          <option value="">{t('quick.allCountries')}</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <input className="text-input" placeholder={t('games.city')} value={filters.city ?? ''} onChange={(e) => set({ city: e.target.value })} aria-label={t('games.city')} />
        {!competitive && (
          <select className="select" value={filters.level ?? ''} onChange={(e) => set({ level: e.target.value as GameFilters['level'] })} aria-label={t('games.level')}>
            <option value="">{t('quick.allLevels')}</option>
            {(['beginner', 'casual'] as const).map((l) => <option key={l} value={l}>{t(`games.level.${l}`)}</option>)}
          </select>
        )}
        <label className="check">
          <input type="checkbox" checked={!!filters.openOnly} onChange={(e) => set({ openOnly: e.target.checked })} /> {t('quick.openOnly')}
        </label>
      </div>
      {view === 'games' && formats.length > 0 && (
        <div className="chips" role="group" aria-label={t('games.format')}>
          <button className={`chip ${!filters.format ? 'on' : ''}`} onClick={() => set({ format: '' })}>{t('quick.allFormats')}</button>
          {formats.map((f) => (
            <button key={f} className={`chip ${filters.format === f ? 'on' : ''}`} onClick={() => set({ format: f })}>{f}</button>
          ))}
        </div>
      )}

      {view === 'lfg' ? (
        <LfgPanel filters={filters} />
      ) : (
        <>
          {session && <JoinByCode />}
          {!competitive && session && <MyLive />}
          {error && <p className="error" role="alert">{t(k(`games.error.${error}`))}</p>}
          {!games && !error && <span className="spinner" />}
          {games?.length === 0 && <p className="hint">{t('quick.none')}</p>}
          {!!games?.length && <ul className="game-list">{games.map((g) => <GameCard key={g.id} game={g} />)}</ul>}
          {!competitive && <RecentResults />}
        </>
      )}
      </>)}
    </div>
  );
}

/** "I play competitive": a free choice on the profile that opens competitive games to the player. */
function CompetitiveSignup() {
  const t = useT();
  const session = useSession((s) => s.session);
  const on = useSession((s) => !!s.profile?.plays_competitive);
  const update = useSession((s) => s.updateProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!session) return <p className="hint comp-signup">{t('comp.signin')} <a href="/signin">{t('auth.signin.cta')}</a></p>;
  return (
    <div className={`card comp-signup ${on ? 'on' : ''}`}>
      <label className="check">
        <input type="checkbox" checked={on} disabled={busy} onChange={async (e) => {
          setBusy(true);
          const r = await update({ plays_competitive: e.target.checked });
          setError(r.error ?? null);
          setBusy(false);
        }} /> <strong>{t('comp.signup')}</strong>
      </label>
      <span className="hint small">{t(on ? 'comp.signedUp' : 'comp.signupHint')}</span>
      {error && <span className="error small">{error}</span>}
    </div>
  );
}

/** Latest confirmed results of public games: what people play nearby, and a door to their pages. */
function RecentResults() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [items, setItems] = useState<RecentResult[]>([]);
  useEffect(() => {
    recentResults().then(setItems, () => undefined);
  }, []);
  if (!items.length) return null;
  return (
    <section className="recent-results">
      <h2>{t('quick.recent')}</h2>
      <ul className="game-list">
        {items.map(({ game, rows }) => (
          <li key={game.id}>
            <a className="game-card past" href={`/play/game/${game.id}`}>
              <span className="game-what">
                <strong>{game.game_system}</strong>
                <small className="muted">{rows.map((r) => (r.score !== null ? `${r.name} ${r.score}` : r.name)).join(' · ')}</small>
              </span>
              <span className="game-when">{formatWhen(game.starts_at, lang)}</span>
              <span className="game-where muted">{[game.city, countryName(game.country, lang)].filter(Boolean).join(', ')}</span>
              {rows[0] && rows[1]?.placement !== rows[0].placement && <span className="game-tags"><span className="tag ok"><Icon name="trophy" size={12} /> {rows[0].name}</span></span>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** My live games in progress (also those started on their own, before every game went through Quick play). */
function MyLive() {
  const t = useT();
  const [list, setList] = useState<LiveGame[]>([]);
  useEffect(() => {
    myLiveGames().then((l) => setList(l.filter((g) => !g.shared.done)), () => undefined);
  }, []);
  if (!list.length) return null;
  return (
    <section className="my-live">
      <h2>{t('quick.myLive')}</h2>
      <ul className="game-list">
        {list.map((g) => (
          <li key={g.id}>
            <a className="game-card" href={`/play/live/${g.id}`}>
              <span className="game-what">
                <strong>{g.title}</strong>
                <small className="muted">{t(k(`live.mode.${g.shared.mode}`))} · {g.shared.started ? t('live.roundN', { n: g.shared.round }) : t('live.setup')}</small>
              </span>
              <span className="game-tags">
                <span className="tag ok"><span className="live-dot" aria-hidden /> {t('quick.liveTag')}</span>
                {!g.guest_id && <span className="tag">{t('live.waiting')}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A private game: the host gave its code. */
function JoinByCode() {
  const t = useT();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="code-join" onSubmit={async (e) => {
      e.preventDefault();
      setError(null);
      try {
        navigate(`play/game/${await joinGameWithCode(code)}`);
      } catch (err) {
        setError(playError(err) ?? 'generic');
      }
    }}>
      <span className="small">{t('access.haveCode')}</span>
      <input className="text-input join-code-input" value={code} maxLength={6} placeholder="ABC123" aria-label={t('access.code')} onChange={(e) => setCode(e.target.value.toUpperCase())} />
      <button className="btn small" disabled={code.trim().length < 6}>{t('access.joinWithCode')}</button>
      {error && <span className="error small">{t(k(`games.error.${error}`))}</span>}
    </form>
  );
}
