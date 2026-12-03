/**
 * Mission decks (owner decision 2026-12-03): every player can build a deck of mission cards that
 * works like the Chapter Approved system: force dispositions, primary missions given by the pair of
 * dispositions (yours vs your opponent's), attacker / defender secondaries drawn during the game,
 * deployments, twists, and free card types. Pure helpers, unit-tested with plain Node.
 */

export const CARD_KINDS = ['disposition', 'primary', 'secondary', 'deployment', 'twist', 'custom'] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export type Side = 'attacker' | 'defender';

export interface MissionCard {
  id: string;
  kind: CardKind;
  name: string;
  text: string;
  /** Custom cards: their type, as the player names it */
  type?: string;
  /** Secondaries: the side that uses it (none = both) */
  side?: Side;
  /** Primary: the disposition card id of the player who plays it, and of the opponent */
  disposition?: string;
  vs?: string;
  /** Text applied when the card is drawn */
  when?: string;
  /** Secondaries that can be kept for the whole game */
  fixed?: boolean;
}

export interface MissionDeck {
  v: 1;
  name: string;
  cards: MissionCard[];
  /** Where the cards come from (shown with the deck) */
  source?: string;
}

export const DECK_MAX = { name: 80, cards: 200, cardName: 80, text: 2000, type: 30 } as const;

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\r/g, '').slice(0, max) : '');
const isKind = (x: unknown): x is CardKind => (CARD_KINDS as readonly string[]).includes(x as string);

export const newCardId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Keeps what the database accepts and the app can show; also reads the private agent's files. */
export function cleanDeck(x: unknown): MissionDeck {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<MissionDeck>;
  const seen = new Set<string>();
  const cards: MissionCard[] = [];
  for (const c of Array.isArray(o.cards) ? o.cards : []) {
    if (cards.length >= DECK_MAX.cards || !c || typeof c !== 'object') continue;
    let id = str(c.id, 60).trim() || newCardId();
    while (seen.has(id)) id = `${id}-${cards.length}`;
    seen.add(id);
    const kind = isKind(c.kind) ? c.kind : 'custom';
    cards.push({
      id, kind, name: str(c.name, DECK_MAX.cardName).trim() || '—', text: str(c.text, DECK_MAX.text),
      ...(kind === 'custom' && str(c.type, DECK_MAX.type).trim() ? { type: str(c.type, DECK_MAX.type).trim() } : null),
      ...(kind === 'secondary' && (c.side === 'attacker' || c.side === 'defender') ? { side: c.side } : null),
      ...(kind === 'primary' && str(c.disposition, 60) ? { disposition: str(c.disposition, 60) } : null),
      ...(kind === 'primary' && str(c.vs, 60) ? { vs: str(c.vs, 60) } : null),
      ...(str(c.when, 600).trim() ? { when: str(c.when, 600).trim() } : null),
      ...(kind === 'secondary' && c.fixed ? { fixed: true } : null),
    });
  }
  return { v: 1, name: str(o.name, DECK_MAX.name).trim() || '—', cards, ...(str(o.source, 300).trim() ? { source: str(o.source, 300).trim() } : null) };
}

export const cardsOf = (deck: MissionDeck, kind: CardKind, side?: Side) =>
  deck.cards.filter((c) => c.kind === kind && (!side || kind !== 'secondary' || !c.side || c.side === side));

/** The primary mission of a player: their disposition against their opponent's. */
export function primaryFor(deck: MissionDeck, mine: string, theirs: string): MissionCard | undefined {
  return deck.cards.find((c) => c.kind === 'primary' && c.disposition === mine && c.vs === theirs)
    ?? deck.cards.find((c) => c.kind === 'primary' && c.disposition === mine && !c.vs);
}

/** Matrix of the primaries: rows = your disposition, columns = your opponent's. */
export function matrix(deck: MissionDeck): { dispositions: MissionCard[]; cells: (MissionCard | undefined)[][] } {
  const dispositions = cardsOf(deck, 'disposition');
  return { dispositions, cells: dispositions.map((a) => dispositions.map((b) => primaryFor(deck, a.id, b.id))) };
}

/** Problems of a deck (shown in the editor, never blocking). */
export function deckProblems(deck: MissionDeck): { code: 'noDisposition' | 'missingPrimary' | 'unknownDisposition' | 'noSecondary'; a?: string; b?: string }[] {
  const out: ReturnType<typeof deckProblems> = [];
  const ids = new Set(cardsOf(deck, 'disposition').map((c) => c.id));
  if (cardsOf(deck, 'primary').length && !ids.size) out.push({ code: 'noDisposition' });
  for (const c of cardsOf(deck, 'primary')) {
    if ((c.disposition && !ids.has(c.disposition)) || (c.vs && !ids.has(c.vs))) out.push({ code: 'unknownDisposition', a: c.name });
  }
  const { dispositions, cells } = matrix(deck);
  if (cardsOf(deck, 'primary').length) cells.forEach((row, i) => row.forEach((cell, j) => { if (!cell) out.push({ code: 'missingPrimary', a: dispositions[i].name, b: dispositions[j].name }); }));
  return out;
}

