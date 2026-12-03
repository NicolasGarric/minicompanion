import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ShareSheet } from '../../core/ui/ShareSheet';
import { k, useT } from '../../core/i18n';
import { navigate } from '../../core/router';
import { requireSignIn, useSession } from '../../core/auth/session';
import { setPageMeta } from '../../core/seo';
import { Icon } from '../../core/ui/ui';
import { useHobby, type LocalDeck } from '../../paint/hobby/store';
import { useListContext } from '../components/ListBuilder';
import { cardsOf, remaining, scoreCard, shuffle, type MissionCard } from '../lib/missionDeck';
import { unitOf } from '../../paint/hobby/entries';
import {
  autoCp, backToTactical, CAPS, chooseFixed, clockOf, cycleObjective, discardFor, drawFor, fmtClock, MODES, newShared, newSide, nextPhaseClock, other, PHASES,
  prevPhase, primaries, ROUNDS, runClock, secondarySide, toScoreSheet, totals,
  type Mode, type Shared, type SideState, type UnitTrack, type Who,
} from '../lib/liveGame';
import {
  createLiveGame, deleteLiveGame, flushPending, joinLiveGame, listDecks, loadLiveGame, myLiveGames, myPick, pendingOf, pickDisposition, picksCount, saveShared, saveSide, watchLiveGame, whoAmI,
  type LiveGame, type StoredDeck,
} from '../lib/missionsApi';
import { createSheet } from '../lib/scoreSheetsApi';
import { CardView } from './MissionDecks';
import { useSheetNames } from './ScoreSheets';

/**
 * Live 40k game (/play/live, owner decisions 2026-12-03): each player on their own phone, synced
 * through the account. Setup (mission deck, attacker, first turn, secret force dispositions revealed
 * together, deployment, twist), then round by round and phase by phase: CP, primary and secondary VP,
 * secondary cards drawn (visible to both), stratagems of my list for the current phase; at the end the
 * game becomes a score sheet.
 */

