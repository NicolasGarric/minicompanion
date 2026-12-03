import { useEffect, useRef, useState } from 'react';
import { k, useLang, useT } from '../i18n';
import { Icon } from '../ui/ui';
import { APP_NAME } from '../brand';
import { navigate } from '../router';
import { SuggestButton } from '../feedback/Suggest';
import { startRisoTable, type RisoTable, type Spot } from '../visual/risoTable';
import { useSession } from '../auth/session';
import { useUnread } from '../social/unread';

/**
 * Platform home (2026-12-03, owner: "keep the creative coding, make it lead players to the other
 * parts"): the risograph tabletop is the site's map. Each part of the site is a numbered objective
 * with its own printed terrain; the tape measures from your unit to the pointer and snaps to the
 * objective under it; a click moves your unit there, then opens that part. The links beside the
 * title light the same objectives (keyboard and screen readers use them).
 */
const SPOTS: (Spot & { href: string; icon: string })[] = [
  { id: 'army', kind: 'army', label: '', href: '/play/miniatures', icon: 'grid' },
  { id: 'paint', kind: 'paint', label: '', href: '/paint/pile', icon: 'brush' },
  { id: 'play', kind: 'play', label: '', href: '/play/quick', icon: 'target' },
  { id: 'community', kind: 'community', label: '', href: '/play/companies', icon: 'map' },
];

const JOURNEY: { id: string; icon: string; href: string }[] = [
  { id: 'discover', icon: 'sparkle', href: '/paint/beginner' },
  { id: 'paint', icon: 'brush', href: '/paint' },
  { id: 'share', icon: 'share', href: '/paint' },
  { id: 'play', icon: 'grid', href: '/play' },
  { id: 'watch', icon: 'eye', href: '/play' },
  { id: 'store', icon: 'map', href: '/stores' },
];

export function Home() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const hero = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const table = useRef<RisoTable | null>(null);
  const [inches, setInches] = useState<number | null>(null);
  const [spot, setSpot] = useState<string | null>(null);
  const label = (id: string) => t(k(`home.spot.${id}`));
  useEffect(() => {
    if (!hero.current || !canvas.current) return;
    const tbl = startRisoTable(hero.current, canvas.current, {
      title: APP_NAME,
      spots: SPOTS.map((s) => ({ id: s.id, kind: s.kind, label: label(s.id) })),
      onMeasure: setInches,
      onSpot: setSpot,
      onGo: (id) => navigate((SPOTS.find((s) => s.id === id)?.href ?? '/').slice(1)),
    });
    table.current = tbl;
    return () => {
      tbl.stop();
      table.current = null;
    };
    // The labels follow the language: the table is rebuilt only when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  // A link of the page lights its objective and names it in the HUD
  const light = (id: string | null) => {
    table.current?.highlight(id);
    setSpot(id);
    if (id) setInches(null);
  };
  const hud = spot
    ? `${label(spot)}${inches !== null ? ` · ${inches.toFixed(1)}″` : ''} · ${t('home.spotGo')}`
    : inches === null ? t('home.measureHint') : `${inches.toFixed(1)}″ · ${t(inches <= 12 ? 'home.inRange' : 'home.outOfRange')}`;

  return (
    <div className="platform-home">
      <section className="hero riso-hero" ref={hero}>
        {/* Tabletop seen from above; the app name is airbrushed on it; the objectives are the site's parts. */}
        <canvas ref={canvas} aria-hidden />
        <span className="hud" aria-hidden>{hud}</span>
        <div className="hero-body">
          <p className="sr-only">{APP_NAME}</p>
          <h1>{t('platform.title')}</h1>
          <p className="lead">{t('platform.lead')}</p>
          <nav className="hero-spots" aria-label={t('home.spotsLabel')}>
            <ol>
              {SPOTS.map((s, i) => (
                <li key={s.id}>
                  <a href={s.href} className={spot === s.id ? 'on' : ''}
                    onMouseEnter={() => light(s.id)} onMouseLeave={() => light(null)}
                    onFocus={() => light(s.id)} onBlur={() => light(null)}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || !table.current) return;
                      e.preventDefault();
                      table.current.go(s.id);
                    }}>
                    <span className="spot-n">{i + 1}</span>
                    <strong>{label(s.id)}</strong>
                    <small>{t(k(`home.spot.${s.id}.text`))}</small>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <p className="beta-note">{t('beta.note')} <SuggestButton /></p>
          <div className="hero-secondary">
            <a className="btn primary" href="/paint/beginner"><Icon name="sparkle" size={16} /> {t('platform.ctaBeginner')}</a>
          </div>
        </div>
      </section>

      <HomeDashboard />
      <ol className="journey">
        {JOURNEY.map((s, i) => (
          <li key={s.id}>
            <a className="journey-step" href={s.href}>
              <span className="step-n">{i + 1}</span>
              <Icon name={s.icon} size={20} />
              <strong>{t(k(`journey.${s.id}`))}</strong>
              <span>{t(k(`journey.${s.id}.text`))}</span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Signed in (2026-12-03): the game in progress or the next one, and what is waiting (notifications,
 * messages). The game data is loaded on demand so the home page stays light.
 */
function HomeDashboard() {
  const t = useT();
  const signedIn = useSession((x) => !!x.session);
  const unread = useUnread((x) => x.notifications);
  const [live, setLive] = useState<{ id: string; title: string; round: number; started: boolean } | null>(null);
  const [next, setNext] = useState<{ id: string; when: string; what: string } | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    void import('../../play/lib/missionsApi').then((m) => m.myLiveGames()).then((list) => {
      const g = list.find((x) => !x.shared.done);
      setLive(g ? { id: g.id, title: g.title, round: g.shared.round, started: !!g.shared.started } : null);
    }, () => setLive(null));
    const uid = useSession.getState().session?.user.id;
    if (uid) void import('../../play/lib/games').then((m) => m.myGames(uid)).then((d) => {
      const now = Date.now();
      const g = [...d.hosted, ...d.joined].filter((x) => new Date(x.starts_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
      setNext(g ? { id: g.id, when: new Date(g.starts_at).toLocaleString(), what: g.game_system } : null);
    }, () => setNext(null));
  }, [signedIn]);
  if (!signedIn) return null;
  return (
    <section className="home-dash">
      <a className="card home-dash-item" href={live ? `/play/live/${live.id}` : '/play/start'}>
        <Icon name="target" size={20} />
        <strong>{live ? live.title : t('home.dash.noGame')}</strong>
        <span>{live ? (live.started ? t('live.roundN', { n: live.round }) : t('live.setup')) : t('home.dash.start')}</span>
      </a>
      <a className="card home-dash-item" href={next ? `/play/game/${next.id}` : '/play/quick'}>
        <Icon name="calendar" size={20} />
        <strong>{next ? next.what : t('home.dash.noNext')}</strong>
        <span>{next ? next.when : t('home.dash.find')}</span>
      </a>
      <div className="card home-dash-item">
        <Icon name="bell" size={20} />
        <a href="/notifications"><strong>{t('home.dash.notifs', { n: unread })}</strong></a>
        <span><a href="/messages">{t('msg.title')}</a></span>
      </div>
    </section>
  );
}
