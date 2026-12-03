import { useMemo } from 'react';
import { k, useT } from '../../core/i18n';
import { Icon } from '../../core/ui/ui';
import type { CardView } from '../../paint/components/UnitCard';
import { useInfoOf } from '../../paint/components/UnitCard';
import { attachEntry, cleanEntries, unitOf, type Entry } from '../../paint/hobby/entries';
import {
  applyChoices, cardKeywords, cardLeads, cardTiers, detachmentRulesFor, isUpgrade, kw, listWarnings, musterOf, offersOf, sizeOf, stratagemsFor, takeProblem, tierCost, tierLabels,
  type ListWarning, type Offer,
} from '../../paint/hobby/muster';
import { cleanPicks, type RuleItem } from '../../paint/hobby/rules';
import { useHobby, type Army, type LocalDeck } from '../../paint/hobby/store';
import { DetBadges } from './RulesPanel';
import { COLOSSEUM_POINTS, COLOSSEUM_SIZE, colosseumWarnings } from '../lib/colosseum';

/**
 * List building (owner decisions 2026-12-02): battle size, detachments and their points, force
 * disposition, and the warnings of the list (points, detachment points, copies, enhancements,
 * warlord, leaders). Everything comes from the armies' rules and cards; warnings never block.
 */

/** What a list needs to know about its armies: rules, picked detachments, battle size, cards. */
export function useListContext(deck: LocalDeck, armies: Army[]) {
  const infoOf = useInfoOf();
  return useMemo(() => {
    const unitById = new Map(armies.flatMap((a) => a.units.map((u) => [u.id, { a, u }] as const)));
    const ids = new Set(deck.groups.flat().map((key) => unitOf(key, deck.entries)));
    const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
    const rules = used.map((a) => a.rules);
    const picks = cleanPicks(deck.detachments, used);
    const muster = musterOf(rules);
    // King of the Colosseum: the Incursion limits, 600 points, its own checks (copies included)
    const colosseum = deck.meta?.size === COLOSSEUM_SIZE;
    const base = colosseum ? sizeOf(muster, undefined, COLOSSEUM_POINTS) : sizeOf(muster, deck.meta?.size, deck.limit);
    const size = colosseum ? { ...(base ?? {}), name: COLOSSEUM_SIZE, points: COLOSSEUM_POINTS, units: undefined } : base;
    const offers = offersOf(rules, picks);
    const allEnh = used.flatMap((a) => a.rules?.detachments ?? []).flatMap((d) => d.groups.flatMap((g) => g.items)).filter((it) => it.kind === 'enhancement' || it.kind === 'upgrade' || it.cost != null);
    const picked = used.flatMap((a) => a.rules?.detachments ?? []).filter((d) => picks.includes(d.id));
    const stratagems = picked.flatMap((d) => d.groups.flatMap((g) => g.items)).filter((it) => it.kind === 'stratagem');
    // Detachment rules of the played detachments, with the detachment name as tag
    const detRules = picked.flatMap((d) => d.groups.filter((g) => !g.items.some((it) => it.kind && it.kind !== 'rule')).flatMap((g) => g.items.map((it) => ({ ...it, tag: it.tag || d.name }))));
    const sourceOf = (key: string) => {
      const x = unitById.get(unitOf(key, deck.entries));
      return x ? { name: x.u.name, card: infoOf(x.u), costLabel: x.a.costLabel || 'Points', army: x.a } : undefined;
    };
    return { used, rules, picks, muster, size, colosseum, offers, allEnh, stratagems, detRules, sourceOf };
  }, [deck, armies, infoOf]);
}

/** Labels of the rows the choices write, in the player's language. */
export function useChoiceLabels() {
  const t = useT();
  return { enhancement: t('muster.enhRow'), warlord: t('muster.warlordRow'), points: t('cards.row.points') };
}

