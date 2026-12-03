import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePrefs } from '../../core/prefs';
import { k, useT } from '../../core/i18n';
import { Icon, IconButton } from '../../core/ui/ui';
import { supabase } from '../../core/auth/supabase';
import { thumbOf } from '../../core/lib/photoPaths';
import { chipsOf, convertSection, isNote, NOTE_ABOVE, NOTE_BELOW, shapeOf, statsRow, STAT_SHAPES, tableColumns, cleanInfo, type BlockOptions, isSection, legacyInfo, searchCards, sectionInfo, sectionRow, splitSections, tableCells, tableValue, toggleType, withSections, MAX_LINES, LABEL_MAX, TEXT_MAX, SECTION_KINDS, type Groups, type InfoLine, type SectionKind, type StatShape } from '../hobby/cards';
import { hasParts, ruleText, type RuleItem } from '../hobby/rules';
import { GlossChip, GlossText, useGlossary } from './Glossary';
import { ROLE_INK } from '../hobby/deck';
import { dedupeCards, linkedRules, type RuleRef } from '../hobby/gameMode';
import { entryCard, unitOf, type Entries } from '../hobby/entries';
import { cardPhotoOf, photoBlob, type Army, type Role, type Unit, type UnitPhoto } from '../hobby/store';
import { addRefRow, isRefRow, refsOfRows, type RefLink } from '../../core/lib/refLinks';
import { RefChips, RefLinksEditor } from '../../core/ui/RefLinks';

/** A card as every screen shows it (My pile, decks, shared decks, games, campaigns). */
export interface CardView {
  id: string;
  name: string;
  role: Role;
  colour: string;
  photo?: string;
  rows: (InfoLine & { was?: number | string; changed?: boolean })[];
  lost?: InfoLine[];
  /** Other cards of the same group: [id, name] */
  links?: [string, string][];
  history?: { when: string; text: string; state?: 'ok' | 'pending' | 'contested' | 'undone' }[];
  /** Game mode: the same card used n times in the list (perfect duplicates merged) */
  count?: number;
  /** Game mode: rules of the army or played detachments named on this card */
  ruleRefs?: RuleRef[];
  /** Unit sheet of a list (2026-12-02): units of the list that can lead this one, stratagems it can be
   *  the target of (played detachments), enhancements it can take with their cost */
  ledBy?: string[];
  stratagems?: RuleItem[];
  offers?: { name: string; cost?: number; upgrade?: boolean }[];
  /** What changes this unit in the list (2026-12-03): its enhancement, the detachment rules for it */
  detachment?: RuleItem[];
}

/** Public URL of a file of the "pile" bucket (thumbnail for lists). */
export function pileUrl(path: string, thumb = false) {
  return supabase?.storage.from('pile').getPublicUrl(thumb ? thumbOf(path) : path).data.publicUrl ?? '';
}

/** Photo URLs of units on this device (blob), or from the account once uploaded. */
export function usePhotoUrls(photos: (UnitPhoto | undefined)[]) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const keyOf = photos.map((p) => p?.id ?? '').join(',');
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    Promise.all(photos.filter((p): p is UnitPhoto => !!p).map(async (p) => {
      const b = await photoBlob(p.id).catch(() => undefined);
      if (b) {
        const u = URL.createObjectURL(b);
        made.push(u);
        return [p.id, u] as const;
      }
      return p.remote ? ([p.id, pileUrl(p.remote)] as const) : null;
    })).then((pairs) => alive && setUrls(new Map(pairs.filter((x): x is readonly [string, string] => !!x))));
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyOf]);
  return urls;
}

/** The info list of a unit: the edited one, or points / stars / note of older units. */
export function useInfoOf() {
  const t = useT();
  return (u: Unit): InfoLine[] => u.info ?? legacyInfo(u, { points: t('cards.row.points'), stars: t('cards.row.stars'), note: t('cards.row.note') });
}

/**
 * Cards of a list, in its order: each entry shows its unit's card (shared by every list) with the
 * list's own rows on top (cost, warlord, enhancement, wargear), and the names of linked cards.
 */
export function useLocalCards(armies: Army[], groups: Groups, entries?: Entries) {
  const infoOf = useInfoOf();
  const byId = useMemo(() => {
    const m = new Map<string, { army: Army; unit: Unit }>();
    for (const a of armies) for (const u of a.units) m.set(u.id, { army: a, unit: u });
    return m;
  }, [armies]);
  const keys = groups.flat().filter((k) => byId.has(unitOf(k, entries)));
  const urls = usePhotoUrls(keys.map((k) => cardPhotoOf(byId.get(unitOf(k, entries))!.unit)));
  return keys.map((key): CardView => {
    const { army, unit } = byId.get(unitOf(key, entries))!;
    const grp = groups.find((g) => g.includes(key)) ?? [];
    const ph = cardPhotoOf(unit);
    return {
      id: key,
      name: unit.name,
      role: unit.role,
      colour: army.colour,
      photo: ph ? urls.get(ph.id) : undefined,
      rows: entryCard(infoOf(unit), entries?.[key]),
      links: grp.filter((x) => x !== key && byId.has(unitOf(x, entries))).map((x) => [x, byId.get(unitOf(x, entries))!.unit.name]),
    };
  });
}

/** Highlights the words searched inside a text. */
export function Hl({ text, q }: { text: string; q: string }) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(re).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>;
}

/** One foldable section of a unit card: full-width band, title on the left, chevron on the right. */
export function CardSection({ id, title, children, damaged, tone, hideTitle }: { id: string; title: string; children: ReactNode; damaged?: boolean; tone?: BlockOptions['tone']; hideTitle?: boolean }) {
  const closed = usePrefs((s) => s.cardClosed.includes(id));
  const toggle = usePrefs((s) => s.toggleCardSection);
  // Block options (2026-12-02): band colour chosen by the player, or no band at all
  if (hideTitle) return <section className="ucard-sec no-band"><div className="ucard-sec-body">{children}</div></section>;
  return (
    <section className={`ucard-sec ${closed ? 'closed' : ''} ${damaged || tone === 'alert' ? 'damaged' : ''} ${tone && tone !== 'alert' ? `tone-${tone}` : ''}`}>
      <button type="button" className="ucard-sec-band" aria-expanded={!closed} onClick={() => toggle(id)}>
        <span>{title}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {!closed && <div className="ucard-sec-body">{children}</div>}
    </section>
  );
}

type Row = InfoLine & { was?: number | string; changed?: boolean };

/** Number rows as one column grid: header + values share it, first column frozen when it scrolls. */
function StatGrid({ stats, lost, q }: { stats: Row[]; lost: InfoLine[]; q: string }) {
  const cols = stats.length + lost.length;
  return (
    <div className="ucard-grid-wrap">
      <div className="ucard-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(3.4rem, 1fr))` }}>
        {stats.map((x, i) => <span key={`h${i}`} className={`ucard-gh ${i === 0 ? 'first' : ''}`}><Hl text={x.l} q={q} /></span>)}
        {lost.map((x, i) => <span key={`hl${i}`} className="ucard-gh gone">{x.l}</span>)}
        {stats.map((x, i) => (
          <span key={`v${i}`} className={`ucard-gv ${i === 0 ? 'first' : ''} ${x.changed ? 'changed' : ''}`}>
            {x.was != null && <s className="was">{x.was}</s>}
            {x.v}
          </span>
        ))}
        {lost.map((x, i) => <span key={`vl${i}`} className="ucard-gv gone">{String(x.v)}</span>)}
      </div>
    </div>
  );
}

