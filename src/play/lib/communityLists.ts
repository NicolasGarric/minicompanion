import { supabase } from '../../core/auth/supabase';
import { cleanInfo } from '../../paint/hobby/cards';
import { completeCard } from '../../paint/hobby/armyImport';
import { cleanEntries, newKey, type Entries } from '../../paint/hobby/entries';
import { useHobby, ARMY_INKS } from '../../paint/hobby/store';
import { readSnapshot, type ListSnapshot } from '../../paint/hobby/listSnapshot';

/**
 * Community lists (migration 33, owner request 2026-12-01): publish a list with its cards and rules,
 * browse by game and tags, vote, comment, copy into my pile, report. Reads work without an account.
 */

const db = () => {
  if (!supabase) throw new Error('backend');
  return supabase;
};
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export interface ListRow {
  id: string;
  title: string;
  game: string;
  tags: string[];
  description: string;
  total: number | null;
  point_limit: number | null;
  cost_label: string | null;
  score: number;
  comments: number;
  copies: number;
  my_vote: number | null;
  owner_id: string;
  owner_handle: string | null;
  owner_name: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}
export interface ListComment {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  author_handle: string | null;
  author_name: string | null;
  hidden: boolean;
}
export interface ListPage extends Omit<ListRow, 'comments'> {
  data: ListSnapshot;
  is_hidden: boolean;
  comments: ListComment[];
}

export async function searchLists(f: { game?: string; tags?: string[]; q?: string; sort?: 'top' | 'new'; owner?: string; offset?: number }): Promise<ListRow[]> {
  return must(await db().rpc('search_shared_lists', {
    p_game: f.game || null, p_tags: f.tags?.length ? f.tags : null, p_q: f.q?.trim() || null, p_sort: f.sort ?? 'top',
    p_owner: f.owner ?? null, p_limit: 30, p_offset: f.offset ?? 0,
  })) as ListRow[];
}
export const listGames = async () => (must(await db().rpc('shared_list_games')) ?? []) as { game: string; n: number }[];
export const listTags = async (game?: string) => (must(await db().rpc('shared_list_tags', { p_game: game || null })) ?? []) as { tag: string; n: number }[];

export async function listPage(id: string): Promise<ListPage | null> {
  const p = must(await db().rpc('shared_list_page', { p_id: id })) as (Omit<ListPage, 'data'> & { data: unknown }) | null;
  return p ? { ...p, data: readSnapshot(p.data) } : null;
}

export interface PublishInput {
  id?: string | null;
  title: string;
  game: string;
  tags: string[];
  description: string;
  total: number | null;
  limit: number | null;
  costLabel: string | null;
  data: ListSnapshot;
  isPublic: boolean;
  rights: boolean;
  sourceDeck?: string | null;
}
export const publishList = async (p: PublishInput) => must(await db().rpc('publish_list', {
  p_id: p.id ?? null, p_title: p.title, p_game: p.game, p_tags: p.tags, p_description: p.description, p_total: p.total,
  p_limit: p.limit, p_cost_label: p.costLabel, p_data: p.data, p_public: p.isPublic, p_rights: p.rights, p_source_deck: p.sourceDeck ?? null,
})) as string;
export const setListPublic = async (id: string, on: boolean) => must(await db().rpc('set_list_public', { p_id: id, p_public: on }));
export const deleteList = async (id: string) => must(await db().rpc('delete_shared_list', { p_id: id }));
export const voteList = async (id: string, value: -1 | 0 | 1) => must(await db().rpc('vote_list', { p_id: id, p_value: value })) as number;
export const addListComment = async (id: string, body: string) => must(await db().rpc('add_list_comment', { p_id: id, p_body: body }));
export const deleteListComment = async (id: string) => must(await db().rpc('delete_list_comment', { p_comment: id }));
export const reportListContent = async (type: 'shared_list' | 'list_comment', id: string, reason: string) =>
  must(await db().rpc('report_list_content', { p_type: type, p_id: id, p_reason: reason }));
export async function mySharedListOf(deckRemoteId: string) {
  const rows = must(await db().rpc('my_shared_list_of', { p_deck: deckRemoteId })) as { id: string; is_public: boolean; updated_at: string; title: string; game: string; tags: string[]; description: string }[];
  return rows?.[0] ?? null;
}

