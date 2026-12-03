import { useEffect, useState } from 'react';
import { k, useLang, useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon } from '../../core/ui/ui';
import { COLOSSEUM_CHECKED, COLOSSEUM_SOURCE, colosseumContent } from '../data/colosseum';
import { NewSheetForm } from './ScoreSheets';

/**
 * King of the Colosseum game mode (/play/colosseum, owner request 2026-12-02): the 11th edition rules
 * in our words with a link to the official page, a schematic plan of the arena (terrain, objectives,
 * deployment, territories), the mission twists, the list checks (battle size "King of the Colosseum"
 * in the list builder) and a best of 3 / best of 5 score sheet.
 */
const ext = { target: '_blank', rel: 'noopener noreferrer nofollow external' } as const;
type Layer = 'terrain' | 'objectives' | 'deployment' | 'territories';

export function ColosseumPage() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const c = colosseumContent(lang);
  const [layers, setLayers] = useState<Set<Layer>>(new Set(['terrain', 'objectives']));
  useEffect(() => setPageMeta({ title: t('colo.title'), description: t('colo.lead') }), [t]);
  const toggle = (l: Layer) => setLayers((s) => {
    const n = new Set(s);
    if (n.has(l)) n.delete(l);
    else n.add(l);
    return n;
  });
  return (
    <div className="narrow colo-page">
      <div className="page-head">
        <div>
          <h1>{t('colo.title')}</h1>
          <p className="lead">{t('colo.lead')}</p>
        </div>
      </div>
      <p className="hint small">
        {t('colo.source', { date: COLOSSEUM_CHECKED })} <a href={COLOSSEUM_SOURCE} {...ext}>{t('colo.official')} <Icon name="link" size={12} /></a>
      </p>
      <p>{c.intro}</p>
      <div className="field-row wrap colo-actions">
        <a className="btn" href="#colo-sheet"><Icon name="plus" size={15} /> {t('colo.startSeries')}</a>
        <a className="btn ghost" href="/play/lists">{t('colo.buildList')}</a>
        <a className="btn ghost" href="/play/score">{t('score.pageTitle')}</a>
      </div>

      <section className="card colo-map-card">
        <h2>{t('colo.map')}</h2>
        <div className="segmented view-switch" role="group" aria-label={t('colo.map')}>
          {(['terrain', 'objectives', 'deployment', 'territories'] as Layer[]).map((l) => (
            <button key={l} type="button" className={layers.has(l) ? 'on' : ''} aria-pressed={layers.has(l)} onClick={() => toggle(l)}>{t(k(`colo.layer.${l}`))}</button>
          ))}
        </div>
        <ArenaMap layers={layers} />
        <ul className="colo-legend small">
          {layers.has('terrain') && <><li><i className="sw dense" /> {t('colo.legend.dense')}</li><li><i className="sw light" /> {t('colo.legend.light')}</li></>}
          {layers.has('objectives') && <li><i className="sw obj" /> {t('colo.legend.objective')}</li>}
          {layers.has('deployment') && <li><i className="sw dep" /> {t('colo.legend.deployment')}</li>}
        </ul>
        <p className="hint small">{t('colo.mapHint')}</p>
      </section>

      {c.sections.map((s) => (
        <section key={s.title} className="card colo-rules">
          <h2>{s.title}</h2>
          <ul>{s.items.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      ))}

      <section className="card colo-rules">
        <h2>{t('colo.twists')}</h2>
        <p className="hint small">{t('colo.twistsHint')}</p>
        <dl className="colo-twists">
          {c.twists.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
        </dl>
      </section>

      <section className="card colo-rules">
        <h2>{t('colo.faq')}</h2>
        {c.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>

      <div id="colo-sheet">
        <NewSheetForm preset="colosseum" title={t('colo.title')} />
      </div>
    </div>
  );
}

/** Schematic plan of the arena (positions from the official layout, not to scale). */
function ArenaMap({ layers }: { layers: Set<Layer> }) {
  const t = useT();
  const L = (x: number, y: number, w: number, h: number, flipX: boolean, flipY: boolean) => {
    // An L-shaped ruin: a floor and two walls on the side facing the centre
    const wx = flipX ? x : x + w - 6;
    const wy = flipY ? y : y + h - 6;
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} className="colo-floor" />
        <rect x={wx} y={y} width={6} height={h} className="colo-dense" />
        <rect x={x} y={wy} width={w} height={6} className="colo-dense" />
      </g>
    );
  };
  const corner = (x: number, y: number, flipX: boolean, flipY: boolean) => (
    <g>
      <rect x={x} y={flipY ? y + 30 : y} width={110} height={8} className="colo-dense" />
      <rect x={flipX ? x : x + 102} y={y} width={8} height={38} className="colo-light" />
    </g>
  );
  return (
    <svg className="colo-map" viewBox="60 25 690 690" role="img" aria-label={t('colo.map')}>
      <rect x="70" y="30" width="665" height="675" rx="10" className="colo-board" />
      {layers.has('territories') && (
        <g>
          <rect x="70" y="30" width="665" height="337" className="colo-terr a" />
          <rect x="70" y="367" width="665" height="338" className="colo-terr b" />
          <text x="400" y="200" className="colo-label">{t('colo.territoryA')}</text>
          <text x="400" y="540" className="colo-label">{t('colo.territoryB')}</text>
        </g>
      )}
      {layers.has('deployment') && (
        <g>
          <rect x="70" y="30" width="665" height="135" className="colo-dep a" />
          <rect x="70" y="570" width="665" height="135" className="colo-dep b" />
          <text x="400" y="62" className="colo-label">{t('colo.deployA')}</text>
          <text x="400" y="690" className="colo-label">{t('colo.deployB')}</text>
        </g>
      )}
      {layers.has('objectives') && (
        <g className="colo-objs">
          <circle cx="400" cy="365" r="38" />
          <path d="M340 115 A60 60 0 0 1 460 115 Z" />
          <path d="M340 600 A60 60 0 0 0 460 600 Z" />
          <path d="M150 295 A55 55 0 0 0 150 395 Z" />
          <path d="M645 295 A55 55 0 0 1 645 395 Z" />
        </g>
      )}
      {layers.has('terrain') && (
        <g>
          {/* Arena walls: four arcs with openings at the diagonals */}
          <path d="M262 118 Q400 75 538 118" className="colo-wall" />
          <path d="M258 582 Q400 625 542 582" className="colo-wall" />
          <path d="M175 215 Q115 345 175 480" className="colo-wall" />
          <path d="M625 210 Q690 345 625 480" className="colo-wall" />
          {/* Inner ruins */}
          {L(232, 200, 105, 95, false, false)}
          {L(458, 200, 105, 95, true, false)}
          {L(232, 410, 105, 95, false, true)}
          {L(458, 410, 105, 95, true, true)}
          {/* Small corner ruins */}
          {corner(62, 60, false, false)}
          {corner(628, 60, true, false)}
          {corner(62, 620, false, true)}
          {corner(628, 620, true, true)}
        </g>
      )}
      {layers.has('objectives') && (
        <g className="colo-obj-labels">
          <text x="400" y="372">★</text>
          <text x="400" y="104">{t('colo.home')}</text>
          <text x="400" y="640">{t('colo.home')}</text>
          <text x="105" y="350">{t('colo.expansionShort')}</text>
          <text x="700" y="350">{t('colo.expansionShort')}</text>
        </g>
      )}
    </svg>
  );
}
