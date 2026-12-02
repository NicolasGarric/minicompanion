/**
 * Block editor of unit cards (owner request 2026-12-02: "much easier to build cards, like the block
 * editor of a CMS"): a card is a list of blocks (its sections) the player adds from a menu, opens,
 * fills in a form made for the block's kind, reorders and duplicates. Blocks are stored as the rows
 * the cards already use (section marker + rows, see cards.ts), so nothing changes in the database,
 * the decks, the campaign copies or the imports. Pure helpers, unit-tested with plain Node.
 */
import { isSection, sectionInfo, sectionRow, splitSections, statsRow, type BlockOptions, type InfoLine, type SectionKind, type StatShape } from './cards.ts';

export interface Block {
  title: string;
  kind: SectionKind;
  /** Table columns */
  cols: string[];
  /** Box shapes of a stats band, by label (lower case) */
  shapes: Record<string, StatShape>;
  rows: InfoLine[];
  /** Display options (band colour, hidden title, table layout…) */
  opts?: BlockOptions;
}

/** Kinds offered in "Add a block", in this order (free text is a text block too). */
export const BLOCK_KINDS: SectionKind[] = ['stats', 'table', 'text', 'chips', 'costs', 'leads'];

/**
 * The card as blocks: rows before the first section stay apart (`lead`: cost, reference links and
 * older loose rows, which `looseTitles` puts in blocks of their own: numbers first, then texts).
 */
export function toBlocks(lines: InfoLine[], keep: (x: InfoLine) => boolean, looseTitles: { stats: string; texts: string }): { lead: InfoLine[]; blocks: Block[] } {
  const { lead, sections } = splitSections(lines);
  const kept = lead.filter(keep);
  const loose = lead.filter((x) => !keep(x));
  const blocks: Block[] = [];
  const nums = loose.filter((x) => x.t === 'n');
  const texts = loose.filter((x) => x.t === 't');
  if (nums.length) blocks.push({ title: looseTitles.stats, kind: 'stats', cols: [], shapes: {}, rows: nums });
  if (texts.length) blocks.push({ title: looseTitles.texts, kind: 'text', cols: [], shapes: {}, rows: texts });
  for (const s of sections) blocks.push({ title: s.title, kind: s.kind, cols: s.cols, shapes: s.shapes, rows: s.rows, ...(Object.keys(s.opts).length ? { opts: s.opts } : null) });
  return { lead: kept, blocks };
}

/** The marker row of a block (kind, columns, shapes). */
export const blockHead = (b: Block): InfoLine => (b.kind === 'stats' ? statsRow(b.title, b.shapes, b.opts) : sectionRow(b.title, b.kind, b.cols, b.opts));

/** Rows of the card again: the lead rows, then every block (marker + rows). */
export const fromBlocks = (lead: InfoLine[], blocks: Block[]): InfoLine[] => [...lead, ...blocks.flatMap((b) => [blockHead(b), ...b.rows])];