export function LiveGames() {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [games, setGames] = useState<LiveGame[] | null>(null);
  const [decks, setDecks] = useState<StoredDeck[]>([]);
  const [f, setF] = useState({ title: '', mode: 'strike' as Mode, deck: '' });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setPageMeta({ title: t('live.title'), description: t('live.lead'), noindex: true }), [t]);
  useEffect(() => {
    if (!ready) return;
    if (!uid) {
      setGames([]);
      return;
    }
    myLiveGames().then(setGames, () => setGames([]));
    listDecks({ mine: uid, publicToo: true }).then(setDecks, () => setDecks([]));
  }, [ready, uid]);
  const create = async () => {
    if (!uid) return requireSignIn();
    setError(null);
    try {
      const deck = decks.find((d) => d.id === f.deck)?.deck;
      const id = await createLiveGame(f.title.trim() || t(k(`live.mode.${f.mode}`)), { ...newShared(f.mode), ...(deck ? { deck } : null) });
      navigate(`play/live/${id}`);
    } catch (e) {
      setError((e as { message?: string }).message ?? 'error');
    }
  };
  const join = async () => {
    if (!uid) return requireSignIn();
    setError(null);
    try {
      navigate(`play/live/${await joinLiveGame(code)}`);
    } catch (e) {
      const m = (e as { message?: string }).message ?? '';
      setError(m === 'session_full' ? t('live.full') : m === 'not_found' ? t('live.badCode') : m || 'error');
    }
  };
  return (
    <div className="narrow score-page">
      <div className="page-head">
        <div>
          <h1>{t('live.title')}</h1>
          <p className="lead">{t('live.lead')}</p>
        </div>
      </div>
      {!uid && ready && <p className="hint">{t('live.signIn')}</p>}
      <form className="card score-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h2>{t('live.new')}</h2>
        <div className="field-grid">
          <label className="field"><span>{t('score.title')}</span>
            <input className="text-input" value={f.title} maxLength={80} placeholder={t(k(`live.mode.${f.mode}`))} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="field"><span>{t('live.mode')}</span>
            <select className="select" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Mode })}>
              {(Object.keys(MODES) as Mode[]).map((m) => <option key={m} value={m}>{t(k(`live.mode.${m}`))}</option>)}
            </select></label>
          <label className="field"><span>{t('live.deck')}</span>
            <select className="select" value={f.deck} onChange={(e) => setF({ ...f, deck: e.target.value })}>
              <option value="">{t('live.noDeck')}</option>
              {decks.map((d) => <option key={d.id} value={d.id}>{d.deck.name}{d.owner_id !== uid ? ` (${t('missions.public')})` : ''}</option>)}
            </select></label>
        </div>
        <p className="hint small">{t('live.deckHint')} <a href="/play/missions">{t('missions.title')}</a></p>
        <button className="btn primary"><Icon name="plus" size={15} /> {t('live.create')}</button>
      </form>
      <form className="card score-new" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        <h2>{t('live.join')}</h2>
        <div className="field-row wrap">
          <input className="text-input live-code-input" value={code} maxLength={6} placeholder="ABC123" aria-label={t('live.code')} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="btn" disabled={code.trim().length < 6}>{t('live.joinBtn')}</button>
        </div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <section>
        <h2>{t('live.mine')}</h2>
        {games === null ? <span className="spinner" /> : games.length === 0 ? <p className="hint">{t('live.none')}</p> : (
          <ul className="score-list">
            {games.map((g) => (
              <li key={g.id}>
                <a className="card score-item" href={`/play/live/${g.id}`}>
                  <strong>{g.title}</strong>
                  <small className="muted">
                    {t(k(`live.mode.${g.shared.mode}`))} · {g.shared.done ? t('live.over') : g.shared.started ? t('live.roundN', { n: g.shared.round }) : t('live.setup')}
                    {!g.guest_id ? ` · ${t('live.waitingCode', { code: g.code })}` : ''}
                  </small>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const LIST_KEY = (id: string) => `cf.live.list.${id}`;
const joinUrl = (code: string) => `${location.origin}/play/live/join/${code}`;

/** /play/live/join/:code: the invitation link (or QR code) joins the game, after signing in if needed. */
export function LiveGameJoin({ code }: { code: string }) {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setPageMeta({ title: t('live.join'), noindex: true }), [t]);
  useEffect(() => {
    if (!ready) return;
    if (!uid) {
      requireSignIn();
      return;
    }
    joinLiveGame(code).then((id) => navigate(`play/live/${id}`, { replace: true }), (e) => {
      const m = (e as { message?: string }).message ?? '';
      setError(m === 'session_full' ? t('live.full') : m === 'not_found' ? t('live.badCode') : m || 'error');
    });
  }, [ready, uid, code, t]);
  return (
    <div className="narrow score-page">
      <h1>{t('live.join')}</h1>
      {error ? <p className="error" role="alert">{error}</p> : <p className="hint"><span className="spinner" /> {t('live.joining', { code: code.toUpperCase() })}</p>}
      <a href="/play/live">← {t('live.title')}</a>
    </div>
  );
}

/** The invitation shown to the opponent: code, link and QR code to scan across the table. */
function Invite({ code, title }: { code: string; title: string }) {
  const t = useT();
  const [qr, setQr] = useState('');
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = joinUrl(code);
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#1d2a5b', light: '#fffaf0' } }).then(setQr, () => setQr(''));
  }, [url]);
  return (
    <section className="card live-invite">
      <div className="live-invite-text">
        <h2>{t('live.inviteTitle')}</h2>
        <p className="hint small">{t('live.inviteHint')}</p>
        <p className="live-code"><span>{t('live.code')}</span> <b className="live-code-big">{code}</b></p>
        <div className="field-row wrap">
          <button type="button" className="btn primary" onClick={() => setSharing(true)}><Icon name="share" size={15} /> {t('live.share')}</button>
          <button type="button" className="btn" onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}><Icon name="link" size={15} /> {copied ? t('live.copied') : t('live.copyLink')}</button>
        </div>
        <input className="text-input" readOnly value={url} aria-label={t('live.copyLink')} onFocus={(e) => e.currentTarget.select()} />
      </div>
      {qr && <img className="live-qr" src={qr} alt={t('live.qrAlt')} width={160} height={160} />}
      {sharing && <ShareSheet title={t('live.inviteTitle')} text={t('live.inviteText', { title })} url={url} onClose={() => setSharing(false)} />}
    </section>
  );
}

export function LiveGamePage({ id }: { id: string }) {
  const t = useT();
  const names = useSheetNames();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const myName = useSession((s) => s.profile?.display_name ?? '');
  const [game, setGame] = useState<LiveGame | null | undefined>(undefined);
  const [sides, setSides] = useState<Record<string, SideState>>({});
  const [decks, setDecks] = useState<StoredDeck[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [picks, setPicks] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<number | null>(null);
  const mineRef = useRef<SideState | null>(null);
  const undo = useRef<SideState[]>([]);
  const [offline, setOffline] = useState(false);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      // What waited offline goes first, so the server copy is not older than the device's
      if (pendingOf(id)) await flushPending(id);
      const r = await loadLiveGame(id);
      if (!r) return setGame(null);
      setOffline(!!r.offline || !!pendingOf(id));
      // While changes wait to be sent, the device's copy is the latest: keep it
      if (pendingOf(id)?.shared) r.game.shared = pendingOf(id)!.shared!;
      setGame(r.game);
      // Keep my side as typed while a save is pending (the server copy may be older)
      setSides((old) => (uid && (pending.current || pendingOf(id)?.side) && (old[uid] || pendingOf(id)?.side) ? { ...r.sides, [uid]: old[uid] ?? pendingOf(id)!.side! } : r.sides));
      if (!r.game.shared.revealed) {
        setPicks(await picksCount(id));
        setPick(await myPick(id));
      }
    } catch {
      setGame(null);
    }
  }, [id, uid]);
  useEffect(() => {
    if (!ready) return;
    if (!uid) {
      requireSignIn();
      return;
    }
    void load();
    listDecks({ mine: uid, publicToo: true }).then(setDecks, () => setDecks([]));
    const stop = watchLiveGame(id, () => void load());
    const poll = window.setInterval(() => void load(), 15000);
    const back = () => void load();
    const gone = () => setOffline(true);
    window.addEventListener('online', back);
    window.addEventListener('offline', gone);
    return () => {
      stop();
      window.clearInterval(poll);
      window.removeEventListener('online', back);
      window.removeEventListener('offline', gone);
    };
  }, [id, ready, uid, load]);
  // The chess clock ticks every second while it runs
  const running = !!game?.shared.clock?.running;
  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(iv);
  }, [running]);
  // +1 CP at the start of each command phase (each player adds it to their own side)
  useEffect(() => {
    if (!game || !uid) return;
    const mineNow = sides[uid];
    if (!mineNow) return;
    const next = autoCp(game.shared, mineNow);
    if (next) {
      setSides((x) => ({ ...x, [uid]: next }));
      void saveSide(id, next).then((r) => r === 'queued' && setOffline(true), () => undefined);
    }
  }, [game, sides, uid, id]);
  useEffect(() => setPageMeta({ title: game?.title ?? t('live.title'), noindex: true }), [game?.title, t]);

  if (game === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (!game || !uid) return <div className="narrow"><p className="hint">{t('live.notFound')}</p><a href="/play/live">← {t('live.title')}</a></div>;
  const me = whoAmI(game, uid) as Who;
  const s = game.shared;
  const idOf = (w: Who) => (w === 'host' ? game.host_id : game.guest_id);
  const sideOf = (w: Who): SideState => sides[idOf(w) ?? ''] ?? newSide(w === me ? myName : t('live.opponent'));
  const mine = sideOf(me);
  mineRef.current = mine;
  const opp = sideOf(other(me));
  const deck = s.deck;

  const setShared = (next: Shared) => {
    setGame({ ...game, shared: next });
    saveShared(id, next).then((r) => setOffline(r === 'queued'), () => setError(t('score.saveError')));
  };
  const setMine = (next: SideState, fromUndo = false) => {
    if (!fromUndo) undo.current = [...undo.current.slice(-19), mine];
    setSides((x) => ({ ...x, [uid]: next }));
    if (pending.current) window.clearTimeout(pending.current);
    pending.current = window.setTimeout(() => {
      pending.current = null;
      saveSide(id, next).then((r) => setOffline(r === 'queued'), () => setError(t('score.saveError')));
    }, 600);
  };
  const undoLast = () => {
    const prev = undo.current.pop();
    if (prev) setMine(prev, true);
  };
  const now = Date.now();
  const nameOf = (w: Who) => sideOf(w).name || (w === me ? myName : t('live.opponent'));
  const p = primaries(s);
  const r = s.round - 1;

  return (
    <div className="narrow score-page live-page">
      <a href="/play/live" className="small">← {t('live.title')}</a>
      <div className="page-head">
        <div>
          <h1>{game.title}</h1>
          <p className="muted small">{t(k(`live.mode.${s.mode}`))}{MODES[s.mode].points ? ` · ${MODES[s.mode].points} pts` : ''}{deck ? ` · ${deck.name}` : ''}</p>
        </div>
      </div>
      {!game.guest_id && <Invite code={game.code} title={game.title} />}
      {offline && <p className="notice small live-offline" role="status"><Icon name="bell" size={14} /> {t('live.offline')}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {/* Score banner */}
      <div className="score-series">
        <div className="score-side"><strong>{nameOf('host')}</strong><b className="score-wins">{totals(sideOf('host')).total}</b></div>
        <div className="score-mid">
          {s.done ? <span>{t('live.over')}</span> : s.started ? (
            <>
              <small>{t('live.roundN', { n: s.round })} / {ROUNDS}</small>
              <span>{t('live.turnOf', { name: nameOf(s.turn) })}</span>
              <small className="muted">{t(k(`live.phase.${s.phase}`))}</small>
            </>
          ) : <span>{t('live.setup')}</span>}
        </div>
        <div className="score-side right"><b className="score-wins">{totals(sideOf('guest')).total}</b><strong>{game.guest_id ? nameOf('guest') : '…'}</strong></div>
      </div>

      {!s.started && (
        <section className="card live-setup">
          <h2>{t('live.setup')}</h2>
          <label className="field"><span>{t('live.myName')}</span>
            <input className="text-input" value={mine.name} maxLength={40} onChange={(e) => setMine({ ...mine, name: e.target.value })} /></label>
          {me === 'host' && (
            <div className="field-grid">
              <label className="field"><span>{t('live.deck')}</span>
                <select className="select" value={decks.find((d) => d.deck.name === deck?.name)?.id ?? ''} onChange={(e) => {
                  const d = decks.find((x) => x.id === e.target.value)?.deck;
                  setShared({ ...s, deck: d, revealed: undefined, deployment: undefined, twist: undefined });
                }}>
                  <option value="">{t('live.noDeck')}</option>
                  {decks.map((d) => <option key={d.id} value={d.id}>{d.deck.name}</option>)}
                </select></label>
              <label className="field"><span>{t('live.attacker')}</span>
                <select className="select" value={s.attacker} onChange={(e) => setShared({ ...s, attacker: e.target.value as Who })}>
                  <option value="host">{nameOf('host')}</option><option value="guest">{nameOf('guest')}</option>
                </select></label>
              <label className="field"><span>{t('live.first')}</span>
                <select className="select" value={s.first} onChange={(e) => setShared({ ...s, first: e.target.value as Who, turn: e.target.value as Who })}>
                  <option value="host">{nameOf('host')}</option><option value="guest">{nameOf('guest')}</option>
                </select></label>
            </div>
          )}
          {me === 'host' && (
            <div className="field-row wrap live-options">
              <label className="check"><input type="checkbox" checked={!!s.cpAuto} onChange={(e) => setShared({ ...s, cpAuto: e.target.checked || undefined })} /> {t('live.opt.cpAuto')}</label>
              <label className="check"><input type="checkbox" checked={!!s.discardCp} onChange={(e) => setShared({ ...s, discardCp: e.target.checked || undefined })} /> {t('live.opt.discardCp')}</label>
              <label className="field"><span>{t('live.opt.objectives')}</span>
                <select className="select" value={(s.objectives ?? []).length || 5} onChange={(e) => setShared({ ...s, objectives: Array(Number(e.target.value)).fill(null) })}>
                  {[4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                </select></label>
            </div>
          )}
          {deck && cardsOf(deck, 'secondary').some((c) => c.fixed) && (
            <div className="field-row wrap">
              <span className="small">{t('live.secMode')}</span>
              <div className="segmented view-switch">
                <button type="button" className={!mine.sec.fixed ? 'on' : ''} onClick={() => setMine(backToTactical(mine))}>{t('live.secTactical')}</button>
                <button type="button" className={mine.sec.fixed ? 'on' : ''} onClick={() => setMine(chooseFixed(mine, cardsOf(deck, 'secondary').filter((c) => c.fixed).slice(0, 2).map((c) => c.id)))}>{t('live.secFixed')}</button>
              </div>
              {mine.sec.fixed && [0, 1].map((i) => (
                <select key={i} className="select" aria-label={t('live.secFixed')} value={mine.sec.fixed?.[i] ?? ''} onChange={(e) => {
                  const ids = [...(mine.sec.fixed ?? [])];
                  ids[i] = e.target.value;
                  setMine(chooseFixed(mine, ids.filter(Boolean)));
                }}>
                  {cardsOf(deck, 'secondary').filter((c) => c.fixed).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ))}
            </div>
          )}
          {deck && cardsOf(deck, 'disposition').length > 0 && !s.revealed && (
            <div className="live-pick">
              <h3>{t('live.disposition')}</h3>
              <p className="hint small">{t('live.dispositionHint')}</p>
              <div className="field-row wrap">
                <select className="select" value={pick ?? ''} onChange={(e) => setPick(e.target.value || null)} disabled={!game.guest_id}>
                  <option value="">—</option>
                  {cardsOf(deck, 'disposition').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <button type="button" className="btn small" disabled={!pick || !game.guest_id} onClick={async () => {
                  try {
                    if (pick && (await pickDisposition(id, pick))) await load();
                    else setPicks(await picksCount(id));
                  } catch (e) {
                    setError((e as { message?: string }).message ?? 'error');
                  }
                }}>{t('live.lockIn')}</button>
              </div>
              <p className="small muted">{picks >= 2 ? t('live.revealing') : picks === 1 ? t('live.onePicked') : t('live.nonePicked')}</p>
            </div>
          )}
          {deck && (
            <div className="field-grid">
              {(['deployment', 'twist'] as const).map((kind) => cardsOf(deck, kind).length > 0 && (
                <label key={kind} className="field"><span>{t(k(`missions.kind.${kind}`))}</span>
                  <div className="field-row">
                    <select className="select" value={s[kind] ?? ''} onChange={(e) => setShared({ ...s, [kind]: e.target.value || undefined })}>
                      <option value="">—</option>
                      {cardsOf(deck, kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button type="button" className="btn small ghost" onClick={() => {
                      const list = cardsOf(deck, kind);
                      setShared({ ...s, [kind]: shuffle(list, Date.now())[0]?.id });
                    }}>{t('live.random')}</button>
                  </div>
                </label>
              ))}
            </div>
          )}
          <MyListPicker gameId={id} side={mine} onChange={setMine} />
          <button type="button" className="btn primary" disabled={!game.guest_id} onClick={() => setShared({ ...s, started: true, round: 1, phase: 'command', turn: s.first })}>
            {t('live.start')}
          </button>
          {!game.guest_id && <p className="hint small">{t('live.waitOpponent')}</p>}
        </section>
      )}

      {(p || s.deployment || s.twist) && (
        <details className="card live-mission" open={!s.started}>
          <summary>{t('live.mission')}</summary>
          <div className="mission-cards">
            {p?.host && <div><small className="muted">{nameOf('host')}</small><CardView card={p.host} deck={deck} /></div>}
            {p?.guest && <div><small className="muted">{nameOf('guest')}</small><CardView card={p.guest} deck={deck} /></div>}
            {[s.deployment, s.twist].map((cid) => deck?.cards.find((c) => c.id === cid)).filter((c): c is MissionCard => !!c).map((c) => <CardView key={c.id} card={c} deck={deck} />)}
          </div>
        </details>
      )}

      {s.started && (
        <>
          <div className="card live-phase">
            <div className="live-phases">
              {PHASES.map((ph) => <span key={ph} className={ph === s.phase ? 'on' : ''}>{t(k(`live.phase.${ph}`))}</span>)}
            </div>
            <div className="field-row wrap">
              <button type="button" className="btn small ghost" onClick={() => setShared(prevPhase(s))}>← {t('live.back')}</button>
              {!s.done && <button type="button" className="btn primary" onClick={() => setShared(nextPhaseClock(s, Date.now()))}>{t('live.nextPhase')} →</button>}
              <button type="button" className="btn small ghost" disabled={!undo.current.length} onClick={undoLast}><Icon name="undo" size={14} /> {t('live.undo')}</button>
            </div>
            <div className="live-clock" role="group" aria-label={t('live.clock')}>
              {(['host', 'guest'] as const).map((w) => (
                <button key={w} type="button" className={`live-clock-side ${s.clock?.running === w ? 'on' : ''}`} onClick={() => setShared(runClock(s, s.clock?.running === w ? null : w, Date.now()))}>
                  <small>{nameOf(w)}</small>
                  <b>{fmtClock(clockOf(s, w, now))}</b>
                </button>
              ))}
            </div>
            <div className="live-objectives" role="group" aria-label={t('live.objectives')}>
              <small className="muted">{t('live.objectives')}</small>
              {(s.objectives ?? Array(5).fill(null)).map((o, i) => (
                <button key={i} type="button" className={`live-obj ${o ?? 'none'}`} title={o ? nameOf(o) : t('live.objNone')} aria-label={`${i + 1} · ${o ? nameOf(o) : t('live.objNone')}`} onClick={() => setShared(cycleObjective(s, i))}>
                  {i + 1}
                </button>
              ))}
              <small className="muted">{t('live.objHeld', { a: nameOf('host'), n: (s.objectives ?? []).filter((x) => x === 'host').length, b: nameOf('guest'), m: (s.objectives ?? []).filter((x) => x === 'guest').length })}</small>
            </div>
          </div>

          <section className="card live-me">
            <h2>{nameOf(me)} <small className="muted">({t(k(`missions.side.${secondarySide(s, me)}`))})</small></h2>
            <div className="field-row wrap live-cp">
              <span>{t('live.cp')}</span>
              <button type="button" className="btn small ghost" onClick={() => setMine({ ...mine, cp: Math.max(0, mine.cp - 1) })}>−</button>
              <b className="live-big">{mine.cp}</b>
              <button type="button" className="btn small ghost" onClick={() => setMine({ ...mine, cp: mine.cp + 1 })}>+</button>
            </div>
            <div className="field-grid">
              {(['primary', 'secondary'] as const).map((cat) => (
                <label key={cat} className="field"><span>{t(k(`score.cat.${cat}`))} · {t('live.roundN', { n: s.round })}</span>
                  <input className="num-input" type="number" inputMode="numeric" min={0} value={mine[cat][r] || ''} placeholder="0"
                    onChange={(e) => setMine({ ...mine, [cat]: mine[cat].map((v, i) => (i === r ? Math.max(0, Math.round(Number(e.target.value) || 0)) : v)) })} /></label>
              ))}
              <label className="field"><span>{t('score.cat.bonus')}</span>
                <input className="num-input" type="number" min={0} max={CAPS.bonus} value={mine.bonus || ''} placeholder="0" onChange={(e) => setMine({ ...mine, bonus: Math.min(CAPS.bonus, Math.max(0, Number(e.target.value) || 0)) })} /></label>
            </div>
            {deck && cardsOf(deck, 'secondary').length > 0 && (
              <Secondaries side={mine} who={me} shared={s} editable onChange={setMine} />
            )}
          </section>

          <section className="card live-opp">
            <h2>{nameOf(other(me))} <small className="muted">{t('live.cp')} {opp.cp}</small></h2>
            {deck && opp.sec.hand.length > 0 && <Secondaries side={opp} who={other(me)} shared={s} />}
          </section>

          <UnitsTracker mine={mine} opp={opp} oppName={nameOf(other(me))} onChange={setMine} />
          <RoundsTable shared={s} host={sideOf('host')} guest={sideOf('guest')} names={[nameOf('host'), nameOf('guest')]} />
          <Stratagems gameId={id} phase={s.phase} />
        </>
      )}

      <div className="field-row wrap">
        {s.started && (
          <button type="button" className="btn" onClick={async () => {
            const sheet = toScoreSheet(s, { ...sideOf('host'), name: nameOf('host') }, { ...sideOf('guest'), name: nameOf('guest') }, game.title, names);
            if (!s.done) setShared({ ...s, done: true });
            navigate(`play/score/${await createSheet(sheet, { signedIn: true })}`);
          }}><Icon name="check" size={15} /> {t('live.toSheet')}</button>
        )}
        {me === 'host' && (
          <button type="button" className="btn small danger-ghost" onClick={async () => { if (confirm(t('live.deleteConfirm'))) { await deleteLiveGame(id); navigate('play/live'); } }}>
            <Icon name="trash" size={14} /> {t('common.delete')}
          </button>
        )}
      </div>
    </div>
  );
}

/** Secondary cards in hand (both players see them); the owner draws, scores and discards. */
function Secondaries({ side, who, shared, editable, onChange }: { side: SideState; who: Who; shared: Shared; editable?: boolean; onChange?: (s: SideState) => void }) {
  const t = useT();
  const deck = shared.deck!;
  const card = (cid: string) => deck.cards.find((c) => c.id === cid);
  const left = remaining(deck, secondarySide(shared, who), side.sec);
  return (
    <div className="live-secondaries">
      <div className="field-row wrap">
        <strong>{t('live.secondaries')}</strong>
        <small className="muted">{t('live.left', { n: left })} · {t('live.scored', { n: side.sec.scored.length })}</small>
        {side.sec.fixed && <span className="tag">{t('live.secFixed')}</span>}
        {editable && !side.sec.fixed && side.sec.hand.length < 2 && left > 0 && (
          <button type="button" className="btn small" onClick={() => onChange?.(drawFor(shared, who, side))}><Icon name="plus" size={13} /> {t('live.draw')}</button>
        )}
      </div>
      <div className="mission-cards">
        {side.sec.hand.map((cid) => {
          const c = card(cid);
          if (!c) return null;
          return (
            <div key={cid} className="card mission-card">
              <CardView card={c} deck={deck} />
              {editable && !side.sec.fixed && (
                <div className="field-row wrap">
                  <button type="button" className="btn small" onClick={() => onChange?.({ ...side, sec: scoreCard(side.sec, cid) })}>{t('live.achieved')}</button>
                  <button type="button" className="btn small ghost" onClick={() => onChange?.(discardFor(shared, side, cid))}>{t('live.discard')}{shared.discardCp ? ` (${t('live.plusCp')})` : ''}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Units of my list (wounds lost, destroyed) and the opponent's, as they mark them. */
function UnitsTracker({ mine, opp, oppName, onChange }: { mine: SideState; opp: SideState; oppName: string; onChange: (s: SideState) => void }) {
  const t = useT();
  if (!mine.units?.length && !opp.units?.length) return null;
  const set = (k: string, patch: Partial<UnitTrack>) => onChange({ ...mine, units: (mine.units ?? []).map((u) => (u.k === k ? { ...u, ...patch } : u)) });
  const alive = (l: UnitTrack[] = []) => l.filter((u) => !u.dead).length;
  return (
    <details className="card live-units" open>
      <summary>{t('live.units')} · {alive(mine.units)}/{mine.units?.length ?? 0}{opp.units?.length ? ` · ${oppName} ${alive(opp.units)}/${opp.units.length}` : ''}</summary>
      {!!mine.units?.length && (
        <ul className="live-unit-list">
          {mine.units.map((u) => (
            <li key={u.k} className={u.dead ? 'dead' : ''}>
              <span className="live-unit-name">{u.name}</span>
              <span className="live-unit-w">
                <button type="button" className="btn small ghost" aria-label={t('live.woundMinus')} disabled={u.dead || u.lost <= 0} onClick={() => set(u.k, { lost: u.lost - 1 })}>−</button>
                <b>{u.lost}</b>{u.w ? <small>/{u.w}</small> : null}
                <button type="button" className="btn small ghost" aria-label={t('live.woundPlus')} disabled={u.dead} onClick={() => set(u.k, { lost: u.lost + 1 })}>+</button>
              </span>
              <label className="check small"><input type="checkbox" checked={!!u.dead} onChange={(e) => set(u.k, { dead: e.target.checked || undefined })} /> {t('live.destroyed')}</label>
            </li>
          ))}
        </ul>
      )}
      {!!opp.units?.length && (
        <>
          <h3>{oppName}</h3>
          <ul className="live-unit-list opp">
            {opp.units.map((u) => <li key={u.k} className={u.dead ? 'dead' : ''}><span className="live-unit-name">{u.name}</span><small>{u.dead ? t('live.destroyed') : u.lost ? `−${u.lost}` : ''}</small></li>)}
          </ul>
        </>
      )}
    </details>
  );
}

/** Points of both players round by round. */
function RoundsTable({ shared, host, guest, names }: { shared: Shared; host: SideState; guest: SideState; names: [string, string] }) {
  const t = useT();
  return (
    <div className="score-grid-wrap">
      <table className="score-grid">
        <thead>
          <tr><th rowSpan={2}>{t('score.roundShort')}</th><th colSpan={2} className="pa">{names[0]}</th><th colSpan={2} className="pb">{names[1]}</th></tr>
          <tr><th className="pa">{t('score.cat.primary')}</th><th className="pa">{t('score.cat.secondary')}</th><th className="pb">{t('score.cat.primary')}</th><th className="pb">{t('score.cat.secondary')}</th></tr>
        </thead>
        <tbody>
          {Array.from({ length: ROUNDS }, (_, i) => (
            <tr key={i} className={i === shared.round - 1 ? 'now' : ''}>
              <th scope="row">{i + 1}</th>
              <td>{host.primary[i]}</td><td>{host.secondary[i]}</td><td>{guest.primary[i]}</td><td>{guest.secondary[i]}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('score.total')}</th>
            <td>{totals(host).primary}</td><td>{totals(host).secondary}</td><td>{totals(guest).primary}</td><td>{totals(guest).secondary}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** The list I play (kept on this device; its name is shared). */
function MyListPicker({ gameId, side, onChange }: { gameId: string; side: SideState; onChange: (s: SideState) => void }) {
  const t = useT();
  const decks = useHobby((h) => h.decks);
  const armies = useHobby((h) => h.armies);
  // The units of a list with their wounds (row "W" / "PV" of the card), to follow them during the game
  const unitsOf = (d: LocalDeck | undefined): UnitTrack[] => {
    if (!d) return [];
    const all = armies.flatMap((a) => a.units);
    return d.groups.flat().map((key) => {
      const u = all.find((x) => x.id === unitOf(key, d.entries));
      const wRow = u?.info?.find((r) => /^(w|pv|wounds)$/i.test(r.l.trim()) && /^\d+$/.test(String(r.v).trim()));
      return u ? { k: key, name: u.name, w: wRow ? Number(String(wRow.v).trim()) : 0, lost: 0 } : null;
    }).filter((x): x is UnitTrack => !!x).slice(0, 60);
  };
  const [listId, setListId] = useState(() => {
    try {
      return localStorage.getItem(LIST_KEY(gameId)) ?? '';
    } catch {
      return '';
    }
  });
  return (
    <label className="field"><span>{t('live.myList')}</span>
      <select className="select" value={listId} onChange={(e) => {
        setListId(e.target.value);
        try {
          localStorage.setItem(LIST_KEY(gameId), e.target.value);
        } catch {
          /* kept for this visit */
        }
        const d = decks.find((x) => x.id === e.target.value);
        onChange({ ...side, list: d?.name, units: unitsOf(d) });
      }}>
        <option value="">—</option>
        {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select></label>
  );
}

/** Stratagems of my list's detachments usable in the current phase. */
function Stratagems({ gameId, phase }: { gameId: string; phase: string }) {
  const decks = useHobby((h) => h.decks);
  const listId = (() => {
    try {
      return localStorage.getItem(LIST_KEY(gameId)) ?? '';
    } catch {
      return '';
    }
  })();
  const deck = decks.find((d) => d.id === listId);
  if (!deck) return null;
  return <StratagemList deck={deck} phase={phase} />;
}

function StratagemList({ deck, phase }: { deck: LocalDeck; phase: string }) {
  const t = useT();
  const armies = useHobby((h) => h.armies);
  const ctx = useListContext(deck, armies);
  const list = useMemo(() => ctx.stratagems.filter((st) => {
    const ph = (st.phases ?? []).join(' ').toLowerCase();
    return !ph || ph.includes(phase) || ph.includes('any');
  }), [ctx.stratagems, phase]);
  if (!ctx.stratagems.length) return null;
  return (
    <details className="card live-strats" open>
      <summary>{t('live.stratagems', { n: list.length })} · {t(k(`live.phase.${phase}`))}</summary>
      <ul className="live-strat-list">
        {list.map((st) => (
          <li key={st.name}>
            <strong>{st.name}</strong> {st.cp && <span className="tag">{st.cp}</span>} {st.turn && <small className="muted">{st.turn}</small>}
            {st.when && <p className="small"><b>{t('live.when')}</b> {st.when}</p>}
            {st.target && <p className="small"><b>{t('live.target')}</b> {st.target}</p>}
            {st.effect && <p className="small"><b>{t('live.effect')}</b> {st.effect}</p>}
            {!st.when && !st.effect && st.text && <p className="small">{st.text}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
