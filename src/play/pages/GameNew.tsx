import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../core/ui/ui';
import { k, LANGS, useLang, useT } from '../../core/i18n';
import { navigate } from '../../core/router';
import { backendConfigured } from '../../core/auth/supabase';
import { BackendNotice } from '../../core/auth/BackendNotice';
import { requireSignIn, useSession } from '../../core/auth/session';
import { CITIES } from '../../core/data/cities';
import { deviceZone } from '../../core/lib/geo';
import { likelyCountry, sortedCountries } from '../lib/countries';
import { cleanMatch, createGame, gameError, listStores, MATCH_MODES, popularTexts, setGameAccess, setGameMatch, setGamePublic, type GameMatch, type MatchMode, type NewGame } from '../lib/games';
import { SHEET_PRESETS, type PresetId } from '../lib/scoreSheet';
import { COLOSSEUM_POINTS } from '../lib/colosseum';
import { listLeagues, myLeagues, type League } from '../lib/social';

/** Tomorrow 18:00, as the value of a datetime-local input. */
function defaultStart(days = 1) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(18, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Create a casual game: game, format, date, place (country, city, exact address). */
export function GameNew() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const { ready, session, profile } = useSession();
  const countries = useMemo(() => sortedCountries(lang), [lang]);
  const [stores, setStores] = useState<{ id: string; name: string; city: string }[]>([]);
  const [popular, setPopular] = useState<string[]>([]);
  const [formats, setFormats] = useState<string[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Match settings and visibility (owner decisions 2026-12-03): every game says how it is played and scored
  const [match, setMatch] = useState<Required<Pick<GameMatch, 'mode' | 'bestOf' | 'preset'>> & { custom?: string }>(() => cleanMatch({ mode: new URLSearchParams(location.search).get('mode') === 'colosseum' ? 'colosseum' : 'classic' }));
  // Access chosen by the host (owner decision 2026-12-03): public open (anyone joins) or private with a code
  const [access, setAccess] = useState<'open' | 'private'>('open');
  // Every game is dated: a fixed date, or a longer period (from / to)
  const [when, setWhen] = useState<'fixed' | 'period'>('fixed');
  const [period, setPeriod] = useState(() => ({ from: defaultStart().slice(0, 10), to: defaultStart(14).slice(0, 10) }));
  const [warn, setWarn] = useState<string | null>(null);
  const canCompete = !!profile?.plays_competitive;
  const [f, setF] = useState({
    game_system: '', format: '', points: '', starts_at: defaultStart(), duration_minutes: '120', max_players: '2',
    level: new URLSearchParams(location.search).get('competitive') ? 'competitive' : 'casual', language: lang, country: likelyCountry(), city: profile?.home_city ?? '', area: '', address: '', store_id: '', note: '',
    league_id: new URLSearchParams(location.search).get('league') ?? '',
  });

  useEffect(() => {
    if (ready && !session) requireSignIn();
  }, [ready, session]);
  // Leagues I play in (current ones): a game can count for one of them.
  useEffect(() => {
    if (!session || !backendConfigured) return;
    Promise.all([listLeagues({ current: true }), myLeagues(session.user.id)]).then(([all, mine]) => {
      const list = all.filter((l) => mine.includes(l.id));
      setLeagues(list);
      const pre = list.find((l) => l.id === f.league_id);
      if (pre) setF((x) => ({ ...x, game_system: x.game_system || pre.game_system, store_id: x.store_id || pre.store_id || '' }));
    }, () => undefined);
  }, [session]);
  useEffect(() => {
    if (!backendConfigured) return;
    listStores().then(setStores);
    popularTexts().then((r) => setPopular(r.map((x) => x.game_system)));
  }, []);
  useEffect(() => {
    if (!f.game_system.trim()) return setFormats([]);
    const id = setTimeout(() => popularTexts(f.game_system).then((r) => setFormats(r.map((x) => x.format).filter((v): v is string => !!v))), 300);
    return () => clearTimeout(id);
  }, [f.game_system]);

  if (!backendConfigured) return <BackendNotice />;
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const pickStore = (id: string) => {
    const s = stores.find((x) => x.id === id);
    set(s ? { store_id: id, city: s.city, area: s.name } : { store_id: '' });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // A period starts at the beginning of its first day (or now, when that day is today) and ends at the end of its last
      const periodStart = new Date(Math.max(new Date(`${period.from}T00:00`).getTime(), Date.now() + 5 * 60_000));
      const periodEnd = new Date(`${period.to}T23:59`);
      if (when === 'period' && periodEnd <= periodStart) throw new Error('bad_period');
      const game: NewGame = {
        ...f,
        points: f.points ? Number(f.points) : null,
        starts_at: (when === 'period' ? periodStart : new Date(f.starts_at)).toISOString(),
        duration_minutes: Number(f.duration_minutes),
        max_players: Number(f.max_players),
        level: f.level as NewGame['level'],
        language: f.language as NewGame['language'],
        store_id: f.store_id || null,
        league_id: f.league_id || null,
      };
      const id = await createGame(game);
      await setGameMatch(id, match).catch(() => undefined);
      try {
        await setGameAccess(id, { private: access === 'private', open: access === 'open', ends: when === 'period' ? periodEnd.toISOString() : null });
      } catch {
        // Migration 40 not applied yet: a private game is at least kept out of the lists
        if (access === 'private') await setGamePublic(id, false).catch(() => undefined);
        setWarn(t('access.notInstalled'));
        setBusy(false);
        setTimeout(() => navigate(`play/game/${id}`), 2500);
        return;
      }
      navigate(`play/game/${id}`);
    } catch (err) {
      setError((err as Error)?.message === 'bad_period' ? 'bad_period' : gameError(err) ?? 'generic');
      setBusy(false);
    }
  };

  return (
    <div className="narrow">
      <h1>{t('games.newTitle')}</h1>
      <form className="card field-col game-form" onSubmit={submit}>
        <h2>{t('games.sectionGame')}</h2>
        <label className="field">
          <span>{t('games.game')}</span>
          <input className="text-input" required minLength={2} maxLength={60} list="new-popular-games" value={f.game_system} onChange={(e) => set({ game_system: e.target.value })} placeholder={t('games.gamePlaceholder')} />
          <datalist id="new-popular-games">{popular.map((g) => <option key={g} value={g} />)}</datalist>
          <small className="hint">{t('games.gameHint')}</small>
        </label>
        <div className="field-grid">
          <label className="field">
            <span>{t('games.format')}</span>
            <input className="text-input" maxLength={60} list="new-formats" value={f.format} onChange={(e) => set({ format: e.target.value })} placeholder={t('games.formatPlaceholder')} />
            <datalist id="new-formats">{formats.map((x) => <option key={x} value={x} />)}</datalist>
          </label>
          <label className="field">
            <span>{t('games.pointsLabel')}</span>
            <input className="text-input" type="number" min={1} max={100000} value={f.points} onChange={(e) => set({ points: e.target.value })} />
          </label>
        </div>
        <div className="field-grid">
          <label className="field">
            <span>{t('games.level')}</span>
            <select className="select" value={f.level} onChange={(e) => set({ level: e.target.value })}>
              {(['beginner', 'casual', 'competitive'] as const).map((l) => <option key={l} value={l} disabled={l === 'competitive' && !canCompete}>{t(`games.level.${l}`)}</option>)}
            </select>
            {f.level === 'competitive' && !canCompete && <small className="error">{t('comp.needSignup')} <a href="/play/competitive">{t('nav.play.competitive')}</a></small>}
          </label>
          <label className="field">
            <span>{t('games.players')}</span>
            <select className="select" value={f.max_players} onChange={(e) => set({ max_players: e.target.value })}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('games.language')}</span>
            <select className="select" value={f.language} onChange={(e) => set({ language: e.target.value as typeof f.language })}>
              {LANGS.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
              <option value="both">{t('games.lang.both')}</option>
            </select>
          </label>
        </div>

        {leagues.length > 0 && (
          <label className="field">
            <span>{t('games.league')}</span>
            <select className="select" value={f.league_id} onChange={(e) => set({ league_id: e.target.value })}>
              <option value="">{t('games.noLeague')}</option>
              {leagues.map((l) => <option key={l.id} value={l.id}>{l.name} · {l.game_system}</option>)}
            </select>
          </label>
        )}

        <h2>{t('match.title')}</h2>
        <p className="hint small">{t('match.formHint')}</p>
        <div className="field-grid">
          <label className="field">
            <span>{t('match.mode')}</span>
            <select className="select" value={match.mode} onChange={(e) => {
              const mode = e.target.value as MatchMode;
              setMatch({ ...match, mode, preset: mode === 'colosseum' ? 'colosseum' : match.preset === 'colosseum' ? 'standard' : match.preset });
              if (mode === 'colosseum') set({ points: String(COLOSSEUM_POINTS), format: f.format || 'King of the Colosseum' });
            }}>
              {MATCH_MODES.map((m) => <option key={m} value={m}>{t(k(`match.mode.${m}`))}</option>)}
            </select>
          </label>
          {match.mode === 'custom' && (
            <label className="field">
              <span>{t('match.customName')}</span>
              <input className="text-input" maxLength={60} value={match.custom ?? ''} onChange={(e) => setMatch({ ...match, custom: e.target.value })} />
            </label>
          )}
          <label className="field">
            <span>{t('match.series')}</span>
            <select className="select" value={match.bestOf} onChange={(e) => setMatch({ ...match, bestOf: Number(e.target.value) as 1 | 3 | 5 })}>
              {([1, 3, 5] as const).map((n) => <option key={n} value={n}>{t(k(`score.bo${n}`))}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('match.scoring')}</span>
            <select className="select" value={match.preset} onChange={(e) => setMatch({ ...match, preset: e.target.value as PresetId })}>
              {(Object.keys(SHEET_PRESETS) as PresetId[]).map((p) => <option key={p} value={p}>{t(k(`score.preset.${p}`))}</option>)}
            </select>
          </label>
        </div>
        {match.mode === 'colosseum' && <p className="hint small"><a href="/play/colosseum" target="_blank" rel="noreferrer">{t('match.colosseumRules')}</a></p>}
        <h2>{t('access.title')}</h2>
        <div className="access-choice" role="radiogroup" aria-label={t('access.title')}>
          {(['open', 'private'] as const).map((x) => (
            <label key={x} className={`access-option ${access === x ? 'on' : ''}`}>
              <input type="radio" name="access" checked={access === x} onChange={() => setAccess(x)} />
              <Icon name={x === 'open' ? 'globe' : 'eyeOff'} size={18} />
              <strong>{t(k(`access.${x}`))}</strong>
              <small>{t(k(`access.${x}Hint${x === 'open' && f.level === 'competitive' ? 'Comp' : ''}`))}</small>
            </label>
          ))}
        </div>

        <h2>{t('games.sectionWhen')}</h2>
        <div className="segmented view-switch" role="radiogroup">
          {(['fixed', 'period'] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={when === x} className={when === x ? 'on' : ''} onClick={() => setWhen(x)}>{t(k(`when.${x}`))}</button>
          ))}
        </div>
        {when === 'period' ? (
          <div className="field-grid">
            <label className="field"><span>{t('lfg.from')}</span>
              <input className="text-input" type="date" required value={period.from} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setPeriod({ ...period, from: e.target.value })} /></label>
            <label className="field"><span>{t('lfg.to')}</span>
              <input className="text-input" type="date" required value={period.to} min={period.from} onChange={(e) => setPeriod({ ...period, to: e.target.value })} /></label>
            <p className="hint small">{t('when.periodHint')}</p>
          </div>
        ) : (
        <div className="field-grid">
          <label className="field">
            <span>{t('games.date')}</span>
            <input className="text-input" type="datetime-local" required value={f.starts_at} onChange={(e) => set({ starts_at: e.target.value })} />
          </label>
          <label className="field">
            <span>{t('games.duration')}</span>
            <select className="select" value={f.duration_minutes} onChange={(e) => set({ duration_minutes: e.target.value })}>
              {[60, 90, 120, 150, 180, 240, 360, 480].map((m) => <option key={m} value={m}>{t('games.minutes', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') })}</option>)}
            </select>
          </label>
        </div>
        )}

        <p className="hint">{t('play.timezone', { zone: deviceZone() })}</p>

        <h2>{t('games.sectionWhere')}</h2>
        {stores.length > 0 && (
          <label className="field">
            <span>{t('games.store')}</span>
            <select className="select" value={f.store_id} onChange={(e) => pickStore(e.target.value)}>
              <option value="">{t('games.noStore')}</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}
            </select>
          </label>
        )}
        <div className="field-grid">
          <label className="field">
            <span>{t('games.country')}</span>
            <select className="select" required value={f.country} onChange={(e) => set({ country: e.target.value })}>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('games.city')}</span>
            <input className="text-input" required maxLength={80} list="new-cities" value={f.city} onChange={(e) => set({ city: e.target.value })} />
            <datalist id="new-cities">{f.country === 'JP' && CITIES.map((c) => <option key={c.id} value={c.id} />)}</datalist>
          </label>
        </div>
        <label className="field">
          <span>{t('games.area')}</span>
          <input className="text-input" maxLength={80} value={f.area} onChange={(e) => set({ area: e.target.value })} placeholder={t('games.areaPlaceholder')} />
          <small className="hint">{t('games.areaHint')}</small>
        </label>
        <label className="field">
          <span>{t('games.address')}</span>
          <input className="text-input" required minLength={3} maxLength={200} value={f.address} onChange={(e) => set({ address: e.target.value })} />
          <small className="hint">{t('games.addressHint')}</small>
        </label>
        <label className="field">
          <span>{t('games.note')}</span>
          <textarea className="text-input" rows={3} maxLength={500} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder={t('games.notePlaceholder')} />
        </label>

        {error && <p className="error" role="alert">{t(k(`games.error.${error}`))}</p>}
        {warn && <p className="notice" role="status">{warn}</p>}
        <div className="nav-row">
          <a className="btn ghost" href={f.level === 'competitive' ? '/play/competitive' : '/play/quick'}>{t('common.back')}</a>
          <button className="btn primary" disabled={busy}>{busy ? <span className="spinner small" /> : t('games.publish')}</button>
        </div>
      </form>
    </div>
  );
}
