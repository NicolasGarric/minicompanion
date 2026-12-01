/**
 * Rules of an army and of a list (owner request 2026-12-01: a "Rules" tab tied to the army and the
 * player's list). Pure helpers, no imports, unit-tested with plain Node.
 *
 * Open to every game, no template: the army keeps titled groups of rules the player names (e.g. "Army
 * rule", "Abilities"), and detachments (sub-factions, battle plans…), each with its own titled groups
 * (e.g. "Detachment rule", "Enhancements", "Stratagems"). A rule is a name, an optional tag (cost,
 * phase, type…) and a text. A list picks the detachments it plays; its Rules tab shows the army's
 * groups and those of the picked detachments only. Rules are private to their owner (migration 32).
 */

export interface RuleItem {
  name: string;
  /** Short tag next to the name: "1 CP", "Shooting phase", "20 pts"… */
  tag?: string;
  text: string;
}
export interface RuleGroup {
  title: string;
  items: RuleItem[];
}
export interface Detachment {
  id: string;
  name: string;
  groups: RuleGroup[];
}
export interface ArmyRules {
  groups: RuleGroup[];
  detachments: Detachment[];
  /** When the rules were last edited or imported (rules versions change) */
  updated?: number;
}

export const RULES_MAX = { groups: 20, items: 80, detachments: 30, title: 60, name: 80, tag: 60, text: 4000 } as const;
export const EMPTY_RULES: ArmyRules = { groups: [], detachments: [] };

const str = (x: unknown, max: number) => (typeof x === 'string' ? x : '').slice(0, max);

function cleanGroup(g: unknown): RuleGroup | null {
  if (!g || typeof g !== 'object') return null;
  const o = g as Partial<RuleGroup>;
  const items = (Array.isArray(o.items) ? o.items : [])
    .map((it): RuleItem | null => {
      if (!it || typeof it !== 'object') return null;
      const name = str(it.name, RULES_MAX.name).trim();
      const text = str(it.text, RULES_MAX.text);
      const tag = str(it.tag, RULES_MAX.tag).trim();
      if (!name && !text.trim()) return null;
      return { name, text, ...(tag ? { tag } : null) };
    })
    .filter((x): x is RuleItem => !!x)
    .slice(0, RULES_MAX.items);
  return { title: str(o.title, RULES_MAX.title), items };
}

const cleanGroups = (g: unknown) => (Array.isArray(g) ? g : []).map(cleanGroup).filter((x): x is RuleGroup => !!x).slice(0, RULES_MAX.groups);

/** Keeps what the database accepts; anything unreadable becomes empty rules. */
export function cleanRules(x: unknown): ArmyRules {
  if (!x || typeof x !== 'object') return { ...EMPTY_RULES };
  const o = x as Partial<ArmyRules>;
  const seen = new Set<string>();
  const detachments = (Array.isArray(o.detachments) ? o.detachments : [])
    .map((d): Detachment | null => {
      if (!d || typeof d !== 'object') return null;
      let id = str(d.id, 40).trim() || Math.random().toString(36).slice(2, 10);
      while (seen.has(id)) id += 'x';
      seen.add(id);
      return { id, name: str(d.name, RULES_MAX.title).trim() || '—', groups: cleanGroups(d.groups) };
    })
    .filter((d): d is Detachment => !!d)
    .slice(0, RULES_MAX.detachments);
  const updated = typeof o.updated === 'number' && Number.isFinite(o.updated) ? o.updated : undefined;
  return { groups: cleanGroups(o.groups), detachments, ...(updated ? { updated } : null) };
}

export const hasRules = (r?: ArmyRules) => !!r && (r.groups.some((g) => g.items.length) || r.detachments.length > 0);

/** What a list shows for one army: the army's groups, then each picked detachment's groups. */
export function listRules(r: ArmyRules | undefined, picked: string[]): { title: string; groups: RuleGroup[] }[] {
  if (!r) return [];
  const out: { title: string; groups: RuleGroup[] }[] = [];
  if (r.groups.length) out.push({ title: '', groups: r.groups });
  for (const d of r.detachments) if (picked.includes(d.id)) out.push({ title: d.name, groups: d.groups });
  return out;
}

/** Rules whose name, tag or text mention every word searched. */
export function matchRule(it: RuleItem, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${it.name} ${it.tag ?? ''} ${it.text}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Detachment ids a list keeps: only those that still exist in its armies, at most 10. */
export function cleanPicks(picks: unknown, armies: { rules?: ArmyRules }[]): string[] {
  const known = new Set(armies.flatMap((a) => a.rules?.detachments.map((d) => d.id) ?? []));
  return [...new Set((Array.isArray(picks) ? picks : []).filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, 10);
}
