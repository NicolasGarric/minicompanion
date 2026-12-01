import { useState } from 'react';
import { k, useT } from '../../core/i18n';
import { Icon, Modal } from '../../core/ui/ui';
import { normName } from '../../paint/hobby/match';
import { useHobby } from '../../paint/hobby/store';
import type { ListSnapshot } from '../../paint/hobby/listSnapshot';
import { MatchSelect, NEW, SKIP, collectionCandidates, defaultMatch } from '../../paint/components/UnitMatch';
import { applyCopy, type CardChoice, type CopyPlan } from '../lib/communityLists';

/**
 * Copy a community list into my pile (owner decisions 2026-12-01): each army of the list goes to a
 * new army or one of mine; each unit is matched with a unit of my collection (same name proposed,
 * close names listed) or made new; for a unit of mine, I choose what happens to its card.
 */
export function CopyListDialog({ data, title, limit, listId, onClose, onDone }: {
  data: ListSnapshot; title: string; limit: number | null; listId: string; onClose: () => void; onDone: (deckId: string) => void;
}) {
  const t = useT();
  const armies = useHobby((s) => s.armies);
  const cands = collectionCandidates(armies);
  const [plan, setPlan] = useState<CopyPlan>(() => {
    const p: CopyPlan = { armies: {}, units: {} };
    for (const a of data.armies) {
      const same = armies.find((x) => normName(x.name) === normName(a.name));
      p.armies[a.k] = { target: same?.id ?? NEW, rules: !same?.rules };
    }
    for (const u of data.units) {
      const army = data.armies.find((a) => a.k === u.army);
      const target = defaultMatch(u.name, cands, army && armies.find((x) => normName(x.name) === normName(army.name))?.name);
      p.units[u.k] = { target, card: 'keep' };
    }
    return p;
  });
  const setArmy = (key: string, patch: Partial<CopyPlan['armies'][string]>) => setPlan({ ...plan, armies: { ...plan.armies, [key]: { ...plan.armies[key], ...patch } } });
  const setUnit = (key: string, patch: Partial<CopyPlan['units'][string]>) => setPlan({ ...plan, units: { ...plan.units, [key]: { ...plan.units[key], ...patch } } });
  const matched = data.units.filter((u) => ![NEW, SKIP].includes(plan.units[u.k].target)).length;

  return (
    <Modal title={t('copy.title', { title })} onClose={onClose} wide>
      <div className="copy-list">
        <p className="hint">{t('copy.lead')}</p>
        {data.armies.map((a) => {
          const p = plan.armies[a.k];
          const mine = armies.find((x) => x.id === p.target);
          return (
            <section key={a.k} className="copy-army" style={{ ['--army' as string]: a.colour }}>
              <div className="field-grid">
                <label className="field"><span>{t('copy.armyOf', { name: a.name })}</span>
                  <select className="select" value={p.target} onChange={(e) => setArmy(a.k, { target: e.target.value, rules: e.target.value === NEW || !armies.find((x) => x.id === e.target.value)?.rules })}>
                    <option value={NEW}>{t('copy.newArmy', { name: a.name })}</option>
                    {armies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select></label>
                {a.rules && mine && (
                  <label className="check"><input type="checkbox" checked={p.rules} onChange={(e) => setArmy(a.k, { rules: e.target.checked })} />
                    {t(mine.rules ? 'copy.replaceRules' : 'copy.addRules')}</label>
                )}
              </div>
              <ul className="import-units copy-units">
                {data.units.filter((u) => u.army === a.k).map((u) => {
                  const q = plan.units[u.k];
                  const isMine = ![NEW, SKIP].includes(q.target);
                  return (
                    <li key={u.k} className={q.target === SKIP ? 'skipped' : ''}>
                      <strong className="copy-name">{u.name} <small className="muted">· {t(k(`role.${u.role}`))}</small></strong>
                      <MatchSelect name={u.name} value={q.target} cands={cands} onChange={(v) => setUnit(u.k, { target: v })}
                        newLabel={t('match.newIn', { army: mine?.name ?? a.name })} />
                      {isMine && (
                        <label className="field copy-card"><span>{t('copy.card')}</span>
                          <select className="select" value={q.card} onChange={(e) => setUnit(u.k, { card: e.target.value as CardChoice })}>
                            <option value="keep">{t('copy.keep')}</option>
                            <option value="complete">{t('copy.complete')}</option>
                            <option value="take">{t('copy.take')}</option>
                          </select></label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <p className="hint small">{t('match.importHint', { matched, n: data.units.length })}</p>
        <div className="nav-row">
          <button type="button" className="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn primary" onClick={() => onDone(applyCopy(data, plan, title, limit, listId))}>
            <Icon name="copy" size={16} /> {t('clist.copy')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
