import { Fragment, useEffect, useRef, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { navigate } from '../../core/router';
import { useSession } from '../../core/auth/session';
import { setPageMeta } from '../../core/seo';
import { Icon, IconButton } from '../../core/ui/ui';
import {
  categoryTotal, cleanSheet, gameTotal, gameWinner, newGame, newSheet, roundTotal, seriesState, setScore, SHEET_MAX, SHEET_PRESETS,
  type PresetId, type ScoreSheet,
} from '../lib/scoreSheet';
import { createSheet, deleteSheet, getSheet, listSheets, moveToAccount, saveSheet, type StoredSheet } from '../lib/scoreSheetsApi';

/**
 * Score sheets (owner request 2026-12-02): every game can be followed as a best of 1, 3 or 5, each
 * game scored round by round (primary, secondary, bonus by default, as tournament sheets do), the
 * winner of each game and of the series worked out. On the account when signed in, else on the device.
 */

export function useSheetNames() {
  const t = useT();
  return (key: string) => t(k(`score.cat.${key}`));
}

/** New sheet form, also used by game pages and the Colosseum mode (preset, players, game). */
export function NewSheetForm({ preset = 'standard', players = ['', ''], gameId, title: title0 = '' }: { preset?: PresetId; players?: [string, string]; gameId?: string | null; title?: string }) {
  const t = useT();
  const names = useSheetNames();
  const signedIn = useSession((s) => !!s.session);
  const me = useSession((s) => s.profile?.display_name ?? '');
  const [f, setF] = useState({ title: title0, a: players[0] || me, b: players[1], bestOf: 3 as 1 | 3 | 5, preset });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const sheet = newSheet({ title: f.title.trim() || t('score.defaultTitle'), players: [f.a.trim() || t('score.playerA'), f.b.trim() || t('score.playerB')], bestOf: f.bestOf, preset: f.preset, names });
      const id = await createSheet(sheet, { signedIn, gameId });
      navigate(`play/score/${id}`);
    } catch (e) {
      setError((e as { message?: string }).message ?? 'error');
      setBusy(false);
    }
  };
  return (
    <form className="card score-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <h2>{t('score.new')}</h2>
      <div className="field-grid">
        <label className="field"><span>{t('score.title')}</span>
          <input className="text-input" value={f.title} maxLength={SHEET_MAX.title} placeholder={t('score.defaultTitle')} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field"><span>{t('score.playerA')}</span>
          <input className="text-input" value={f.a} maxLength={SHEET_MAX.player} onChange={(e) => setF({ ...f, a: e.target.value })} /></label>
        <label className="field"><span>{t('score.playerB')}</span>
          <input className="text-input" value={f.b} maxLength={SHEET_MAX.player} onChange={(e) => setF({ ...f, b: e.target.value })} /></label>
      </div>
      <div className="field-row wrap">
        <div className="field">
          <span>{t('score.format')}</span>
          <div className="segmented view-switch">
            {([1, 3, 5] as const).map((b) => <button key={b} type="button" className={f.bestOf === b ? 'on' : ''} onClick={() => setF({ ...f, bestOf: b })}>{t(k(`score.bo${b}`))}</button>)}
          </div>
        </div>
        <label className="field"><span>{t('score.preset')}</span>
          <select className="select" value={f.preset} onChange={(e) => setF({ ...f, preset: e.target.value as PresetId })}>
            {(Object.keys(SHEET_PRESETS) as PresetId[]).map((p) => <option key={p} value={p}>{t(k(`score.preset.${p}`))}</option>)}
          </select></label>
      </div>
      {!signedIn && <p className="hint small">{t('score.localHint')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}><Icon name="plus" size={16} /> {t('score.create')}</button>
    </form>
  );
}

