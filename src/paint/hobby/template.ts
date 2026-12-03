/**
 * Template Builder (owner decisions 2026-12-03, replaces the cards lab): one free kind of card made of
 * blocks nested in blocks (boxes, rows, columns, grids, texts, unit fields, spreadsheets, symbols,
 * photo), with colours and the stat symbols. A template is copied to make others (10 per account);
 * applied to a unit, its "field" blocks fill themselves from the unit's card. Pure helpers, unit-tested.
 */
import { splitSections, tableCells, type InfoLine } from './cards.ts';
import type { Block } from './blocks.ts';

export const NODE_KINDS = ['box', 'row', 'col', 'grid', 'text', 'field', 'table', 'symbol', 'photo', 'divider', 'spacer'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
export const CONTAINERS: readonly NodeKind[] = ['box', 'row', 'col', 'grid'];
export const isContainer = (k: NodeKind) => CONTAINERS.includes(k);

/** Colours: named tones of the app (the army's ink follows the unit's army) or any #rrggbb. */
export const TONES = ['army', 'ink', 'pink', 'yellow', 'paper', 'surface', 'white', 'black', 'alert', 'ok'] as const;
export type Tone = (typeof TONES)[number] | `#${string}`;
export const SYMBOLS = ['box', 'shield', 'round', 'diamond', 'hex', 'star', 'heart'] as const;
export type SymbolShape = (typeof SYMBOLS)[number];

/** Unit data a field block can show. "section:<title>", "stat:<label>" and "row:<label>" read the card. */
export const FIELDS = ['name', 'army', 'role', 'cost', 'models', 'painted', 'composition', 'gear', 'profile', 'ranged', 'melee', 'abilities', 'keywords', 'note'] as const;
export type FieldKey = (typeof FIELDS)[number] | `section:${string}` | `stat:${string}` | `row:${string}`;

export interface NodeStyle {
  bg?: Tone;
  color?: Tone;
  border?: 'none' | 'thin' | 'thick';
  borderColor?: Tone;
  radius?: 0 | 1 | 2 | 3;
  pad?: 0 | 1 | 2 | 3;
  gap?: 0 | 1 | 2 | 3;
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'between';
  size?: 'xs' | 's' | 'm' | 'l' | 'xl';
  weight?: 'normal' | 'bold';
  font?: 'body' | 'display' | 'condensed';
  upper?: boolean;
  italic?: boolean;
  /** Share of the parent row (1–12) */
  grow?: number;
}

export interface TNode {
  id: string;
  kind: NodeKind;
  children?: TNode[];
  /** grid: number of columns */
  cols?: number;
  /** text, and the label of a symbol */
  text?: string;
  /** field / symbol value: unit data */
  field?: FieldKey;
  /** field: hide the label line (only the value) */
  bare?: boolean;
  /** table: the cells (first row = headers); bound tables read a section of the unit instead */
  cells?: string[][];
  symbol?: SymbolShape;
  /** symbol: fixed value when not bound to a stat */
  value?: string;
  style?: NodeStyle;
}

export interface CardTemplate {
  v: 1;
  name: string;
  /** Shape of the card */
  ratio: 'card' | 'square' | 'wide' | 'free';
  root: TNode;
}

export const TEMPLATE_MAX = { templates: 10, nodes: 300, depth: 10, text: 2000, name: 60, cells: 40, cellText: 200 } as const;

let seq = 0;
export const nodeId = () => `n${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newNode(kind: NodeKind, o: Partial<TNode> = {}): TNode {
  const base: TNode = { id: nodeId(), kind };
  if (isContainer(kind)) base.children = [];
  if (kind === 'grid') base.cols = 2;
  if (kind === 'text') base.text = '';
  if (kind === 'field') base.field = 'name';
  if (kind === 'table') base.cells = [['', ''], ['', '']];
  if (kind === 'symbol') { base.symbol = 'shield'; base.text = 'SV'; base.value = '3+'; }
  return { ...base, ...o };
}

/* ---------- cleaning (what is stored) ---------- */

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : undefined);
const oneOf = <T extends string>(x: unknown, list: readonly T[]): T | undefined => (list.includes(x as T) ? (x as T) : undefined);
const num = <T extends number>(x: unknown, list: readonly T[]): T | undefined => (list.includes(x as T) ? (x as T) : undefined);
const tone = (x: unknown): Tone | undefined => (typeof x === 'string' && (/^#[0-9a-f]{6}$/i.test(x) || (TONES as readonly string[]).includes(x)) ? (x as Tone) : undefined);
const fieldKey = (x: unknown): FieldKey | undefined =>
  typeof x === 'string' && ((FIELDS as readonly string[]).includes(x) || /^(section|stat|row):.{1,80}$/.test(x)) ? (x as FieldKey) : undefined;

function cleanStyle(x: unknown): NodeStyle | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  const s: NodeStyle = {
    bg: tone(o.bg), color: tone(o.color), borderColor: tone(o.borderColor),
    border: oneOf(o.border, ['none', 'thin', 'thick'] as const),
    radius: num(o.radius, [0, 1, 2, 3] as const), pad: num(o.pad, [0, 1, 2, 3] as const), gap: num(o.gap, [0, 1, 2, 3] as const),
    align: oneOf(o.align, ['start', 'center', 'end', 'stretch'] as const), justify: oneOf(o.justify, ['start', 'center', 'end', 'between'] as const),
    size: oneOf(o.size, ['xs', 's', 'm', 'l', 'xl'] as const), weight: oneOf(o.weight, ['normal', 'bold'] as const),
    font: oneOf(o.font, ['body', 'display', 'condensed'] as const),
    upper: o.upper === true ? true : undefined, italic: o.italic === true ? true : undefined,
    grow: typeof o.grow === 'number' && o.grow >= 1 && o.grow <= 12 ? Math.round(o.grow) : undefined,
  };
  const out = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as NodeStyle;
  return Object.keys(out).length ? out : undefined;
}

/** Keeps a valid tree: known kinds, capped texts, at most 300 blocks and 10 levels. */
export function cleanNode(x: unknown, depth = 0, budget = { n: 0 }, seen = new Set<string>()): TNode | null {
  if (!x || typeof x !== 'object' || depth > TEMPLATE_MAX.depth || budget.n >= TEMPLATE_MAX.nodes) return null;
  const o = x as Record<string, unknown>;
  const kind = oneOf(o.kind, NODE_KINDS);
  if (!kind) return null;
  budget.n++;
  let id = str(o.id, 40) || nodeId();
  if (seen.has(id)) id = nodeId();
  seen.add(id);
  const n: TNode = { id, kind };
  const style = cleanStyle(o.style);
  if (style) n.style = style;
  if (isContainer(kind)) {
    n.children = (Array.isArray(o.children) ? o.children : []).map((c) => cleanNode(c, depth + 1, budget, seen)).filter((c): c is TNode => !!c);
  }
  if (kind === 'grid') n.cols = typeof o.cols === 'number' && o.cols >= 1 && o.cols <= 6 ? Math.round(o.cols) : 2;
  if (kind === 'text' || kind === 'symbol') n.text = str(o.text, TEMPLATE_MAX.text) ?? '';
  if (kind === 'field' || kind === 'symbol' || kind === 'table') {
    const f = fieldKey(o.field);
    if (f) n.field = f;
  }
  if (kind === 'field' && o.bare === true) n.bare = true;
  if (kind === 'table') {
    const rows = Array.isArray(o.cells) ? o.cells.slice(0, TEMPLATE_MAX.cells) : [];
    n.cells = rows.map((r) => (Array.isArray(r) ? r.slice(0, 12).map((c) => str(c, TEMPLATE_MAX.cellText) ?? '') : []));
    if (!n.cells.length) n.cells = [['']];
  }
  if (kind === 'symbol') {
    n.symbol = oneOf(o.symbol, SYMBOLS) ?? 'box';
    n.value = str(o.value, 20) ?? '';
  }
  return n;
}

export function cleanTemplate(x: unknown): CardTemplate {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const root = cleanNode(o.root);
  return {
    v: 1,
    name: (str(o.name, TEMPLATE_MAX.name) ?? '').trim() || '—',
    ratio: oneOf(o.ratio, ['card', 'square', 'wide', 'free'] as const) ?? 'card',
    root: root && isContainer(root.kind) ? root : newNode('col', { children: root ? [root] : [] }),
  };
}

/* ---------- tree edits ---------- */

export function countNodes(n: TNode): number {
  return 1 + (n.children ?? []).reduce((s, c) => s + countNodes(c), 0);
}

export function findNode(n: TNode, id: string): TNode | null {
  if (n.id === id) return n;
  for (const c of n.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

/** Parent of a block, and its index there. */
export function parentOf(root: TNode, id: string): { parent: TNode; index: number } | null {
  for (const [i, c] of (root.children ?? []).entries()) {
    if (c.id === id) return { parent: root, index: i };
    const f = parentOf(c, id);
    if (f) return f;
  }
  return null;
}

const map = (n: TNode, fn: (x: TNode) => TNode): TNode => {
  const m = fn(n);
  return m.children ? { ...m, children: m.children.map((c) => map(c, fn)) } : m;
};

export function updateNode(root: TNode, id: string, patch: Partial<TNode>): TNode {
  return map(root, (x) => (x.id === id ? { ...x, ...patch, id: x.id, kind: patch.kind ?? x.kind } : x));
}

export function setStyle(root: TNode, id: string, patch: Partial<NodeStyle>): TNode {
  return map(root, (x) => {
    if (x.id !== id) return x;
    const style = Object.fromEntries(Object.entries({ ...x.style, ...patch }).filter(([, v]) => v !== undefined)) as NodeStyle;
    return { ...x, style: Object.keys(style).length ? style : undefined };
  });
}

export function removeNode(root: TNode, id: string): TNode {
  if (root.id === id) return root;
  return map(root, (x) => (x.children ? { ...x, children: x.children.filter((c) => c.id !== id) } : x));
}

/** Adds a block in a container (at the end, or at an index); the root budget stays under 300 blocks. */
export function addChild(root: TNode, parentId: string, node: TNode, index?: number): TNode {
  if (countNodes(root) + countNodes(node) > TEMPLATE_MAX.nodes) return root;
  return map(root, (x) => {
    if (x.id !== parentId || !x.children) return x;
    const children = [...x.children];
    children.splice(index ?? children.length, 0, node);
    return { ...x, children };
  });
}

/** Moves a block among its siblings. */
export function moveNode(root: TNode, id: string, dir: -1 | 1): TNode {
  const p = parentOf(root, id);
  if (!p) return root;
  const j = p.index + dir;
  if (j < 0 || j >= p.parent.children!.length) return root;
  return map(root, (x) => {
    if (x.id !== p.parent.id) return x;
    const children = [...x.children!];
    [children[p.index], children[j]] = [children[j], children[p.index]];
    return { ...x, children };
  });
}

/** Moves a block out of its container (just after it), or into the sibling container before it. */
export function outdentNode(root: TNode, id: string): TNode {
  const p = parentOf(root, id);
  const gp = p && parentOf(root, p.parent.id);
  if (!p || !gp) return root;
  const node = p.parent.children![p.index];
  return addChild(removeNode(root, id), gp.parent.id, node, gp.index + 1);
}
export function indentNode(root: TNode, id: string): TNode {
  const p = parentOf(root, id);
  if (!p || p.index === 0) return root;
  const prev = p.parent.children![p.index - 1];
  if (!isContainer(prev.kind)) return root;
  const node = p.parent.children![p.index];
  return addChild(removeNode(root, id), prev.id, node);
}

/** A copy with new ids. */
export function cloneNode(n: TNode): TNode {
  return { ...n, id: nodeId(), ...(n.children ? { children: n.children.map(cloneNode) } : null), ...(n.cells ? { cells: n.cells.map((r) => [...r]) } : null) };
}

export function duplicateNode(root: TNode, id: string): TNode {
  const p = parentOf(root, id);
  if (!p) return root;
  return addChild(root, p.parent.id, cloneNode(p.parent.children![p.index]), p.index + 1);
}

/** Puts a block inside a new row, column or box. */
export function wrapNode(root: TNode, id: string, kind: 'row' | 'col' | 'box'): TNode {
  if (root.id === id) return { ...newNode(kind), children: [root] };
  const walk = (x: TNode): TNode => (x.children ? { ...x, children: x.children.map((c) => (c.id === id ? { ...newNode(kind), children: [c] } : walk(c))) } : x);
  return walk(root);
}

/* ---------- spreadsheet edits ---------- */

export function tableEdit(cells: string[][], op: { addRow: true } | { addCol: true } | { delRow: number } | { delCol: number } | { set: [number, number, string] }): string[][] {
  const w = Math.max(1, ...cells.map((r) => r.length));
  if ('addRow' in op) return cells.length >= TEMPLATE_MAX.cells ? cells : [...cells, Array(w).fill('')];
  if ('addCol' in op) return w >= 12 ? cells : cells.map((r) => [...r, ...Array(w + 1 - r.length).fill('')]);
  if ('delRow' in op) return cells.length > 1 ? cells.filter((_, i) => i !== op.delRow) : cells;
  if ('delCol' in op) return w > 1 ? cells.map((r) => r.filter((_, i) => i !== op.delCol)) : cells;
  const [r, c, v] = op.set;
  return cells.map((row, i) => (i === r ? Object.assign([...row, ...Array(Math.max(0, c + 1 - row.length)).fill('')], { [c]: v.slice(0, TEMPLATE_MAX.cellText) }) : row));
}

/* ---------- unit data for the fields ---------- */

export interface UnitData {
  name: string;
  army: string;
  role: string;
  cost?: number | null;
  models: number;
  painted: number;
  note?: string;
  rows: InfoLine[];
}

export type FieldValue =
  | { type: 'text'; label: string; text: string }
  | { type: 'list'; label: string; items: { name: string; text: string }[] }
  | { type: 'table'; label: string; head: string[]; rows: string[][] }
  | { type: 'stats'; label: string; stats: [string, string][] };

const sectionBy = (rows: InfoLine[], test: (title: string, kind: string) => boolean) => splitSections(rows).sections.find((s) => test(s.title, s.kind));

function sectionValue(s: ReturnType<typeof sectionBy>, label: string): FieldValue | null {
  if (!s) return null;
  if (s.kind === 'table') {
    return { type: 'table', label, head: ['', ...s.cols], rows: s.rows.map((r) => [r.l, ...tableCells(r.v).cells, ...(tableCells(r.v).chips.length ? [] : [])]) };
  }
  if (s.kind === 'stats') return { type: 'stats', label, stats: s.rows.map((r) => [r.l, String(r.v)]) };
  return { type: 'list', label, items: s.rows.map((r) => ({ name: r.l, text: String(r.v) })) };
}

/** What a field block shows for a unit (null: the unit has no such data). */
export function fieldValue(field: FieldKey, u: UnitData, labels: Record<string, string> = {}): FieldValue | null {
  const L = (k: string) => labels[k] ?? k;
  const text = (t: string | number | null | undefined): FieldValue | null => (t == null || t === '' ? null : { type: 'text', label: L(field), text: String(t) });
  switch (field) {
    case 'name': return text(u.name);
    case 'army': return text(u.army);
    case 'role': return text(u.role);
    case 'cost': {
      // The unit's cost, else the first line of its costs section ("5 models · 90")
      if (u.cost != null) return text(u.cost);
      const c = sectionBy(u.rows, (_, k) => k === 'costs')?.rows[0];
      return c ? { type: 'text', label: L(field), text: String(c.v) } : null;
    }
    case 'models': return text(u.models);
    case 'painted': return text(`${u.painted} / ${u.models}`);
    case 'note': return text(u.note);
    case 'profile': return sectionValue(sectionBy(u.rows, (_, k) => k === 'stats'), L(field));
    case 'ranged': return sectionValue(sectionBy(u.rows, (t, k) => k === 'table' && /ranged|tir|distance|disparo|fern|tiro|射撃|远程|사격/i.test(t)), L(field));
    case 'melee': return sectionValue(sectionBy(u.rows, (t, k) => k === 'table' && /melee|mêlée|corps|cuerpo|nahkampf|mischia|corpo|白兵|近战|근접/i.test(t)), L(field));
    case 'abilities': return sectionValue(sectionBy(u.rows, (t, k) => k === 'text' && /abilit|aptitude|capacid|fähigkeit|abilità|habilidade|アビリティ|能力|능력/i.test(t)), L(field));
    case 'keywords': {
      const s = sectionBy(u.rows, (t, k) => k === 'chips' || /keyword|mot-cl|palabra|schlüssel|parole|palavra|キーワード|关键词|키워드/i.test(t));
      return s ? { type: 'text', label: L(field), text: s.rows.map((r) => String(r.v)).join(', ') } : null;
    }
    case 'composition': {
      const s = sectionBy(u.rows, (t) => /composition|wargear|équipement/i.test(t));
      const r = s?.rows.find((x) => /composition/i.test(x.l)) ?? s?.rows[0];
      return r ? { type: 'text', label: L(field), text: String(r.v) } : null;
    }
    case 'gear': {
      const names = splitSections(u.rows).sections.filter((s) => s.kind === 'table').flatMap((s) => s.rows.map((r) => r.l.trim())).filter(Boolean);
      return names.length ? { type: 'text', label: L(field), text: [...new Set(names)].join(', ') } : null;
    }
  }
  const [kind, ...rest] = field.split(':');
  const key = rest.join(':').trim().toLowerCase();
  if (kind === 'section') return sectionValue(sectionBy(u.rows, (t) => t.toLowerCase() === key), rest.join(':'));
  if (kind === 'stat') {
    const s = splitSections(u.rows).sections.find((x) => x.kind === 'stats');
    const r = s?.rows.find((x) => x.l.trim().toLowerCase() === key);
    return r ? { type: 'text', label: r.l, text: String(r.v) } : null;
  }
  if (kind === 'row') {
    const r = u.rows.find((x) => x.l.trim().toLowerCase() === key);
    return r ? { type: 'text', label: r.l, text: String(r.v) } : null;
  }
  return null;
}

/* ---------- starter templates (owner examples: characters, melee, shooting, special rules) ---------- */

const F = (field: FieldKey, style?: NodeStyle, bare = false): TNode => newNode('field', { field, ...(style ? { style } : null), ...(bare ? { bare } : null) });
const head = (extra: TNode[] = []): TNode => newNode('row', {
  style: { bg: 'army', color: 'white', pad: 2, align: 'center', justify: 'between' },
  children: [F('name', { size: 'l', weight: 'bold', font: 'display' }, true), ...extra],
});
const statRow = (labels: string[], shape: SymbolShape = 'box') => newNode('row', {
  style: { gap: 1, justify: 'center', pad: 1 },
  children: labels.map((l) => newNode('symbol', { symbol: l === 'SV' ? 'shield' : l === 'W' ? 'heart' : shape, text: l, field: `stat:${l}`, value: '' })),
});

export type PresetId = 'blank' | 'character' | 'melee' | 'shooting' | 'rules';
export const PRESETS: PresetId[] = ['character', 'melee', 'shooting', 'rules', 'blank'];

export function presetTemplate(id: PresetId, name: string): CardTemplate {
  const root = newNode('col', { style: { border: 'thick', borderColor: 'ink', radius: 2, bg: 'surface' } });
  const cost = F('cost', { bg: 'yellow', color: 'black', pad: 1, radius: 3, weight: 'bold' }, true);
  const stats = statRow(['M', 'T', 'SV', 'W', 'LD', 'OC']);
  switch (id) {
    case 'character':
      root.children = [
        head([cost]),
        newNode('row', { style: { gap: 2, pad: 2 }, children: [
          newNode('photo', { style: { grow: 4, radius: 2 } }),
          newNode('col', { style: { grow: 8, gap: 1 }, children: [stats, F('abilities', { size: 's' })] }),
        ] }),
        newNode('divider'),
        newNode('grid', { cols: 2, style: { gap: 2, pad: 2 }, children: [F('ranged', { size: 's' }), F('melee', { size: 's' })] }),
        F('keywords', { size: 'xs', pad: 2, color: 'ink', italic: true }),
      ];
      break;
    case 'melee':
      root.children = [
        head([cost]),
        stats,
        newNode('box', { style: { bg: 'pink', color: 'white', pad: 1 }, children: [newNode('text', { text: '⚔', style: { size: 'l', align: 'center' } })] }),
        F('melee', { pad: 2 }),
        F('abilities', { size: 's', pad: 2 }),
        F('composition', { size: 'xs', pad: 2 }),
      ];
      break;
    case 'shooting':
      root.children = [
        head([cost]),
        stats,
        F('ranged', { pad: 2 }),
        newNode('row', { style: { gap: 2, pad: 2 }, children: [F('gear', { size: 's', grow: 2 }), F('models', { size: 's', grow: 1 })] }),
        F('keywords', { size: 'xs', pad: 2 }),
      ];
      break;
    case 'rules':
      root.children = [
        head(),
        newNode('table', { cells: [['Rule', 'Effect'], ['', '']], style: { pad: 2, size: 's' } }),
        F('abilities', { pad: 2 }),
        newNode('box', { style: { bg: 'alert', color: 'white', pad: 2, radius: 1 }, children: [newNode('text', { text: '' })] }),
      ];
      break;
    default:
      root.children = [head()];
  }
  return { v: 1, name, ratio: 'card', root };
}

/* ---------- the blocks a template needs on a unit's card (owner request 2026-12-03) ---------- */

/** Unit data keys a template reads. */
export function templateFields(n: TNode): FieldKey[] {
  const own = n.field && (n.kind === 'field' || n.kind === 'table' || n.kind === 'symbol') ? [n.field] : [];
  return [...new Set([...own, ...(n.children ?? []).flatMap(templateFields)])];
}

export interface BlockTitles {
  profile: string; ranged: string; melee: string; abilities: string; keywords: string; composition: string; costs: string;
  rule: string; tier: string; range: string; attacks: string; skillRanged: string; skillMelee: string;
}

/**
 * Empty blocks for the data a template shows that the card does not have yet: picking a template in
 * "Add a block" prepares the card for it (profile, weapons, abilities, keywords, composition, costs).
 */
export function templateBlocks(t: CardTemplate, rows: InfoLine[], L: BlockTitles): Block[] {
  const fields = templateFields(t.root);
  const has = (f: FieldKey) => fieldValue(f, { name: '', army: '', role: '', models: 0, painted: 0, rows }) !== null;
  const out: Block[] = [];
  const base = { cols: [] as string[], shapes: {} };
  const stats = fields.filter((f) => f.startsWith('stat:')).map((f) => f.slice(5).trim()).filter(Boolean);
  if ((fields.includes('profile') || stats.length) && !has('profile')) {
    const labels = [...new Set([...(fields.includes('profile') || !stats.length ? ['M', 'T', 'SV', 'W', 'LD', 'OC'] : []), ...stats])];
    out.push({ ...base, title: L.profile, kind: 'stats', rows: labels.map((l) => ({ l, t: 't', v: '' })) });
  }
  const weapons = (title: string, skill: string): Block => ({ ...base, title, kind: 'table', cols: [L.range, L.attacks, skill, 'S', 'AP', 'D'], rows: [] });
  if (fields.includes('ranged') && !has('ranged')) out.push(weapons(L.ranged, L.skillRanged));
  if (fields.includes('melee') && !has('melee')) out.push(weapons(L.melee, L.skillMelee));
  if (fields.includes('abilities') && !has('abilities')) out.push({ ...base, title: L.abilities, kind: 'text', rows: [{ l: L.rule, t: 't', v: '' }] });
  if (fields.includes('composition') && !has('composition')) out.push({ ...base, title: L.composition, kind: 'text', rows: [{ l: 'Composition', t: 't', v: '' }] });
  if (fields.includes('cost') && !has('cost')) out.push({ ...base, title: L.costs, kind: 'costs', rows: [{ l: L.tier, t: 'n', v: 0 }] });
  if (fields.includes('keywords') && !has('keywords')) out.push({ ...base, title: L.keywords, kind: 'chips', rows: [{ l: L.keywords, t: 't', v: '' }] });
  for (const f of fields.filter((x) => x.startsWith('section:'))) {
    if (!has(f)) out.push({ ...base, title: f.slice(8), kind: 'text', rows: [{ l: L.rule, t: 't', v: '' }] });
  }
  return out;
}