/** Writes the entries after a change of choices (costs of every copy recomputed). */
export function saveChoices(deck: LocalDeck, armies: Army[], next: { entries?: LocalDeck['entries']; groups?: LocalDeck['groups'] }, ctx: ReturnType<typeof useListContext>, labels: ReturnType<typeof useChoiceLabels>) {
  const groups = next.groups ?? deck.groups;
  const entries = cleanEntries(groups, next.entries ?? deck.entries);
  const src = (key: string) => {
    const s = ctx.sourceOf(key) ?? (() => {
      const u = armies.flatMap((a) => a.units.map((x) => ({ a, x }))).find(({ x }) => x.id === unitOf(key, entries));
      return u ? { name: u.x.name, card: u.x.info ?? [], costLabel: u.a.costLabel || labels.points, army: u.a } : undefined;
    })();
    return s ? { ...s, costLabel: s.army.costLabel || labels.points } : undefined;
  };
  const priced = applyChoices(groups.flat(), entries, src, ctx.allEnh, labels);
  useHobby.getState().updateDeck(deck.id, { groups, entries: cleanEntries(groups, priced) });
}

/** One warning in the player's words. */
function warningText(t: ReturnType<typeof useT>, w: ListWarning) {
  return t(k(`warn.${w.code}`), { name: w.name ?? '', unit: w.unit ?? '', n: w.n ?? 0, max: w.max ?? 0 });
}

/** Battle size, detachments with their points, disposition, then the warnings of the list. */
export function ListBuilderPanel({ deck, armies, cards }: { deck: LocalDeck; armies: Army[]; cards: CardView[] }) {
  const t = useT();
  const ctx = useListContext(deck, armies);
  const { used, picks, muster, size } = ctx;
  const update = useHobby.getState().updateDeck;
  const total = cards.reduce((s, c) => s + (Number(c.rows.find((x) => x.t === 'n' && /^(points?|pts)$/i.test(x.l.trim()))?.v) || 0), 0);
  const groupOf = new Map(deck.groups.flatMap((g, gi) => g.map((key) => [key, gi] as const)));
  const listUnits = cards.map((c) => ({ key: c.id, name: c.name, rows: c.rows, entry: deck.entries?.[c.id], group: groupOf.get(c.id) ?? -1 }));
  const warnings = [
    ...listWarnings({ units: listUnits, rules: ctx.rules, picked: picks, total, limit: deck.limit, size }),
    ...(ctx.colosseum ? colosseumWarnings(listUnits, picks.length) : []),
  ];
  const dets = used.flatMap((a) => a.rules?.detachments ?? []);
  const dp = dets.filter((d) => picks.includes(d.id)).reduce((s, d) => s + (d.dp ?? 0), 0);
  const enhUsed = (() => {
    const seen = new Set<string>();
    let n = 0;
    for (const e of Object.values(deck.entries ?? {})) {
      if (!e.enh) continue;
      const it = ctx.allEnh.find((x) => kw(x.name) === kw(e.enh!));
      if (it && isUpgrade(it)) {
        if (!seen.has(kw(it.name))) n++;
        seen.add(kw(it.name));
      } else n++;
    }
    return n;
  })();
  const dispositions = [...new Set(dets.filter((d) => picks.includes(d.id)).flatMap((d) => d.dispositions ?? []))];
  const toggle = (id: string) => update(deck.id, { detachments: picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id] });
  if (!used.length) return null;
  return (
    <section className="card list-builder">
      <h2>{t('build.title')}</h2>
      <div className="field-row wrap">
        {muster?.sizes.length ? (
          <label className="field">
            <span>{t('build.size')}</span>
            <select className="select" value={size?.name ?? ''} onChange={(e) => {
              if (e.target.value === COLOSSEUM_SIZE) return update(deck.id, { meta: { ...deck.meta, size: COLOSSEUM_SIZE }, limit: COLOSSEUM_POINTS });
              const z = muster.sizes.find((x) => x.name === e.target.value);
              update(deck.id, { meta: { ...deck.meta, size: z?.name }, ...(z ? { limit: z.points } : null) });
            }}>
              <option value="">{t('build.sizeNone')}</option>
              {muster.sizes.map((z) => <option key={z.name} value={z.name}>{z.name} · {z.points}</option>)}
              <option value={COLOSSEUM_SIZE}>{t('colo.title')} · {COLOSSEUM_POINTS}</option>
            </select>
          </label>
        ) : <p className="hint small">{t('build.noMuster')}</p>}
        {ctx.colosseum && <a className="small" href="/play/colosseum">{t('colo.rulesLink')}</a>}
        <label className="field">
          <span>{t('build.disposition')}</span>
          <input className="text-input" list={`disp-${deck.id}`} value={deck.meta?.disposition ?? ''} maxLength={60}
            onChange={(e) => update(deck.id, { meta: { ...deck.meta, disposition: e.target.value || undefined } })} />
          <datalist id={`disp-${deck.id}`}>{dispositions.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
      </div>
      {dets.length > 0 && (
        <div className="rules-picks" role="group" aria-label={t('build.detachments')}>
          <span className="hint small">{t('build.detachments')}{size?.dp != null ? ` · ${t('build.dpUsed', { n: dp, max: size.dp })}` : dp ? ` · ${t('rules.dp', { n: dp })}` : ''}</span>
          {dets.map((d) => (
            <button key={d.id} type="button" className={`chip small ${picks.includes(d.id) ? 'on' : ''}`} aria-pressed={picks.includes(d.id)} onClick={() => toggle(d.id)}>
              {d.name || '—'}<DetBadges det={d} />
            </button>
          ))}
        </div>
      )}
      <p className="build-totals">
        <span className={size && total > size.points ? 'over' : ''}><b>{total}</b>{size || deck.limit ? ` / ${size?.points ?? deck.limit}` : ''} {t('pile.pts')}</span>
        {size?.enh != null && <span>{t('build.enhUsed', { n: enhUsed, max: size.enh })}</span>}
      </p>
      {warnings.length ? (
        <details className="build-warnings" open>
          <summary><Icon name="bell" size={14} /> {t('build.warnings', { n: warnings.length })}</summary>
          <ul>{warnings.map((w, i) => <li key={i}>{warningText(t, w)}</li>)}</ul>
        </details>
      ) : <p className="notice small"><Icon name="check" size={14} /> {t('build.ok')}</p>}
      <p className="hint small">{t('build.hint')}</p>
    </section>
  );
}

