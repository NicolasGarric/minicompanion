import { useState } from 'react';
import { useSession } from '../core/auth/session';
import { useHobby, type Role, type Stage } from '../paint/hobby/store';
import { parseArmyFile, replaceCard, type FileUnit } from '../paint/hobby/armyImport';
import { newKey, type Entries } from '../paint/hobby/entries';
import { cleanDeck } from '../play/lib/missionDeck';
import { createDeck } from '../play/lib/missionsApi';
import { isSandbox, SANDBOX } from './sandbox';
import { drawMini } from './drawMini';
import { usePlanner } from '../paint/hobby/plannerStore';
import { dayOf } from '../paint/hobby/planner';
import { createTemplate } from '../paint/hobby/templatesApi';
import { presetTemplate } from '../paint/hobby/template';
import { clearDevGames, devGamesOn, seedDevGames } from './devGames';

/**
 * Local test data (owner request 2026-12-03, "mets des éléments Votann dans la version en local"):
 * only in `vite` dev mode, never in the production build. Reads the owner's private files served by
 * the dev server from /private/ (git-ignored) and fills the pile of this browser. Once loaded, the
 * pile of this device is a sandbox: it is no longer synced with the account (see `isSandbox`).
 */
const ARMIES = {
  votann: { file: '/private/leagues-of-votann/leagues-of-votann.json', colour: '#c8693a' },
  marines: { file: '/private/space-marines/space-marines.json', colour: '#1d2a5b' },
} as const;

/** Units of the sample list: [name, leader of the previous unit?] */
const VOTANN_LIST: [string, boolean?][] = [
  ['Einhyr Hearthguard'], ['Kâhl', true],
  ['Hearthkyn Warriors'], ['Grimnyr', true],
  ['Hearthkyn Warriors'], ['Ûthar the Destined'],
  ['Hekaton Land Fortress'], ['Sagitaur'], ['Kapricus Carrier'],
  ['Brôkhyr Thunderkyn'], ['Hernkyn Pioneers'], ['Cthonian Beserks'], ['Hernkyn Yaegirs'],
];

const costRows = (u: FileUnit) => u.sections.find((s) => s.kind === 'costs')?.rows ?? [];
const modelsOf = (u: FileUnit) => Number(/^(\d+)/.exec(costRows(u)[0]?.l ?? '')?.[1]) || 1;
const STAGES: Stage[] = ['painted', 'based', 'primed', 'built', 'box'];

async function loadArmy(key: keyof typeof ARMIES): Promise<string> {
  const { file, colour } = ARMIES[key];
  const res = await fetch(file);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const parsed = parseArmyFile(await res.text());
  const st = useHobby.getState();
  const armyId = st.addArmy(parsed.name || key, colour);
  if (parsed.rules) st.updateArmy(armyId, { rules: { ...parsed.rules, updated: Date.now() } });
  const ids = new Map<string, string>();
  parsed.units.forEach((u, i) => {
    const count = modelsOf(u);
    const stage = STAGES[i % STAGES.length];
    const painted = stage === 'painted' || stage === 'based' ? count : 0;
    const role = (['leader', 'troop', 'elite', 'support', 'other'].includes(u.role ?? '') ? u.role : 'other') as Role;
    const id = st.addUnit(armyId, { name: u.name, role, count, painted, stage, info: replaceCard([], u).rows });
    ids.set(u.name, id);
  });
  // Drawings instead of photos, for every unit (the gallery, inventory and cards need visuals)
  for (const a of useHobby.getState().armies.filter((x) => x.id === armyId)) {
    for (const u of a.units) await st.addPhoto(armyId, u.id, await drawMini({ name: u.name, role: u.role, stage: u.stage, colour }));
  }
  // A few painting goals on the calendar, tied to units still to paint
  const left = useHobby.getState().armies.find((x) => x.id === armyId)?.units.filter((u) => u.painted < u.count) ?? [];
  left.slice(0, 5).forEach((u, i) => usePlanner.getState().addGoal({
    day: dayOf(new Date(Date.now() + (i * 4 - 3) * 86400000)), title: '', unitId: u.id, armyId, stage: i % 2 ? 'based' : 'painted',
  }));
  if (key === 'votann') {
    // A Strike Force list, leaders with their unit, the second Warriors as a second use of the card
    const groups: string[][] = [];
    const entries: Entries = {};
    const used = new Set<string>();
    for (const [name, leads] of VOTANN_LIST) {
      const u = ids.get(name);
      const from = parsed.units.find((x) => x.name === name);
      if (!u || !from) continue;
      const k = used.has(u) ? newKey() : u;
      used.add(u);
      entries[k] = { ...(k !== u ? { u } : null), rows: [], tier: costRows(from)[0]?.l, ...(name === 'Kâhl' ? { warlord: true } : null) };
      if (leads && groups.length) groups[groups.length - 1].push(k);
      else groups.push([k]);
    }
    const deckId = st.addDeck('Votann – Strike Force', groups);
    const det = parsed.rules?.detachments[0]?.id;
    st.updateDeck(deckId, { entries, limit: 2000, meta: { size: 'Strike Force', disposition: 'Take and Hold' }, ...(det ? { detachments: [det] } : null) });
    // A few painting sessions for the stats
    const day = 86400000;
    [3, 6, 10, 15, 21].forEach((d, i) => st.addSession({ start: Date.now() - d * day, minutes: 45 + i * 20, unitId: [...ids.values()][i] }));
  }
  return armyId;
}

