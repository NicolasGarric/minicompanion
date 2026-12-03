import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { k, useLang, useT } from '../../core/i18n';
import { RefChips, RefLinksEditor } from '../../core/ui/RefLinks';
import { backendConfigured } from '../../core/auth/supabase';
import { BackendNotice } from '../../core/auth/BackendNotice';
import { requireSignIn, useSession } from '../../core/auth/session';
import { navigate } from '../../core/router';
import { Icon } from '../../core/ui/ui';
import { ShareSheet } from '../../core/ui/ShareSheet';
import {
  boardAt, campaignError, campaignVersion, cancelBattle, contestAction, deleteCampaign, inviteCode, joinCampaign, joinOpenCampaign, campaignOpen, setCampaignOpen, leaveCampaign, loadCampaign,
  onCampaignChange, planBattle, recordAction, recordBattle, resolveContest, saveBoard, setMember, winner,
  type BattleRow, type Board, type CampId, type CampaignRow, type Effect, type LogRow, type Member,
} from '../lib/narrative';
import { NetworkBoard } from '../components/campaign/NetworkBoard';
import { CardsPanel } from '../components/campaign/CardsPanel';
import { ActionsPanel, BattlesPanel, CampsPanel, Emblem, Journal, MembersPanel, VictoryPanel } from '../components/campaign/CampaignPanels';
import type { Flash } from '../visual/networkMap';
import { localizedCampaign } from '../data/campaignTemplates';

/**
 * One narrative campaign: the board (drawn by the campaign master, read by everyone), the camps,
 * actions recorded by the players, battles to come, the journal with contests, and a replay.
 * The master's changes are saved automatically; other changes arrive live.
 */
type Data = { row: CampaignRow; board: Board; members: Member[]; log: LogRow[]; battles: BattleRow[] };
type Tab = 'camps' | 'actions' | 'battles' | 'cards' | 'victory' | 'players' | 'settings';