/** Moves an item of a list (drag and drop, arrows). */
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= arr.length) return arr;
  const out = arr.slice();
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** A new empty block of a kind, with one row to fill (labels in the player's language). */
export function blankBlock(kind: SectionKind, title: string, labels: { leader: string; keywords: string; rule: string; tier: string }): Block {
  const base = { title, kind, cols: [] as string[], shapes: {} };
  switch (kind) {
    case 'stats': return { ...base, rows: [{ l: '#1', t: 't', v: '' }] };
    case 'table': return { ...base, cols: ['', '', ''], rows: [] };
    case 'chips': return { ...base, rows: [{ l: labels.keywords, t: 't', v: '' }] };
    case 'costs': return { ...base, rows: [{ l: labels.tier, t: 'n', v: 0 }] };
    case 'leads': return { ...base, rows: [{ l: labels.leader, t: 't', v: '' }] };
    default: return { ...base, rows: [{ l: labels.rule, t: 't', v: '' }] };
  }
}

/**
 * A block taken from another card, as it is (`content`) or as an empty structure: the same title,
 * kind, columns, box shapes and labels, values cleared (a table keeps its columns but no rows).
 */
export function copyBlock(b: Block, content: boolean): Block {
  if (content) return { ...b, cols: [...b.cols], shapes: { ...b.shapes }, ...(b.opts ? { opts: { ...b.opts } } : null), rows: b.rows.map((x) => ({ ...x })) };
  const empty = (x: InfoLine): InfoLine => (x.t === 'n' ? { l: x.l, t: 'n', v: 0 } : { l: x.l, t: 't', v: '' });
  return {
    ...b, cols: [...b.cols], shapes: { ...b.shapes },
    rows: b.kind === 'table' ? [] : b.kind === 'text' ? [] : b.rows.map(empty),
  };
}

/** Blocks of the player's other cards, to start from (one per title + kind + columns, the first card that has it). */
export function blockTemplates(cards: { name: string; info?: InfoLine[] }[], skip?: string): { unit: string; block: Block }[] {
  const seen = new Set<string>();
  const out: { unit: string; block: Block }[] = [];
  for (const c of cards) {
    if (c.name === skip || !c.info?.some(isSection)) continue;
    for (const s of splitSections(c.info).sections) {
      const key = `${s.title.toLowerCase()}|${s.kind}|${s.cols.join('|')}`;
      if (seen.has(key) || !s.title.trim()) continue;
      seen.add(key);
      out.push({ unit: c.name, block: { title: s.title, kind: s.kind, cols: s.cols, shapes: s.shapes, rows: s.rows, ...(Object.keys(s.opts).length ? { opts: s.opts } : null) } });
    }
  }
  return out.slice(0, 60);
}

/** A typed value: a number when it reads as one (stats, costs), else the text as typed. */
export function typedValue(label: string, raw: string): InfoLine {
  const s = raw.trim();
  return /^-?\d+(\.\d+)?$/.test(s) ? { l: label, t: 'n', v: Number(s) } : { l: label, t: 't', v: raw };
}

/** Cost tier label and the copy it applies from: "5 models (3rd+)" → ["5 models", 3]. */
export function tierParts(label: string): [string, number] {
  const m = /\s*\((\d+)\s*(?:st|nd|rd|th|e|er|ème)?\s*\+\)\s*$/i.exec(label);
  return m ? [label.slice(0, m.index).trim(), Number(m[1])] : [label.trim(), 1];
}
export const tierLabel = (name: string, from: number) => (from > 1 ? `${name.trim()} (${from}${['', 'st', 'nd', 'rd'][from] ?? 'th'}+)` : name.trim());

export const isMarker = (x: InfoLine) => isSection(x);
export { sectionInfo };

/* ---------- Quick entry: paste what the player has (owner request 2026-12-02: simpler, faster) ---------- */

/** "6\" 4 3+ 5 6+ 1" or "6\"|4|3+" or tab separated → the values in order. */
export function pasteValues(text: string): string[] {
  const s = text.trim();
  if (!s) return [];
  const sep = /[|\t;]/.test(s) ? /\s*[|\t;]\s*/ : /\s+/;
  return s.split(sep).map((x) => x.trim()).filter(Boolean);
}

/**
 * Table rows pasted one per line: the last `n` values are the cells, what comes before is the name;
 * [BRACKETED] abilities anywhere on the line are kept apart. "Mist lance 24\" 3 2+ 6 -2 2 [PIERCING 1]".
 * With | or tabs, the first part is the name and the next ones the cells.
 */
export function pasteRows(text: string, n: number): { name: string; cells: string[]; chips: string[] }[] {
  return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const chips = [...line.matchAll(/\[[^\]]{1,60}\]/g)].map((m) => m[0]);
    const rest = line.replace(/\[[^\]]{1,60}\]/g, ' ').trim();
    if (/[|\t]/.test(rest)) {
      const [name, ...cells] = rest.split(/\s*[|\t]\s*/);
      return { name: name.trim(), cells: cells.slice(0, Math.max(n, 1)), chips };
    }
    const words = rest.split(/\s+/);
    const cells = n > 0 ? words.slice(-n) : [];
    return { name: words.slice(0, Math.max(0, words.length - cells.length)).join(' '), cells, chips };
  }).filter((r) => r.name || r.cells.length);
}

/** Abilities pasted one per line, "Name: text" (a line without a colon continues the one above). */
export function pasteEntries(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^([^:]{1,80}):\s*(.*)$/.exec(line);
    if (m) out.push([m[1].trim(), m[2].trim()]);
    else if (out.length) out[out.length - 1][1] = `${out[out.length - 1][1]} ${line}`.trim();
    else out.push([line.slice(0, 80), '']);
  }
  return out;
}
