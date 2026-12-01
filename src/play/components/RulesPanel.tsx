import { useMemo, useState } from 'react';
import { useT } from '../../core/i18n';
import { Icon, IconButton, Modal } from '../../core/ui/ui';
import { CardSection, Hl } from '../../paint/components/UnitCard';
import { hid, useHobby, type Army, type LocalDeck } from '../../paint/hobby/store';
import { unitOf } from '../../paint/hobby/entries';
import type { RuleRef } from '../../paint/hobby/gameMode';
import { cleanPicks, hasRules, listRules, matchRule, RULES_MAX, EMPTY_RULES, type ArmyRules, type RuleGroup, type RuleItem } from '../../paint/hobby/rules';

/**
 * Rules of an army and of a list (owner request 2026-12-01). The army keeps its rules (titled groups
 * and detachments, see `rules.ts`); a list picks the detachments it plays and its Rules tab shows only
 * those, with a search. Everything stays private to the player.
 */

const fmtDate = (at?: number) => (at ? new Date(at).toLocaleDateString() : '');

/** Read view: each group is a foldable band (like the card sections), rules as name bars + text. */
export function RulesBook({ blocks, q = '', scope }: { blocks: { title: string; groups: RuleGroup[] }[]; q?: string; scope: string }) {
  const t = useT();
  let shown = 0;
  const out = blocks.map((b, bi) => {
    const groups = b.groups.map((g) => ({ ...g, items: g.items.filter((it) => matchRule(it, q)) })).filter((g) => g.items.length);
    shown += groups.length;
    if (!groups.length) return null;
    return (
      <div key={bi} className="rules-block">
        {b.title && <h3 className="rules-det">{b.title}</h3>}
        {groups.map((g, gi) => (
          <CardSection key={gi} id={`r:${scope}:${b.title.toLowerCase()}:${g.title.toLowerCase()}`} title={g.title || '—'}>
            <ul className="ucard-items rules-items">
              {g.items.map((it, i) => (
                <li key={i}>
                  <span className="rules-head">
                    {it.name && <span className="ucard-namebar"><Hl text={it.name} q={q} /></span>}
                    {it.tag && <span className="rules-tag"><Hl text={it.tag} q={q} /></span>}
                  </span>
                  {it.text.trim() && <p><Hl text={it.text} q={q} /></p>}
                </li>
              ))}
            </ul>
          </CardSection>
        ))}
      </div>
    );
  });
  if (!shown) return <p className="hint">{t(q.trim() ? 'cards.noHit' : 'rules.empty')}</p>;
  return <div className="rules-book ucard">{out}</div>;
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
          <div className="field-row">
            <input className="text-input" value={d.name} maxLength={RULES_MAX.title} placeholder={t('rules.detachmentName')} aria-label={t('rules.detachmentName')}
              onChange={(e) => onChange({ ...rules, detachments: rules.detachments.map((x, j) => (j === di ? { ...x, name: e.target.value } : x)) })} />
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
    </div>
  );
}

/** The army's rules in a dialog: read (with search) or edit. */
export function ArmyRulesModal({ army, onClose }: { army: Army; onClose: () => void }) {
  const t = useT();
  const live = useHobby((s) => s.armies.find((a) => a.id === army.id)) ?? army;
  const rules = live.rules ?? EMPTY_RULES;
  const [mode, setMode] = useState<'read' | 'edit'>(hasRules(live.rules) ? 'read' : 'edit');
  const [q, setQ] = useState('');
  const blocks = [
    ...(rules.groups.length ? [{ title: '', groups: rules.groups }] : []),
    ...rules.detachments.map((d) => ({ title: d.name, groups: d.groups })),
  ];
  return (
    <Modal title={t('rules.of', { name: live.name })} onClose={onClose} wide>
      <div className="rules-modal">
        <div className="field-row wrap">
          <div className="segmented view-switch" role="tablist">
            <button role="tab" aria-selected={mode === 'read'} className={mode === 'read' ? 'on' : ''} onClick={() => setMode('read')}>{t('rules.read')}</button>
            <button role="tab" aria-selected={mode === 'edit'} className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>{t('rules.edit')}</button>
          </div>
          {rules.updated && <span className="hint small">{t('rules.updated', { date: fmtDate(rules.updated) })}</span>}
        </div>
        {mode === 'read' ? (
          <>
            <RulesSearch q={q} setQ={setQ} />
            <RulesBook blocks={blocks} q={q} scope={army.id} />
          </>
        ) : (
          <RulesEditor rules={rules} onChange={(r) => useHobby.getState().updateArmy(army.id, { rules: { ...r, updated: Date.now() } })} />
        )}
      </div>
    </Modal>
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
                    {d.name || '—'}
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
  );
}

/** The rules a list plays: for each army of the list, its groups and the picked detachments. */
export function deckRuleBlocks(deck: LocalDeck, armies: Army[]): { title: string; groups: RuleGroup[] }[] {
  const ids = new Set(deck.groups.flat().map((k) => unitOf(k, deck.entries)));
  const used = armies.filter((a) => a.units.some((u) => ids.has(u.id)));
  const picks = cleanPicks(deck.detachments, used);
  return used.flatMap((a) => listRules(a.rules, picks).map((b) => ({ ...b, title: b.title || a.name })));
}

/** Every rule of these blocks, with where it comes from, for the cards that name them (game mode). */
export const ruleRefsOf = (blocks: { title: string; groups: RuleGroup[] }[]): RuleRef[] =>
  blocks.flatMap((b) => b.groups.flatMap((g) => g.items.map((it) => ({ name: it.name, tag: it.tag, text: it.text, from: [b.title, g.title].filter(Boolean).join(' · ') }))));