export function CampaignPage({ id }: { id: string }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const session = useSession((s) => s.session);
  const me = session?.user.id ?? null;
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [board, setBoard] = useState<Board | null>(null);
  const [tab, setTab] = useState<Tab>('camps');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [flashes, setFlashes] = useState<Flash[]>([]);
  const [draftPlace, setDraftPlace] = useState<number | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [replay, setReplay] = useState<number | null>(null);
  const version = useRef(0);
  const dirty = useRef(false);
  const saveTimer = useRef(0);
  const pendingBoard = useRef<Board | null>(null);
  const joinCode = new URLSearchParams(location.search).get('join');

  const load = useCallback(async () => {
    try {
      const d = await loadCampaign(id);
      setData(d);
      if (d) {
        version.current = d.row.version;
        if (!dirty.current) setBoard(d.board);
      }
    } catch (e) {
      setError(campaignError(e));
      setData((x) => (x === undefined ? null : x));
    }
  }, [id]);

  useEffect(() => {
    if (!backendConfigured) return;
    void load();
    let timer = 0;
    const off = onCampaignChange(id, () => {
      clearTimeout(timer);
      timer = window.setTimeout(load, 300);
    });
    // The master's map edits leave no journal line: check the version now and then
    const poll = window.setInterval(async () => {
      if (document.hidden || dirty.current) return;
      const v = await campaignVersion(id).catch(() => null);
      if (v !== null && v !== version.current) void load();
    }, 30000);
    return () => {
      off();
      clearInterval(poll);
      clearTimeout(timer);
    };
  }, [id, load, me]);

  const row = data?.row, members = data?.members ?? [];
  const isMaster = !!row && row.master_id === me;
  const myCamp = (members.find((m) => m.user_id === me)?.camp ?? null) as CampId | null;
  const isMember = members.some((m) => m.user_id === me);
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    campaignOpen(id).then(setIsOpen, () => setIsOpen(false));
  }, [id, data]);

  /** Master edits: shown at once, saved 0.8 s after the last change. */
  const onEdit = useCallback((b: Board) => {
    setBoard(b);
    dirty.current = true;
    pendingBoard.current = b;
    setSaveState('dirty');
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      const next = pendingBoard.current;
      if (!next) return;
      setSaveState('saving');
      try {
        version.current = await saveBoard(id, next, version.current);
        if (pendingBoard.current === next) {
          dirty.current = false;
          setSaveState('saved');
        }
      } catch (e) {
        const err = campaignError(e);
        setError(err);
        dirty.current = false;
        setSaveState('saved');
        if (err === 'version_conflict') void load();
      }
    }, 800);
  }, [id, load]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const snapshots = useMemo(() => {
    const byTurn = new Map<number, LogRow>();
    [...(data?.log ?? [])].reverse().forEach((l) => byTurn.set(l.turn, l));
    return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
  }, [data?.log]);
  const battlePlaces = useMemo(() => new Set((data?.battles ?? []).filter((b) => b.status === 'planned').map((b) => b.place_id)), [data?.battles]);

  if (!backendConfigured) return <BackendNotice />;
  if (data === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (data === null || !row || !board) {
    return (
      <div className="narrow">
        <p className="hint">{t('nc.notFound')}</p>
        {!session && joinCode && <button className="btn primary" onClick={() => requireSignIn()}>{t('nc.signinToJoin')}</button>}
        <a href="/play/campaigns">← {t('nav.play.campaigns')}</a>
      </div>
    );
  }

  const turn = row.turn;
  const shownText = localizedCampaign(row, lang);
  const shown = replay !== null && snapshots[replay] ? boardAt(board, snapshots[replay].snapshot) : board;
  const w = winner(board, turn);

  const act = async (fn: () => Promise<unknown>, flashPlace?: number, color?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      const p = flashPlace !== undefined ? board.places.find((x) => x.id === flashPlace) : undefined;
      if (p) setFlashes([{ x: p.x, y: p.y, t: performance.now(), color: color ?? '#ffffff' }]);
    } catch (e) {
      setError(campaignError(e));
    }
    setBusy(false);
  };
  const onRecord = (camp: CampId, effect: Effect, target: string | null, amount: number | null, label: string | null, text: string | null) =>
    act(() => recordAction(id, camp, effect, target, amount, label, text), effect === 'take' || effect === 'fort' ? Number(target) : undefined,
      board.camps.find((c) => c.id === camp)?.color);
  const openInvite = async () => {
    const code = await inviteCode(id).catch(() => null);
    if (code) setInvite(`${location.origin}/play/campaign/${id}?join=${code}`);
  };
  const tabs: Tab[] = ['camps', 'actions', 'battles', 'cards', 'victory', 'players', ...(isMaster ? ['settings' as Tab] : [])];
  const editor = isMaster && replay === null ? onEdit : null;

  return (
    <div className="nc-page">
      <a href="/play/campaigns" className="small">← {t('nav.play.campaigns')}</a>
      <div className="page-head">
        <div>
          <h1>{shownText.title}</h1>
          <p className="lead">{[row.sector, t('nc.turn', { n: turn }), row.status === 'finished' ? t('nc.finished') : null].filter(Boolean).join(' · ')}</p>
          {shownText.description && <p className="nc-desc">{shownText.description}</p>}
          <RefChips links={board.refs ?? []} />
        </div>
        <div className="nc-camps-strip">
          {board.camps.map((c) => <span key={c.id} className="nc-chip" style={{ borderColor: c.color }}><Emblem camp={c} size={11} /> {c.name}</span>)}
        </div>
      </div>

      {!isMember && joinCode && <JoinCard board={board} signedIn={!!session} onJoin={(camp) => act(() => joinCampaign(id, joinCode, camp))} busy={busy} />}
      {!isMember && !joinCode && isOpen && row.is_public && row.status === 'active' && <JoinCard board={board} signedIn={!!session} onJoin={(camp) => act(() => joinOpenCampaign(id, camp))} busy={busy} />}
      {!isMember && !isOpen && !joinCode && <p className="hint nc-spectating"><Icon name="eye" size={14} /> {t('nc.spectating')}</p>}
      <CampaignFacts row={row} board={board} members={members.length} open={isOpen} battles={data.battles.length} turn={turn} />
      {isMaster && <p className="hint nc-save" role="status">{t(k(`nc.save.${saveState}`))}</p>}
      {error && <p className="error" role="alert">{t(k(`nc.error.${error}`))}</p>}

      <div className="nc-layout">
        <div className="nc-main">
          <NetworkBoard
            board={shown}
            onEdit={editor}
            title={shownText.title}
            subtitle={replay !== null ? t('nc.archive', { n: snapshots[replay]?.turn ?? 0 }) : myCamp ? t('nc.viewCamp', { camp: board.camps.find((c) => c.id === myCamp)?.name ?? '' }) : isMaster ? t('nc.viewMaster') : ''}
            isolatedLabel={t('nc.isolated')}
            winnerLabel={w && replay === null ? t('nc.winner', { camp: w.name }) : null}
            battlePlaces={battlePlaces}
            flashes={flashes}
            myCamp={myCamp}
            canPlan={isMaster || myCamp !== null}
            onPlanBattle={(p) => { setDraftPlace(p); setTab('battles'); }}
          />
          {snapshots.length > 1 && (
            <div className="nc-replay">
              <label htmlFor="nc-replay">{t('nc.replay')}</label>
              <input id="nc-replay" type="range" min={0} max={snapshots.length - 1} value={replay ?? snapshots.length - 1}
                onChange={(e) => setReplay(+e.target.value >= snapshots.length - 1 ? null : +e.target.value)} />
              <span>{replay === null ? t('nc.now', { n: turn }) : t('nc.afterTurn', { n: snapshots[replay].turn })}</span>
            </div>
          )}
          <section className="card">
            <h2>{t('nc.journal')}</h2>
            <Journal log={data.log} board={board} myCamp={myCamp} isMaster={isMaster} busy={busy}
              onContest={(l) => act(() => contestAction(l))} onResolve={(l, undo) => act(() => resolveContest(l, undo))} />
          </section>
        </div>
        <div className="nc-side">
          <div className="segmented nc-tabs" role="tablist">
            {tabs.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t(k(`nc.tab.${x}`))}</button>)}
          </div>
          {tab === 'camps' && <CampsPanel board={board} onEdit={editor} turn={turn} />}
          {tab === 'actions' && <ActionsPanel board={board} myCamp={myCamp} isMaster={isMaster} onRecord={onRecord} onEdit={editor} busy={busy || row.status === 'finished'} />}
          {tab === 'battles' && (
            <BattlesPanel board={board} battles={data.battles} myCamp={myCamp} isMaster={isMaster} draftPlace={draftPlace} busy={busy}
              onPlan={(p, title, date, a, b, note) => act(() => planBattle(id, p, title, date, a, b, note))}
              onResult={(b, winnerCamp) => act(() => recordBattle(b, winnerCamp), data.battles.find((x) => x.id === b)?.place_id, board.camps.find((c) => c.id === winnerCamp)?.color)}
              onCancel={(b) => act(() => cancelBattle(b))} />
          )}
          {tab === 'cards' && (
            <CardsPanel campaignId={id} title={shownText.title} board={board} members={members} myCamp={myCamp} isMaster={isMaster} me={me} log={data.log} onChanged={load} />
          )}
          {tab === 'victory' && <VictoryPanel board={board} onEdit={editor} turn={turn} />}
          {tab === 'players' && (
            <MembersPanel board={board} members={members} isMaster={isMaster} me={me} masterId={row.master_id} busy={busy} onInvite={openInvite}
              onSet={(u, camp, remove) => act(() => setMember(id, u, camp, remove))}
              onLeave={() => act(async () => { await leaveCampaign(id); navigate('play/campaigns'); })} />
          )}
          {tab === 'settings' && isMaster && <Settings row={row} board={board} version={version} onSaved={load} onError={setError} onEdit={onEdit} open={isOpen} />}
        </div>
      </div>
      {invite && <ShareSheet title={t('nc.inviteTitle')} text={t('nc.inviteText', { title: shownText.title })} url={invite} onClose={() => setInvite(null)} />}
    </div>
  );
}

