/**
 * Unit cards and combat decks (owner decisions 2026-10-29): pure helpers, no imports, so they are
 * unit-tested with plain Node.
 *
 * A card is a unit of My pile with a free info list: rows "label : value", each a number (stats,
 * e.g. "Endurance : 8") or a text (weapon, special rule…), in the player's order. Figures, points
 * and stars are rows like the others. A deck is a scroll order of cards; linked cards (a hero
 * linked to an infantry unit) stay together in one group: groups = [[unit, hero], [unit], …].
 */

export interface InfoLine {
  l: string;
  t: 'n' | 't';
  v: number | string;
}
export type Groups = string[][];

/** Rows per card (migration 36: 80, was 40) */
export const MAX_LINES = 80;

/**
 * Sections chosen by the player (owner request 2026-11-28): a section is a text row whose value is
 * this marker, its label is the title; the rows after it belong to it until the next section. Stored
 * as a plain text row, so the database checks, campaign copies and shared decks keep working as is.
 */
export const SECTION_V = '§section';
export const isSection = (x: Pick<InfoLine, 't' | 'v'>) => x.t === 't' && typeof x.v === 'string' && (x.v === SECTION_V || x.v.startsWith(`${SECTION_V}:`));

/**
 * Structured blocks (owner decision 2026-12-02: free text stays, the player can make a section a
 * structured block to rebuild a datasheet-like look). The kind lives in the section marker
 * ("§section:table:Range|A|BS"), so rows stay plain "label : value" rows:
 *   - text: name bars + text (default, older cards);
 *   - stats: one band of boxes (label above, value below), numbers or texts such as 3+ or 6";
 *   - table: columns named by the player; each text row = a name, its cells "a | b | c" and, on the
 *     next line, ability chips such as [LETHAL HITS];
 *   - chips: each text row = a label and comma separated chips (keywords);
 *   - costs: number rows = cost tiers ("5 models : 100"); a label ending with "(3rd+)" is the cost of
 *     the third copy of the unit onwards;
 *   - leads: text rows "Leader" / "Support" = the units this one can lead, comma separated.
 */
