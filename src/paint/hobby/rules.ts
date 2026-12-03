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

/**
 * Structured fields (owner decision 2026-12-02): every field is optional, the free text stays. A rule
 * can say what it is (stratagem, enhancement, upgrade), its cost in points or command points, its
 * timing and its parts (WHEN / TARGET / EFFECT / RESTRICTIONS), and who may take it ("CAPTAIN model
 * only"). Imports fill them; the player can fill them by hand.
 */
export const RULE_KINDS = ['rule', 'stratagem', 'enhancement', 'upgrade'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export interface RuleItem {
  name: string;
  /** Short tag next to the name: "1 CP", "Shooting phase", "20 pts"… */
  tag?: string;
  text: string;
  kind?: RuleKind;
  /** Points of an enhancement or upgrade, added to the unit in a list */
  cost?: number;
  /** Command points of a stratagem ("1CP") */
  cp?: string;
  /** Category (Battle Tactic, Wargear…), phases and turn of a stratagem */
  type?: string;
  phases?: string[];
  turn?: string;
  when?: string;
  target?: string;
  effect?: string;
  restrictions?: string;
  /** Who may take an enhancement: "CAPTAIN model only" (the upper case words are keywords) */
  only?: string;
  /** Detachment items limited to some datasheets (from the source, 2026-12-03): the names of the
   *  datasheets it applies to, or of the ones it does not apply to (the shorter list is kept) */
  units?: string[];
  notUnits?: string[];
}
export interface RuleGroup {
  title: string;
  items: RuleItem[];
}
export interface Detachment {
  id: string;
  name: string;
  groups: RuleGroup[];
  /** Detachment points it costs, and its unique tag (two detachments with the same tag cannot be taken together) */
  dp?: number;
  unique?: string;
  /** Force dispositions it gives access to */
  dispositions?: string[];
}

/** Battle sizes of the game (an import fills them, the player can edit them). */
export interface BattleSize {
  name: string;
  points: number;
  /** Detachment points, enhancements and copies of the same unit allowed (absent = no limit) */
  dp?: number;
  enh?: number;
  units?: number;
}
export interface Muster {
  sizes: BattleSize[];
  /** Keywords whose unit limit is doubled (BATTLELINE…) or set to 1 (EPIC HERO…) */
  double?: string[];
  single?: string[];
  /** Copies of the same upgrade allowed (the 2nd and later ones do not count as enhancements) */
  upgradeMax?: number;
}
export interface GlossaryItem {
  term: string;
  text: string;
}

export interface ArmyRules {
  groups: RuleGroup[];
  detachments: Detachment[];
  /** When the rules were last edited or imported (rules versions change) */
  updated?: number;
  /** Version of the rules, as the player or the import names it ("11th edition, version 1.2") */
  version?: string;
  muster?: Muster;
  /** Keywords and abilities explained: a tap on the term in a card or a rule opens its text */
  glossary?: GlossaryItem[];
}

export const RULES_MAX = { groups: 20, items: 80, detachments: 30, title: 60, name: 80, tag: 60, text: 4000, sizes: 8, glossary: 400, part: 2000 } as const;
export const EMPTY_RULES: ArmyRules = { groups: [], detachments: [] };

const str = (x: unknown, max: number) => (typeof x === 'string' ? x : '').slice(0, max);

/** Datasheet names of a detachment item (none = undefined). */
const names = (x: unknown) => {
  const v = Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string' && !!n.trim()).map((n) => n.trim().slice(0, 80)).slice(0, 300) : [];
  return v.length ? v : undefined;
};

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
      const o2 = it as Partial<RuleItem>;
      const kind = (RULE_KINDS as readonly string[]).includes(String(o2.kind)) && o2.kind !== 'rule' ? o2.kind : undefined;
      const cost = typeof o2.cost === 'number' && Number.isFinite(o2.cost) ? Math.max(0, Math.min(9999, Math.round(o2.cost))) : undefined;
      const part = (x: unknown, max: number = RULES_MAX.part) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : undefined);
      const phases = Array.isArray(o2.phases) ? o2.phases.filter((p): p is string => typeof p === 'string' && !!p.trim()).map((p) => p.trim().slice(0, 30)).slice(0, 6) : [];
      const extra: Partial<RuleItem> = {
        kind,
        cost,
        cp: part(o2.cp, 10),
        type: part(o2.type, 60),
        phases: phases.length ? phases : undefined,
        turn: part(o2.turn, 30),
        when: part(o2.when),
        target: part(o2.target),
        effect: part(o2.effect),
        restrictions: part(o2.restrictions),
        only: part(o2.only, 200),
        units: names(o2.units),
        notUnits: names(o2.notUnits),
      };
      for (const k of Object.keys(extra) as (keyof RuleItem)[]) if (extra[k] === undefined) delete extra[k];
      return { name, text, ...(tag ? { tag } : null), ...extra };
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
      const dp = typeof d.dp === 'number' && Number.isFinite(d.dp) ? Math.max(0, Math.min(20, Math.round(d.dp))) : undefined;
      const unique = str(d.unique, 40).trim();
      const dispositions = Array.isArray(d.dispositions) ? d.dispositions.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 6) : [];
      return {
        id, name: str(d.name, RULES_MAX.title).trim() || '—', groups: cleanGroups(d.groups),
        ...(dp !== undefined ? { dp } : null), ...(unique ? { unique } : null), ...(dispositions.length ? { dispositions } : null),
      };
    })
    .filter((d): d is Detachment => !!d)
    .slice(0, RULES_MAX.detachments);
  const updated = typeof o.updated === 'number' && Number.isFinite(o.updated) ? o.updated : undefined;
  const version = str(o.version, 80).trim();
  const muster = cleanMuster(o.muster);
  const glossary = cleanGlossary(o.glossary);
  return {
    groups: cleanGroups(o.groups), detachments, ...(updated ? { updated } : null), ...(version ? { version } : null),
    ...(muster ? { muster } : null), ...(glossary.length ? { glossary } : null),
  };
}