function JoinCard({ board, signedIn, onJoin, busy }: { board: Board; signedIn: boolean; onJoin: (camp: CampId | null) => void; busy: boolean }) {
  const t = useT();
  const [camp, setCamp] = useState<CampId | ''>(board.camps[0]?.id ?? '');
  return (
    <section className="invite-banner">
      <strong>{t('nc.joinTitle')}</strong>
      {signedIn ? (
        <>
          <select className="select" value={camp} aria-label={t('nc.camp')} onChange={(e) => setCamp(e.target.value as CampId | '')}>
            {board.camps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="">{t('nc.spectator')}</option>
          </select>
          <button className="btn primary" disabled={busy} onClick={() => onJoin(camp || null)}>{t('nc.join')}</button>
        </>
      ) : (
        <button className="btn primary" onClick={() => requireSignIn()}>{t('nc.signinToJoin')}</button>
      )}
    </section>
  );
}

function Settings({ row, board, version, onSaved, onError, onEdit, open }: {
  row: CampaignRow; board: Board; version: React.MutableRefObject<number>; onSaved: () => void; onError: (e: string) => void; onEdit: (b: Board) => void; open: boolean;
}) {
  const t = useT();
  const [f, setF] = useState({ title: row.title, sector: row.sector ?? '', description: row.description ?? '', isPublic: row.is_public, finished: row.status === 'finished', open });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = async () => {
    try {
      version.current = await saveBoard(row.id, board, version.current, { title: f.title, sector: f.sector, description: f.description, isPublic: f.isPublic, status: f.finished ? 'finished' : 'active' });
      if (f.open !== open) await setCampaignOpen(row.id, f.open);
      onSaved();
    } catch (e) {
      onError(campaignError(e));
    }
  };
  return (
    <div className="nc-pane">
      <div className="card">
        <label className="field"><span>{t('nc.campaignTitle')}</span><input className="text-input" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field"><span>{t('nc.sector')}</span><input className="text-input" maxLength={80} value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} /></label>
        <label className="field"><span>{t('nc.description')}</span><textarea className="text-input" rows={3} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={f.isPublic} onChange={(e) => setF({ ...f, isPublic: e.target.checked })} /> {t('nc.public')}</label>
        <p className="hint">{t('nc.publicHint')}</p>
        <label className="check"><input type="checkbox" checked={f.open} disabled={!f.isPublic} onChange={(e) => setF({ ...f, open: e.target.checked })} /> {t('nc.open')}</label>
        <p className="hint">{t('nc.openHint')}</p>
        <label className="check"><input type="checkbox" checked={f.finished} onChange={(e) => setF({ ...f, finished: e.target.checked })} /> {t('nc.finishedLabel')}</label>
        <button className="btn primary" disabled={f.title.trim().length < 2} onClick={save}>{t('common.save')}</button>
      </div>
      <div className="card">
        <h3>{t('refs.title')}</h3>
        <RefLinksEditor links={board.refs ?? []} onChange={(refs) => onEdit({ ...board, refs })} hint={t('refs.campaignHint')}
          kinds={['narrative', 'rules', 'missions', 'boarding']} />
      </div>
      <div className="card">
        {!confirmDelete ? (
          <button className="btn danger-ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={15} /> {t('nc.delete')}</button>
        ) : (
          <div className="field-row wrap">
            <span>{t('nc.deleteConfirm')}</span>
            <button className="btn danger-ghost" onClick={async () => { try { await deleteCampaign(row.id); navigate('play/campaigns'); } catch (e) { onError(campaignError(e)); } }}>{t('nc.deleteYes')}</button>
            <button className="btn ghost" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Technical facts of a campaign, shown to everyone who can see it (players and spectators). */
export function CampaignFacts({ row, board, members, open, battles, turn }: { row: CampaignRow; board: Board; members: number; open: boolean; battles: number; turn: number }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const d = (x: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(x));
  return (
    <dl className="nc-facts">
      <div><dt>{t('nc.fact.status')}</dt><dd>{row.status === 'finished' ? t('nc.finished') : t('nc.fact.active')}</dd></div>
      <div><dt>{t('nc.fact.visibility')}</dt><dd>{t(row.is_public ? 'nc.fact.public' : 'nc.fact.private')} · {t(open ? 'nc.fact.open' : 'nc.fact.closed')}</dd></div>
      <div><dt>{t('nc.fact.turn')}</dt><dd>{turn}</dd></div>
      <div><dt>{t('nc.fact.players')}</dt><dd>{members} / 16</dd></div>
      <div><dt>{t('nc.fact.camps')}</dt><dd>{board.camps.length}</dd></div>
      <div><dt>{t('nc.fact.places')}</dt><dd>{board.places.length} · {t('nc.fact.routes', { n: board.routes.length })}</dd></div>
      <div><dt>{t('nc.fact.battles')}</dt><dd>{battles}</dd></div>
      <div><dt>{t('nc.fact.victory')}</dt><dd>{t(k(`nc.rule.${board.victory?.rule ?? 'capital'}`))}{board.victory?.n ? ` · ${board.victory.n}` : ''}</dd></div>
      <div><dt>{t('nc.fact.since')}</dt><dd>{d(row.created_at)}</dd></div>
      <div><dt>{t('nc.fact.updated')}</dt><dd>{d(row.updated_at)}</dd></div>
    </dl>
  );
}
