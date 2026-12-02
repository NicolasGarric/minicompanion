import { useMemo, useState } from 'react';
import { useT } from '../../core/i18n';
import { Icon, IconButton, Modal } from '../../core/ui/ui';
import { CardSection, RuleItemView } from '../../paint/components/UnitCard';
import { GlossaryList, GlossaryProvider } from '../../paint/components/Glossary';
import { hid, useHobby, type Army, type LocalDeck } from '../../paint/hobby/store';
import { unitOf } from '../../paint/hobby/entries';
import type { RuleRef } from '../../paint/hobby/gameMode';
import { cleanPicks, cleanMuster, hasRules, listRules, matchRule, RULE_KINDS, RULES_MAX, EMPTY_RULES, type ArmyRules, type BattleSize, type Detachment, type GlossaryItem, type Muster, type RuleBlock, type RuleGroup, type RuleItem, type RuleKind } from '../../paint/hobby/rules';

/**
 * Rules of an army and of a list (owner request 2026-12-01). The army keeps its rules (titled groups
 * and detachments, see `rules.ts`); a list picks the detachments it plays and its Rules tab shows only
 * those, with a search. Everything stays private to the player.
 */

const fmtDate = (at?: number) => (at ? new Date(at).toLocaleDateString() : '');

/** Read view: each group is a foldable band (like the card sections), rules as name bars + text. */
export function RulesBook({ blocks, q = '', scope }: { blocks: RuleBlock[]; q?: string; scope: string }) {
  const t = useT();
  let shown = 0;
  const out = blocks.map((b, bi) => {
    const groups = b.groups.map((g) => ({ ...g, items: g.items.filter((it) => matchRule(it, q)) })).filter((g) => g.items.length);
    shown += groups.length;
    if (!groups.length) return null;
    return (
      <div key={bi} className="rules-block">
        {b.title && <h3 className="rules-det">{b.title}<DetBadges det={b.det} /></h3>}
        {!!b.det?.dispositions?.length && <p className="hint small rules-disp">{t('rules.dispositions', { names: b.det.dispositions.join(', ') })}</p>}
        {groups.map((g, gi) => (
          <CardSection key={gi} id={`r:${scope}:${b.title.toLowerCase()}:${g.title.toLowerCase()}`} title={g.title || '—'}>
            <ul className="ucard-items rules-items">
              {g.items.map((it, i) => <RuleItemView key={i} it={it} q={q} />)}
            </ul>
          </CardSection>
        ))}
      </div>
    );
  });
  if (!shown) return <p className="hint">{t(q.trim() ? 'cards.noHit' : 'rules.empty')}</p>;
  return <div className="rules-book ucard">{out}</div>;
}

/** Detachment points and unique tag next to a detachment's name. */
export function DetBadges({ det }: { det?: Pick<Detachment, 'dp' | 'unique'> }) {
  const t = useT();
  if (!det || (det.dp == null && !det.unique)) return null;
  return (
    <span className="rules-det-badges">
      {det.dp != null && <span className="rules-cp">{t('rules.dp', { n: det.dp })}</span>}
      {det.unique && <span className="rules-badge">{t('rules.unique', { tag: det.unique })}</span>}
    </span>
  );
}

