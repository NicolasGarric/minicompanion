import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { k, useLang, useT } from '../../core/i18n';
import { ShareSheet } from '../../core/ui/ShareSheet';
import { colosseumContent } from '../data/colosseum';
import { navigate } from '../../core/router';
import { requireSignIn, useSession } from '../../core/auth/session';
import { setPageMeta } from '../../core/seo';
import { Icon, IconButton } from '../../core/ui/ui';
import {
  CARD_KINDS, cardsFromText, cardsOf, cleanDeck, deckProblems, duplicateCard, matrix, mergeDecks, moveCard, newCardId, searchCards, starterDeck,
  type CardKind, type MissionCard, type MissionDeck,
} from '../lib/missionDeck';
import { createDeck, deleteDeck, getDeck, listDecks, saveDeck, type StoredDeck } from '../lib/missionsApi';

/**
 * Mission decks (/play/missions, owner decision 2026-12-03): every player builds decks of mission
 * cards working like Chapter Approved (force dispositions, primaries by pair of dispositions,
 * attacker / defender secondaries, deployments, twists, free card types), private or public, used by
 * live games. A deck file (the private agent's, or an exported one) can be imported.
 */

/** Reads a deck file chosen by the player. */
async function readDeckFile(file: File): Promise<MissionDeck> {
  const text = await file.text();
  return cleanDeck(JSON.parse(text));
}

export function MissionDecks() {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [mine, setMine] = useState<StoredDeck[] | null>(null);
  const [others, setOthers] = useState<StoredDeck[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setPageMeta({ title: t('missions.title'), description: t('missions.lead') }), [t]);
  useEffect(() => {
    if (!ready) return;
    if (uid) listDecks({ mine: uid }).then(setMine, () => setMine([]));
    else setMine([]);
    listDecks({}).then((l) => setOthers(l.filter((d) => d.owner_id !== uid)), () => setOthers([]));
  }, [ready, uid]);
  const make = async (deck: MissionDeck) => {
    if (!uid) return requireSignIn();
    setError(null);
    try {
      navigate(`play/missions/${await createDeck(deck)}`);
    } catch (e) {
      setError((e as { message?: string }).message ?? 'error');
    }
  };
  const lang = useLang((x) => x.lang);
  // A ready deck for King of the Colosseum: its twists (in our words) and its deployment
  const colosseumDeck = (): MissionDeck => {
    const c = colosseumContent(lang);
    return {
      v: 1, name: t('colo.title'), source: 'https://playontabletop.com/kotc/',
      cards: [
        { id: newCardId(), kind: 'deployment', name: t('colo.deckDeploy'), text: c.sections.find((x) => /deploy|déploi/i.test(x.title))?.items.join('\n') ?? '' },
        ...c.twists.map(([name, text], i) => ({ id: `${newCardId()}${i}`, kind: 'twist' as const, name, text })),
      ],
    };
  };
  const starter = () => make(starterDeck(t('missions.newName'), {
    disposition: t('missions.kind.disposition'), primary: t('missions.kind.primary'), secondary: t('missions.kind.secondary'),
    deployment: t('missions.kind.deployment'), twist: t('missions.kind.twist'),
  }));
  const item = (d: StoredDeck) => (
    <li key={d.id}>
      <a className="card score-item" href={`/play/missions/${d.id}`}>
        <strong>{d.deck.name}</strong>
        <small className="muted">
          {CARD_KINDS.map((kind) => cardsOf(d.deck, kind).length ? `${cardsOf(d.deck, kind).length} ${t(k(`missions.kind.${kind}`))}` : '').filter(Boolean).join(' · ')}
          {d.is_public ? ` · ${t('missions.public')}` : ''}
        </small>
      </a>
    </li>
  );
  return (
    <div className="narrow score-page">
      <div className="page-head">
        <div>
          <h1>{t('missions.title')}</h1>
          <p className="lead">{t('missions.lead')}</p>
        </div>
      </div>
      <div className="field-row wrap">
        <button type="button" className="btn primary" onClick={starter}><Icon name="plus" size={15} /> {t('missions.new')}</button>
        <button type="button" className="btn ghost" onClick={() => (uid ? fileRef.current?.click() : requireSignIn())}><Icon name="upload" size={15} /> {t('missions.import')}</button>
        <button type="button" className="btn ghost" onClick={() => make(colosseumDeck())}><Icon name="target" size={15} /> {t('missions.colosseumDeck')}</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            await make(await readDeckFile(f));
          } catch {
            setError(t('missions.importError'));
          }
        }} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <section>
        <h2>{t('missions.mine')}</h2>
        {mine === null ? <span className="spinner" /> : mine.length ? <ul className="score-list">{mine.map(item)}</ul> : <p className="hint">{uid ? t('missions.none') : t('missions.signIn')}</p>}
      </section>
      {others.length > 0 && (
        <section>
          <h2>{t('missions.community')}</h2>
          <ul className="score-list">{others.map(item)}</ul>
        </section>
      )}
    </div>
  );
}

