import { useState } from 'react';
import { useT } from '../../core/i18n';
import { Icon, Modal } from '../../core/ui/ui';
import { useHobby, type Army } from '../../paint/hobby/store';
import { useInfoOf } from '../../paint/components/UnitCard';
import { completeCard, fileCard, mergeCard, normName, parseArmyFile, replaceCard, type ArmyFile } from '../../paint/hobby/armyImport';
import { applyChoices, relinkEntry, sizeOf } from '../../paint/hobby/muster';
import { cleanEntries, unitOf } from '../../paint/hobby/entries';
import type { InfoLine } from '../../paint/hobby/cards';
import { ROLES, type Role } from '../../paint/hobby/deckCodec';
import { proposals, similarity } from '../../paint/hobby/match';

/**
 * Import an army file (JSON, see `armyImport.ts`) into one army: its rules and the sections of the
 * cards whose unit has the same name. Preview first; units of the file that match none can be added.
 * Imported content stays private like the rest of the pile.
 */
export function ArmyFileImport({ army, onClose }: { army: Army; onClose: () => void }) {
  const t = useT();
  const infoOf = useInfoOf();
  const [file, setFile] = useState<ArmyFile | null>(null);
  const [error, setError] = useState(false);
  const [withRules, setWithRules] = useState(true);
  const [addOthers, setAddOthers] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'full' | 'replace' | 'complete'>('replace');
  const [relink, setRelink] = useState(true);
  // Datasheets of the file as candidates (id = position in the file)
  const sheets = file?.units.map((u, i) => ({ id: String(i), name: u.name })) ?? [];
  const chosen = new Set(Object.values(pick).filter(Boolean));
  const plan = file ? {
    matched: army.units.filter((u) => pick[u.id]).map((u) => ({ unit: u, from: file.units[+pick[u.id]] })),
    unmatched: file.units.filter((_, i) => !chosen.has(String(i))),
  } : null;

  const read = async (f: File | undefined) => {
    if (!f) return;
    setDone(null);
    try {
      const parsed = parseArmyFile(await f.text());
      setFile(parsed);
      // Each of my units gets the datasheet of the same name, or a very close one; I can change it
      const cands = parsed.units.map((u, i) => ({ id: String(i), name: u.name }));
      setPick(Object.fromEntries(army.units.map((u) => {
        const p = proposals(u.name, cands);
        const close = p.similar[0] && similarity(u.name, p.similar[0].name) >= 0.8 ? p.similar[0] : undefined;
        return [u.id, (p.exact ?? close)?.id ?? ''];
      })));
      setWithRules(!!parsed.rules);
      // Structured files bring whole datasheets: they replace the older cards by default
      setMode(parsed.units.some((u) => u.sections.some((x) => x.kind !== 'text')) ? 'full' : 'replace');
      setError(false);
    } catch {
      setFile(null);
      setError(true);
    }
  };

  const apply = () => {
    if (!file || !plan) return;
    const st = useHobby.getState();
    if (withRules && file.rules) st.updateArmy(army.id, { rules: { ...file.rules, updated: Date.now() } });
    let dropped = 0;
    for (const { unit, from } of plan.matched) {
      if (mode === 'complete') {
        st.updateUnit(army.id, unit.id, { info: completeCard(infoOf(unit), fileCard(from)) });
        continue;
      }
      const r = mode === 'full' ? replaceCard(infoOf(unit), from) : mergeCard(infoOf(unit), from);
      dropped += r.dropped;
      st.updateUnit(army.id, unit.id, { info: r.rows });
    }
    if (addOthers) {
      for (const from of plan.unmatched) {
        const role = (ROLES as readonly string[]).includes(from.role ?? '') ? (from.role as Role) : undefined;
        st.addUnit(army.id, { name: from.name, info: mergeCard([], from).rows, ...(role ? { role } : null) });
      }
    }
    const lists = relink ? relinkLists(army.id) : 0;
    setDone(`${t('import.army.done', { cards: plan.matched.length + (addOthers ? plan.unmatched.length : 0), dropped })}${relink ? ` ${t('import.army.listsDone', { n: lists })}` : ''}`);
    setFile(null);
  };

  /**
   * The lists using this army are linked with its new cards (owner request 2026-12-02): warlord and
   * enhancement rows become choices, each entry gets the size tier matching its cost, costs are written
   * again (new points, n-th copies), and the battle size follows the list's limit.
   */
  const relinkLists = (armyId: string) => {
    const st = useHobby.getState();
    const a = st.armies.find((x) => x.id === armyId);
    if (!a) return 0;
    const costLabel = a.costLabel || t('cards.row.points');
    const labels = { enhancement: t('muster.enhRow'), warlord: t('muster.warlordRow') };
    const units = new Map(a.units.map((u) => [u.id, u]));
    const cardOf = (id: string): InfoLine[] => infoOf(units.get(id)!);
    const enh = (a.rules?.detachments ?? []).flatMap((d) => d.groups.flatMap((g) => g.items)).filter((it) => it.kind === 'enhancement' || it.kind === 'upgrade');
    let n = 0;
    for (const d of st.decks) {
      const keys = d.groups.flat();
      if (!keys.some((key) => units.has(unitOf(key, d.entries)))) continue;
      const entries = { ...(d.entries ?? {}) };
      const copies = new Map<string, number>();
      for (const key of keys) {
        const uid = unitOf(key, d.entries);
        const u = units.get(uid);
        if (!u) continue;
        const copy = (copies.get(uid) ?? 0) + 1;
        copies.set(uid, copy);
        entries[key] = relinkEntry(entries[key] ?? { rows: [] }, cardOf(uid), { models: u.count, costLabel, copy, labels });
      }
      const priced = applyChoices(keys, entries, (key) => {
        const u = units.get(unitOf(key, d.entries));
        return u ? { name: u.name, card: cardOf(u.id), costLabel } : undefined;
      }, enh, labels);
      const size = !d.meta?.size ? sizeOf(a.rules?.muster, undefined, d.limit) : undefined;
      // Detachments named by a pasted list before the rules existed ("name:…") are picked now
      const dets = (d.detachments ?? []).map((x) => (x.startsWith('name:') ? a.rules?.detachments.find((r) => normName(r.name) === normName(x.slice(5)))?.id ?? x : x));
      st.updateDeck(d.id, {
        entries: cleanEntries(d.groups, priced), detachments: [...new Set(dets)].slice(0, 10),
        ...(size && size.points === d.limit ? { meta: { ...d.meta, size: size.name } } : null),
      });
      n++;
    }
    return n;
  };

  return (
    <Modal title={t('import.army.title', { name: army.name })} onClose={onClose}>
      <div className="army-import">
        <p className="hint">{t('import.army.hint')}</p>
        <label className="btn">
          <Icon name="upload" size={16} /> {t('import.army.choose')}
          <input type="file" accept="application/json,.json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {error && <p className="error" role="alert">{t('import.army.bad')}</p>}
        {done && <p className="notice" role="status"><Icon name="check" size={14} /> {done}</p>}
        {file && plan && (
          <div className="army-import-plan">
            {file.name && <p><b>{file.name}</b></p>}
            {file.rules && (
              <label className="check">
                <input type="checkbox" checked={withRules} onChange={(e) => setWithRules(e.target.checked)} />
                {t('import.army.rules', { groups: file.rules.groups.length, detachments: file.rules.detachments.length })}
                {(file.rules.version || file.rules.glossary?.length || file.rules.muster?.sizes.length) ? <small className="muted"> · {[file.rules.version, file.rules.muster?.sizes.length ? t('muster.sizesN', { n: file.rules.muster.sizes.length }) : '', file.rules.glossary?.length ? t('glossary.termsN', { n: file.rules.glossary.length }) : ''].filter(Boolean).join(' · ')}</small> : null}
              </label>
            )}
            <p>{t('import.army.matched', { n: plan.matched.length })}</p>
            <ul className="import-units sheet-picks">
              {army.units.map((u) => {
                const p = proposals(u.name, sheets);
                const v = pick[u.id] ?? '';
                const state = !v ? 'new' : p.exact?.id === v ? 'same' : 'chosen';
                return (
                  <li key={u.id}>
                    <strong>{u.name}</strong>
                    <span className="match">
                      <select className={`select match-${state}`} value={v} aria-label={t('match.label', { name: u.name })} onChange={(e) => setPick({ ...pick, [u.id]: e.target.value })}>
                        <option value="">{t('import.army.noSheet')}</option>
                        {p.exact && <optgroup label={t('match.same')}><option value={p.exact.id}>{p.exact.name}</option></optgroup>}
                        {p.similar.length > 0 && <optgroup label={t('match.close')}>{p.similar.map((c) => <option key={`s${c.id}`} value={c.id}>{c.name}</option>)}</optgroup>}
                        <optgroup label={file.name || t('import.army.sheets')}>
                          {sheets.filter((c) => c !== p.exact && !p.similar.includes(c)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </optgroup>
                      </select>
                      <small className={`match-state ${state}`}>{state === 'same' ? `✓ ${t('match.sameShort')}` : state === 'chosen' ? `✓ ${t('match.chosenShort')}` : p.similar[0] ? `~ ${t('match.closeShort', { name: p.similar[0].name })}` : t('import.army.noSheetShort')}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
            <label className="field"><span>{t('import.army.mode')}</span>
              <select className="select" value={mode} onChange={(e) => setMode(e.target.value as 'full' | 'replace' | 'complete')}>
                <option value="full">{t('import.army.modeFull')}</option>
                <option value="replace">{t('import.army.modeReplace')}</option>
                <option value="complete">{t('import.army.modeComplete')}</option>
              </select></label>
            {plan.unmatched.length > 0 && (
              <details>
                <summary>{t('import.army.unmatched', { n: plan.unmatched.length })}</summary>
                <ul className="army-import-list">{plan.unmatched.map((u) => <li key={u.name}>{u.name}</li>)}</ul>
              </details>
            )}
            {plan.unmatched.length > 0 && (
              <label className="check">
                <input type="checkbox" checked={addOthers} onChange={(e) => setAddOthers(e.target.checked)} />
                {t('import.army.addOthers', { n: plan.unmatched.length })}
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={relink} onChange={(e) => setRelink(e.target.checked)} /> {t('import.army.relink')}
            </label>
            <p className="hint small">{t('import.army.keep')}</p>
            <button className="btn primary" disabled={!(withRules && file.rules) && !plan.matched.length && !(addOthers && plan.unmatched.length)} onClick={apply}>
              <Icon name="check" size={16} /> {t('import.army.apply')}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