/** Tags typed as "competitive, melee" → clean list (same rules as the database). */
export const parseTags = (s: string) =>
  [...new Set(s.split(/[,#]/).map((x) => x.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 24)).filter(Boolean))].slice(0, 8);

export type CardChoice = 'keep' | 'take' | 'complete';
export interface CopyPlan {
  /** Per army of the list: a new army, or one of mine; and whether its rules are copied into it */
  armies: Record<string, { target: string; rules: boolean }>;
  /** Per entry of the list: one of my units, 'new' or 'skip'; for a unit of mine, what happens to its card */
  units: Record<string, { target: string; card: CardChoice }>;
}

/**
 * Copies a community list into my pile (owner decisions 2026-12-01): each entry goes to the unit of my
 * collection I chose (its card kept, replaced or completed as I chose) or to a new unit; the list gets
 * its own rows per entry; rules go to new armies, or to mine when I ask. Returns the new list id.
 */
export function applyCopy(s: ListSnapshot, plan: CopyPlan, title: string, limit: number | null, listId: string): string {
  const st = useHobby.getState();
  const armyIds = new Map<string, string>();
  s.armies.forEach((a, i) => {
    const p = plan.armies[a.k] ?? { target: 'new', rules: true };
    const mine = p.target !== 'new' && st.armies.some((x) => x.id === p.target);
    const id = mine ? p.target : st.addArmy(a.name, a.colour || ARMY_INKS[i % ARMY_INKS.length]);
    armyIds.set(a.k, id);
    if (!mine && a.costLabel) st.updateArmy(id, { costLabel: a.costLabel });
    if (a.rules && (p.rules || !mine)) st.updateArmy(id, { rules: { ...a.rules, updated: Date.now() } });
  });
  // Entries of one unit of the publisher made new on my side give one new unit
  const createdFor = new Map<string, string>();
  const unitOfEntry = new Map<string, string>();
  for (const u of s.units) {
    const p = plan.units[u.k] ?? { target: 'new', card: 'keep' as CardChoice };
    if (p.target === 'skip') continue;
    const where = useHobby.getState().armies.find((a) => a.units.some((x) => x.id === p.target));
    const mine = where?.units.find((x) => x.id === p.target);
    if (where && mine) {
      unitOfEntry.set(u.k, mine.id);
      const info = mine.info ?? [];
      if (p.card === 'take') st.updateUnit(where.id, mine.id, { info: cleanInfo(u.info) });
      if (p.card === 'complete') st.updateUnit(where.id, mine.id, { info: completeCard(info, u.info) });
      continue;
    }
    const src = u.src ?? u.k;
    if (!createdFor.has(src)) {
      const army = armyIds.get(u.army);
      if (!army) continue;
      createdFor.set(src, st.addUnit(army, { name: u.name, role: u.role, count: u.count, info: cleanInfo(u.info) }));
    }
    unitOfEntry.set(u.k, createdFor.get(src)!);
  }
  // Leaders linked to their unit, for the units I just created
  for (const u of s.units) {
    const id = unitOfEntry.get(u.k);
    const to = u.link ? unitOfEntry.get(u.link) : undefined;
    if (!id || !to || id === to || ![...createdFor.values()].includes(id)) continue;
    const army = useHobby.getState().armies.find((a) => a.units.some((x) => x.id === id));
    if (army) st.updateUnit(army.id, id, { linkedTo: to });
  }
  // The list: one entry per line, a unit used twice gets two entries, each with the list's rows
  const keys = new Map<string, string>();
  const entries: Entries = {};
  const used = new Set<string>();
  for (const u of s.units) {
    const id = unitOfEntry.get(u.k);
    if (!id) continue;
    const key = used.has(id) ? newKey() : id;
    used.add(id);
    keys.set(u.k, key);
    entries[key] = { ...(key !== id ? { u: id } : null), rows: u.rows ?? [], ...(u.hide?.length ? { hide: u.hide } : null), ...(u.enh ? { enh: u.enh } : null), ...(u.tier ? { tier: u.tier } : null), ...(u.warlord ? { warlord: true } : null) };
  }
  const groups = s.groups.map((g) => g.map((k) => keys.get(k)).filter((x): x is string => !!x)).filter((g) => g.length);
  const deck = st.addDeck(title, groups);
  st.updateDeck(deck, { entries: cleanEntries(groups, entries), detachments: s.detachments, ...(limit ? { limit } : null) });
  void db().rpc('count_list_copy', { p_id: listId });
  return deck;
}