/** Deterministic shuffle (same seed, same order on both phones). */
export function shuffle<T>(items: T[], seed: number): T[] {
  const a = [...items];
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A player's secondary cards during a game: drawn in a seeded order, in hand, then scored or discarded. */
export interface SecondaryState {
  seed: number;
  /** How many cards of the shuffled pile were taken */
  taken: number;
  hand: string[];
  scored: string[];
  discarded: string[];
  /** Fixed secondaries picked for the whole game (instead of drawing) */
  fixed?: string[];
}

export const pileOf = (deck: MissionDeck, side: Side | undefined, st: SecondaryState) =>
  shuffle(cardsOf(deck, 'secondary', side).filter((c) => !c.fixed || !st.fixed).map((c) => c.id), st.seed);

/** Draws until the hand holds `upTo` cards (2 per command phase in matched play). */
export function drawSecondaries(deck: MissionDeck, side: Side | undefined, st: SecondaryState, upTo = 2): SecondaryState {
  const pile = pileOf(deck, side, st);
  const hand = [...st.hand];
  let taken = st.taken;
  while (hand.length < upTo && taken < pile.length) hand.push(pile[taken++]);
  return { ...st, hand, taken };
}

export const remaining = (deck: MissionDeck, side: Side | undefined, st: SecondaryState) => Math.max(0, pileOf(deck, side, st).length - st.taken);

export function scoreCard(st: SecondaryState, id: string): SecondaryState {
  return { ...st, hand: st.hand.filter((x) => x !== id), scored: [...st.scored, id] };
}
export function discardCard(st: SecondaryState, id: string): SecondaryState {
  return { ...st, hand: st.hand.filter((x) => x !== id), discarded: [...st.discarded, id] };
}

export const newSecondaries = (seed = Math.floor(Math.random() * 2 ** 31)): SecondaryState => ({ seed, taken: 0, hand: [], scored: [], discarded: [] });

/** Starter deck for a new player: the card types with one example each, to fill in. */
export function starterDeck(name: string, labels: { disposition: string; primary: string; secondary: string; deployment: string; twist: string }): MissionDeck {
  const d1 = newCardId();
  return {
    v: 1, name,
    cards: [
      { id: d1, kind: 'disposition', name: labels.disposition, text: '' },
      { id: newCardId(), kind: 'primary', name: labels.primary, text: '', disposition: d1, vs: d1 },
      { id: newCardId(), kind: 'secondary', name: labels.secondary, text: '' },
      { id: newCardId(), kind: 'deployment', name: labels.deployment, text: '' },
      { id: newCardId(), kind: 'twist', name: labels.twist, text: '' },
    ],
  };
}

/* ---------- editing helpers (2026-12-03) ---------- */

/** A copy of a card right after it. */
export function duplicateCard(deck: MissionDeck, id: string): MissionDeck {
  const i = deck.cards.findIndex((c) => c.id === id);
  if (i < 0 || deck.cards.length >= DECK_MAX.cards) return deck;
  const copy = { ...deck.cards[i], id: newCardId() };
  return { ...deck, cards: [...deck.cards.slice(0, i + 1), copy, ...deck.cards.slice(i + 1)] };
}

/** Moves a card up or down among the cards of its kind. */
export function moveCard(deck: MissionDeck, id: string, dir: -1 | 1): MissionDeck {
  const i = deck.cards.findIndex((c) => c.id === id);
  if (i < 0) return deck;
  let j = i + dir;
  while (j >= 0 && j < deck.cards.length && deck.cards[j].kind !== deck.cards[i].kind) j += dir;
  if (j < 0 || j >= deck.cards.length) return deck;
  const cards = [...deck.cards];
  [cards[i], cards[j]] = [cards[j], cards[i]];
  return { ...deck, cards };
}

/** Cards whose name, text or type hold the words searched. */
export function searchCards(cards: MissionCard[], q: string): MissionCard[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return cards;
  return cards.filter((c) => {
    const hay = `${c.name} ${c.text} ${c.when ?? ''} ${c.type ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/**
 * Cards typed or pasted as text: one card per block separated by an empty line; the first line is
 * the name, the next lines its text. A line "When drawn: …" fills the "when drawn" text.
 */
export function cardsFromText(text: string, kind: CardKind): MissionCard[] {
  return text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).slice(0, DECK_MAX.cards).map((b) => {
    const [first, ...rest] = b.split('\n');
    const when = rest.find((l) => /^(when drawn|quand pioch[ée]e?)\s*:/i.test(l.trim()));
    const body = rest.filter((l) => l !== when).join('\n').trim();
    return {
      id: newCardId(), kind, name: first.trim().slice(0, DECK_MAX.cardName) || '—', text: body.slice(0, DECK_MAX.text),
      ...(when ? { when: when.replace(/^[^:]*:\s*/, '').slice(0, 600) } : null),
    };
  });
}

/** Adds the cards of another deck (new ids; primaries keep their dispositions, matched by name). */
export function mergeDecks(into: MissionDeck, from: MissionDeck): MissionDeck {
  const ids = new Map<string, string>();
  const byName = new Map(cardsOf(into, 'disposition').map((d) => [d.name.trim().toLowerCase(), d.id]));
  const added: MissionCard[] = [];
  for (const c of from.cards) {
    if (c.kind === 'disposition' && byName.has(c.name.trim().toLowerCase())) {
      ids.set(c.id, byName.get(c.name.trim().toLowerCase())!);
      continue;
    }
    const id = newCardId() + added.length;
    ids.set(c.id, id);
    added.push({ ...c, id });
  }
  const remap = (x?: string) => (x ? ids.get(x) ?? x : undefined);
  const cards = [...into.cards, ...added.map((c) => (c.kind === 'primary' ? { ...c, disposition: remap(c.disposition), vs: remap(c.vs) } : c))];
  return { ...into, cards: cards.slice(0, DECK_MAX.cards) };
}