export function DevSeed() {
  const uid = useSession((s) => s.session?.user.id ?? null);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      setMsg(await job());
    } catch (e) {
      setMsg(`Erreur : ${(e as Error).message}`);
    }
    setBusy(false);
  };
  const army = (key: keyof typeof ARMIES) => run(async () => {
    // Sandbox first, so the new army never goes to the account
    localStorage.setItem(SANDBOX, '1');
    useHobby.getState().setSync({ owner: null, dirty: [], gone: { armies: [], units: [], decks: [] } });
    const id = await loadArmy(key);
    return `Armée ajoutée → /paint/pile/${id}`;
  });
  const template = () => run(async () => {
    const id = await createTemplate(presetTemplate('character', 'Votann – personnage'), !!uid);
    return `Modèle créé → /play/templates?t=${id}`;
  });
  const missions = () => run(async () => {
    const res = await fetch('/private/missions/missions-11th.json');
    if (!res.ok) throw new Error(`missions: ${res.status}`);
    const id = await createDeck(cleanDeck(await res.json()));
    return `Deck créé → /play/missions/${id}`;
  });
  const reset = () => {
    if (!confirm('Vider le stock local de ce navigateur (armées, listes, séances) ?')) return;
    useHobby.getState().replaceAll({ armies: [], decks: [] }, { owner: null, dirty: [], gone: { armies: [], units: [], decks: [] } });
    localStorage.removeItem(SANDBOX);
    setMsg('Stock local vidé, synchro avec le compte réactivée.');
  };
  const link = msg.match(/→ (\/\S+)/)?.[1];
  return (
    <div className="dev-seed">
      <button type="button" className="dev-seed-toggle" onClick={() => setOpen(!open)}>DEV</button>
      {open && (
        <div className="dev-seed-panel">
          <strong>Données de test (local uniquement)</strong>
          <button type="button" className="btn" disabled={busy} onClick={() => army('votann')}>Armée Votann + liste 2000 pts</button>
          <button type="button" className="btn" disabled={busy} onClick={() => army('marines')}>Armée Space Marines</button>
          <button type="button" className="btn" disabled={busy} onClick={() => run(async () => { seedDevGames(); return 'Parties de test créées → /play/mine'; })}>Parties de test (local)</button>
          {devGamesOn() && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(async () => { clearDevGames(); return 'Parties de test supprimées'; })}>Retirer les parties de test</button>}
          <button type="button" className="btn" disabled={busy} onClick={template}>Modèle de carte d'exemple</button>
          <button type="button" className="btn" disabled={busy || !uid} onClick={missions}>Deck missions 11e (sur mon compte)</button>
          {!uid && <small>Connecte-toi pour créer le deck de missions.</small>}
          <button type="button" className="btn ghost" disabled={busy} onClick={reset}>Vider le stock local</button>
          {isSandbox() && <small>Stock de ce navigateur non synchronisé avec le compte.</small>}
          {msg && <small>{link ? <a href={link}>{msg}</a> : msg}</small>}
        </div>
      )}
    </div>
  );
}