/** The structured fields of a rule, shown by its type (stratagem: CP and parts; enhancement: cost and who). */
function ItemFields({ it, onChange }: { it: RuleItem; onChange: (x: RuleItem) => void }) {
  const t = useT();
  const kind = it.kind ?? 'rule';
  const txt = (key: keyof RuleItem, label: string, max: number = RULES_MAX.part, rows = 0) => (
    <label className="field rules-field">
      <span>{label}</span>
      {rows ? (
        <textarea className="text-input" rows={rows} value={String(it[key] ?? '')} maxLength={max} onChange={(e) => onChange({ ...it, [key]: e.target.value || undefined })} />
      ) : (
        <input className="text-input" value={String(it[key] ?? '')} maxLength={max} onChange={(e) => onChange({ ...it, [key]: e.target.value || undefined })} />
      )}
    </label>
  );
  return (
    <div className="rules-fields">
      <label className="field rules-field">
        <span>{t('rules.kind')}</span>
        <select className="select" value={kind} onChange={(e) => onChange({ ...it, kind: e.target.value === 'rule' ? undefined : (e.target.value as RuleKind) })}>
          {RULE_KINDS.map((k2) => <option key={k2} value={k2}>{t(`rules.kind.${k2}` as 'rules.kind.rule')}</option>)}
        </select>
      </label>
      {(kind === 'enhancement' || kind === 'upgrade') && (
        <>
          <label className="field rules-field">
            <span>{t('rules.cost')}</span>
            <input className="num-input" type="number" min={0} max={9999} value={it.cost ?? ''} onChange={(e) => onChange({ ...it, cost: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))) })} />
          </label>
          {txt('only', t('rules.only'), 200)}
        </>
      )}
      {kind === 'stratagem' && (
        <>
          {txt('cp', t('rules.cp'), 10)}
          {txt('type', t('rules.category'), 60)}
          {txt('when', t('rules.when'), RULES_MAX.part, 2)}
          {txt('target', t('rules.target'), RULES_MAX.part, 2)}
          {txt('effect', t('rules.effect'), RULES_MAX.part, 3)}
          {txt('restrictions', t('rules.restrictions'), RULES_MAX.part, 2)}
        </>
      )}
    </div>
  );
}

/** Titled groups of rules, each rule a name, a tag and a text. */
function GroupsEditor({ groups, onChange, presets }: { groups: RuleGroup[]; onChange: (g: RuleGroup[]) => void; presets: string[] }) {
  const t = useT();
  const listId = useMemo(() => `rg-${hid()}`, []);
  const setG = (gi: number, g: RuleGroup) => onChange(groups.map((x, j) => (j === gi ? g : x)));
  const move = <T,>(arr: T[], i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const out = arr.slice();
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  };
  return (
    <div className="rules-groups">
      <datalist id={listId}>{presets.map((p) => <option key={p} value={p} />)}</datalist>
      {groups.map((g, gi) => (
        <div key={gi} className="rules-group">
          <div className="info-row section">
            <span className="info-type s" aria-hidden="true"><Icon name="layers" size={14} /></span>
            <input className="text-input" list={listId} value={g.title} maxLength={RULES_MAX.title} placeholder={t('rules.groupTitle')} aria-label={t('rules.groupTitle')}
              onChange={(e) => setG(gi, { ...g, title: e.target.value })} />
            <span className="info-tools">
              <IconButton icon="up" label={t('colours.layerUp')} disabled={gi === 0} onClick={() => onChange(move(groups, gi, -1))} />
              <IconButton icon="down" label={t('colours.layerDown')} disabled={gi === groups.length - 1} onClick={() => onChange(move(groups, gi, 1))} />
              <IconButton icon="trash" label={t('rules.removeGroup')} onClick={() => onChange(groups.filter((_, j) => j !== gi))} />
            </span>
          </div>
          {g.items.map((it, i) => {
            const setI = (x: RuleItem) => setG(gi, { ...g, items: g.items.map((y, j) => (j === i ? x : y)) });
            return (
              <div key={i} className="rules-item in-sections">
                <div className="rules-item-top">
                  <input className="text-input" value={it.name} maxLength={RULES_MAX.name} placeholder={t('rules.name')} aria-label={t('rules.name')}
                    onChange={(e) => setI({ ...it, name: e.target.value })} />
                  <input className="text-input rules-tag-input" value={it.tag ?? ''} maxLength={RULES_MAX.tag} placeholder={t('rules.tag')} aria-label={t('rules.tag')}
                    onChange={(e) => setI({ ...it, tag: e.target.value })} />
                </div>
                <ItemFields it={it} onChange={setI} />
                <textarea className="text-input" rows={3} value={it.text} maxLength={RULES_MAX.text} placeholder={t('rules.text')} aria-label={t('rules.text')}
                  onChange={(e) => setI({ ...it, text: e.target.value })} />
                <span className="info-tools">
                  <IconButton icon="up" label={t('colours.layerUp')} disabled={i === 0} onClick={() => setG(gi, { ...g, items: move(g.items, i, -1) })} />
                  <IconButton icon="down" label={t('colours.layerDown')} disabled={i === g.items.length - 1} onClick={() => setG(gi, { ...g, items: move(g.items, i, 1) })} />
                  <IconButton icon="trash" label={t('common.delete')} onClick={() => setG(gi, { ...g, items: g.items.filter((_, j) => j !== i) })} />
                </span>
              </div>
            );
          })}
          <button type="button" className="btn small ghost rules-add-item" disabled={g.items.length >= RULES_MAX.items}
            onClick={() => setG(gi, { ...g, items: [...g.items, { name: '', text: '' }] })}>
            <Icon name="plus" size={14} /> {t('rules.addRule')}
          </button>
        </div>
      ))}
      <button type="button" className="btn small" disabled={groups.length >= RULES_MAX.groups} onClick={() => onChange([...groups, { title: '', items: [{ name: '', text: '' }] }])}>
        <Icon name="layers" size={14} /> {t('rules.addGroup')}
      </button>
    </div>
  );
}

