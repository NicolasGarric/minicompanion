import { useEffect, useRef, useState } from 'react';
import { k, useLang, useT } from '../i18n';
import { Icon } from '../ui/ui';
import { APP_NAME } from '../brand';
import { navigate } from '../router';
import { SuggestButton } from '../feedback/Suggest';
import { startRisoTable, type RisoTable, type Spot } from '../visual/risoTable';

/**
 * Platform home (2026-12-03, owner: "keep the creative coding, make it lead players to the other
 * parts"): the risograph tabletop is the site's map. Each part of the site is a numbered objective
 * with its own printed terrain; the tape measures from your unit to the pointer and snaps to the
 * objective under it; a click moves your unit there, then opens that part. The links beside the
 * title light the same objectives (keyboard and screen readers use them).
 */
const SPOTS: (Spot & { href: string; icon: string })[] = [
  { id: 'army', kind: 'army', label: '', href: '/paint/pile', icon: 'grid' },
  { id: 'paint', kind: 'paint', label: '', href: '/paint', icon: 'brush' },
  { id: 'play', kind: 'play', label: '', href: '/play/live', icon: 'target' },
  { id: 'community', kind: 'community', label: '', href: '/stores', icon: 'map' },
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
