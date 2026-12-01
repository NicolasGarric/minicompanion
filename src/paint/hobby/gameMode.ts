/**
 * Game mode of a list (owner request 2026-12-01, swipe): every stat and rule at hand during a game.
 * Pure helpers, unit-tested with plain Node.
 *   - Perfect duplicates (same name, same rows shown, cost aside) become one card "×n" with the summed
 *     cost; heroes and units that differ stay apart.
 *   - Rules of the army and of the played detachments named on a card (e.g. its enhancement) are
 *     shown on that card.
 */
import { isSection, type Groups, type InfoLine } from './cards.ts';
import { normName } from './match.ts';

export interface GameCard {
  id: string;
  name: string;
  rows: InfoLine[];
  links?: [string, string][];
  count?: number;
}

const isCostOf = (labels: Set<string>) => (x: InfoLine) => x.t === 'n' && labels.has(x.l.trim().toLowerCase());

/** Same name and same rows (cost rows aside): the same card on the table. */
export function cardKey(c: Pick<GameCard, 'name' | 'rows'>, costLabels: string[]): string {
  const isCost = isCostOf(new Set(costLabels.map((l) => l.trim().toLowerCase())));
  return JSON.stringify([normName(c.name), c.rows.filter((x) => !isCost(x)).map((x) => [x.t, normName(x.l), typeof x.v === 'number' ? x.v : String(x.v).trim()])]);
}

/**
 * Merges perfect duplicates: the first one stays with count n and the summed cost; groups and links
 * point to it. Order of the list kept.
 */
export function dedupeCards<C extends GameCard>(cards: C[], groups: Groups, costLabels: string[]): { cards: C[]; groups: Groups } {
  const labels = new Set(costLabels.map((l) => l.trim().toLowerCase()));
  const isCost = isCostOf(labels);
  const kept = new Map<string, C>();
  const alias = new Map<string, string>();
  const out: C[] = [];
  for (const c of cards) {
    const k = cardKey(c, costLabels);
    const first = kept.get(k);
    if (!first) {
      const copy = { ...c, count: c.count ?? 1 };
      kept.set(k, copy);
      out.push(copy);
      continue;
    }
    alias.set(c.id, first.id);
    first.count = (first.count ?? 1) + (c.count ?? 1);
    const extra = c.rows.find(isCost);
    if (extra) {
      const i = first.rows.findIndex(isCost);
      if (i >= 0) first.rows = first.rows.map((x, j) => (j === i ? { ...x, v: Number(x.v) + Number(extra.v) } : x));
    }
  }
  const map = (id: string) => alias.get(id) ?? id;
  const seen = new Set<string>();
  const nextGroups = groups
    .map((g) => g.map(map).filter((id) => (seen.has(id) ? false : (seen.add(id), true))))
    .filter((g) => g.length);
  return {
    cards: out.map((c) => ({ ...c, links: c.links?.map(([id, name]) => [map(id), name] as [string, string]).filter(([id], i, a) => id !== c.id && a.findIndex(([x]) => x === id) === i) })),
    groups: nextGroups,
  };
}

export interface RuleRef {
  name: string;
  tag?: string;
  text: string;
  /** Where the rule comes from: army rules or a detachment name, and its group title */
  from: string;
}

/**
 * Rules named on a card: a rule whose name (4 characters or more) appears as whole words in a text
 * row of the card (label or text), e.g. the enhancement the unit carries. Sections are not searched.
 */
export function linkedRules(rows: InfoLine[], rules: RuleRef[]): RuleRef[] {
  const hay = ` ${rows.filter((x) => !isSection(x) && x.t === 't').map((x) => `${normName(x.l)} ${normName(String(x.v))}`).join(' ')} `;
  const seen = new Set<string>();
  return rules.filter((r) => {
    const n = normName(r.name);
    if (n.length < 4 || seen.has(n) || !hay.includes(` ${n} `)) return false;
    seen.add(n);
    return true;
  });
}