/** /play/score: my sheets and a new one. */
export function ScoreSheets() {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const signedIn = useSession((s) => !!s.session);
  const [list, setList] = useState<StoredSheet[] | null>(null);
  useEffect(() => setPageMeta({ title: t('score.pageTitle'), description: t('score.lead'), noindex: true }), [t]);
  useEffect(() => {
    if (!ready) return;
    listSheets(signedIn).then(setList, () => setList([]));
  }, [ready, signedIn]);
  return (
    <div className="narrow score-page">
      <div className="page-head">
        <div>
          <h1>{t('score.pageTitle')}</h1>
          <p className="lead">{t('score.lead')}</p>
        </div>
        <a className="btn ghost" href="/play/colosseum"><Icon name="target" size={15} /> {t('colo.link')}</a>
      </div>
      <NewSheetForm />
      <section>
        <h2>{t('score.mine')}</h2>
        {list === null ? <span className="spinner" /> : list.length === 0 ? <p className="hint">{t('score.none')}</p> : (
          <ul className="score-list">
            {list.map((x) => {
              const st = seriesState(x.sheet);
              return (
                <li key={x.id}>
                  <a className="card score-item" href={`/play/score/${x.id}`}>
                    <strong>{x.sheet.title}</strong>
                    <span>{x.sheet.players[0]} <b>{st.wins[0]} – {st.wins[1]}</b> {x.sheet.players[1]}</span>
                    <small className="muted">{t(k(`score.bo${x.sheet.bestOf}`))} · {st.over ? (st.winner !== null ? t('score.wonBy', { name: x.sheet.players[st.winner] }) : t('score.seriesDraw')) : t('score.inProgress')}{x.local ? ` · ${t('score.onDevice')}` : ''} · {new Date(x.updated_at).toLocaleDateString()}</small>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** /play/score/:id: the sheet, autosaved. */
export function ScoreSheetPage({ id }: { id: string }) {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [stored, setStored] = useState<StoredSheet | null | undefined>(undefined);
  const [sheet, setSheet] = useState<ScoreSheet | null>(null);
  const [gi, setGi] = useState(0);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error' | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!ready) return;
    getSheet(id).then((s) => {
      setStored(s);
      if (s) {
        setSheet(s.sheet);
        setGi(Math.max(0, s.sheet.games.length - 1));
      }
    }, () => setStored(null));
  }, [id, ready]);
  useEffect(() => setPageMeta({ title: sheet?.title ?? t('score.pageTitle'), noindex: true }), [sheet?.title, t]);
  if (stored === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (!stored || !sheet) return <div className="narrow"><p className="hint">{t('score.notFound')}</p><a href="/play/score">← {t('score.pageTitle')}</a></div>;
  const canEdit = stored.local || stored.owner_id === uid;
  const update = (next: ScoreSheet) => {
    setSheet(next);
    if (!canEdit) return;
    setSaved('saving');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveSheet(id, next).then(() => setSaved('saved'), () => setSaved('error'));
    }, 700);
  };
  const st = seriesState(sheet);
  const g = sheet.games[gi];
  const setGame = (patch: Partial<typeof g>) => update({ ...sheet, games: sheet.games.map((x, i) => (i === gi ? { ...x, ...patch } : x)) });
  const winner = gameWinner(sheet, g);
  const roundCats = sheet.categories.map((c, ci) => ({ c, ci })).filter((x) => !x.c.once);
  const onceCats = sheet.categories.map((c, ci) => ({ c, ci })).filter((x) => x.c.once);
  const cell = (p: 0 | 1, ci: number, r: number) => (
    <input className="num-input score-cell" type="number" inputMode="numeric" min={0} value={g.scores[p][ci][r] || ''} placeholder="0" disabled={!canEdit}
      aria-label={`${sheet.players[p]} · ${sheet.categories[ci].name} · ${t('score.round', { n: r + 1 })}`}
      onChange={(e) => update(setScore(sheet, gi, p, ci, r, Number(e.target.value)))} />
  );
  return (
    <div className="narrow score-page">
      <a href="/play/score" className="small">← {t('score.pageTitle')}</a>
      <div className="page-head">
        <input className="army-name" value={sheet.title} maxLength={SHEET_MAX.title} disabled={!canEdit} aria-label={t('score.title')} onChange={(e) => update({ ...sheet, title: e.target.value })} />
      </div>
      <div className={`score-series ${st.over ? 'over' : ''}`}>
        <div className="score-side">
          <input className="text-input" value={sheet.players[0]} maxLength={SHEET_MAX.player} disabled={!canEdit} aria-label={t('score.playerA')}
            onChange={(e) => update({ ...sheet, players: [e.target.value, sheet.players[1]] })} />
          <b className="score-wins">{st.wins[0]}</b>
        </div>
        <div className="score-mid">
          <small>{t(k(`score.bo${sheet.bestOf}`))}</small>
          <span>{st.over ? (st.winner !== null ? t('score.wonBy', { name: sheet.players[st.winner] }) : t('score.seriesDraw')) : t('score.firstTo', { n: st.need })}</span>
          <small className="muted">{t('score.vp')} {st.vp[0]} – {st.vp[1]}</small>
        </div>
        <div className="score-side right">
          <b className="score-wins">{st.wins[1]}</b>
          <input className="text-input" value={sheet.players[1]} maxLength={SHEET_MAX.player} disabled={!canEdit} aria-label={t('score.playerB')}
            onChange={(e) => update({ ...sheet, players: [sheet.players[0], e.target.value] })} />
        </div>
      </div>
      <div className="segmented view-switch score-games" role="tablist">
        {sheet.games.map((x, i) => {
          const w = gameWinner(sheet, x);
          return (
            <button key={i} role="tab" aria-selected={gi === i} className={gi === i ? 'on' : ''} onClick={() => setGi(i)}>
              {t('score.game', { n: i + 1 })}{w === 0 || w === 1 ? ` · ${sheet.players[w]}` : w === 'draw' ? ` · ${t('score.draw')}` : ''}
            </button>
          );
        })}
        {canEdit && st.canAddGame && (
          <button type="button" onClick={() => { update({ ...sheet, games: [...sheet.games, newGame(sheet)] }); setGi(sheet.games.length); }}>
            <Icon name="plus" size={13} /> {t('score.nextGame')}
          </button>
        )}
      </div>
      <section className="card score-game">
        <div className="field-grid">
          <label className="field"><span>{t('score.mission')}</span>
            <input className="text-input" value={g.label ?? ''} maxLength={SHEET_MAX.label} disabled={!canEdit} placeholder={t('score.missionHint')} onChange={(e) => setGame({ label: e.target.value || undefined })} /></label>
          <div className="field">
            <span>{t('score.first')}</span>
            <div className="segmented view-switch">
              {([0, 1] as const).map((p) => <button key={p} type="button" disabled={!canEdit} className={g.first === p ? 'on' : ''} onClick={() => setGame({ first: p })}>{sheet.players[p]}</button>)}
            </div>
          </div>
        </div>
        <div className="score-grid-wrap">
          <table className="score-grid">
            <thead>
              <tr>
                <th rowSpan={2}>{t('score.roundShort')}</th>
                <th colSpan={roundCats.length + 1} className="pa">{sheet.players[0]}</th>
                <th colSpan={roundCats.length + 1} className="pb">{sheet.players[1]}</th>
              </tr>
              <tr>
                {[0, 1].map((p) => (
                  <Fragment key={p}>
                    {roundCats.map(({ c, ci }) => <th key={ci} className={p ? 'pb' : 'pa'} title={c.perRound ? t('score.capRound', { n: c.perRound }) : undefined}>{c.name}</th>)}
                    <th className={`tot ${p ? 'pb' : 'pa'}`}>Σ</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: sheet.rounds }, (_, r) => (
                <tr key={r}>
                  <th scope="row">{r + 1}</th>
                  {([0, 1] as const).map((p) => (
                    <Fragment key={p}>
                      {roundCats.map(({ ci }) => <td key={ci}>{cell(p, ci, r)}</td>)}
                      <td className="tot">{roundTotal(sheet, g, p, r)}</td>
                    </Fragment>
                  ))}
                </tr>
              ))}
              {onceCats.map(({ c, ci }) => (
                <tr key={`o${ci}`} className="once">
                  <th scope="row">{c.name}</th>
                  {([0, 1] as const).map((p) => <td key={p} colSpan={roundCats.length + 1}>{cell(p, ci, 0)}</td>)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t('score.total')}</th>
                {([0, 1] as const).map((p) => (
                  <Fragment key={p}>
                    {roundCats.map(({ c, ci }) => <td key={ci} title={c.perGame ? t('score.capGame', { n: c.perGame }) : undefined}>{categoryTotal(sheet, g, p, ci)}</td>)}
                    <td className="tot big">{gameTotal(sheet, g, p)}</td>
                  </Fragment>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="field-row wrap score-end">
          <label className="check"><input type="checkbox" checked={!!g.done} disabled={!canEdit} onChange={(e) => setGame({ done: e.target.checked || undefined })} /> {t('score.done')}</label>
          {winner !== null && <strong className="score-winner">{winner === 'draw' ? t('score.draw') : t('score.gameWonBy', { name: sheet.players[winner] })}</strong>}
        </div>
        <label className="field"><span>{t('score.note')}</span>
          <textarea className="text-input" rows={2} value={g.note ?? ''} maxLength={SHEET_MAX.note} disabled={!canEdit} onChange={(e) => setGame({ note: e.target.value || undefined })} /></label>
      </section>
      {canEdit && <SheetSettings sheet={sheet} onChange={update} />}
      <div className="field-row wrap">
        <span className="hint small">{saved === 'saving' ? t('score.saving') : saved === 'saved' ? t('score.saved') : saved === 'error' ? t('score.saveError') : stored.local ? t('score.onDevice') : ''}</span>
        {stored.local && uid && (
          <button type="button" className="btn small" onClick={async () => navigate(`play/score/${await moveToAccount(id)}`)}><Icon name="upload" size={14} /> {t('score.toAccount')}</button>
        )}
        {stored.game_id && <a className="btn small ghost" href={`/play/game/${stored.game_id}`}><Icon name="link" size={14} /> {t('score.openGame')}</a>}
        {canEdit && (
          <button type="button" className="btn small danger-ghost" onClick={async () => { if (confirm(t('score.deleteConfirm'))) { await deleteSheet(id); navigate('play/score'); } }}>
            <Icon name="trash" size={14} /> {t('common.delete')}
          </button>
        )}
      </div>
    </div>
  );
}

/** Rounds, categories and their limits. */
function SheetSettings({ sheet, onChange }: { sheet: ScoreSheet; onChange: (s: ScoreSheet) => void }) {
  const t = useT();
  const set = (patch: Partial<ScoreSheet>) => onChange(cleanSheet({ ...sheet, ...patch }));
  const setCat = (i: number, patch: Record<string, unknown>) => set({ categories: sheet.categories.map((c, j) => (j === i ? { ...c, ...patch } : c)) as ScoreSheet['categories'] });
  const num = (v: string) => (v === '' ? undefined : Math.max(0, Math.round(Number(v))));
  return (
    <details className="card score-settings">
      <summary>{t('score.settings')}</summary>
      <p className="hint small">{t('score.capsHint')}</p>
      <label className="field"><span>{t('score.rounds')}</span>
        <input className="num-input" type="number" min={1} max={SHEET_MAX.rounds} value={sheet.rounds} onChange={(e) => set({ rounds: Number(e.target.value) || 5 })} /></label>
      <div className="score-cats">
        <span>{t('score.category')}</span><span>{t('score.capRoundLabel')}</span><span>{t('score.capGameLabel')}</span><span>{t('score.once')}</span><span />
        {sheet.categories.map((c, i) => (
          <div key={i} className="score-cat">
            <input className="text-input" value={c.name} maxLength={30} aria-label={t('score.category')} onChange={(e) => setCat(i, { name: e.target.value })} />
            <input className="num-input" type="number" min={0} value={c.perRound ?? ''} disabled={c.once} aria-label={t('score.capRoundLabel')} onChange={(e) => setCat(i, { perRound: num(e.target.value) })} />
            <input className="num-input" type="number" min={0} value={c.perGame ?? ''} aria-label={t('score.capGameLabel')} onChange={(e) => setCat(i, { perGame: num(e.target.value) })} />
            <input type="checkbox" checked={!!c.once} aria-label={t('score.once')} onChange={(e) => setCat(i, { once: e.target.checked || undefined })} />
            <IconButton icon="trash" label={t('common.delete')} disabled={sheet.categories.length <= 1} onClick={() => set({ categories: sheet.categories.filter((_, j) => j !== i) })} />
          </div>
        ))}
      </div>
      <button type="button" className="btn small ghost" disabled={sheet.categories.length >= SHEET_MAX.categories} onClick={() => set({ categories: [...sheet.categories, { name: t('score.cat.points') }] })}>
        <Icon name="plus" size={13} /> {t('score.addCategory')}
      </button>
    </details>
  );
}