export const SECTION_KINDS = ['text', 'stats', 'table', 'chips', 'costs', 'leads'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

/**
 * Display options of a block (owner request 2026-12-02: more ways to shape each block), written at the
 * end of the section marker after "~" ("§section:table:Range|A~layout=stack,tone=alert"). Every option
 * is optional; a marker without them reads as before.
 */
export interface BlockOptions {
  /** Colour of the band: the army's ink (default), navy, pink, yellow, or alert red */
  tone?: 'ink' | 'pink' | 'yellow' | 'alert';
  /** No band: the block shows its content only */
  hideTitle?: boolean;
  /** Table: the item name (and its abilities) on its own full-width line above its values */
  layout?: 'stack';
  /** Table: no row of column names */
  noHeader?: boolean;
  /** Tables and stats: smaller rows / boxes */
  compact?: boolean;
  /** Texts: "Name: text" on one line, or the name in a bar above its text */
  text?: 'inline' | 'bars';
  /** Chips: filled */
  filled?: boolean;
}
const OPTION_KEYS: Record<keyof BlockOptions, readonly string[] | 'flag'> = {
  tone: ['ink', 'pink', 'yellow', 'alert'], hideTitle: 'flag', layout: ['stack'], noHeader: 'flag', compact: 'flag', text: ['inline', 'bars'], filled: 'flag',
};

export function readOptions(raw: string): BlockOptions {
  const out: Record<string, string | boolean> = {};
  for (const pair of raw.split(',')) {
    const [key, value = '1'] = pair.split('=');
    const allowed = OPTION_KEYS[key as keyof BlockOptions];
    if (!allowed) continue;
    if (allowed === 'flag') { if (value === '1') out[key] = true; }
    else if (allowed.includes(value)) out[key] = value;
  }
  return out as BlockOptions;
}

export function writeOptions(o: BlockOptions = {}): string {
  const pairs = (Object.keys(OPTION_KEYS) as (keyof BlockOptions)[])
    .filter((key) => o[key] !== undefined && o[key] !== false)
    .map((key) => (OPTION_KEYS[key] === 'flag' ? `${key}=1` : `${key}=${o[key]}`));
  return pairs.length ? `~${pairs.join(',')}` : '';
}

const clean = (s: string) => s.replace(/[|\n:~=,]/g, ' ').trim();

export const sectionRow = (title: string, kind: SectionKind = 'text', cols: string[] = [], opts?: BlockOptions): InfoLine => {
  const o = writeOptions(opts);
  // Table columns keep their place, even unnamed ones (the player names them one by one)
  const body = kind === 'table' ? `:table:${cols.map((c) => clean(c).slice(0, 20)).join('|')}` : kind === 'text' ? (o ? ':text' : '') : `:${kind}`;
  return { l: title, t: 't', v: `${SECTION_V}${body}${o}` };
};

/** Note lines of a table, above or below it (labels used as markers, never shown) */
export const NOTE_ABOVE = '¶above';
export const NOTE_BELOW = '¶below';
export const isNote = (x: Pick<InfoLine, 'l'>) => x.l === NOTE_ABOVE || x.l === NOTE_BELOW;

/** Kind and table columns of a section marker. */
export function sectionInfo(x: Pick<InfoLine, 'v'>): { kind: SectionKind; cols: string[]; shapes: Record<string, StatShape>; opts: BlockOptions } {
  const [body, optRaw = ''] = String(x.v).split('~');
  const opts = readOptions(optRaw);
  const parts = body.split(':');
  const kind = (SECTION_KINDS as readonly string[]).includes(parts[1] ?? '') ? (parts[1] as SectionKind) : 'text';
  const raw = parts.slice(2).join(':');
  const shapes: Record<string, StatShape> = {};
  if (kind === 'stats' && raw) {
    for (const pair of raw.split('|')) {
      const [label, shape] = pair.split('=');
      if (label && (STAT_SHAPES as readonly string[]).includes(shape)) shapes[label.trim().toLowerCase()] = shape as StatShape;
    }
  }
  return { kind, cols: kind === 'table' && raw !== '' ? raw.split('|').map((c) => c.trim()) : [], shapes, opts };
}

/**
 * Shapes of the boxes of a stats band (owner request 2026-12-02: the player picks them). Stored in the
 * section marker as "label=shape" pairs ("§section:stats:INV=shield"). Without a choice, a box is a
 * plain box, except an invulnerable save (label INV, INSV…) which starts as a shield.
 */
export const STAT_SHAPES = ['box', 'shield', 'round', 'diamond', 'hex', 'star', 'heart'] as const;
export type StatShape = (typeof STAT_SHAPES)[number];
const INVUL_LABEL = /^(insv|inv|invul|invuln|isv|invulnerable)\b/i;

export function shapeOf(shapes: Record<string, StatShape>, label: string): StatShape {
  return shapes[label.trim().toLowerCase()] ?? (INVUL_LABEL.test(label.trim()) ? 'shield' : 'box');
}

/** The marker of a stats band with these shapes (defaults are not written). */
export function statsRow(title: string, shapes: Record<string, StatShape>, opts?: BlockOptions): InfoLine {
  const pairs = Object.entries(shapes)
    .filter(([label, shape]) => shape !== (INVUL_LABEL.test(label) ? 'shield' : 'box'))
    .map(([label, shape]) => `${clean(label).slice(0, 30)}=${shape}`)
    .slice(0, 20);
  return { l: title, t: 't', v: `${SECTION_V}:stats${pairs.length ? `:${pairs.join('|')}` : ''}${writeOptions(opts)}` };
}

export interface CardSectionOf<T> {
  title: string;
  rows: T[];
  kind: SectionKind;
  cols: string[];
  /** Box shapes of a stats band, by label (lower case) */
  shapes: Record<string, StatShape>;
  opts: BlockOptions;
  /** The marker row itself (keeps the kind when the section is copied) */
  head: T;
}

/** Rows before the first section, then each section with its rows (in the player's order). */
export function splitSections<T extends Pick<InfoLine, 'l' | 't' | 'v'>>(rows: T[]): { lead: T[]; sections: CardSectionOf<T>[] } {
  const lead: T[] = [];
  const sections: CardSectionOf<T>[] = [];
  for (const x of rows) {
    if (isSection(x)) sections.push({ title: x.l.trim(), rows: [], ...sectionInfo(x), head: x });
    else (sections.length ? sections[sections.length - 1].rows : lead).push(x);
  }
  return { lead, sections };
}

/** A table row's value: its cells ("24\" | 4 | 2+"), then chips ([LETHAL HITS]) and a note on the next lines. */
export function tableCells(v: string | number): { cells: string[]; chips: string[]; note: string } {
  const [first, ...rest] = String(v).split('\n');
  const more = rest.join('\n');
  const chips = [...more.matchAll(/\[[^\]\n]{1,60}\]/g)].map((m) => m[0]);
  return { cells: first.split('|').map((c) => c.trim()), chips, note: more.replace(/\[[^\]\n]{1,60}\]/g, ' ').replace(/[ \t]+/g, ' ').trim() };
}