/** /play/missions/:id: the deck editor (owner) or reader (public deck). */
export function MissionDeckPage({ id }: { id: string }) {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [stored, setStored] = useState<StoredDeck | null | undefined>(undefined);
  const [deck, setDeck] = useState<MissionDeck | null>(null);
  const [isPublic, setPublic] = useState(false);
  const [tab, setTab] = useState<CardKind | 'matrix'>('disposition');
  const [saved, setSaved] = useState<'saving' | 'saved' | 'error' | null>(null);
  const [q, setQ] = useState('');
  const [paste, setPaste] = useState('');
  const [others, setOthers] = useState<StoredDeck[]>([]);
  const [mergeId, setMergeId] = useState('');
  const [sharing, setSharing] = useState(false);
  const [qr, setQr] = useState('');
  const timer = useRef<number | null>(null);
  const shareUrl = `${location.origin}/play/missions/${id}`;
  useEffect(() => {
    void QRCode.toDataURL(shareUrl, { margin: 1, width: 280, color: { dark: '#1d2a5b', light: '#fffaf0' } }).then(setQr, () => setQr(''));
  }, [shareUrl]);
  useEffect(() => {
    if (!ready || !uid) return;
    listDecks({ mine: uid, publicToo: true }).then((l) => setOthers(l.filter((d) => d.id !== id)), () => setOthers([]));
  }, [ready, uid, id]);
  useEffect(() => {
    if (!ready) return;
    getDeck(id).then((d) => {
      setStored(d);
      if (d) {
        setDeck(d.deck);
        setPublic(d.is_public);
      }
    }, () => setStored(null));
  }, [id, ready]);
  useEffect(() => setPageMeta({ title: deck?.name ?? t('missions.title'), noindex: true }), [deck?.name, t]);
  if (stored === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (!stored || !deck) return <div className="narrow"><p className="hint">{t('missions.notFound')}</p><a href="/play/missions">← {t('missions.title')}</a></div>;
  const canEdit = stored.owner_id === uid;
  const update = (next: MissionDeck, pub = isPublic) => {
    setDeck(next);
    setPublic(pub);
    if (!canEdit) return;
    setSaved('saving');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => saveDeck(id, next, pub).then(() => setSaved('saved'), () => setSaved('error')), 800);
  };
  const setCard = (cid: string, patch: Partial<MissionCard>) => update({ ...deck, cards: deck.cards.map((c) => (c.id === cid ? { ...c, ...patch } : c)) });
  const addCard = (kind: CardKind) => {
    const disp = cardsOf(deck, 'disposition')[0]?.id;
    const card: MissionCard = { id: newCardId(), kind, name: t(k(`missions.kind.${kind}`)), text: '', ...(kind === 'primary' && disp ? { disposition: disp, vs: disp } : null) };
    update({ ...deck, cards: [...deck.cards, card] });
  };
  const dispositions = cardsOf(deck, 'disposition');
  const problems = deckProblems(deck);
  const exportFile = () => {
    const blob = new Blob([JSON.stringify({ format: 'minicompanion-mission-deck', ...deck }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${deck.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'missions'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const cards = tab === 'matrix' ? [] : searchCards(cardsOf(deck, tab), q);
  return (
    <div className="narrow score-page mission-deck">
      <a href="/play/missions" className="small">← {t('missions.title')}</a>
      <input className="army-name" value={deck.name} maxLength={80} disabled={!canEdit} aria-label={t('missions.name')} onChange={(e) => update({ ...deck, name: e.target.value })} />
      <div className="field-row wrap">
        {canEdit && (
          <label className="check"><input type="checkbox" checked={isPublic} onChange={(e) => update(deck, e.target.checked)} /> {t('missions.makePublic')}</label>
        )}
        <span className="hint small">{saved === 'saving' ? t('score.saving') : saved === 'saved' ? t('score.saved') : saved === 'error' ? t('score.saveError') : ''}</span>
        {deck.source && <span className="hint small">{t('missions.source')} {deck.source}</span>}
      </div>
      <p className="hint small">{t('missions.howTo')}</p>
      <div className="segmented view-switch" role="tablist">
        {CARD_KINDS.map((kind) => (
          <button key={kind} role="tab" aria-selected={tab === kind} className={tab === kind ? 'on' : ''} onClick={() => setTab(kind)}>
            {t(k(`missions.kind.${kind}`))} <small>{cardsOf(deck, kind).length}</small>
          </button>
        ))}
        <button role="tab" aria-selected={tab === 'matrix'} className={tab === 'matrix' ? 'on' : ''} onClick={() => setTab('matrix')}>{t('missions.matrix')}</button>
      </div>
      {tab === 'matrix' ? <MatrixView deck={deck} /> : (
        <>
          <p className="hint small">{t(k(`missions.hint.${tab}`))}</p>
          <input className="text-input mission-search" type="search" value={q} placeholder={t('missions.search')} aria-label={t('missions.search')} onChange={(e) => setQ(e.target.value)} />
          <ul className="mission-cards">
            {cards.map((c) => (
              <li key={c.id} className={`card mission-card kind-${c.kind}`}>
                {canEdit ? (
                  <>
                    <div className="field-row wrap">
                      <input className="text-input mission-name" value={c.name} maxLength={80} aria-label={t('missions.cardName')} onChange={(e) => setCard(c.id, { name: e.target.value })} />
                      <IconButton icon="up" label={t('missions.moveUp')} onClick={() => update(moveCard(deck, c.id, -1))} />
                      <IconButton icon="down" label={t('missions.moveDown')} onClick={() => update(moveCard(deck, c.id, 1))} />
                      <IconButton icon="copy" label={t('missions.duplicate')} onClick={() => update(duplicateCard(deck, c.id))} />
                      <IconButton icon="trash" label={t('common.delete')} onClick={() => update({ ...deck, cards: deck.cards.filter((x) => x.id !== c.id) })} />
                    </div>
                    {c.kind === 'primary' && (
                      <div className="field-row wrap">
                        <label className="field"><span>{t('missions.yourDisposition')}</span>
                          <select className="select" value={c.disposition ?? ''} onChange={(e) => setCard(c.id, { disposition: e.target.value || undefined })}>
                            <option value="">—</option>
                            {dispositions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select></label>
                        <label className="field"><span>{t('missions.theirDisposition')}</span>
                          <select className="select" value={c.vs ?? ''} onChange={(e) => setCard(c.id, { vs: e.target.value || undefined })}>
                            <option value="">{t('missions.anyDisposition')}</option>
                            {dispositions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select></label>
                      </div>
                    )}
                    {c.kind === 'secondary' && (
                      <div className="field-row wrap">
                        <label className="field"><span>{t('missions.side')}</span>
                          <select className="select" value={c.side ?? ''} onChange={(e) => setCard(c.id, { side: (e.target.value || undefined) as MissionCard['side'] })}>
                            <option value="">{t('missions.side.both')}</option>
                            <option value="attacker">{t('missions.side.attacker')}</option>
                            <option value="defender">{t('missions.side.defender')}</option>
                          </select></label>
                        <label className="check"><input type="checkbox" checked={!!c.fixed} onChange={(e) => setCard(c.id, { fixed: e.target.checked || undefined })} /> {t('missions.fixed')}</label>
                      </div>
                    )}
                    {c.kind === 'custom' && (
                      <label className="field"><span>{t('missions.type')}</span>
                        <input className="text-input" value={c.type ?? ''} maxLength={30} onChange={(e) => setCard(c.id, { type: e.target.value || undefined })} /></label>
                    )}
                    {(c.kind === 'secondary' || c.kind === 'custom') && (
                      <label className="field"><span>{t('missions.whenDrawn')}</span>
                        <input className="text-input" value={c.when ?? ''} maxLength={600} onChange={(e) => setCard(c.id, { when: e.target.value || undefined })} /></label>
                    )}
                    <label className="field"><span>{t('missions.text')}</span>
                      <textarea className="text-input" rows={4} value={c.text} maxLength={2000} onChange={(e) => setCard(c.id, { text: e.target.value })} /></label>
                  </>
                ) : <CardView card={c} deck={deck} />}
              </li>
            ))}
          </ul>
          {canEdit && <button type="button" className="btn small" onClick={() => addCard(tab)}><Icon name="plus" size={13} /> {t('missions.addCard')}</button>}
          {canEdit && (
            <details className="card mission-paste">
              <summary>{t('missions.paste')}</summary>
              <p className="hint small">{t('missions.pasteHint')}</p>
              <textarea className="text-input" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t('missions.pastePlaceholder')} />
              <button type="button" className="btn small" disabled={!paste.trim()} onClick={() => {
                update({ ...deck, cards: [...deck.cards, ...cardsFromText(paste, tab)] });
                setPaste('');
              }}>{t('missions.pasteAdd', { n: cardsFromText(paste, tab).length })}</button>
            </details>
          )}
        </>
      )}
      {problems.length > 0 && (
        <details className="build-warnings">
          <summary><Icon name="bell" size={14} /> {t('missions.problems', { n: problems.length })}</summary>
          <ul>{problems.map((p, i) => <li key={i}>{t(k(`missions.problem.${p.code}`), { a: p.a ?? '', b: p.b ?? '' })}</li>)}</ul>
        </details>
      )}
      {canEdit && others.length > 0 && (
        <div className="field-row wrap mission-merge">
          <label className="field"><span>{t('missions.mergeFrom')}</span>
            <select className="select" value={mergeId} onChange={(e) => setMergeId(e.target.value)}>
              <option value="">—</option>
              {others.map((d) => <option key={d.id} value={d.id}>{d.deck.name} ({d.deck.cards.length})</option>)}
            </select></label>
          <button type="button" className="btn small" disabled={!mergeId} onClick={() => {
            const from = others.find((d) => d.id === mergeId);
            if (from) update(mergeDecks(deck, from.deck));
            setMergeId('');
          }}>{t('missions.merge')}</button>
        </div>
      )}
      <section className="card mission-share">
        <div className="live-invite-text">
          <strong>{t('missions.share')}</strong>
          <p className="hint small">{isPublic || !canEdit ? t('missions.shareHint') : t('missions.sharePrivate')}</p>
          <div className="field-row wrap">
            <button type="button" className="btn small" disabled={canEdit && !isPublic} onClick={() => setSharing(true)}><Icon name="share" size={14} /> {t('live.share')}</button>
            <button type="button" className="btn small ghost" onClick={() => window.print()}><Icon name="download" size={14} /> {t('missions.print')}</button>
          </div>
        </div>
        {qr && (isPublic || !canEdit) && <img className="live-qr" src={qr} alt={t('missions.qrAlt')} width={140} height={140} />}
      </section>
      {sharing && <ShareSheet title={deck.name} text={t('missions.shareText', { name: deck.name })} url={shareUrl} onClose={() => setSharing(false)} />}
      {/* Printed: every card as a playing card (63 × 88 mm) */}
      <div className="mission-print" aria-hidden>
        {deck.cards.map((c) => <div key={c.id} className={`print-card kind-${c.kind}`}><CardView card={c} deck={deck} /></div>)}
      </div>
      <div className="field-row wrap">
        <button type="button" className="btn small ghost" onClick={exportFile}><Icon name="download" size={14} /> {t('missions.export')}</button>
        {!canEdit && uid && (
          <button type="button" className="btn small" onClick={async () => navigate(`play/missions/${await createDeck({ ...deck, name: `${deck.name} (${t('missions.copy')})` })}`)}>{t('missions.copyToMine')}</button>
        )}
        {canEdit && (
          <button type="button" className="btn small danger-ghost" onClick={async () => { if (confirm(t('missions.deleteConfirm'))) { await deleteDeck(id); navigate('play/missions'); } }}>
            <Icon name="trash" size={14} /> {t('common.delete')}
          </button>
        )}
      </div>
    </div>
  );
}

/** One card as players read it. */
export function CardView({ card, deck }: { card: MissionCard; deck?: MissionDeck }) {
  const t = useT();
  const nameOf = (id?: string) => deck?.cards.find((c) => c.id === id)?.name;
  return (
    <div className="mission-view">
      <strong>{card.name}</strong>
      <small className="muted">
        {card.kind === 'custom' ? card.type || t('missions.kind.custom') : t(k(`missions.kind.${card.kind}`))}
        {card.side ? ` · ${t(k(`missions.side.${card.side}`))}` : ''}
        {card.fixed ? ` · ${t('missions.fixed')}` : ''}
        {card.kind === 'primary' && nameOf(card.disposition) ? ` · ${nameOf(card.disposition)}${nameOf(card.vs) ? ` vs ${nameOf(card.vs)}` : ''}` : ''}
      </small>
      {card.when && <p className="mission-when">{card.when}</p>}
      {card.text && <p className="mission-text">{card.text}</p>}
    </div>
  );
}

/** Primaries by pair of dispositions. */
function MatrixView({ deck }: { deck: MissionDeck }) {
  const t = useT();
  const { dispositions, cells } = matrix(deck);
  if (!dispositions.length) return <p className="hint">{t('missions.noDisposition')}</p>;
  return (
    <div className="score-grid-wrap">
      <table className="score-grid mission-matrix">
        <thead>
          <tr><th>{t('missions.youVsThem')}</th>{dispositions.map((d) => <th key={d.id}>{d.name}</th>)}</tr>
        </thead>
        <tbody>
          {dispositions.map((d, i) => (
            <tr key={d.id}>
              <th scope="row">{d.name}</th>
              {cells[i].map((c, j) => <td key={j} className={i === j ? 'tot' : ''}>{c?.name ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