const int = (x: unknown, max: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : undefined);
const words = (x: unknown) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string' && !!k.trim()).map((k) => k.trim().toUpperCase().slice(0, 40)).slice(0, 10) : []);

export function cleanMuster(x: unknown): Muster | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Partial<Muster>;
  const sizes = (Array.isArray(o.sizes) ? o.sizes : [])
    .map((z): BattleSize | null => {
      if (!z || typeof z !== 'object') return null;
      const name = str(z.name, 40).trim();
      const points = int(z.points, 100000);
      if (!name || !points) return null;
      const dp = int(z.dp, 20), enh = int(z.enh, 20), units = int(z.units, 20);
      return { name, points, ...(dp !== undefined ? { dp } : null), ...(enh !== undefined ? { enh } : null), ...(units !== undefined ? { units } : null) };
    })
    .filter((z): z is BattleSize => !!z)
    .slice(0, RULES_MAX.sizes);
  const double = words(o.double), single = words(o.single);
  const upgradeMax = int(o.upgradeMax, 20);
  if (!sizes.length && !double.length && !single.length) return undefined;
  return { sizes, ...(double.length ? { double } : null), ...(single.length ? { single } : null), ...(upgradeMax ? { upgradeMax } : null) };
}

export function cleanGlossary(x: unknown): GlossaryItem[] {
  const seen = new Set<string>();
  return (Array.isArray(x) ? x : [])
    .map((g): GlossaryItem | null => {
      if (!g || typeof g !== 'object') return null;
      const term = str((g as GlossaryItem).term, 80).trim();
      const text = str((g as GlossaryItem).text, RULES_MAX.text).trim();
      if (!term || !text || seen.has(term.toLowerCase())) return null;
      seen.add(term.toLowerCase());
      return { term, text };
    })
    .filter((g): g is GlossaryItem => !!g)
    .slice(0, RULES_MAX.glossary);
}

export const hasRules = (r?: ArmyRules) => !!r && (r.groups.some((g) => g.items.length) || r.detachments.length > 0 || !!r.glossary?.length || !!r.muster?.sizes.length);

/** What a list shows for one army: the army's groups, then each picked detachment's groups. */
export interface RuleBlock {
  title: string;
  groups: RuleGroup[];
  /** The detachment the block shows (its points, unique tag, dispositions) */
  det?: Detachment;
}

export function listRules(r: ArmyRules | undefined, picked: string[]): RuleBlock[] {
  if (!r) return [];
  const out: RuleBlock[] = [];
  if (r.groups.length) out.push({ title: '', groups: r.groups });
  for (const d of r.detachments) if (picked.includes(d.id)) out.push({ title: d.name, groups: d.groups, det: d });
  return out;
}

/** Rules whose name, tag or text mention every word searched. */
export function matchRule(it: RuleItem, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${it.name} ${it.tag ?? ''} ${it.text} ${it.when ?? ''} ${it.target ?? ''} ${it.effect ?? ''} ${it.restrictions ?? ''}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The text of a rule for reading: its parts when the free text is empty. */
export function ruleText(it: RuleItem): string {
  if (it.text.trim()) return it.text;
  return [it.when && `WHEN: ${it.when}`, it.target && `TARGET: ${it.target}`, it.effect && `EFFECT: ${it.effect}`, it.restrictions && `RESTRICTIONS: ${it.restrictions}`].filter(Boolean).join('\n\n');
}

/** Stratagems and enhancements have parts shown apart; their free text then repeats them. */
export const hasParts = (it: RuleItem) => !!(it.when || it.target || it.effect);

/** Detachment ids a list keeps: only those that still exist in its armies, at most 10. */
export function cleanPicks(picks: unknown, armies: { rules?: ArmyRules }[]): string[] {
  const known = new Set(armies.flatMap((a) => a.rules?.detachments.map((d) => d.id) ?? []));
  return [...new Set((Array.isArray(picks) ? picks : []).filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, 10);
}
