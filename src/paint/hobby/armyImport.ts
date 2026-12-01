/**
 * Army file import (owner request 2026-12-01): a JSON file the player made (by hand or with a tool of
 * their own) brings an army's rules and the sections of its unit cards. Open to every game, the app
 * names no source. Pure helpers, unit-tested with plain Node.
 *
 * File: { format: "minicompanion-army", version: 1, name?, rules?: ArmyRules,
 *         units?: [{ name, sections: [{ title, rows: InfoLine[] }] }] }
 * Cards are matched by unit name (case, accents and spaces ignored). A matched card keeps its own rows
 * (cost, wargear, warlord…); each imported section replaces the section of the same title, or is added
 * at the end, so importing a newer file again updates the cards.
 */
import { cleanInfo, isSection, sectionRow, splitSections, MAX_LINES, type InfoLine } from './cards.ts';
import { cleanRules, type ArmyRules } from './rules.ts';

export interface FileUnit {
  name: string;
  sections: { title: string; rows: InfoLine[] }[];
}
export interface ArmyFile {
  name: string;
  rules?: ArmyRules;
  units: FileUnit[];
}

export const normName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

/** Reads a file; throws Error('format') when it is not an army file. */
export function parseArmyFile(text: string): ArmyFile {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error('format');
  }
  if (!o || typeof o !== 'object' || (o as { format?: unknown }).format !== 'minicompanion-army') throw new Error('format');
  const f = o as { name?: unknown; rules?: unknown; units?: unknown };
  const units: FileUnit[] = (Array.isArray(f.units) ? f.units : [])
    .map((u): FileUnit | null => {
      if (!u || typeof u !== 'object' || typeof u.name !== 'string' || !u.name.trim()) return null;
      const sections = (Array.isArray(u.sections) ? u.sections : [])
        .filter((s: unknown): s is { title: string; rows: unknown } => !!s && typeof s === 'object' && typeof (s as { title?: unknown }).title === 'string')
        .map((s: { title: string; rows: unknown }) => ({
          title: s.title.trim().slice(0, 30) || '—',
          rows: cleanInfo((Array.isArray(s.rows) ? s.rows : []).filter((x: unknown) => !!x && typeof x === 'object' && !isSection(x as InfoLine)) as InfoLine[]),
        }));
      return { name: u.name.trim().slice(0, 60), sections };
    })
    .filter((u): u is FileUnit => !!u)
    .slice(0, 300);
  return {
    name: typeof f.name === 'string' ? f.name.trim().slice(0, 60) : '',
    ...(f.rules ? { rules: cleanRules(f.rules) } : null),
    units,
  };
}

/** Which units of the army get a card from the file, and which units of the file match none. */
export function matchUnits<U extends { id: string; name: string }>(army: U[], file: FileUnit[]): { matched: { unit: U; from: FileUnit }[]; unmatched: FileUnit[] } {
  const byName = new Map(file.map((f) => [normName(f.name), f]));
  const used = new Set<FileUnit>();
  const matched: { unit: U; from: FileUnit }[] = [];
  for (const u of army) {
    const f = byName.get(normName(u.name));
    if (f) {
      matched.push({ unit: u, from: f });
      used.add(f);
    }
  }
  return { matched, unmatched: file.filter((f) => !used.has(f)) };
}

/**
 * The card rows after the import: the player's rows and sections stay, each imported section replaces
 * the one of the same title or comes at the end. `dropped` = rows that did not fit (40 rows per card).
 */
export function mergeCard(rows: InfoLine[], from: FileUnit): { rows: InfoLine[]; dropped: number } {
  const titles = new Set(from.sections.map((s) => normName(s.title)));
  const { lead, sections } = splitSections(rows);
  const kept = sections.filter((s) => !titles.has(normName(s.title)));
  const all: InfoLine[] = [
    ...lead,
    ...kept.flatMap((s) => [sectionRow(s.title), ...s.rows]),
    ...from.sections.flatMap((s) => [sectionRow(s.title), ...s.rows]),
  ];
  return { rows: cleanInfo(all), dropped: Math.max(0, all.length - MAX_LINES) };
}

/**
 * "Complete my card" (owner choice 2026-12-01): my rows and sections stay as they are; the other
 * card only adds the rows and sections I do not have (by name / title). 40 rows at most.
 */
export function completeCard(mine: InfoLine[], other: InfoLine[]): InfoLine[] {
  const a = splitSections(mine);
  const b = splitSections(other);
  const key = (x: InfoLine) => `${x.t}:${normName(x.l)}`;
  const leadKeys = new Set(a.lead.map(key));
  const titles = new Set(a.sections.map((s) => normName(s.title)));
  return cleanInfo([
    ...a.lead,
    ...b.lead.filter((x) => !leadKeys.has(key(x))),
    ...a.sections.flatMap((s) => {
      const theirs = b.sections.find((t) => normName(t.title) === normName(s.title));
      const have = new Set(s.rows.map(key));
      return [sectionRow(s.title), ...s.rows, ...(theirs?.rows.filter((x) => !have.has(key(x))) ?? [])];
    }),
    ...b.sections.filter((s) => !titles.has(normName(s.title))).flatMap((s) => [sectionRow(s.title), ...s.rows]),
  ]);
}