export function tableValue(cells: string[], chips: string[] = [], note = ''): string {
  const tail = [chips.map((c) => (/^\[.*\]$/.test(c.trim()) ? c.trim() : `[${c.trim().toUpperCase()}]`)).filter((c) => c !== '[]').join(' '), note.trim()].filter(Boolean).join('\n');
  return cells.map((c) => c.replace(/[|\n]/g, ' ').trim()).join(' | ') + (tail ? `\n${tail}` : '');
}

/** Chips of a chips row ("Infantry, Character" → two chips). */
export const chipsOf = (v: string | number) => String(v).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/**
 * Every row in a section the player can rename (owner request 2026-12-01): rows before the first
 * section (shown on the card under the default bands) are put under two real sections, numbers
 * first, then texts, titled like the default bands. Rows `keep` says (cost, reference links) stay on
 * top. Returns the same array when there is nothing to move, so an untouched card is not rewritten.
 */
export function withSections<T extends Pick<InfoLine, 'l' | 't' | 'v'>>(rows: T[], titles: { stats: string; texts: string }, keep: (x: T) => boolean = () => false): T[] {
  const first = rows.findIndex(isSection);
  const lead = first < 0 ? rows : rows.slice(0, first);
  const loose = lead.filter((x) => !keep(x));
  if (!loose.length) return rows;
  const nums = loose.filter((x) => x.t === 'n');
  const texts = loose.filter((x) => x.t === 't');
  const head = (title: string) => sectionRow(title) as unknown as T;
  return [
    ...lead.filter(keep),
    ...(nums.length ? [head(titles.stats), ...nums] : []),
    ...(texts.length ? [head(titles.texts), ...texts] : []),
    ...(first < 0 ? [] : rows.slice(first)),
  ];
}

export const MAX_CARDS = 60;
/** Label and text sizes (migration 36: 80 and 2000, were 30 and 500) */
export const LABEL_MAX = 80;
export const TEXT_MAX = 2000;

/** Keeps a list the database accepts (same rules as card_info_ok). */
export function cleanInfo(lines: InfoLine[]): InfoLine[] {
  return lines
    .filter((x) => x && String(x.l ?? '').trim())
    .slice(0, MAX_LINES)
    .map((x) => {
      const l = String(x.l).trim().slice(0, LABEL_MAX);
      if (x.t === 'n') {
        const n = typeof x.v === 'number' ? x.v : parseFloat(String(x.v).replace(',', '.'));
        return { l, t: 'n' as const, v: Number.isFinite(n) ? Math.max(-999999, Math.min(999999, n)) : 0 };
      }
      return { l, t: 't' as const, v: String(x.v ?? '').slice(0, TEXT_MAX) };
    });
}

/** Turning a row into a number keeps the digits it had; into a text keeps what was written. */
export function toggleType(x: InfoLine): InfoLine {
  if (x.t === 'n') return { ...x, t: 't', v: String(x.v) };
  const n = parseFloat(String(x.v).replace(',', '.'));
  return { ...x, t: 'n', v: Number.isFinite(n) ? n : 0 };
}

/**
 * Units made before the info list carried points, stars and a note: they become the first rows,
 * with labels in the player's language, until the player edits the list.
 */
export function legacyInfo(u: { points?: number; stars?: number; note?: string }, labels: { points: string; stars: string; note: string }): InfoLine[] {
  const out: InfoLine[] = [];
  if (u.points) out.push({ l: labels.points, t: 'n', v: u.points });
  if (u.stars) out.push({ l: labels.stars, t: 't', v: '★'.repeat(u.stars) });
  if (u.note) out.push({ l: labels.note, t: 't', v: u.note });
  return out;
}

/** Sum of the number rows called like `label` (case and spaces ignored), e.g. the points of a deck. */
export function sumOf(cards: { info: InfoLine[] }[], labels: string[]): number {
  const want = new Set(labels.map((x) => x.trim().toLowerCase()));
  let s = 0;
  for (const c of cards) for (const x of c.info) if (x.t === 'n' && want.has(x.l.trim().toLowerCase())) s += Number(x.v) || 0;
  return s;
}

