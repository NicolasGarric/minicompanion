import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useT } from '../../core/i18n';
import { Modal } from '../../core/ui/ui';
import { glossaryIndex, termKey } from '../hobby/muster';
import type { GlossaryItem } from '../hobby/rules';

/**
 * Glossary (owner decision 2026-12-02): keywords and abilities the player explained (or an import
 * brought) open their text when tapped on a card or a rule, in a sheet over the page. Nothing opens
 * when no glossary is given (the chips stay plain).
 */
interface Ctx {
  find: (term: string) => GlossaryItem | undefined;
  open: (g: GlossaryItem) => void;
}
const GlossaryCtx = createContext<Ctx>({ find: () => undefined, open: () => undefined });

export function GlossaryProvider({ items, children }: { items: GlossaryItem[] | undefined; children: ReactNode }) {
  const [shown, setShown] = useState<GlossaryItem | null>(null);
  const index = useMemo(() => glossaryIndex(items), [items]);
  const ctx = useMemo<Ctx>(() => ({ find: (term) => index.get(termKey(term)), open: setShown }), [index]);
  return (
    <GlossaryCtx.Provider value={ctx}>
      {children}
      {shown && (
        <Modal title={shown.term} onClose={() => setShown(null)}>
          <p className="glossary-text">{shown.text}</p>
        </Modal>
      )}
    </GlossaryCtx.Provider>
  );
}

export const useGlossary = () => useContext(GlossaryCtx);

/** A chip: a button opening its explanation when the glossary knows it, plain otherwise. */
export function GlossChip({ text, className = '' }: { text: string; className?: string }) {
  const { find, open } = useGlossary();
  const g = find(text);
  if (!g) return <span className={`chip small kwchip ${className}`}>{text}</span>;
  return (
    <button type="button" className={`chip small kwchip known ${className}`} onClick={() => open(g)}>
      {text}
    </button>
  );
}

/** A text where [BRACKETED] abilities known to the glossary can be tapped. */
export function GlossText({ text, render = (s) => s }: { text: string; render?: (s: string) => ReactNode }) {
  const { find, open } = useGlossary();
  const parts = text.split(/(\[[^\]\n]{1,60}\])/g);
  if (parts.length === 1) return <>{render(text)}</>;
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return <span key={i}>{render(p)}</span>;
        const g = find(p);
        return g ? <button key={i} type="button" className="kwlink" onClick={() => open(g)}>{p}</button> : <span key={i}>{render(p)}</span>;
      })}
    </>
  );
}

/** The glossary as a list (army rules dialog): term and text, filtered by the search. */
export function GlossaryList({ items, q = '' }: { items: GlossaryItem[]; q?: string }) {
  const t = useT();
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((g) => words.every((w) => `${g.term} ${g.text}`.toLowerCase().includes(w)));
  if (!shown.length) return null;
  return (
    <section className="glossary-list">
      <h3 className="rules-det">{t('glossary.title')}</h3>
      <dl>
        {shown.map((g) => (
          <div key={g.term}>
            <dt>{g.term}</dt>
            <dd>{g.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