/** The army's rules: its own groups, then its detachments, each with its groups. */
function RulesEditor({ rules, onChange }: { rules: ArmyRules; onChange: (r: ArmyRules) => void }) {
  const t = useT();
  const armyPresets = [t('rules.preset.army'), t('rules.preset.abilities'), t('rules.preset.notes')];
  const detPresets = [t('rules.preset.detachment'), t('rules.preset.enhancements'), t('rules.preset.stratagems'), t('rules.preset.notes')];
  return (
    <div className="rules-editor">
      <h3>{t('rules.army')}</h3>
      <GroupsEditor groups={rules.groups} presets={armyPresets} onChange={(groups) => onChange({ ...rules, groups })} />
      <h3>{t('rules.detachments')}</h3>
      <p className="hint small">{t('rules.detachmentsHint')}</p>
      {rules.detachments.map((d, di) => (
        <details key={d.id} className="rules-det-edit" open={rules.detachments.length === 1}>
          <summary>{d.name || '—'} <small className="hint">({d.groups.reduce((n, g) => n + g.items.length, 0)})</small></summary>
          <div className="field-row wrap">
            <input className="text-input" value={d.name} maxLength={RULES_MAX.title} placeholder={t('rules.detachmentName')} aria-label={t('rules.detachmentName')}
              onChange={(e) => onChange({ ...rules, detachments: rules.detachments.map((x, j) => (j === di ? { ...x, name: e.target.value } : x)) })} />
            <label className="field rules-field small">
              <span>{t('rules.dpLabel')}</span>
              <input className="num-input" type="number" min={0} max={20} value={d.dp ?? ''}
                onChange={(e) => onChange({ ...rules, detachments: rules.detachments.map((x, j) => (j === di ? { ...x, dp: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))) } : x)) })} />
            </label>
            <label className="field rules-field small">
              <span>{t('rules.uniqueLabel')}</span>
              <input className="text-input" value={d.unique ?? ''} maxLength={40}
                onChange={(e) => onChange({ ...rules, detachments: rules.detachments.map((x, j) => (j === di ? { ...x, unique: e.target.value || undefined } : x)) })} />
            </label>
            <IconButton icon="trash" label={t('rules.removeDetachment')} onClick={() => onChange({ ...rules, detachments: rules.detachments.filter((_, j) => j !== di) })} />
          </div>
          <GroupsEditor groups={d.groups} presets={detPresets}
            onChange={(groups) => onChange({ ...rules, detachments: rules.detachments.map((x, j) => (j === di ? { ...x, groups } : x)) })} />
        </details>
      ))}
      <button type="button" className="btn small" disabled={rules.detachments.length >= RULES_MAX.detachments}
        onClick={() => onChange({ ...rules, detachments: [...rules.detachments, { id: hid(), name: '', groups: [{ title: t('rules.preset.detachment'), items: [{ name: '', text: '' }] }] }] })}>
        <Icon name="plus" size={14} /> {t('rules.addDetachment')}
      </button>
      <label className="field">
        <span>{t('rules.version')}</span>
        <input className="text-input" value={rules.version ?? ''} maxLength={80} placeholder={t('rules.versionHint')} onChange={(e) => onChange({ ...rules, version: e.target.value || undefined })} />
      </label>
      <MusterEditor muster={rules.muster} onChange={(muster) => onChange({ ...rules, muster })} />
      <GlossaryEditor items={rules.glossary ?? []} onChange={(glossary) => onChange({ ...rules, glossary })} />
    </div>
  );
}

