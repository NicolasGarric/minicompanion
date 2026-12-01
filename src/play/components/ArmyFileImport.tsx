import { useState } from 'react';
import { useT } from '../../core/i18n';
import { Icon, Modal } from '../../core/ui/ui';
import { useHobby, type Army } from '../../paint/hobby/store';
import { useInfoOf } from '../../paint/components/UnitCard';
import { matchUnits, mergeCard, parseArmyFile, type ArmyFile } from '../../paint/hobby/armyImport';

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
  const plan = file ? matchUnits(army.units, file.units) : null;

  const read = async (f: File | undefined) => {
    if (!f) return;
    setDone(null);
    try {
      const parsed = parseArmyFile(await f.text());
      setFile(parsed);
      setWithRules(!!parsed.rules);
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
      const r = mergeCard(infoOf(unit), from);
      dropped += r.dropped;
      st.updateUnit(army.id, unit.id, { info: r.rows });
    }
    if (addOthers) for (const from of plan.unmatched) st.addUnit(army.id, { name: from.name, info: mergeCard([], from).rows });
    setDone(t('import.army.done', { cards: plan.matched.length + (addOthers ? plan.unmatched.length : 0), dropped }));
    setFile(null);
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
              </label>
            )}
            <p>{t('import.army.matched', { n: plan.matched.length })}</p>
            {plan.matched.length > 0 && <ul className="army-import-list">{plan.matched.map(({ unit }) => <li key={unit.id}>{unit.name}</li>)}</ul>}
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