/** Why an offer cannot go on this unit, in words (empty when it can). */
function offerProblem(t: ReturnType<typeof useT>, o: Offer, keys: Set<string>, ctx: ReturnType<typeof useListContext>, name?: string) {
  const why = takeProblem(o.item, keys, ctx.muster, name);
  return why ? t(k(`choice.why.${why}`)) : '';
}

/** Choices of one entry: size and cost tier, enhancement, warlord, the unit it is attached to. */
export function EntryChoices({ deck, armies, entryKey, cards }: { deck: LocalDeck; armies: Army[]; entryKey: string; cards: CardView[] }) {
  const t = useT();
  const ctx = useListContext(deck, armies);
  const labels = useChoiceLabels();
  const src = ctx.sourceOf(entryKey);
  if (!src) return null;
  const entry: Entry = deck.entries?.[entryKey] ?? { rows: [] };
  const tiers = cardTiers(src.card);
  const labelsT = tierLabels(tiers);
  const keys = cardKeywords(src.card, src.name);
  const copy = deck.groups.flat().filter((key) => ctx.sourceOf(key)?.name === src.name).indexOf(entryKey) + 1;
  const offers = ctx.offers;
  const set = (patch: Partial<Entry>) => {
    const next = { ...entry, ...patch };
    for (const f of ['tier', 'enh'] as const) if (!next[f]) delete next[f];
    if (!next.warlord) delete next.warlord;
    saveChoices(deck, armies, { entries: { ...(deck.entries ?? {}), [entryKey]: next } }, ctx, labels);
  };
  // Units of the list this one can lead (by name), for "Attached to"
  const leads = cardLeads(src.card);
  const canLead = new Set([...leads.leader, ...leads.support].map(kw));
  const group = deck.groups.find((g) => g.includes(entryKey)) ?? [];
  const attachedTo = group.length > 1 && group[0] !== entryKey ? group[0] : '';
  const targets = cards.filter((c) => c.id !== entryKey && canLead.has(kw(c.name)));
  const price = tiers.length ? tierCost(tiers, entry.tier, copy) : null;
  return (
    <section className="card-section entry-choices">
      <h3>{t('choice.title')}</h3>
      <div className="field-row wrap">
        {labelsT.length > 0 && (
          <label className="field">
            <span>{t('choice.tier')}</span>
            <select className="select" value={entry.tier ?? ''} onChange={(e) => set({ tier: e.target.value || undefined })}>
              <option value="">{t('choice.none')}</option>
              {labelsT.map((l) => <option key={l} value={l}>{l} · {tierCost(tiers, l, copy)}</option>)}
            </select>
          </label>
        )}
        {offers.length > 0 && (
          <label className="field">
            <span>{t('choice.enh')}</span>
            <select className="select" value={entry.enh ?? ''} onChange={(e) => set({ enh: e.target.value || undefined })}>
              <option value="">{t('choice.none')}</option>
              {offers.map((o) => {
                const why = offerProblem(t, o, keys, ctx, src.name);
                return <option key={`${o.detachment.id}:${o.item.name}`} value={o.item.name}>{o.item.name}{o.item.cost != null ? ` · ${o.item.cost}` : ''}{isUpgrade(o.item) ? ` · ${t('rules.kind.upgrade')}` : ''}{why ? ` (${why})` : ''}</option>;
              })}
              {entry.enh && !offers.some((o) => kw(o.item.name) === kw(entry.enh!)) && <option value={entry.enh}>{entry.enh} ({t('choice.why.notPicked')})</option>}
            </select>
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={!!entry.warlord} onChange={(e) => set({ warlord: e.target.checked || undefined })} /> {t('choice.warlord')}
        </label>
        {(targets.length > 0 || attachedTo) && (
          <label className="field">
            <span>{t('choice.attach')}</span>
            <select className="select" value={attachedTo} onChange={(e) => saveChoices(deck, armies, { groups: attachEntry(deck.groups, entryKey, e.target.value || null) }, ctx, labels)}>
              <option value="">{t('choice.attachNone')}</option>
              {[...targets.map((c) => [c.id, c.name] as const), ...(attachedTo && !targets.some((c) => c.id === attachedTo) ? [[attachedTo, cards.find((c) => c.id === attachedTo)?.name ?? '—'] as const] : [])]
                .map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      {(price != null || entry.enh) && <p className="hint small">{t('choice.costAuto')}</p>}
    </section>
  );
}

/** Extras of a list's cards (unit sheet): units that can lead it, its stratagems, the enhancements it can take. */
export function enrichCards(cards: CardView[], ctx: ReturnType<typeof useListContext>): CardView[] {
  const leadsOf = cards.map((c) => ({ c, l: cardLeads(c.rows) }));
  return cards.map((c) => {
    const keys = cardKeywords(c.rows, c.name);
    const ledBy = [...new Set(leadsOf.filter(({ c: o, l }) => o.id !== c.id && [...l.leader, ...l.support].map(kw).includes(kw(c.name))).map(({ c: o }) => o.name))];
    const stratagems: RuleItem[] = stratagemsFor(keys, ctx.stratagems, c.name);
    const offers = ctx.offers.filter((o) => !takeProblem(o.item, keys, ctx.muster, c.name)).map((o) => ({ name: o.item.name, cost: o.item.cost, upgrade: isUpgrade(o.item) }));
    // What changes this unit: its enhancement (full text) and the detachment rules that apply to it
    const values = new Set(c.rows.filter((r) => r.t === 't').map((r) => kw(String(r.v))));
    const enh = ctx.allEnh.filter((it) => values.has(kw(it.name))).map((it) => ({ ...it, tag: [it.tag, it.kind === 'upgrade' ? 'upgrade' : 'enhancement'].filter(Boolean).join(' · ') }));
    const detachment = [...enh, ...detachmentRulesFor(ctx.detRules, c.name)];
    return { ...c, ...(ledBy.length ? { ledBy } : null), ...(stratagems.length ? { stratagems } : null), ...(offers.length ? { offers } : null), ...(detachment.length ? { detachment } : null) };
  });
}