/** Battle sizes of the army's game: points, detachment points, enhancements, copies of a unit. */
function MusterEditor({ muster, onChange }: { muster?: Muster; onChange: (m: Muster | undefined) => void }) {
  const t = useT();
  const m: Muster = muster ?? { sizes: [] };
  const set = (next: Muster) => onChange(cleanMuster(next) ?? (next.sizes.length ? next : undefined));
  const setSize = (i: number, z: Partial<BattleSize>) => onChange({ ...m, sizes: m.sizes.map((x, j) => (j === i ? { ...x, ...z } : x)) });
  const num = (v: string) => (v === '' ? undefined : Math.max(0, Math.round(Number(v))));
  const words = (v: string) => v.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  return (
    <details className="rules-det-edit">
      <summary>{t('muster.title')} <small className="hint">({m.sizes.length})</small></summary>
      <p className="hint small">{t('muster.hint')}</p>
      <div className="muster-grid">
        <span>{t('muster.name')}</span><span>{t('muster.points')}</span><span>{t('muster.dp')}</span><span>{t('muster.enh')}</span><span>{t('muster.units')}</span><span />
        {m.sizes.map((z, i) => (
          <div key={i} className="muster-row">
            <input className="text-input" value={z.name} maxLength={40} aria-label={t('muster.name')} onChange={(e) => setSize(i, { name: e.target.value })} />
            <input className="num-input" type="number" min={0} value={z.points || ''} aria-label={t('muster.points')} onChange={(e) => setSize(i, { points: num(e.target.value) ?? 0 })} />
            <input className="num-input" type="number" min={0} value={z.dp ?? ''} aria-label={t('muster.dp')} onChange={(e) => setSize(i, { dp: num(e.target.value) })} />
            <input className="num-input" type="number" min={0} value={z.enh ?? ''} aria-label={t('muster.enh')} onChange={(e) => setSize(i, { enh: num(e.target.value) })} />
            <input className="num-input" type="number" min={0} value={z.units ?? ''} aria-label={t('muster.units')} onChange={(e) => setSize(i, { units: num(e.target.value) })} />
            <IconButton icon="trash" label={t('common.delete')} onClick={() => set({ ...m, sizes: m.sizes.filter((_, j) => j !== i) })} />
          </div>
        ))}
      </div>
      <button type="button" className="btn small ghost" disabled={m.sizes.length >= RULES_MAX.sizes} onClick={() => onChange({ ...m, sizes: [...m.sizes, { name: '', points: 0 }] })}>
        <Icon name="plus" size={14} /> {t('muster.add')}
      </button>
      <label className="field"><span>{t('muster.double')}</span>
        <input className="text-input" value={(m.double ?? []).join(', ')} onChange={(e) => onChange({ ...m, double: words(e.target.value) })} /></label>
      <label className="field"><span>{t('muster.single')}</span>
        <input className="text-input" value={(m.single ?? []).join(', ')} onChange={(e) => onChange({ ...m, single: words(e.target.value) })} /></label>
      <label className="field"><span>{t('muster.upgradeMax')}</span>
        <input className="num-input" type="number" min={1} max={20} value={m.upgradeMax ?? ''} onChange={(e) => onChange({ ...m, upgradeMax: num(e.target.value) })} /></label>
    </details>
  );
}

