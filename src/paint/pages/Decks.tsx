import { ShareButton } from '../../core/ui/ShareButton';
import { useEffect, useMemo, useState } from 'react';
import { k, useT } from '../../core/i18n';
import { navigate } from '../../core/router';
import { useSession } from '../../core/auth/session';
import { Icon, IconButton, Modal } from '../../core/ui/ui';
import { linkToAbove, memberUp, moveGroup, sumOf, unlink, MAX_CARDS, type Groups, type InfoLine } from '../hobby/cards';
import { addEntry, cleanEntries, dropUnits, entryCard, hideKey, mergeEntryRows, removeEntry, unitOf } from '../hobby/entries';
import { isSection } from '../hobby/cards';
import { useHobby, type Army, type LocalDeck } from '../hobby/store';
import { deckShareCode, deckUrl, shareDeck, viewDeck, type OnlineDeck } from '../hobby/sync';
import { InfoEditor, SwipeDeck, pileUrl, useInfoOf, useLocalCards, usePhotoUrls, type CardView } from '../components/UnitCard';
import { UnitCardEditor } from '../components/UnitCardEditor';
import { DeckRules, RulesBook, deckRuleBlocks, ruleRefsOf } from '../../play/components/RulesPanel';
import { PublishList } from '../../play/components/PublishList';
import { PileSyncBanner } from '../components/PileSync';
import { EntryChoices, ListBuilderPanel, enrichCards, saveChoices, useChoiceLabels, useListContext } from '../../play/components/ListBuilder';
import { GlossaryProvider } from '../components/Glossary';
import { cardTiers, tierLabels } from '../hobby/muster';
import { RefChips, RefLinksEditor } from '../../core/ui/RefLinks';

/** Names a number row may have to count as the points of a card (deck total). */
export function usePointsLabels() {
  const t = useT();
  return [t('cards.row.points'), t('pile.pts'), 'points', 'pts'];
}

