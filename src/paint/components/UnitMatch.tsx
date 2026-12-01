import { useT } from '../../core/i18n';
import { proposals, type Candidate } from '../hobby/match';

export const NEW = 'new';
export const SKIP = 'skip';

/** Units of the collection as match candidates, with their army. */
export const collectionCandidates = (armies: { id: string; name: string; units: { id: string; name: string }[] }[]): (Candidate & { army: string })[] =>
  armies.flatMap((a) => a.units.map((u) => ({ id: u.id, name: u.name, group: a.name, army: a.id })));

/** What an imported name gets by default: the unit of the same name, else a new unit. */
export function defaultMatch(name: string, cands: Candidate[], preferGroup?: string) {
  return proposals(name, cands, preferGroup).exact?.id ?? NEW;
}

/**
 * Choice of the collection unit for one imported line (owner request 2026-12-01): same name proposed,
 * close names listed first, then every unit by army; "New unit" and optionally "Ignore".
 */
export function MatchSelect({ name, value, onChange, cands, allowSkip = true, newLabel }: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  cands: Candidate[];
  allowSkip?: boolean;
  newLabel?: string;
}) {
  const t = useT();
  const { exact, similar } = proposals(name, cands);
  const groups = [...new Set(cands.map((c) => c.group ?? ''))];
  const chosen = cands.find((c) => c.id === value);
  const state = chosen ? (exact && chosen.id === exact.id ? 'same' : 'chosen') : value === SKIP ? 'skip' : similar.length ? 'close' : 'new';
  return (
    <span className="match">
      <select className={`select match-${state}`} value={value} aria-label={t('match.label', { name })} onChange={(e) => onChange(e.target.value)}>
        <option value={NEW}>{newLabel ?? t('match.new')}</option>
        {allowSkip && <option value={SKIP}>{t('match.skip')}</option>}
        {exact && <optgroup label={t('match.same')}><option value={exact.id}>{exact.name}{exact.group ? ` · ${exact.group}` : ''}</option></optgroup>}
        {similar.length > 0 && (
          <optgroup label={t('match.close')}>
            {similar.map((c) => <option key={`s${c.id}`} value={c.id}>{c.name}{c.group ? ` · ${c.group}` : ''}</option>)}
          </optgroup>
        )}
        {groups.map((g) => (
          <optgroup key={g} label={g || t('match.collection')}>
            {cands.filter((c) => (c.group ?? '') === g && c !== exact && !similar.includes(c)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </optgroup>
        ))}
      </select>
      <small className={`match-state ${state}`}>
        {state === 'same' ? `✓ ${t('match.sameShort')}` : state === 'close' ? `~ ${t('match.closeShort', { name: similar[0].name })}` : state === 'chosen' ? `✓ ${t('match.chosenShort')}` : state === 'skip' ? t('match.skipShort') : t('match.newShort')}
      </small>
    </span>
  );
}