/** Cards whose rows mention the words searched (labels and values), for the rule search. */
export function searchCards<T extends { name: string; info: InfoLine[] }>(cards: T[], q: string): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return cards.filter((c) => {
    const hay = [c.name, ...c.info.map((x) => (isSection(x) ? x.l : `${x.l} ${x.v}`))].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/* ---------- Scroll order ---------- */

export const flatOrder = (g: Groups) => g.flat();

/** Removes unknown ids, duplicates and empty groups. */
export function cleanGroups(g: Groups, known: Set<string>): Groups {
  const seen = new Set<string>();
  const out: Groups = [];
  for (const grp of g) {
    const kept = grp.filter((id) => known.has(id) && !seen.has(id) && (seen.add(id), true));
    if (kept.length) out.push(kept);
  }
  let n = 0;
  return out.map((grp) => grp.filter(() => n++ < MAX_CARDS)).filter((grp) => grp.length);
}

/** Moves a whole group up (-1) or down (+1). */
export function moveGroup(g: Groups, gi: number, dir: -1 | 1): Groups {
  const j = gi + dir;
  if (gi < 0 || j < 0 || j >= g.length) return g;
  const out = g.slice();
  [out[gi], out[j]] = [out[j], out[gi]];
  return out;
}

/** Joins group gi to the group above it. */
export function linkToAbove(g: Groups, gi: number): Groups {
  if (gi <= 0 || gi >= g.length) return g;
  const out = g.slice();
  out[gi - 1] = [...out[gi - 1], ...out[gi]];
  out.splice(gi, 1);
  return out;
}

/** Takes one card out of its group, right after it. */
export function unlink(g: Groups, gi: number, mi: number): Groups {
  const grp = g[gi];
  if (!grp || grp.length < 2 || mi < 0 || mi >= grp.length) return g;
  const out = g.slice();
  const id = grp[mi];
  out[gi] = grp.filter((_, i) => i !== mi);
  out.splice(gi + 1, 0, [id]);
  return out;
}

/** Moves a card one place earlier inside its group. */
export function memberUp(g: Groups, gi: number, mi: number): Groups {
  const grp = g[gi];
  if (!grp || mi <= 0 || mi >= grp.length) return g;
  const out = g.slice();
  const m = grp.slice();
  [m[mi - 1], m[mi]] = [m[mi], m[mi - 1]];
  out[gi] = m;
  return out;
}

/**
 * Adds a card: a unit linked to another one (in My pile) joins that unit's group; a unit others
 * are linked to brings them along when they are already in the deck alone.
 */
export function addCard(g: Groups, id: string, linkedTo?: string | null): Groups {
  if (g.some((grp) => grp.includes(id)) || g.flat().length >= MAX_CARDS) return g;
  const gi = linkedTo ? g.findIndex((grp) => grp.includes(linkedTo)) : -1;
  if (gi < 0) return [...g, [id]];
  const out = g.slice();
  out[gi] = [...out[gi], id];
  return out;
}

export function removeCard(g: Groups, id: string): Groups {
  return g.map((grp) => grp.filter((x) => x !== id)).filter((grp) => grp.length);
}

/* ---------- Campaign history ---------- */

export interface InfoChange {
  label: string;
  kind: 'up' | 'down' | 'changed' | 'added' | 'removed';
  before?: number | string;
  after?: number | string;
}

const key = (x: InfoLine) => `${x.t}:${x.l.trim().toLowerCase()}`;

/**
 * What changed between two lists, row by row (rows are matched by label and type; a text row with
 * a new text counts as changed). Used for the history under a campaign card and the tinted rows.
 */
export function diffInfo(before: InfoLine[], after: InfoLine[]): InfoChange[] {
  // Section titles only arrange the card: they are not changes of the unit
  before = before.filter((x) => !isSection(x));
  after = after.filter((x) => !isSection(x));
  const out: InfoChange[] = [];
  const left = new Map<string, InfoLine[]>();
  for (const x of before) left.set(key(x), [...(left.get(key(x)) ?? []), x]);
  const matched = new Set<InfoLine>();
  for (const x of after) {
    const pool = left.get(key(x)) ?? [];
    // Same label and same value first, then the first one left
    const same = pool.find((y) => !matched.has(y) && y.v === x.v) ?? pool.find((y) => !matched.has(y));
    if (!same) {
      out.push({ label: x.l, kind: 'added', after: x.v });
      continue;
    }
    matched.add(same);
    if (same.v === x.v) continue;
    if (x.t === 'n') out.push({ label: x.l, kind: Number(x.v) > Number(same.v) ? 'up' : 'down', before: same.v, after: x.v });
    else out.push({ label: x.l, kind: 'changed', before: same.v, after: x.v });
  }
  for (const y of before) if (!matched.has(y)) out.push({ label: y.l, kind: 'removed', before: y.v });
  return out;
}

/**
 * How each row of the current list looks on a campaign card compared with the list the card
 * started with: tinted when it changed, with the old value of a number; rows lost are listed apart.
 */
export function markRows(start: InfoLine[], now: InfoLine[]): { rows: (InfoLine & { was?: number | string; changed?: boolean })[]; lost: InfoLine[] } {
  const pool = start.slice();
  const rows = now.map((x) => {
    const i = pool.findIndex((y) => key(y) === key(x) && y.v === x.v);
    if (i >= 0) {
      pool.splice(i, 1);
      return { ...x };
    }
    const j = pool.findIndex((y) => key(y) === key(x));
    if (j >= 0) {
      const was = pool[j].v;
      pool.splice(j, 1);
      return { ...x, changed: true, ...(x.t === 'n' ? { was } : null) };
    }
    return { ...x, changed: true };
  });
  return { rows, lost: pool };
}

/* ---------- One table system for every block (owner request 2026-12-02) ---------- */

const isNum = (s: string) => /^-?\d+(\.\d+)?$/.test(s.trim());

/**
 * The rows of a section when the player changes its kind: a profile ("M : 5", "T : 4"…) becomes a table
 * whose columns are the labels and whose one row holds the values (named `name`); older weapon texts
 * ("Range 24" · A 2 · BS 3+…") become a row per weapon with the keys as columns; a one-row table
 * becomes label / value rows again. Anything else keeps its rows (the player edits the cells).
 */
export function convertSection(rows: InfoLine[], from: SectionKind, to: SectionKind, cols: string[], name: string): { rows: InfoLine[]; cols: string[] } {
  if (from === to) return { rows, cols };
  if (to === 'table' && from !== 'table') {
    const short = rows.length >= 2 && rows.every((x) => String(x.v).length <= 12 && !String(x.v).includes('\n'));
    if (short) return { cols: rows.map((x) => x.l.slice(0, 20)), rows: [{ l: name.slice(0, LABEL_MAX) || '—', t: 't', v: tableValue(rows.map((x) => String(x.v))) }] };
    const parsed = rows.map((x) => {
      const [first, ...rest] = String(x.v).split('\n');
      const body = first.replace(/^[^:·]{1,80}:\s*(?=\S+.*·)/, '');
      const parts = body.split('·').map((p) => p.trim()).filter(Boolean);
      const kv = parts.map((p) => /^(\S+)\s+(.+)$/.exec(p) ?? (/^melee$/i.test(p) ? [p, 'Range', 'Melee'] : null));
      return { x, kv, tail: rest.join('\n') };
    });
    if (parsed.length && parsed.every((p) => p.kv.length >= 2 && p.kv.every(Boolean))) {
      const keys = parsed[0].kv.map((m) => m![1]);
      return {
        cols: cols.length ? cols : keys,
        rows: parsed.map((p) => ({ l: p.x.l, t: 't', v: tableValue(p.kv.map((m) => m![2]), [], p.tail) })),
      };
    }
    return { cols: cols.length ? cols : [''], rows: rows.map((x) => ({ l: x.l, t: 't', v: tableValue([String(x.v).split('\n')[0]], [], String(x.v).split('\n').slice(1).join('\n')) })) };
  }
  if (from === 'table' && to !== 'table') {
    const tableRows = rows.filter((x) => x.t === 't');
    if (tableRows.length === 1 && (to === 'stats' || to === 'text')) {
      const c = tableCells(tableRows[0].v);
      return { cols: [], rows: c.cells.map((v, i): InfoLine => (isNum(v) ? { l: (cols[i] || `#${i + 1}`).slice(0, LABEL_MAX), t: 'n', v: Number(v) } : { l: (cols[i] || `#${i + 1}`).slice(0, LABEL_MAX), t: 't', v })) };
    }
  }
  return { rows, cols: [] };
}

/** A table section with one column added (at the end) or removed (index): every row follows. */
export function tableColumns(rows: InfoLine[], cols: string[], change: { add: string } | { remove: number } | { move: number; to: number }): { rows: InfoLine[]; cols: string[] } {
  const apply = <T,>(arr: T[], filler: T): T[] => {
    const out = arr.slice();
    while (out.length < cols.length) out.push(filler);
    if ('add' in change) out.push(filler);
    else if ('remove' in change) out.splice(change.remove, 1);
    else { const [x] = out.splice(change.move, 1); out.splice(change.to, 0, x); }
    return out;
  };
  return {
    cols: apply(cols, 'add' in change ? change.add : ''),
    rows: rows.map((x) => {
      if (x.t !== 't') return x;
      const c = tableCells(x.v);
      const tail = String(x.v).split('\n').slice(1).join('\n');
      return { ...x, v: tableValue(apply(c.cells, '')) + (tail ? `\n${tail}` : '') };
    }),
  };
}
