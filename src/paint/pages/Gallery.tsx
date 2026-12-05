import { useEffect, useMemo, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon, IconButton } from '../../core/ui/ui';
import { cardPhotoOf, useHobby, type Army, type Unit } from '../hobby/store';
import { moveId, ordered } from '../hobby/planner';
import { usePlanner } from '../hobby/plannerStore';
import { usePhotoUrls } from '../components/UnitCard';
import { SavedStudies } from './Sandbox';

/**
 * PAINT › My Gallery (owner decisions 2026-12-03): the cards of the painted miniatures with their photo
 * and name, one row per army; the player puts the armies and the cards in the order they like.
 */
export function Gallery() {
  const t = useT();
  const armies = useHobby((s) => s.armies);
  const { gallery, setGallery } = usePlanner();
  const [all, setAll] = useState(false);
  const [arranging, setArranging] = useState(false);
  useEffect(() => setPageMeta({ title: t('nav.paint.gallery'), description: t('gallery.lead') }), [t]);

  const shown = (u: Unit) => all || u.painted > 0 || u.photos.length > 0 || u.stage === 'painted' || u.stage === 'based';
  const armyIds = ordered(armies.map((a) => a.id), gallery.armies);
  const rows = armyIds.map((id) => armies.find((a) => a.id === id)!).filter((a) => a.units.some(shown));
  const photos = usePhotoUrls(armies.flatMap((a) => a.units.map(cardPhotoOf)));
  const total = rows.reduce((n, a) => n + a.units.filter(shown).length, 0);

  const moveArmy = (id: string, dir: -1 | 1) => setGallery({ ...gallery, armies: moveId(armyIds, id, armyIds.indexOf(id) + dir) });
  const moveUnit = (a: Army, ids: string[], id: string, to: number) => setGallery({ ...gallery, units: { ...gallery.units, [a.id]: moveId(ids, id, to) } });

  return (
    <div className="gallery-page">
      <div className="page-head">
        <div>
          <h1>{t('nav.paint.gallery')}</h1>
          <p className="lead">{t('gallery.lead')}</p>
        </div>
        <div className="field-row wrap">
          <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {t('gallery.all')}</label>
          <button type="button" className={`btn small ${arranging ? 'primary' : ''}`} onClick={() => setArranging(!arranging)}>
            <Icon name={arranging ? 'check' : 'grid'} size={14} /> {t(arranging ? 'gallery.doneArranging' : 'gallery.arrange')}
          </button>
        </div>
      </div>
      <SavedStudies />
      <h2 className="section-title">{t('gallery.minis')}</h2>
      {total === 0 ? (
        <p className="hint">{t('mygal.empty')} <a href="/paint/pile">{t('nav.paint.pileOfShame')}</a></p>
      ) : rows.map((a, ai) => {
        const ids = ordered(a.units.filter(shown).map((u) => u.id), gallery.units[a.id]);
        return (
          <section key={a.id} className="gallery-army" style={{ ['--army' as string]: a.colour }}>
            <header className="gallery-army-head">
              <h2><a href={`/paint/pile/${a.id}`}>{a.name}</a></h2>
              <span className="muted small">{t('gallery.count', { n: ids.length })}</span>
              {arranging && (
                <span className="gallery-move">
                  <IconButton icon="up" label={t('gallery.armyUp')} size={14} disabled={ai === 0} onClick={() => moveArmy(a.id, -1)} />
                  <IconButton icon="down" label={t('gallery.armyDown')} size={14} disabled={ai === rows.length - 1} onClick={() => moveArmy(a.id, 1)} />
                </span>
              )}
            </header>
            <ol className="gallery-row">
              {ids.map((id, i) => {
                const u = a.units.find((x) => x.id === id)!;
                const ph = cardPhotoOf(u);
                const url = ph ? photos.get(ph.id) : undefined;
                return (
                  <li key={id} className="gallery-card" draggable={arranging}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', `${a.id}|${id}`)}
                    onDragOver={(e) => arranging && e.preventDefault()}
                    onDrop={(e) => {
                      const [army, from] = e.dataTransfer.getData('text/plain').split('|');
                      if (army === a.id && from) moveUnit(a, ids, from, i);
                    }}>
                    <div className="gallery-photo">
                      {url ? <img src={url} alt={u.name} loading="lazy" /> : <Icon name="image" size={28} />}
                      {(u.stage === 'painted' || u.stage === 'based') && <span className="tag ok gallery-badge"><Icon name="check" size={11} /> {t(k(`stage.${u.stage}`))}</span>}
                    </div>
                    <div className="gallery-name">
                      <strong>{u.name}</strong>
                      <small className="muted">{u.painted} / {u.count}</small>
                    </div>
                    {arranging && (
                      <span className="gallery-move">
                        <IconButton icon="undo" label={t('gallery.left')} size={13} disabled={i === 0} onClick={() => moveUnit(a, ids, id, i - 1)} />
                        <IconButton icon="redo" label={t('gallery.right')} size={13} disabled={i === ids.length - 1} onClick={() => moveUnit(a, ids, id, i + 1)} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/** Units of the pile still to paint, by army, and the painted ones as a showcase (Pile of shame). */
export function ShameBoard() {
  const t = useT();
  const armies = useHobby((s) => s.armies);
  const [view, setView] = useState<'left' | 'done'>('left');
  const photos = usePhotoUrls(armies.flatMap((a) => a.units.map(cardPhotoOf)));
  const groups = useMemo(() => armies.map((a) => ({
    army: a,
    units: a.units.filter((u) => (view === 'left' ? u.painted < u.count : u.painted >= u.count && u.count > 0)),
  })).filter((g) => g.units.length), [armies, view]);
  if (!armies.some((a) => a.units.length)) return null;
  return (
    <section className="shame-board">
      <div className="segmented view-switch" role="tablist">
        {(['left', 'done'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{t(k(`shame.${v}`))}</button>
        ))}
      </div>
      {!groups.length && <p className="hint">{t(view === 'left' ? 'shame.allDone' : 'shame.noneDone')}</p>}
      {groups.map(({ army, units }) => (
        <div key={army.id} className="shame-army" style={{ ['--army' as string]: army.colour }}>
          <h3><a href={`/paint/pile/${army.id}`}>{army.name}</a> <small className="muted">{units.reduce((n, u) => n + (view === 'left' ? u.count - u.painted : u.count), 0)}</small></h3>
          <ul className="shame-units">
            {units.map((u) => {
              const ph = cardPhotoOf(u);
              const url = ph ? photos.get(ph.id) : undefined;
              return (
                <li key={u.id} className="shame-unit">
                  <span className="shame-thumb">{url ? <img src={url} alt="" loading="lazy" /> : <Icon name="image" size={18} />}</span>
                  <span className="shame-what">
                    <strong>{u.name}</strong>
                    <small className="muted">{t(k(`stage.${u.stage}`))} · {u.painted} / {u.count}</small>
                  </span>
                  {view === 'left' && <a className="btn small ghost" href="/paint"><Icon name="calendar" size={13} /> {t('shame.plan')}</a>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