/** Combat decks (/paint/decks): composed from any army of My pile. */
export function Decks() {
  const t = useT();
  const decks = useHobby((s) => s.decks);
  const armies = useHobby((s) => s.armies);
  const addDeck = useHobby((s) => s.addDeck);
  const infoOf = useInfoOf();
  const pts = usePointsLabels();
  const [name, setName] = useState('');
  const units = useMemo(() => new Map(armies.flatMap((a) => a.units).map((u) => [u.id, u])), [armies]);

  return (
    <div className="narrow decks">
      <div className="page-head">
        <div>
          <h1>{t('cards.decks')}</h1>
          <p className="lead">{t('cards.decksLead')}</p>
        </div>
        <a className="btn ghost" href="/paint/pile">{t('pile.title')}</a>
      </div>
      <PileSyncBanner />
      <form className="card pile-new" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const id = addDeck(name.trim().slice(0, 60));
        setName('');
        navigate(`paint/decks/${id}?tab=build`);
      }}>
        <label className="field">
          <span>{t('cards.newDeck')}</span>
          <input className="text-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('cards.deckPlaceholder')} />
        </label>
        <button className="btn primary" disabled={!name.trim()}><Icon name="plus" size={16} /> {t('pile.create')}</button>
      </form>
      {!armies.some((a) => a.units.length) && <p className="hint">{t('cards.needUnits')}</p>}
      {decks.length === 0 ? <p className="hint">{t('cards.noDecks')}</p> : (
        <ul className="deck-list">
          {decks.map((d) => {
            const cards = d.groups.flat().map((id) => units.get(id)).filter((u) => !!u);
            const total = sumOf(cards.map((u) => ({ info: infoOf(u!) })), pts);
            return (
              <li key={d.id}>
                <a className="card deck-item" href={`/paint/decks/${d.id}`}>
                  <strong>{d.name}</strong>
                  <small className="muted">{t('cards.cardsN', { n: cards.length })}{total ? ` · ${total} ${t('pile.pts')}` : ''}</small>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** One deck: swipe mode, composition (cards + scroll order), share link. */
export function DeckPage({ id }: { id: string }) {
  const t = useT();
  const deck = useHobby((s) => s.decks.find((d) => d.id === id));
  const armies = useHobby((s) => s.armies);
  const { updateDeck, removeDeck } = useHobby.getState();
  const [tab, setTab] = useState<'play' | 'build' | 'rules'>(() => (location.search.includes('tab=build') ? 'build' : location.search.includes('tab=rules') ? 'rules' : 'play'));
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const labels = useChoiceLabels();
  const cards = useLocalCards(armies, deck?.groups ?? [], deck?.entries);
  const pts = usePointsLabels();
  const ctx = useListContext(deck ?? { id: '', name: '', groups: [], createdAt: 0 }, armies);
  const sheetCards = useMemo(() => enrichCards(cards, ctx), [cards, ctx]);

  if (!deck) return <div className="narrow"><p className="hint">{t('cards.deckNotFound')}</p><a href="/paint/decks">← {t('cards.decks')}</a></div>;
  const total = sumOf(cards.map((c) => ({ info: c.rows })), pts);
  const blocks = deckRuleBlocks(deck, armies);

  return (
    <div className="narrow decks">
      <a href="/paint/decks" className="small">← {t('cards.decks')}</a>
      <div className="page-head">
        <input className="army-name" value={deck.name} maxLength={60} aria-label={t('cards.deckName')} onChange={(e) => updateDeck(deck.id, { name: e.target.value })} />
      </div>
      <PileSyncBanner />
      <div className="segmented view-switch" role="tablist">
        <button role="tab" aria-selected={tab === 'play'} className={tab === 'play' ? 'on' : ''} onClick={() => setTab('play')}>{t('cards.tabPlay')}</button>
        <button role="tab" aria-selected={tab === 'build'} className={tab === 'build' ? 'on' : ''} onClick={() => setTab('build')}>{t('cards.tabBuild')}</button>
        <button role="tab" aria-selected={tab === 'rules'} className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>{t('rules.tab')}</button>
      </div>
      <GlossaryProvider items={ctx.used.flatMap((a) => a.rules?.glossary ?? [])}>
      {tab === 'rules' ? <DeckRules deck={deck} armies={armies} /> : tab === 'play' ? (
        <SwipeDeck cards={sheetCards} groups={deck.groups} title={deck.name} total={total ? `${total} ${t('pile.pts')}` : undefined}
          costLabels={pts} ruleRefs={ruleRefsOf(blocks)} rulesTab={blocks.length ? (q) => <RulesBook blocks={blocks} q={q} scope={`g:${deck.id}`} /> : undefined} />
      ) : (
        <div className="deck-build">
          <ListBuilderPanel deck={deck} armies={armies} cards={cards} />
          <DeckOrder deck={deck} cards={cards} onChange={(groups) => updateDeck(deck.id, { groups })} onEdit={setEditing}
            onRemove={(key) => saveChoices(deck, armies, removeEntry(deck.groups, deck.entries ?? {}, key), ctx, labels)} />
          <DeckPicker armies={armies} deck={deck} onChange={(groups, entries) => saveChoices(deck, armies, { groups, entries }, ctx, labels)} />
        </div>
      )}
      </GlossaryProvider>
      <section className="card deck-refs">
        <h2>{t('refs.title')}</h2>
        <RefLinksEditor links={deck.refs ?? []} onChange={(refs) => updateDeck(deck.id, { refs })} hint={t('refs.deckHint')}
          kinds={['missions', 'rules', 'factions', 'narrative', 'boarding']} />
      </section>
      <DeckShare deck={deck} />
      <section className="card">
        <h2>{t('clist.shareTitle')}</h2>
        <p className="hint">{t('clist.shareHint')} <a href="/play/lists">{t('clist.title')}</a></p>
        <PublishList deck={deck} armies={armies} />
      </section>
      {editing && <EditCardModal armies={armies} deck={deck} entryKey={editing} cards={cards} onClose={() => setEditing(null)} />}
      <div className="field-row wrap danger-zone">
        {confirm ? (
          <>
            <span>{t('cards.deleteDeckConfirm')}</span>
            <button className="btn small danger-ghost" onClick={() => { removeDeck(deck.id); navigate('paint/decks'); }}>{t('common.delete')}</button>
            <button className="btn small ghost" onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
          </>
        ) : (
          <button className="btn small danger-ghost" onClick={() => setConfirm(true)}><Icon name="trash" size={14} /> {t('cards.deleteDeck')}</button>
        )}
      </div>
    </div>
  );
}

/** Scroll order: move a card or a linked group, link to the card above, unlink, take out. */
function DeckOrder({ deck, cards, onChange, onEdit, onRemove }: { deck: LocalDeck; cards: CardView[]; onChange: (g: Groups) => void; onEdit: (id: string) => void; onRemove: (key: string) => void }) {
  const t = useT();
  const byId = new Map(cards.map((c) => [c.id, c]));
  const g = deck.groups;
  let n = 0;
  return (
    <section className="deck-order">
      <h2>{t('cards.order')}</h2>
      <p className="hint">{t('cards.orderHint')}</p>
      {g.length === 0 && <p className="hint">{t('cards.deckEmpty')}</p>}
      <ol className="olist">
        {g.map((grp, gi) => (
          <li key={grp.join()} className="og-wrap">
            <div className={`og ${grp.length > 1 ? 'linked' : ''}`}>
              {grp.map((id, mi) => {
                const c = byId.get(id);
                const num = ++n;
                return (
                  <div key={id} className="oi">
                    <span className="num tab">{num}</span>
                    <span className="nm"><b>{c?.name ?? '—'}</b><small className="muted">{c ? t(k(`role.${c.role}`)) : ''}{mi > 0 ? ` · ${t('cards.linked')}` : ''}</small>
                      <EntryBadges entry={deck.entries?.[id]} cost={c?.rows.find((x) => x.t === 'n' && /^(points?|pts)$/i.test(x.l.trim()))?.v} />
                    </span>
                    <span className="tools">
                      {c && <button type="button" className="btn small" onClick={() => onEdit(id)}><Icon name="brush" size={13} /> {t('cards.edit')}</button>}
                      {mi === 0 ? (
                        <>
                          <IconButton icon="up" label={t('colours.layerUp')} size={14} disabled={gi === 0} onClick={() => onChange(moveGroup(g, gi, -1))} />
                          <IconButton icon="down" label={t('colours.layerDown')} size={14} disabled={gi === g.length - 1} onClick={() => onChange(moveGroup(g, gi, 1))} />
                        </>
                      ) : (
                        <>
                          <IconButton icon="up" label={t('colours.layerUp')} size={14} onClick={() => onChange(memberUp(g, gi, mi))} />
                          <button className="btn small ghost unl" onClick={() => onChange(unlink(g, gi, mi))}>{t('cards.unlink')}</button>
                        </>
                      )}
                      <IconButton icon="x" label={t('cards.remove')} size={14} onClick={() => onRemove(id)} />
                    </span>
                  </div>
                );
              })}
            </div>
            {gi < g.length - 1 && (
              <div className="between">
                <button className="linkbtn" onClick={() => onChange(linkToAbove(g, gi + 1))}><Icon name="link" size={13} /> {t('cards.linkAbove')}</button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What an entry carries in this list: cost, size, warlord, enhancement. */
function EntryBadges({ entry, cost }: { entry?: NonNullable<LocalDeck['entries']>[string]; cost?: number | string }) {
  const t = useT();
  if (!entry?.tier && !entry?.enh && !entry?.warlord && cost == null) return null;
  return (
    <span className="entry-badges">
      {cost != null && <span className="rules-tag">{cost}</span>}
      {entry?.tier && <span className="chip small">{entry.tier}</span>}
      {entry?.warlord && <span className="chip small on">{t('choice.warlord')}</span>}
      {entry?.enh && <span className="chip small on">{entry.enh}</span>}
    </span>
  );
}

/**
 * Editing a card of the list (owner decisions 2026-12-01): first the rows of this list only (cost,
 * warlord, enhancement, chosen wargear), then the unit's card, shared by every list and the collection.
 */
function EditCardModal({ armies, deck, entryKey, cards, onClose }: { armies: Army[]; deck: LocalDeck; entryKey: string; cards: CardView[]; onClose: () => void }) {
  const t = useT();
  const unitId = unitOf(entryKey, deck.entries);
  const army = armies.find((a) => a.units.some((u) => u.id === unitId));
  const unit = army?.units.find((u) => u.id === unitId);
  const urls = usePhotoUrls(unit?.photos ?? []);
  if (!army || !unit) return null;
  const entry = deck.entries?.[entryKey];
  const save = (patch: { rows?: InfoLine[]; hide?: string[] }) => {
    const next = { ...(entry ?? { rows: [] }), rows: entry?.rows ?? [], ...patch };
    useHobby.getState().updateDeck(deck.id, { entries: cleanEntries(deck.groups, { ...(deck.entries ?? {}), [entryKey]: next }) });
  };
  const setRows = (rows: InfoLine[]) => save({ rows });
  return (
    <Modal title={unit.name} onClose={onClose} wide>
      <EntryChoices deck={deck} armies={armies} entryKey={entryKey} cards={cards} />
      <details className="card-section list-rows fold-block" open>
        <summary><h3>{t('entries.thisList')}</h3></summary>
        <p className="hint">{t('entries.thisListHint')}</p>
        <InfoEditor lines={entry?.rows ?? []} onChange={setRows} plain />
      </details>
      <ShowInList rows={mergeEntryRows(unit.info ?? [], entry?.rows ?? [])} hide={entry?.hide ?? []} onChange={(hide) => save({ hide })} />
      <p className="hint small entries-shared">{t('entries.sharedCard')}</p>
      <UnitCardEditor army={army} unit={unit} urls={urls} basics />
    </Modal>
  );
}

/**
 * What the card shows in this list (owner request 2026-12-01): untick a weapon profile, an ability or a
 * whole section to hide it in this list only; the card keeps everything for other lists and later.
 */
function ShowInList({ rows, hide, onChange }: { rows: InfoLine[]; hide: string[]; onChange: (hide: string[]) => void }) {
  const t = useT();
  const h = new Set(hide);
  const toggle = (key: string) => onChange(h.has(key) ? hide.filter((x) => x !== key) : [...hide, key]);
  let section = '';
  let sectionHidden = false;
  const items = rows.filter((x) => x.l.trim()).map((x, i) => {
    if (isSection(x)) {
      section = x.l;
      const key = hideKey(x);
      sectionHidden = h.has(key);
      return (
        <label key={i} className={`check show-sec ${sectionHidden ? 'off' : ''}`}>
          <input type="checkbox" checked={!sectionHidden} onChange={() => toggle(key)} /> <b>{x.l || '—'}</b>
        </label>
      );
    }
    const key = hideKey(x, section);
    return (
      <label key={i} className={`check show-row ${section ? 'in' : ''} ${h.has(key) || sectionHidden ? 'off' : ''}`}>
        <input type="checkbox" checked={!h.has(key)} disabled={sectionHidden} onChange={() => toggle(key)} />
        <span>{x.l}{x.t === 'n' ? <small className="muted"> · {String(x.v)}</small> : null}</span>
      </label>
    );
  });
  if (!items.length) return null;
  return (
    <details className="card-section show-in-list fold-block">
      <summary><h3>{t('hide.title')}</h3>{hide.length > 0 && <span className="rules-badge">{t('hide.hiddenN', { n: hide.length })}</span>}</summary>
      <p className="hint">{t('hide.hint')}</p>
      <div className="show-list">{items}</div>
      {hide.length > 0 && <button type="button" className="btn small ghost" onClick={() => onChange([])}>{t('hide.showAll', { n: hide.length })}</button>}
    </details>
  );
}

/** Every unit of the collection: tick to add it, "+1" to use it again (a second squad), with the count. */
function DeckPicker({ armies, deck, onChange }: { armies: Army[]; deck: LocalDeck; onChange: (g: Groups, e: NonNullable<LocalDeck['entries']>) => void }) {
  const t = useT();
  const entries = deck.entries ?? {};
  const uses = new Map<string, number>();
  for (const k of deck.groups.flat()) uses.set(unitOf(k, entries), (uses.get(unitOf(k, entries)) ?? 0) + 1);
  const full = deck.groups.flat().length >= MAX_CARDS;
  const infoOf = useInfoOf();
  const add = (unitId: string, linkedTo?: string) => {
    const r = addEntry(deck.groups, entries, unitId, linkedTo);
    if (!r.key) return;
    // A card with cost tiers starts at its first size: the list cost is then written automatically
    const unit = armies.flatMap((a) => a.units).find((u) => u.id === unitId);
    const first = unit ? tierLabels(cardTiers(infoOf(unit)))[0] : undefined;
    if (first) r.entries[r.key] = { ...(r.entries[r.key] ?? { rows: [] }), tier: first };
    onChange(r.groups, r.entries);
  };
  return (
    <section className="deck-picker">
      <h2>{t('cards.pick')}</h2>
      {armies.map((a) => (
        <fieldset key={a.id} style={{ ['--army' as string]: a.colour }}>
          <legend>{a.name}</legend>
          {a.units.length === 0 && <small className="hint">{t('pile.noUnits')}</small>}
          {a.units.map((u) => {
            const n = uses.get(u.id) ?? 0;
            return (
              <div key={u.id} className="picker-row">
                <label className="check">
                  <input type="checkbox" checked={n > 0} disabled={!n && full}
                    onChange={(e) => {
                      if (e.target.checked) add(u.id, u.linkedTo);
                      else {
                        const r = dropUnits(deck.groups, entries, new Set([u.id]));
                        onChange(r.groups, r.entries);
                      }
                    }} />
                  <span>{u.name}{u.linkedTo ? <small className="muted"> · {t('cards.linked')}</small> : null}{n > 1 && <b> ×{n}</b>}</span>
                </label>
                {n > 0 && <button type="button" className="btn small ghost" disabled={full} onClick={() => add(u.id)} title={t('entries.addAgainHint')}>+1</button>}
              </div>
            );
          })}
        </fieldset>
      ))}
    </section>
  );
}

/** Read-only link (account needed to make it); anyone with it can swipe the deck. */
function DeckShare({ deck }: { deck: LocalDeck }) {
  const t = useT();
  const signedIn = useSession((s) => !!s.session);
  const synced = useHobby((s) => !!s.sync.owner);
  const [code, setCode] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (deck.remoteId && signedIn) deckShareCode(deck.remoteId).then(setCode, () => setCode(null));
  }, [deck.remoteId, signedIn]);
  if (!signedIn || !synced) return <p className="hint">{t('cards.shareNeedsSync')}</p>;
  if (!deck.remoteId) return <p className="hint">{t('cards.sync.pending')}</p>;
  const link = code ? deckUrl(deck.remoteId, code) : '';
  return (
    <section className="card deck-share">
      <h2>{t('cards.share')}</h2>
      <p className="hint">{t(code ? 'cards.shareOn' : 'cards.shareOff')}</p>
      <div className="field-row wrap">
        {code ? (
          <>
            <input className="text-input" readOnly value={link} aria-label={t('cards.share')} onFocus={(e) => e.target.select()} />
            <ShareButton className="btn primary" title={deck.name} text={t('share.page.deck', { name: deck.name })} url={link} />
            <button className="btn ghost" onClick={async () => setCode(await shareDeck(deck.remoteId!, false))}>{t('cards.shareStop')}</button>
          </>
        ) : (
          <button className="btn primary" disabled={code === undefined} onClick={async () => setCode(await shareDeck(deck.remoteId!, true))}>
            <Icon name="link" size={16} /> {t('cards.shareStart')}
          </button>
        )}
      </div>
    </section>
  );
}

/** Cards of a deck read from the account (share link, game, campaign). */
export function onlineCards(d: Pick<OnlineDeck, 'cards' | 'groups' | 'entries'>): CardView[] {
  const byId = new Map(d.cards.map((c) => [c.id, c]));
  const card = (key: string) => byId.get(unitOf(key, d.entries));
  return d.groups.flat().filter((key) => card(key)).map((key) => {
    const c = card(key)!;
    const grp = d.groups.find((g) => g.includes(key)) ?? [];
    return {
      id: key, name: c.name, role: c.role, colour: c.colour, photo: c.photo ? pileUrl(c.photo) : undefined,
      rows: entryCard(c.info, d.entries?.[key]),
      links: grp.filter((x) => x !== key && card(x)).map((x) => [x, card(x)!.name]),
    };
  });
}

/** Public page of a shared deck (/deck/:id?c=code), or a deck attached to a game I play in. */
export function OnlineDeckPage({ id }: { id: string }) {
  const t = useT();
  const ready = useSession((s) => s.ready);
  const [deck, setDeck] = useState<OnlineDeck | null | undefined>(undefined);
  const pts = usePointsLabels();
  useEffect(() => {
    if (!ready) return;
    const code = new URLSearchParams(location.search).get('c');
    viewDeck(id, code).then(setDeck, () => setDeck(null));
  }, [id, ready]);
  if (deck === undefined) return <div className="narrow"><span className="spinner" /></div>;
  if (!deck) return <div className="narrow"><p className="hint">{t('cards.deckUnavailable')}</p></div>;
  const cards = onlineCards(deck);
  const total = sumOf(cards.map((c) => ({ info: c.rows })), pts);
  return (
    <div className="narrow decks">
      <p className="hint">{deck.owner ? t('cards.deckBy', { name: deck.owner }) : ''}</p>
      <SwipeDeck cards={cards} groups={deck.groups} title={deck.name} total={total ? `${total} ${t('pile.pts')}` : undefined} />
      {!!deck.refs?.length && <section className="card deck-refs"><h2>{t('refs.title')}</h2><RefChips links={deck.refs} /></section>}
    </div>
  );
}