/** Terms the cards and rules explain when tapped: a term and its text. */
function GlossaryEditor({ items, onChange }: { items: GlossaryItem[]; onChange: (g: GlossaryItem[] | undefined) => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const set = (next: GlossaryItem[]) => onChange(next.length ? next : undefined);
  const shown = items.map((g, i) => ({ g, i })).filter(({ g }) => !q.trim() || `${g.term} ${g.text}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <details className="rules-det-edit">
      <summary>{t('glossary.title')} <small className="hint">({items.length})</small></summary>
      <p className="hint small">{t('glossary.hint')}</p>
      {items.length > 8 && <input type="search" className="text-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('rules.search')} aria-label={t('rules.search')} />}
      {shown.slice(0, 60).map(({ g, i }) => (
        <div key={i} className="rules-item">
          <div className="rules-item-top">
            <input className="text-input" value={g.term} maxLength={80} placeholder={t('glossary.term')} aria-label={t('glossary.term')}
              onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} />
            <IconButton icon="trash" label={t('common.delete')} onClick={() => set(items.filter((_, j) => j !== i))} />
          </div>
          <textarea className="text-input" rows={2} value={g.text} maxLength={RULES_MAX.text} placeholder={t('glossary.text')} aria-label={t('glossary.text')}
            onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
        </div>
      ))}
      {shown.length > 60 && <p className="hint small">{t('glossary.more', { n: shown.length - 60 })}</p>}
      <button type="button" className="btn small ghost" disabled={items.length >= RULES_MAX.glossary} onClick={() => onChange([...items, { term: '', text: '' }])}>
        <Icon name="plus" size={14} /> {t('glossary.add')}
      </button>
    </details>
  );
}

/** The army's rules in a dialog: read (with search) or edit. */
export function ArmyRulesModal({ army, onClose }: { army: Army; onClose: () => void }) {
  const t = useT();
  const live = useHobby((s) => s.armies.find((a) => a.id === army.id)) ?? army;
  const rules = live.rules ?? EMPTY_RULES;
  const [mode, setMode] = useState<'read' | 'edit'>(hasRules(live.rules) ? 'read' : 'edit');
  const [q, setQ] = useState('');
  const blocks: RuleBlock[] = [
    ...(rules.groups.length ? [{ title: '', groups: rules.groups }] : []),
    ...rules.detachments.map((d) => ({ title: d.name, groups: d.groups, det: d })),
  ];
  return (
    <Modal title={t('rules.of', { name: live.name })} onClose={onClose} wide>
      <div className="rules-modal">
        <div className="field-row wrap">
          <div className="segmented view-switch" role="tablist">
            <button role="tab" aria-selected={mode === 'read'} className={mode === 'read' ? 'on' : ''} onClick={() => setMode('read')}>{t('rules.read')}</button>
            <button role="tab" aria-selected={mode === 'edit'} className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>{t('rules.edit')}</button>
          </div>
          {rules.updated && <span className="hint small">{t('rules.updated', { date: fmtDate(rules.updated) })}{rules.version ? ` · ${rules.version}` : ''}</span>}
        </div>
        {mode === 'read' ? (
          <>
            <RulesSearch q={q} setQ={setQ} />
            <GlossaryProvider items={rules.glossary}>
              <RulesBook blocks={blocks} q={q} scope={army.id} />
              {!!rules.muster?.sizes.length && <MusterTable muster={rules.muster} />}
              <GlossaryList items={rules.glossary ?? []} q={q} />
            </GlossaryProvider>
          </>
        ) : (
          <RulesEditor rules={rules} onChange={(r) => useHobby.getState().updateArmy(army.id, { rules: { ...r, glossary: r.glossary ? cleanGlossaryLoose(r.glossary) : undefined, updated: Date.now() } })} />
        )}
      </div>
    </Modal>
  );
}

/** Glossary while it is typed: empty terms stay (the player is writing them), duplicates too. */
const cleanGlossaryLoose = (g: GlossaryItem[]) => g.map((x) => ({ term: x.term.slice(0, 80), text: x.text.slice(0, RULES_MAX.text) })).slice(0, RULES_MAX.glossary);

/** Battle sizes as a table (read view). */
function MusterTable({ muster }: { muster: Muster }) {
  const t = useT();
  return (
    <section className="muster-read">
      <h3 className="rules-det">{t('muster.title')}</h3>
      <table className="ucard-table">
        <thead><tr><th>{t('muster.name')}</th><th>{t('muster.points')}</th><th>{t('muster.dp')}</th><th>{t('muster.enh')}</th><th>{t('muster.units')}</th></tr></thead>
        <tbody>{muster.sizes.map((z) => <tr key={z.name}><th scope="row">{z.name}</th><td>{z.points}</td><td>{z.dp ?? '—'}</td><td>{z.enh ?? '—'}</td><td>{z.units ?? '—'}</td></tr>)}</tbody>
      </table>
      {(muster.double?.length || muster.single?.length) ? (
        <p className="hint small">{[muster.double?.length ? t('muster.doubleRead', { kw: muster.double.join(', ') }) : '', muster.single?.length ? t('muster.singleRead', { kw: muster.single.join(', ') }) : '', muster.upgradeMax ? t('muster.upgradeRead', { n: muster.upgradeMax }) : ''].filter(Boolean).join(' ')}</p>
      ) : null}
    </section>
  );
}

function RulesSearch({ q, setQ }: { q: string; setQ: (q: string) => void }) {
  const t = useT();
  return (
    <label className="swipe-search">
      <span aria-hidden>⌕</span>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('rules.search')} aria-label={t('rules.search')} />
    </label>
  );
}

/**
 * Rules tab of a list: for each army of the list, the detachments to play (chips) and the rules the
 * list uses (army groups + picked detachments), with one search for all.
 */
export function DeckRules({ deck, armies }: { deck: LocalDeck; armies: Army[] }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Army | null>(null);
  const ids = new Set(deck.groups.flat().map((k) => unitOf(k, deck.entries)));
  const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
  const picks = cleanPicks(deck.detachments, used);
  const toggle = (id: string) => useHobby.getState().updateDeck(deck.id, { detachments: picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id] });
  if (!used.length) return <p className="hint">{t('cards.deckEmpty')}</p>;
  return (
    <GlossaryProvider items={used.flatMap((a) => a.rules?.glossary ?? [])}>
    <div className="deck-rules">
      <RulesSearch q={q} setQ={setQ} />
      {used.map((a) => {
        const r = a.rules;
        return (
          <section key={a.id} className="rules-army" style={{ ['--army' as string]: a.colour }}>
            <div className="rules-army-head">
              <h2>{a.name}</h2>
              <button className="btn small ghost" onClick={() => setEditing(a)}><Icon name="book" size={14} /> {t('rules.editArmy')}</button>
            </div>
            {r?.updated && <p className="hint small">{t('rules.updated', { date: fmtDate(r.updated) })}</p>}
            {!!r?.detachments.length && (
              <div className="rules-picks" role="group" aria-label={t('rules.pick')}>
                <span className="hint small">{t('rules.pick')}</span>
                {r.detachments.map((d) => (
                  <button key={d.id} type="button" className={`chip small ${picks.includes(d.id) ? 'on' : ''}`} aria-pressed={picks.includes(d.id)} onClick={() => toggle(d.id)}>
                    {d.name || '—'}{d.dp != null && <small> · {t('rules.dp', { n: d.dp })}</small>}
                  </button>
                ))}
              </div>
            )}
            {hasRules(r) ? <RulesBook blocks={listRules(r, picks)} q={q} scope={`${deck.id}:${a.id}`} /> : (
              <p className="hint">{t('rules.empty')} <button className="link" onClick={() => setEditing(a)}>{t('rules.add')}</button></p>
            )}
          </section>
        );
      })}
      {editing && <ArmyRulesModal army={editing} onClose={() => setEditing(null)} />}
    </div>
    </GlossaryProvider>
  );
}

/** The rules a list plays: for each army of the list, its groups and the picked detachments. */
export function deckRuleBlocks(deck: LocalDeck, armies: Army[]): RuleBlock[] {
  const ids = new Set(deck.groups.flat().map((k) => unitOf(k, deck.entries)));
  const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
  const picks = cleanPicks(deck.detachments, used);
  return used.flatMap((a) => listRules(a.rules, picks).map((b) => ({ ...b, title: b.title || a.name })));
}

/** Every rule of these blocks, with where it comes from, for the cards that name them (game mode). */
export const ruleRefsOf = (blocks: RuleBlock[]): RuleRef[] =>
  blocks.flatMap((b) => b.groups.flatMap((g) => g.items.map((it) => ({ name: it.name, tag: it.tag, text: it.text, from: [b.title, g.title].filter(Boolean).join(' · ') }))));