/** Text rows as name bars with their text. */
function TextItems({ texts, lost, q }: { texts: Row[]; lost: InfoLine[]; q: string }) {
  return (
    <ul className="ucard-items">
      {texts.map((x, i) => (
        <li key={i} className={`${x.changed ? 'changed' : ''} ${isDamaged(x.l) ? 'damaged' : ''}`}>
          <span className="ucard-namebar"><Hl text={x.l} q={q} /></span>
          {(x.was != null || String(x.v).trim() !== '') && (
            KNOWN_LIST.test(x.l) && String(x.v).length < 200 && !/[.:]/.test(String(x.v))
              ? <p className="ucard-chips">{chipsOf(x.v).map((c) => <GlossChip key={c} text={c} />)}</p>
              : <p>{x.was != null && <s className="was">{x.was}</s>}<GlossText text={String(x.v)} render={(s) => <Hl text={s} q={q} />} /></p>
          )}
        </li>
      ))}
      {lost.map((x, i) => (
        <li key={`lost${i}`} className="gone">
          <span className="ucard-namebar">{x.l}</span>
          {String(x.v).trim() !== '' && <p>{String(x.v)}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Symbol of each box shape in the editor's select */
const SHAPE_ICON: Record<StatShape, string> = { box: '▢', shield: '⛉', round: '◯', diamond: '◇', hex: '⬡', star: '☆', heart: '♡' };

/** Sections and rows about a damaged profile get a warning look (game mode). */
const isDamaged = (s: string) => /^(damaged|endommag|beschädig|dañad|danneggi|danific|損傷|受损|손상)/i.test(s.trim());
/** Rows whose value is a list of abilities (core, army rule…) show as chips the glossary can open. */
const KNOWN_LIST = /^(core|army rule|faction|keywords?|capacités? de base|règle d'armée|mots-clés)/i;

/** Boxes in one band: label above, value below (numbers or texts such as 3+ or 6"). */
function StatBand({ rows, q, shapes = {} }: { rows: Row[]; q: string; shapes?: Record<string, StatShape> }) {
  return (
    <div className="ucard-band-stats">
      {rows.map((x, i) => (
        <span key={i} className={`ucard-stat shape-${shapeOf(shapes, x.l)} ${x.changed ? 'changed' : ''}`}>
          <small><Hl text={x.l} q={q} /></small>
          <b>{x.was != null && <s className="was">{x.was}</s>}{String(x.v)}</b>
        </span>
      ))}
    </div>
  );
}

/** A table: columns named by the player, a row per item (name, cells, ability chips). */
function TableBlock({ cols, rows, q, opts = {} }: { cols: string[]; rows: Row[]; q: string; opts?: BlockOptions }) {
  return <TableView cols={cols} rows={rows} q={q} opts={opts} />;
}

/**
 * A table with its options (owner request 2026-12-02): notes above / below, the item name on its own
 * line above its values ("stack", more room for long names and abilities), header row hidden, compact
 * rows. With `title`, the coloured band holds the title (it folds the table) and the column names.
 */
function TableView({ cols, rows: all, q, opts = {}, title, closed, onToggle }: {
  cols: string[]; rows: Row[]; q: string; opts?: BlockOptions; title?: string; closed?: boolean; onToggle?: () => void;
}) {
  const above = all.filter((x) => x.l === NOTE_ABOVE);
  const below = all.filter((x) => x.l === NOTE_BELOW);
  const rows = all.filter((x) => x.t === 't' && !isNote(x));
  const n = Math.max(cols.length, ...rows.map((x) => tableCells(x.v).cells.length), 1);
  const stack = opts.layout === 'stack';
  const band = title !== undefined && !opts.hideTitle;
  const name = (x: Row, c: ReturnType<typeof tableCells>) => (
    <>
      <span className="sheet-wname"><Hl text={x.l} q={q} /></span>
      {c.chips.map((k2) => <GlossChip key={k2} text={k2} className="sheet-kw" />)}
      {c.note && <small className="muted"> <GlossText text={c.note} /></small>}
    </>
  );
  const head = !opts.noHeader && cols.some(Boolean);
  return (
    <div className={`sheet-table-wrap ${opts.compact ? 'compact' : ''} ${stack ? 'stacked' : ''}`}>
      <table className="sheet-table">
        {(band || head) && (
          <thead>
            {band && stack && (
              <tr><th className="sheet-th-title" colSpan={n}><button type="button" aria-expanded={!closed} onClick={onToggle}>{title || '—'}</button></th></tr>
            )}
            <tr>
              {!stack && (
                <th className={band ? 'sheet-th-title' : 'sheet-th-blank'}>
                  {band && <button type="button" aria-expanded={!closed} onClick={onToggle}>{title || '—'}</button>}
                </th>
              )}
              {head && Array.from({ length: n }, (_, i) => <th key={i} className={stack ? 'sheet-th-sub' : ''}>{cols[i] ?? ''}</th>)}
            </tr>
          </thead>
        )}
        {!closed && above.length > 0 && (
          <tbody className="table-notes">
            {above.map((x, i) => <tr key={i}><td colSpan={stack ? n : n + 1}><GlossText text={String(x.v)} render={(s2) => <Hl text={s2} q={q} />} /></td></tr>)}
          </tbody>
        )}
        {!closed && (
          <tbody>
            {rows.map((x, i) => {
              const c = tableCells(x.v);
              return stack ? (
                <Fragment key={i}>
                  <tr className={`stack-name ${x.changed ? 'changed' : ''}`}><th scope="row" colSpan={n}>{name(x, c)}</th></tr>
                  <tr className={`stack-values ${x.changed ? 'changed' : ''}`}>{Array.from({ length: n }, (_, j) => <td key={j}>{c.cells[j] ?? ''}</td>)}</tr>
                </Fragment>
              ) : (
                <tr key={i} className={x.changed ? 'changed' : ''}>
                  <th scope="row">{name(x, c)}</th>
                  {Array.from({ length: n }, (_, j) => <td key={j}>{c.cells[j] ?? ''}</td>)}
                </tr>
              );
            })}
          </tbody>
        )}
        {!closed && below.length > 0 && (
          <tbody className="table-notes">
            {below.map((x, i) => <tr key={i}><td colSpan={stack ? n : n + 1}><GlossText text={String(x.v)} render={(s2) => <Hl text={s2} q={q} />} /></td></tr>)}
          </tbody>
        )}
      </table>
    </div>
  );
}

/** The body of a section, by its kind (older sections: numbers as a grid, texts as name bars). */
function SectionBody({ kind, cols, rows, q, onName, shapes, opts = {} }: { kind: SectionKind; cols: string[]; rows: Row[]; q: string; onName?: (name: string) => void; shapes?: Record<string, StatShape>; opts?: BlockOptions }) {
  const t = useT();
  const nums = rows.filter((x) => x.t === 'n');
  const texts = rows.filter((x) => x.t === 't');
  if (kind === 'stats') return <div className={opts.compact ? 'stats-compact' : ''}><StatBand rows={rows} q={q} shapes={shapes} /></div>;
  if (kind === 'table') return <><TableBlock cols={cols} rows={texts} q={q} opts={opts} />{nums.length > 0 && <StatGrid stats={nums} lost={[]} q={q} />}</>;
  if (kind === 'chips' || kind === 'leads') {
    return (
      <ul className="ucard-items">
        {rows.map((x, i) => (
          <li key={i}>
            <small className="ucard-chiplabel">{kind === 'leads' ? t(/support|soutien/i.test(x.l) ? 'sheet.support' : 'sheet.leader') : x.l}</small>
            <p className={`ucard-chips ${opts.filled ? 'filled' : ''}`}>
              {chipsOf(x.v).map((c) => kind === 'leads'
                ? <button key={c} type="button" className="chip small on" onClick={() => onName?.(c)} disabled={!onName}>{c}</button>
                : <GlossChip key={c} text={c} />)}
            </p>
          </li>
        ))}
      </ul>
    );
  }
  if (kind === 'costs') {
    return <ul className="ucard-costs">{rows.map((x, i) => <li key={i} className={x.changed ? 'changed' : ''}><span><Hl text={x.l} q={q} /></span><b>{String(x.v)}</b></li>)}</ul>;
  }
  return (
    <>
      {nums.length > 0 && <StatGrid stats={nums} lost={[]} q={q} />}
      {texts.length > 0 && (opts.text === 'inline' ? <SheetText rows={texts} q={q} /> : <TextItems texts={texts} lost={[]} q={q} />)}
    </>
  );
}

/** A rule as read in a card or the rules tab: name, costs, then its parts (stratagems) or its text. */
export function RuleItemView({ it, q = '', from }: { it: RuleItem; q?: string; from?: string }) {
  const t = useT();
  const H = (s: string) => <GlossText text={s} render={(x) => <Hl text={x} q={q} />} />;
  const meta = [it.type, it.phases?.join(' / '), it.turn].filter(Boolean).join(' · ');
  return (
    <li className={`rule-item kind-${it.kind ?? 'rule'}`}>
      <span className="rules-head">
        {it.name && <span className="ucard-namebar"><Hl text={it.name} q={q} /></span>}
        {it.cp && <span className="rules-cp">{it.cp}</span>}
        {it.cost != null && <span className="rules-tag">{t('rules.pts', { n: it.cost })}</span>}
        {it.kind === 'upgrade' && <span className="rules-badge">{t('rules.kind.upgrade')}</span>}
        {it.tag && !it.cp && it.cost == null && <span className="rules-tag"><Hl text={it.tag} q={q} /></span>}
      </span>
      {from && <small className="muted">{from}</small>}
      {meta && <small className="muted rules-meta">{meta}</small>}
      {hasParts(it) ? (
        <dl className="rule-parts">
          {it.when && <><dt>{t('rules.when')}</dt><dd>{H(it.when)}</dd></>}
          {it.target && <><dt>{t('rules.target')}</dt><dd>{H(it.target)}</dd></>}
          {it.effect && <><dt>{t('rules.effect')}</dt><dd>{H(it.effect)}</dd></>}
          {it.restrictions && <><dt>{t('rules.restrictions')}</dt><dd>{H(it.restrictions)}</dd></>}
        </dl>
      ) : ruleText(it).trim() && <p>{H(ruleText(it))}</p>}
    </li>
  );
}

/**
 * A unit card as a mobile unit sheet (style B chosen by the owner on 2026-11-28, the app's own look):
 * navy title bar with the name and the cost, foldable sections (state remembered on the device),
 * number rows as one column grid (header + values share it, first column frozen when it scrolls),
 * text rows as name bars with their text, reference links, campaign history.
 */
export function UnitCard({ card, q = '', band, onGo, onName }: { card: CardView; q?: string; band?: [string, string]; onGo?: (id: string) => void; onName?: (name: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const refs = refsOfRows(card.rows);
  const isPts = useIsCost();
  const rows = card.rows.filter((x) => !isRefRow(x));
  const cost = rows.find(isPts);
  const { lead, sections } = splitSections(rows.filter((x) => x !== cost));
  const stats = lead.filter((x) => x.t === 'n');
  const texts = lead.filter((x) => x.t === 't');
  const lostStats = card.lost?.filter((x) => x.t === 'n') ?? [];
  const lostTexts = card.lost?.filter((x) => x.t === 't' && !isSection(x)) ?? [];
  const content = rows.filter((x) => !isSection(x)).length + (card.lost?.length ?? 0);
  // Cards with structured blocks read like a datasheet (owner request 2026-12-02)
  if (sections.some((sec) => sec.kind !== 'text')) {
    return <SheetCard card={card} q={q} band={band} onGo={onGo} onName={onName} cost={cost} lead={lead} sections={sections} refs={refs} />;
  }

  return (
    <article className="ucard" style={{ ['--army' as string]: card.colour, ['--role' as string]: ROLE_INK[card.role] }}>
      {band && <div className="ucard-band"><span>{band[0]}</span><b>{band[1]}</b></div>}
      <header className="ucard-title">
        <div className="ucard-title-main">
          <h3><Hl text={card.name} q={q} /></h3>
          <div className="ucard-meta">
            <span className={`role-pill role-${card.role}`}>{t(k(`role.${card.role}`))}</span>
            {(card.count ?? 1) > 1 && <span className="ucard-count" title={t('game.countHint', { n: card.count! })}>×{card.count}</span>}
            {card.links?.map(([id, name]) => (
              <button key={id} type="button" className="ucard-link" onClick={() => onGo?.(id)} disabled={!onGo}>
                <Icon name="link" size={13} /> {t('cards.linkedTo', { name })}
              </button>
            ))}
          </div>
        </div>
        {cost && (
          <span className={`ucard-cost ${cost.changed ? 'changed' : ''}`}>
            {cost.was != null && <s className="was">{cost.was}</s>}
            {cost.v} <small>{cost.l}</small>
          </span>
        )}
      </header>
      {card.photo && (
        <div className="ucard-photo" style={{ backgroundImage: `url(${card.photo})` }}>
          {band && <span className="ucard-stamp">{t('cards.campaignCopy')}</span>}
        </div>
      )}
      {content === 0 && !refs.length && <p className="hint ucard-empty">{t('cards.noInfo')}</p>}
      {stats.length + lostStats.length > 0 && (
        <CardSection id="profile" title={t('cards.sec.profile')}>
          <StatGrid stats={stats} lost={lostStats} q={q} />
        </CardSection>
      )}
      {texts.length + lostTexts.length > 0 && (
        <CardSection id="rules" title={t('cards.sec.rules')}>
          <TextItems texts={texts} lost={lostTexts} q={q} />
        </CardSection>
      )}
      {sections.map((sec, i) => (
        <CardSection key={`${i}${sec.title}`} id={`u:${sec.title.toLowerCase()}`} title={sec.title || '—'} damaged={!sec.opts.tone && isDamaged(sec.title)} tone={sec.opts.tone} hideTitle={sec.opts.hideTitle}>
          {sec.rows.length === 0 ? <p className="hint ucard-empty">{t('cards.noInfo')}</p> : <SectionBody kind={sec.kind} cols={sec.cols} rows={sec.rows} q={q} onName={onName} shapes={sec.shapes} opts={sec.opts} />}
        </CardSection>
      ))}
      {!!card.ledBy?.length && (
        <CardSection id="ledby" title={t('sheet.ledBy')}>
          <p className="ucard-chips">{card.ledBy.map((n) => <button key={n} type="button" className="chip small on" onClick={() => onName?.(n)} disabled={!onName}>{n}</button>)}</p>
        </CardSection>
      )}
      {!!card.detachment?.length && (
        <CardSection id="detachment" title={t('sheet.detachment', { n: card.detachment.length })}>
          <ul className="ucard-items rules-items">{card.detachment.map((it, i) => <RuleItemView key={i} it={it} q={q} />)}</ul>
        </CardSection>
      )}
      {!!card.offers?.length && (
        <CardSection id="offers" title={t('sheet.offers')}>
          <ul className="ucard-costs">{card.offers.map((o) => <li key={o.name}><span>{o.name}{o.upgrade && <small className="rules-badge">{t('rules.kind.upgrade')}</small>}</span>{o.cost != null && <b>{o.cost}</b>}</li>)}</ul>
        </CardSection>
      )}
      {!!card.stratagems?.length && (
        <CardSection id="strats" title={t('sheet.stratagems', { n: card.stratagems.length })}>
          <ul className="ucard-items rules-items">{card.stratagems.map((it, i) => <RuleItemView key={i} it={it} q={q} />)}</ul>
        </CardSection>
      )}
      {!!card.ruleRefs?.length && (
        <CardSection id="linked" title={t('game.linked')}>
          <ul className="ucard-items">
            {card.ruleRefs.map((r, i) => (
              <li key={i}>
                <span className="rules-head"><span className="ucard-namebar"><Hl text={r.name} q={q} /></span>{r.tag && <span className="rules-tag">{r.tag}</span>}</span>
                <small className="muted">{r.from}</small>
                {r.text.trim() && <p><Hl text={r.text} q={q} /></p>}
              </li>
            ))}
          </ul>
        </CardSection>
      )}
      {refs.length > 0 && (
        <CardSection id="refs" title={t('refs.title')}>
          <div className="ucard-refs"><RefChips links={refs} compact /></div>
        </CardSection>
      )}
      {!!card.history?.length && (
        <div className="ucard-foot">
          <button type="button" className="ucard-histbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('cards.history', { n: card.history.length })}
          </button>
          {open && (
            <ol className="ucard-hist">
              {card.history.map((h, i) => (
                <li key={i}>
                  <span>{h.when}</span>
                  <span>{h.text}{h.state && h.state !== 'ok' && <em className={`ucard-state ${h.state}`}>{t(k(`cards.state.${h.state}`))}</em>}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

type Sec = ReturnType<typeof splitSections<Row>>['sections'][number];
/** Sections read in the left column of a datasheet: weapons, wargear, composition */
const LEFT = /wargear|option|équipement|composition|ausrüstung|equipo|equipaggiamento|equipamento|装備|装备|장비/i;

/** One line of characteristics: boxes (label above, value below), the invulnerable save apart. */
function SheetStats({ sec, many, q }: { sec: Sec; many: boolean; q: string }) {
  const model = sec.title.replace(/^[^–-]*[–-]\s*/, '');
  return (
    <div className={`sheet-statline ${sec.opts.compact ? 'compact' : ''}`}>
      {many && <span className="sheet-model">{model !== sec.title ? model : sec.title}</span>}
      <div className="sheet-boxes">
        {sec.rows.map((x, i) => (
          <span key={i} className={`sheet-box shape-${shapeOf(sec.shapes, x.l)} ${x.changed ? 'changed' : ''}`}>
            <small><Hl text={x.l} q={q} /></small>
            <b>{x.was != null && <s className="was">{x.was}</s>}{String(x.v)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

/** A weapon table: the coloured band holds the title (folds the table) and the column names. */
function SheetTable({ sec, id, q }: { sec: Sec; id: string; q: string }) {
  const closed = usePrefs((st) => st.cardClosed.includes(id));
  const toggle = usePrefs((st) => st.toggleCardSection);
  return (
    <div className={`sheet-block tone-${sec.opts.tone ?? 'army'}`}>
      <TableView cols={sec.cols} rows={sec.rows} q={q} opts={sec.opts} title={sec.title} closed={closed && !sec.opts.hideTitle} onToggle={() => toggle(id)} />
    </div>
  );
}

/** Text rows read inline, as on a datasheet: "NAME: text"; lists of abilities as chips. */
function SheetText({ rows, q }: { rows: Row[]; q: string }) {
  return (
    <div className="sheet-text">
      {rows.map((x, i) => {
        const v = String(x.v);
        const list = KNOWN_LIST.test(x.l) && v.length < 200 && !/[.:]/.test(v);
        return (
          <p key={i} className={`${x.changed ? 'changed' : ''} ${isDamaged(x.l) ? 'damaged' : ''}`}>
            <b className={list ? 'sheet-caps' : ''}><Hl text={x.l} q={q} />{v.trim() ? ':' : ''}</b>{' '}
            {x.was != null && <s className="was">{x.was}</s>}
            {list ? chipsOf(v).map((c) => <GlossChip key={c} text={c} />) : <GlossText text={v} render={(s2) => <Hl text={s2} q={q} />} />}
          </p>
        );
      })}
    </div>
  );
}

/**
 * A card with structured blocks, laid out like a datasheet (owner request 2026-12-02): name bar with
 * the cost, characteristics in boxes under it, weapon tables whose band holds the columns, abilities
 * read inline, keywords at the bottom; two columns when the card is wide. Sections still fold and the
 * glossary, search highlights, campaign changes and list extras work as on the other cards.
 */
function SheetCard({ card, q, band, onGo, onName, cost, lead, sections, refs }: {
  card: CardView; q: string; band?: [string, string]; onGo?: (id: string) => void; onName?: (name: string) => void;
  cost?: Row; lead: Row[]; sections: Sec[]; refs: RefLink[];
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { find } = useGlossary();
  // A rule the glossary explains already opens from its chip: the sheet does not copy it again
  const ruleRefs = card.ruleRefs?.filter((r) => !find(r.name));
  const statSecs = sections.filter((x) => x.kind === 'stats');
  const tables = sections.filter((x) => x.kind === 'table');
  const chips = sections.filter((x) => x.kind === 'chips');
  const others = sections.filter((x) => !['stats', 'table', 'chips'].includes(x.kind));
  const left = others.filter((x) => x.kind === 'text' && LEFT.test(x.title));
  const right = others.filter((x) => !left.includes(x));
  const leadStats = lead.filter((x) => x.t === 'n');
  const leadTexts = lead.filter((x) => x.t === 't');
  const secId = (x: Sec) => `u:${x.title.toLowerCase()}`;
  const body = (x: Sec) => (x.kind === 'text' && x.opts.text !== 'bars' ? <SheetText rows={x.rows} q={q} /> : <SectionBody kind={x.kind} cols={x.cols} rows={x.rows} q={q} onName={onName} shapes={x.shapes} opts={x.opts} />);
  const sectionOf = (x: Sec, i: number) => (
    <CardSection key={i} id={secId(x)} title={x.title || '—'} damaged={!x.opts.tone && isDamaged(x.title)} tone={x.opts.tone} hideTitle={x.opts.hideTitle}>{body(x)}</CardSection>
  );
  return (
    <article className="ucard sheet" style={{ ['--army' as string]: card.colour, ['--role' as string]: ROLE_INK[card.role] }}>
      {band && <div className="ucard-band"><span>{band[0]}</span><b>{band[1]}</b></div>}
      <header className="sheet-head">
        <div className="sheet-name">
          <h3><Hl text={card.name} q={q} /></h3>
          <div className="ucard-meta">
            <span className={`role-pill role-${card.role}`}>{t(k(`role.${card.role}`))}</span>
            {(card.count ?? 1) > 1 && <span className="ucard-count" title={t('game.countHint', { n: card.count! })}>×{card.count}</span>}
            {card.links?.map(([id, name]) => (
              <button key={id} type="button" className="ucard-link" onClick={() => onGo?.(id)} disabled={!onGo}>
                <Icon name="link" size={13} /> {t('cards.linkedTo', { name })}
              </button>
            ))}
          </div>
        </div>
        {cost && (
          <span className={`ucard-cost ${cost.changed ? 'changed' : ''}`}>
            {cost.was != null && <s className="was">{cost.was}</s>}
            {cost.v} <small>{cost.l}</small>
          </span>
        )}
      </header>
      {(statSecs.length > 0 || leadStats.length > 0) && (
        <div className="sheet-stats">
          {statSecs.map((x, i) => <SheetStats key={i} sec={x} many={statSecs.length > 1 && !x.opts.hideTitle} q={q} />)}
          {leadStats.length > 0 && <StatGrid stats={leadStats} lost={[]} q={q} />}
        </div>
      )}
      {card.photo && <div className="ucard-photo sheet-photo" style={{ backgroundImage: `url(${card.photo})` }}>{band && <span className="ucard-stamp">{t('cards.campaignCopy')}</span>}</div>}
      <div className="sheet-cols">
        <div className="sheet-col">
          {tables.map((x, i) => <SheetTable key={i} sec={x} id={secId(x)} q={q} />)}
          {left.map(sectionOf)}
        </div>
        <div className="sheet-col">
          {leadTexts.length > 0 && <CardSection id="rules" title={t('cards.sec.rules')}><SheetText rows={leadTexts} q={q} /></CardSection>}
          {right.map(sectionOf)}
          {!!card.ledBy?.length && (
            <CardSection id="ledby" title={t('sheet.ledBy')}>
              <p className="ucard-chips sheet-pad">{card.ledBy.map((n) => <button key={n} type="button" className="chip small on" onClick={() => onName?.(n)} disabled={!onName}>{n}</button>)}</p>
            </CardSection>
          )}
          {!!card.detachment?.length && (
            <CardSection id="detachment" title={t('sheet.detachment', { n: card.detachment.length })}>
              <ul className="ucard-items rules-items">{card.detachment.map((it, i) => <RuleItemView key={i} it={it} q={q} />)}</ul>
            </CardSection>
          )}
          {!!card.offers?.length && (
            <CardSection id="offers" title={t('sheet.offers')}>
              <ul className="ucard-costs">{card.offers.map((o) => <li key={o.name}><span>{o.name}{o.upgrade && <small className="rules-badge">{t('rules.kind.upgrade')}</small>}</span>{o.cost != null && <b>{o.cost}</b>}</li>)}</ul>
            </CardSection>
          )}
          {!!ruleRefs?.length && (
            <CardSection id="linked" title={t('game.linked')}>
              <ul className="ucard-items rules-items">{ruleRefs.map((r, i) => <RuleItemView key={i} it={{ name: r.name, tag: r.tag, text: r.text }} q={q} from={r.from} />)}</ul>
            </CardSection>
          )}
          {!!card.stratagems?.length && (
            <CardSection id="strats" title={t('sheet.stratagems', { n: card.stratagems.length })}>
              <ul className="ucard-items rules-items">{card.stratagems.map((it, i) => <RuleItemView key={i} it={it} q={q} />)}</ul>
            </CardSection>
          )}
        </div>
      </div>
      {chips.length > 0 && (
        <footer className="sheet-kw">
          {chips.flatMap((sec) => sec.rows.map((x) => ({ x, filled: !!sec.opts.filled }))).map(({ x, filled }, i) => (
            <p key={i} className={filled ? 'filled' : ''}><b>{x.l}:</b> {chipsOf(x.v).map((c) => <GlossChip key={c} text={c} />)}</p>
          ))}
        </footer>
      )}
      {!!card.lost?.length && (
        <div className="sheet-lost"><TextItems texts={[]} lost={card.lost.filter((x) => !isSection(x))} q={q} /></div>
      )}
      {refs.length > 0 && (
        <CardSection id="refs" title={t('refs.title')}>
          <div className="ucard-refs"><RefChips links={refs} compact /></div>
        </CardSection>
      )}
      {!!card.history?.length && (
        <div className="ucard-foot">
          <button type="button" className="ucard-histbtn" aria-expanded={open} onClick={() => setOpen(!open)}>{t('cards.history', { n: card.history.length })}</button>
          {open && (
            <ol className="ucard-hist">
              {card.history.map((h, i) => (
                <li key={i}><span>{h.when}</span><span>{h.text}{h.state && h.state !== 'ok' && <em className={`ucard-state ${h.state}`}>{t(k(`cards.state.${h.state}`))}</em>}</span></li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

/** The cost row of a card (shown in the title bar): a number row called Points / pts in the player's language. */
export function useIsCost() {
  const t = useT();
  const labels = new Set([t('cards.row.points'), t('pile.pts'), 'points', 'pts'].map((x) => x.trim().toLowerCase()));
  return (x: Pick<InfoLine, 'l' | 't'>) => x.t === 'n' && labels.has(x.l.trim().toLowerCase());
}

/**
 * Rows of a card: type (123 / Aa), label, value; move up / down, remove; add a number, a text or a
 * section. Every row sits in a section the player names (owner requests 2026-11-28 and 2026-12-01):
 * rows of older cards are shown under "Profile" and "Weapons & rules" sections that can be renamed,
 * and a row belongs to the section above it (the arrows move it across sections). Phones get one
 * stacked row: type, label and tools on top, the value full width below.
 */
export function InfoEditor({ lines: raw, onChange, suggestions = [], plain = false, unitName = '', knownCols = [] }: {
  lines: InfoLine[]; onChange: (l: InfoLine[]) => void; suggestions?: string[]; plain?: boolean;
  /** Name of the unit: a profile turned into a table gets one row called like it */
  unitName?: string;
  /** Column sets of the player's other tables, to start a table from */
  knownCols?: string[][];
}) {
  const t = useT();
  const isCost = useIsCost();
  // List rows (plain) stay as they are; a card's rows all sit in renamable sections
  const lines = plain ? raw : withSections(raw, { stats: t('cards.sec.profile'), texts: t('cards.sec.rules') }, (x) => isCost(x) || isRefRow(x));
  const set = (i: number, x: InfoLine) => onChange(lines.map((y, j) => (j === i ? x : y)));
  const listId = useMemo(() => `labels-${Math.random().toString(36).slice(2, 8)}`, []);
  const secListId = `${listId}-s`;
  const add = (type: 'n' | 't') => onChange([...lines, { l: type === 'n' ? '' : t('cards.rule'), t: type, v: type === 'n' ? 0 : '' }]);
  const swap = (i: number, j: number) => onChange(lines.map((y, k) => (k === i ? lines[j] : k === j ? lines[i] : y)));
  const inSection = (i: number) => lines.slice(0, i).some(isSection);
  /** The section a row belongs to (its marker), for structured rows (tables…) */
  const headOf = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (isSection(lines[j])) return sectionInfo(lines[j]);
    return { kind: 'text' as SectionKind, cols: [] as string[], shapes: {} as Record<string, StatShape> };
  };
  const lastKind = (() => {
    for (let j = lines.length - 1; j >= 0; j--) if (isSection(lines[j])) return sectionInfo(lines[j]);
    return { kind: 'text' as SectionKind, cols: [] as string[], shapes: {} as Record<string, StatShape> };
  })();
  const addRow = (type: 'n' | 't') => {
    if (lastKind.kind === 'table' && type === 't') return onChange([...lines, { l: '', t: 't', v: tableValue(lastKind.cols.map(() => '')) }]);
    if (lastKind.kind === 'leads' && type === 't') return onChange([...lines, { l: t('sheet.leader'), t: 't', v: '' }]);
    if (lastKind.kind === 'chips' && type === 't') return onChange([...lines, { l: t('cards.sec.keywords'), t: 't', v: '' }]);
    add(type);
  };
  /** End (exclusive) of the section whose marker is at index i */
  const sectionEnd = (i: number) => {
    let j = i + 1;
    while (j < lines.length && !isSection(lines[j])) j++;
    return j;
  };
  /** Replaces a section (marker + rows) by a new marker and rows */
  const setSection = (i: number, head: InfoLine, rows: InfoLine[]) => onChange([...lines.slice(0, i), head, ...rows, ...lines.slice(sectionEnd(i))]);
  const changeKind = (i: number, kind: SectionKind) => {
    const x = lines[i];
    const info = sectionInfo(x);
    const r = convertSection(lines.slice(i + 1, sectionEnd(i)), info.kind, kind, info.cols, unitName);
    const cols = kind === 'table' ? (r.cols.length ? r.cols : ['', '', '']) : [];
    setSection(i, sectionRow(x.l, kind, cols), r.rows);
  };
  /** Columns of a table section, as many as its widest row (unnamed columns included) */
  const colsOf = (i: number) => {
    const cols = sectionInfo(lines[i]).cols;
    const widest = Math.max(0, ...lines.slice(i + 1, sectionEnd(i)).filter((y) => y.t === 't').map((y) => tableCells(y.v).cells.length));
    return [...cols, ...Array.from({ length: Math.max(0, widest - cols.length) }, () => '')];
  };
  const changeCols = (i: number, change: Parameters<typeof tableColumns>[2]) => {
    const x = lines[i];
    const r = tableColumns(lines.slice(i + 1, sectionEnd(i)), colsOf(i), change);
    setSection(i, sectionRow(x.l, 'table', r.cols), r.rows);
  };
  const renameCol = (i: number, j: number, name: string) => {
    const x = lines[i];
    const cols = colsOf(i);
    cols[j] = name;
    set(i, sectionRow(x.l, 'table', cols));
  };
  /** Index of the section marker a row belongs to (-1 before the first section) */
  const headIndex = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (isSection(lines[j])) return j;
    return -1;
  };
  /** Shape of a box of a stats band, chosen by the player (stored in the band's marker) */
  const setShape = (i: number, shape: StatShape) => {
    const j = headIndex(i);
    if (j < 0) return;
    const info = sectionInfo(lines[j]);
    set(j, statsRow(lines[j].l, { ...info.shapes, [lines[i].l.trim().toLowerCase()]: shape }));
  };
  /** Adds an element at the end of the section whose band is at index i (owner request 2026-12-02) */
  const addInto = (i: number, type: 'n' | 't') => {
    const { kind } = sectionInfo(lines[i]);
    const row: InfoLine = kind === 'table' && type === 't' ? { l: '', t: 't', v: tableValue(colsOf(i).map(() => '')) }
      : kind === 'leads' ? { l: t('sheet.leader'), t: 't', v: '' }
      : kind === 'chips' ? { l: t('cards.sec.keywords'), t: 't', v: '' }
      : type === 'n' ? { l: '', t: 'n', v: 0 } : { l: t('cards.rule'), t: 't', v: '' };
    const end = sectionEnd(i);
    if (folded.has(ordinal[i])) fold(ordinal[i]);
    onChange([...lines.slice(0, end), row, ...lines.slice(end)]);
  };
  /** Starts a table with the columns of another one (rows keep their cells in order) */
  const useCols = (i: number, cols: string[]) => {
    const x = lines[i];
    const rows = lines.slice(i + 1, sectionEnd(i)).map((y) => {
      if (y.t !== 't') return y;
      const c = tableCells(y.v);
      const tail = String(y.v).split('\n').slice(1).join('\n');
      return { ...y, v: tableValue(Array.from({ length: cols.length }, (_, j) => c.cells[j] ?? '')) + (tail ? `\n${tail}` : '') };
    });
    setSection(i, sectionRow(x.l, 'table', cols), rows);
  };
  // Folded sections of the editor (owner request 2026-12-02: long cards stay readable), by section order
  const [folded, setFolded] = useState<Set<number>>(() => new Set());
  const ordinal: number[] = [];
  {
    let n = -1;
    for (const y of lines) ordinal.push(isSection(y) ? ++n : n);
  }
  const sectionCount = ordinal.length ? Math.max(-1, ...ordinal) + 1 : 0;
  const fold = (n: number) => setFolded((f) => {
    const next = new Set(f);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    return next;
  });
  const rowsIn = (i: number) => sectionEnd(i) - i - 1;
  const colSets = [...new Map(knownCols.filter((c) => c.some(Boolean)).map((c) => [c.join('|'), c])).values()].slice(0, 12);
  const presets = ['cards.sec.profile', 'cards.sec.rules', 'cards.sec.ranged', 'cards.sec.melee', 'cards.sec.abilities', 'cards.sec.wargear', 'cards.sec.keywords'] as const;
  const tools = (i: number, removeLabel: string) => (
    <span className="info-tools">
      <IconButton icon="up" label={t('colours.layerUp')} disabled={i === 0} onClick={() => swap(i, i - 1)} />
      <IconButton icon="down" label={t('colours.layerDown')} disabled={i === lines.length - 1} onClick={() => swap(i, i + 1)} />
      <IconButton icon="trash" label={removeLabel} onClick={() => onChange(lines.filter((_, j) => j !== i))} />
    </span>
  );
  return (
    <div className="info-editor">
      <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id={secListId}>{presets.map((key) => <option key={key} value={t(key)} />)}</datalist>
      {!plain && sectionCount > 1 && (
        <div className="info-fold-all">
          <button type="button" className="btn small ghost" onClick={() => setFolded(new Set(Array.from({ length: sectionCount }, (_, n) => n)))}>{t('cards.foldAll')}</button>
          <button type="button" className="btn small ghost" disabled={!folded.size} onClick={() => setFolded(new Set())}>{t('cards.unfoldAll')}</button>
        </div>
      )}
      {lines.map((x, i) => isRefRow(x) ? null : !isSection(x) && ordinal[i] >= 0 && folded.has(ordinal[i]) ? null : isSection(x) ? (
        <div key={i} className={`info-row section ${folded.has(ordinal[i]) ? 'folded' : ''}`}
          onClick={(e) => { if (e.target === e.currentTarget) fold(ordinal[i]); }}>
          <button type="button" className="info-type s info-fold" aria-expanded={!folded.has(ordinal[i])}
            aria-label={t(folded.has(ordinal[i]) ? 'cards.unfold' : 'cards.fold')} title={t(folded.has(ordinal[i]) ? 'cards.unfold' : 'cards.fold')} onClick={() => fold(ordinal[i])}>
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
            {folded.has(ordinal[i]) && <small>{rowsIn(i)}</small>}
          </button>
          <input className="text-input" list={secListId} value={x.l} maxLength={LABEL_MAX} aria-label={t('cards.sectionTitle')} placeholder={t('cards.sectionTitle')}
            onChange={(e) => set(i, { ...x, l: e.target.value })} />
          {!plain && (
            <select className="select info-kind" value={sectionInfo(x).kind} aria-label={t('cards.kind')} title={t('cards.kindHint')}
              onChange={(e) => changeKind(i, e.target.value as SectionKind)}>
              {SECTION_KINDS.map((k2) => <option key={k2} value={k2}>{t(k(`cards.kind.${k2}`))}</option>)}
            </select>
          )}
          {tools(i, t('cards.removeSection'))}
          {(() => {
            const kind = plain ? 'text' : sectionInfo(x).kind;
            const full = lines.length >= MAX_LINES;
            const btn = (type: 'n' | 't', key: Parameters<typeof t>[0], primary = false) => (
              <button type="button" className={`btn small ${primary ? '' : 'ghost'}`} disabled={full} onClick={() => addInto(i, type)}>
                <Icon name="plus" size={13} /> {t(key)}
              </button>
            );
            return (
              <div className="info-sec-add" role="group" aria-label={t('cards.addHere', { name: x.l || '—' })}>
                <span className="hint small">{t('cards.addHere', { name: x.l || '—' })}</span>
                {kind === 'table' ? btn('t', 'cards.addItem', true)
                  : kind === 'costs' ? btn('n', 'cards.addCost', true)
                  : kind === 'chips' || kind === 'leads' ? btn('t', 'cards.addLine', true)
                  : <>{btn('n', 'cards.addNumber', true)}{btn('t', 'cards.addText')}</>}
              </div>
            );
          })()}
          {!plain && sectionInfo(x).kind === 'table' && (
            <div className="info-cols" role="group" aria-label={t('cards.cols')}>
              <span className="info-cols-head">{t('cards.cols')}</span>
              <div className="info-cols-list">
                {colsOf(i).map((c, j, all) => (
                  <span key={j} className="info-col">
                    <input className="text-input" value={c} maxLength={20} placeholder={`#${j + 1}`} aria-label={t('cards.colName', { n: j + 1 })}
                      onChange={(e) => renameCol(i, j, e.target.value)} />
                    <span className="info-col-tools">
                      <button type="button" className="icon-btn tiny" disabled={j === 0} aria-label={t('cards.colLeft')} onClick={() => changeCols(i, { move: j, to: j - 1 })}>‹</button>
                      <button type="button" className="icon-btn tiny" disabled={j === all.length - 1} aria-label={t('cards.colRight')} onClick={() => changeCols(i, { move: j, to: j + 1 })}>›</button>
                      <button type="button" className="icon-btn tiny" disabled={all.length <= 1} aria-label={t('cards.colRemove')} onClick={() => changeCols(i, { remove: j })}>×</button>
                    </span>
                  </span>
                ))}
                <button type="button" className="btn small ghost" disabled={colsOf(i).length >= 12} onClick={() => changeCols(i, { add: '' })}>
                  <Icon name="plus" size={13} /> {t('cards.colAdd')}
                </button>
              </div>
              {colSets.length > 0 && (
                <select className="select info-colsets" value="" aria-label={t('cards.colsFrom')} onChange={(e) => e.target.value && useCols(i, colSets[+e.target.value])}>
                  <option value="">{t('cards.colsFrom')}</option>
                  {colSets.map((c, j) => <option key={j} value={j}>{c.map((n, m) => n || `#${m + 1}`).join(' · ')}</option>)}
                </select>
              )}
            </div>
          )}
        </div>
      ) : !plain && headOf(i).kind === 'table' && x.t === 't' ? (() => {
        const head = headOf(i);
        const c = tableCells(x.v);
        for (let j = i - 1; j >= 0; j--) if (isSection(lines[j])) { head.cols = colsOf(j); break; }
        const n = Math.max(head.cols.length, c.cells.length, 1);
        const tail = String(x.v).split('\n').slice(1).join(' ');
        const setCells = (cells: string[]) => set(i, { ...x, v: tableValue(cells) + (tail ? `\n${tail}` : '') });
        return (
          <div key={i} className="info-row in-sections table-row">
            <input className="text-input info-label" value={x.l} maxLength={LABEL_MAX} aria-label={t('cards.label')} placeholder={t('cards.itemName')}
              onChange={(e) => set(i, { ...x, l: e.target.value })} />
            <span className="info-cells" style={{ gridTemplateColumns: `repeat(${n}, minmax(3rem, 1fr))` }}>
              {Array.from({ length: n }, (_, j) => (
                <label key={j}>
                  <small>{head.cols[j] ?? `#${j + 1}`}</small>
                  <input className="text-input" value={c.cells[j] ?? ''} maxLength={20}
                    onChange={(e) => setCells(Array.from({ length: n }, (_, m) => (m === j ? e.target.value : c.cells[m] ?? '')))} />
                </label>
              ))}
            </span>
            <input className="text-input info-chips" value={String(x.v).split('\n').slice(1).join(' ')} placeholder={t('cards.chipsPlaceholder')} aria-label={t('cards.chips')}
              onChange={(e) => set(i, { ...x, v: tableValue(c.cells) + (e.target.value ? `\n${e.target.value}` : '') })} />
            {tools(i, t('common.delete'))}
          </div>
        );
      })() : (
        <div key={i} className={`info-row ${inSection(i) ? 'in-sections' : ''}`}>
          <button type="button" className={`info-type ${x.t}`} onClick={() => set(i, toggleType(x))}
            aria-label={t(x.t === 'n' ? 'cards.typeNumber' : 'cards.typeText')} title={t('cards.toggleType')}>
            {x.t === 'n' ? '123' : 'Aa'}
          </button>
          <input className="text-input info-label" list={listId} value={x.l} maxLength={LABEL_MAX} aria-label={t('cards.label')} placeholder={t('cards.label')}
            onChange={(e) => {
              const j = !plain && headOf(i).kind === 'stats' ? headIndex(i) : -1;
              const shapes = j >= 0 ? sectionInfo(lines[j]).shapes : {};
              const old = x.l.trim().toLowerCase();
              if (j < 0 || !(old in shapes)) return set(i, { ...x, l: e.target.value });
              // A renamed box keeps the shape the player chose
              const { [old]: shape, ...rest } = shapes;
              const head = statsRow(lines[j].l, { ...rest, [e.target.value.trim().toLowerCase()]: shape });
              onChange(lines.map((y, m) => (m === i ? { ...x, l: e.target.value } : m === j ? head : y)));
            }} />
          {!plain && headOf(i).kind === 'stats' && (
            <select className="select info-shape" value={shapeOf(headOf(i).shapes, x.l)} aria-label={t('cards.shape')} title={t('cards.shape')}
              onChange={(e) => setShape(i, e.target.value as StatShape)}>
              {STAT_SHAPES.map((sh) => <option key={sh} value={sh}>{SHAPE_ICON[sh]} {t(k(`cards.shape.${sh}`))}</option>)}
            </select>
          )}
          {x.t === 'n' ? (
            <input className="num-input info-num" type="number" step="any" value={Number.isFinite(Number(x.v)) ? x.v : 0} aria-label={t('cards.value')}
              onChange={(e) => set(i, { ...x, v: e.target.value === '' ? 0 : Number(e.target.value) })} />
          ) : (
            <textarea className="text-input info-text" rows={2} value={String(x.v)} maxLength={TEXT_MAX} aria-label={t('cards.value')}
              placeholder={!plain && ['chips', 'leads'].includes(headOf(i).kind) ? t('cards.listPlaceholder') : t('cards.textPlaceholder')}
              onChange={(e) => set(i, { ...x, v: e.target.value })} />
          )}
          {tools(i, t('common.delete'))}
        </div>
      ))}
      <div className="field-row wrap info-add">
        <button type="button" className="btn small" disabled={lines.length >= MAX_LINES} onClick={() => addRow('n')}><Icon name="plus" size={14} /> {t(lastKind.kind === 'costs' ? 'cards.addCost' : 'cards.addNumber')}</button>
        <button type="button" className="btn small ghost" disabled={lines.length >= MAX_LINES || lastKind.kind === 'costs'} onClick={() => addRow('t')}><Icon name="plus" size={14} /> {t(lastKind.kind === 'table' ? 'cards.addItem' : 'cards.addText')}</button>
        <button type="button" className="btn small ghost" disabled={lines.length >= MAX_LINES} onClick={() => onChange([...lines, sectionRow('')])}><Icon name="layers" size={14} /> {t('cards.addSection')}</button>
        {!plain && (
          <button type="button" className="btn small ghost" disabled={lines.length >= MAX_LINES - 1}
            onClick={() => onChange([...lines, sectionRow('', 'table', colSets[0] ?? ['', '', '']), { l: '', t: 't', v: tableValue((colSets[0] ?? ['', '', '']).map(() => '')) }])}>
            <Icon name="grid" size={14} /> {t('cards.addTable')}
          </button>
        )}
      </div>
      {!plain && <p className="hint small">{t('cards.sectionHint')} {t('cards.kindHint')}</p>}
    </div>
  );
}

/**
 * Reference links of a card (rules pages, e.g. Wahapedia): kept as rows of its info list, so they
 * follow the card into decks, share links, games and campaign copies.
 */
export function CardRefsEditor({ lines, onChange }: { lines: InfoLine[]; onChange: (l: InfoLine[]) => void }) {
  const t = useT();
  const refs = refsOfRows(lines);
  const set = (next: RefLink[]) => {
    let out: InfoLine[] = lines.filter((x) => !isRefRow(x));
    for (const r of next) out = addRefRow(out, r, LABEL_MAX) as InfoLine[];
    onChange(out.slice(0, MAX_LINES));
  };
  return <RefLinksEditor links={refs} onChange={set} kinds={['factions', 'rules', 'boarding']} hint={t('refs.cardHint')}
    max={Math.min(8, MAX_LINES - (lines.length - refs.length))} />;
}

/** Saves the rows the database accepts (empty labels dropped). */
export const saveInfo = (lines: InfoLine[]) => cleanInfo(lines);

/**
 * Swipe mode: one full card per screen, swipe or arrows / keys, linked groups shown on the dots,
 * rule search across the deck. Read-only.
 */
export function SwipeDeck({ cards: raw, groups: rawGroups, title, total, band, costLabels, ruleRefs, rulesTab }: {
  cards: CardView[]; groups: Groups; title: string; total?: string; band?: [string, string];
  /** Cost row names: duplicates are compared without them and their costs summed */
  costLabels?: string[];
  /** Rules of the armies and played detachments, shown on the cards that name them */
  ruleRefs?: RuleRef[];
  /** The list's rules, for the Rules tab of the game mode */
  rulesTab?: (q: string) => ReactNode;
}) {
  const t = useT();
  const pts = [t('cards.row.points'), t('pile.pts'), 'points', 'pts', ...(costLabels ?? [])];
  // Game mode (owner request 2026-12-01): perfect duplicates once (×n), rules named on each card
  const { cards, groups } = useMemo(() => {
    const d = band ? { cards: raw, groups: rawGroups } : dedupeCards(raw, rawGroups, pts);
    return { cards: ruleRefs?.length ? d.cards.map((c) => ({ ...c, ruleRefs: linkedRules(c.rows, ruleRefs) })) : d.cards, groups: d.groups };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, rawGroups, ruleRefs, band]);
  const [tab, setTab] = useState<'cards' | 'overview' | 'rules'>('cards');
  const [i, setI] = useState(0);
  const [q, setQ] = useState('');
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  // One slide per attached unit (2026-12-02): a leader and the unit it leads are read together
  const slides = useMemo(() => {
    const byId = new Map(cards.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const out: CardView[][] = [];
    for (const g of groups) {
      const s2 = g.map((id) => byId.get(id)).filter((c): c is CardView => !!c && !seen.has(c.id));
      s2.forEach((c) => seen.add(c.id));
      if (s2.length) out.push(s2);
    }
    for (const c of cards) if (!seen.has(c.id)) out.push([c]);
    return out;
  }, [cards, groups]);
  const n = slides.length;
  const go = (j: number) => setI(Math.max(0, Math.min(n - 1, j)));
  const goId = (id: string) => go(slides.findIndex((s2) => s2.some((c) => c.id === id)));
  const goName = (name: string) => {
    const c = cards.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (c) goId(c.id);
  };
  const hits = useMemo(() => searchCards(cards.map((c) => ({ ...c, info: c.rows })), q), [cards, q]);
  useEffect(() => {
    if (i >= n) setI(Math.max(0, n - 1));
  }, [i, n]);
  if (!n) return <p className="hint">{t('cards.deckEmpty')}</p>;
  return (
    <div className="swipe">
      <div className="swipe-bar"><strong>{title}</strong>{total && <span>{total}</span>}</div>
      <div className="segmented view-switch game-tabs" role="tablist" aria-label={t('game.mode')}>
        <button role="tab" aria-selected={tab === 'cards'} className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>{t('game.cards', { n: cards.length })}</button>
        <button role="tab" aria-selected={tab === 'overview'} className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>{t('game.overview')}</button>
        {rulesTab && <button role="tab" aria-selected={tab === 'rules'} className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>{t('rules.tab')}</button>}
      </div>
      <label className="swipe-search">
        <span aria-hidden>⌕</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cards.searchPlaceholder')} aria-label={t('cards.search')} />
      </label>
      {tab === 'overview' && <GameOverview cards={cards} q={q} costLabels={pts} onPick={(id) => { setTab('cards'); goId(id); }} />}
      {tab === 'rules' && rulesTab?.(q)}
      {tab === 'cards' && q.trim() && (
        <div className="swipe-hits" aria-live="polite">
          {hits.length ? hits.map((c) => <button key={c.id} className="chip small on" onClick={() => goId(c.id)}>{c.name}</button>) : <span className="hint">{t('cards.noHit')}</span>}
        </div>
      )}
      {tab === 'cards' && <>
      <div
        className="swipe-viewport"
        tabIndex={0}
        aria-roledescription="carousel"
        onKeyDown={(e) => (e.key === 'ArrowLeft' ? go(i - 1) : e.key === 'ArrowRight' ? go(i + 1) : undefined)}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, input, a')) return;
          start.current = e.clientX;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => start.current != null && setDx(e.clientX - start.current)}
        onPointerUp={() => {
          if (start.current == null) return;
          start.current = null;
          if (dx < -50) go(i + 1);
          else if (dx > 50) go(i - 1);
          setDx(0);
        }}
        onPointerCancel={() => ((start.current = null), setDx(0))}
      >
        <div className={`swipe-track ${dx ? 'drag' : ''}`} style={{ transform: `translateX(calc(${-i * 100}% + ${dx}px))` }}>
          {slides.map((s2, si) => (
            <div key={s2[0].id} className={`swipe-slide ${s2.length > 1 ? 'attached' : ''}`} aria-hidden={si !== i}>
              {s2.map((c, ci) => (
                <div key={c.id} className="swipe-member">
                  {ci > 0 && <p className="swipe-attached"><Icon name="link" size={13} /> {t('game.attached', { name: s2[0].name })}</p>}
                  <UnitCard card={c} q={q} band={band} onGo={goId} onName={goName} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="swipe-nav">
        <button className="swipe-arrow" onClick={() => go(i - 1)} disabled={i === 0} aria-label={t('cards.prev')}>‹</button>
        <div className="swipe-mid">
          <span className="tab">{i + 1} / {n}</span>
          <div className="swipe-dots">
            {slides.map((s2, si) => (
              <span key={s2[0].id} className={`swipe-grp ${s2.length > 1 ? 'linked' : ''}`}>
                <button className={si === i ? 'on' : ''} onClick={() => go(si)} aria-label={s2.map((c) => c.name).join(' + ')} />
              </span>
            ))}
          </div>
        </div>
        <button className="swipe-arrow" onClick={() => go(i + 1)} disabled={i === n - 1} aria-label={t('cards.next')}>›</button>
      </div>
      </>}
    </div>
  );
}

/**
 * Game mode overview: every unit of the list on one screen, its stats in one line and the names of its
 * weapons and abilities by section; a tap opens its card. The search filters it.
 */
function GameOverview({ cards, q, costLabels, onPick }: { cards: CardView[]; q: string; costLabels: string[]; onPick: (id: string) => void }) {
  const t = useT();
  const cost = new Set(costLabels.map((l) => l.trim().toLowerCase()));
  const shown = q.trim() ? searchCards(cards.map((c) => ({ ...c, info: c.rows })), q) : cards;
  if (!shown.length) return <p className="hint">{t('cards.noHit')}</p>;
  return (
    <ul className="game-overview">
      {shown.map((c) => {
        const price = c.rows.find((x) => x.t === 'n' && cost.has(x.l.trim().toLowerCase()));
        const { lead, sections } = splitSections(c.rows.filter((x) => x !== price && !isRefRow(x)));
        // Structured cards: the first stats band; older cards: every number row
        const band1 = sections.find((s) => s.kind === 'stats');
        const stats = band1 ? band1.rows : [...lead, ...sections.flatMap((s) => s.rows)].filter((x) => x.t === 'n');
        const named = [{ title: '', rows: lead.filter((x) => x.t === 't') }, ...sections.filter((s) => !['stats', 'costs', 'chips', 'leads'].includes(s.kind)).map((s) => ({ title: s.title, rows: s.rows.filter((x) => x.t === 't') }))].filter((s) => s.rows.length);
        return (
          <li key={c.id} style={{ ['--army' as string]: c.colour, ['--role' as string]: ROLE_INK[c.role] }}>
            <button type="button" className="game-ov-head" onClick={() => onPick(c.id)}>
              <b><Hl text={c.name} q={q} /></b>
              {(c.count ?? 1) > 1 && <span className="ucard-count">×{c.count}</span>}
              <span className={`role-pill role-${c.role}`}>{t(k(`role.${c.role}`))}</span>
              {price && <span className="game-ov-cost">{price.v} <small>{price.l}</small></span>}
            </button>
            {stats.length > 0 && (
              <div className="game-ov-stats">
                {stats.map((x, i) => <span key={i}><small>{x.l}</small><b>{x.v}</b></span>)}
              </div>
            )}
            {named.map((s, i) => (
              <p key={i} className="game-ov-names">
                {s.title && <small className="muted">{s.title} · </small>}
                {s.rows.map((x, j) => <span key={j} className="chip small"><Hl text={x.l} q={q} /></span>)}
              </p>
            ))}
            {!!c.ruleRefs?.length && <p className="game-ov-names"><small className="muted">{t('game.linked')} · </small>{c.ruleRefs.map((r, j) => <span key={j} className="chip small on">{r.name}</span>)}</p>}
          </li>
        );
      })}
    </ul>
  );
}
