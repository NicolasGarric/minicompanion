import { useEffect, useMemo, useState } from 'react';
import { useT } from '../../core/i18n';
import { setPageMeta } from '../../core/seo';
import { Icon } from '../../core/ui/ui';
import { sectionRow, statsRow, type InfoLine } from '../../paint/hobby/cards';
import { blockTemplates, fromBlocks } from '../../paint/hobby/blocks';
import { MODULES, MODULE_GROUPS, moduleSize } from '../../paint/hobby/modules';
import { MAX_LINES } from '../../paint/hobby/cards';
import { k } from '../../core/i18n';
import type { Role } from '../../paint/hobby/deckCodec';
import { CardBlocksEditor, useModuleLabel } from '../../paint/components/CardBlocks';
import { GlossaryProvider } from '../../paint/components/Glossary';
import { UnitCard, type CardView } from '../../paint/components/UnitCard';

/**
 * Cards lab (owner request 2026-12-02): a test page with many example cards (invented data only) to try
 * the block editor and see the card it makes, side by side. Nothing is saved; "Reset" brings an example
 * back. Not indexed.
 */

interface Example { id: string; name: string; role: Role; colour: string; info: InfoLine[] }

const T = (l: string, v: string): InfoLine => ({ l, t: 't', v });
const N = (l: string, v: number): InfoLine => ({ l, t: 'n', v });
const W = ['Range', 'A', 'Hit', 'S', 'AP', 'D'];

const EXAMPLES: Example[] = [
  {
    id: 'hero', name: 'Gardien de la Brume', role: 'leader', colour: '#1d2a5b',
    info: [
      N('Points', 75),
      statsRow('Profile', { inv: 'shield' }), T('M', '6"'), N('T', 4), T('SV', '3+'), N('W', 5), T('LD', '6+'), N('OC', 1), T('INV', '4+'),
      sectionRow('Ranged weapons', 'table', W), T('Lance-éclair', '24" | 3 | 2+ | 6 | -2 | 2\n[PIERCING 1]'), T('Pistolet de brume', '12" | 1 | 3+ | 4 | 0 | 1\n[CLOSE]'),
      sectionRow('Melee weapons', 'table', W), T('Hallebarde du phare', 'Melee | 5 | 2+ | 6 | -2 | 2'),
      sectionRow('Abilities'), T('Core', 'Leader, Ambush'), T('Voile de brume', 'While this model leads a unit, that unit is hidden beyond 12".'), T('Lumière du phare', 'Once per battle, a friendly unit within 6" can move again.'),
      sectionRow('Costs', 'costs'), N('1 model', 75),
      sectionRow('Can lead', 'leads'), T('Leader', 'Escouade de la Lanterne, Veilleurs'),
      sectionRow('Keywords', 'chips'), T('Keywords', 'Infantry, Character, Guardian'), T('Faction', 'Fog Wardens'),
    ],
  },
  {
    id: 'squad', name: 'Escouade de la Lanterne', role: 'troop', colour: '#2b6b4f',
    info: [
      N('Points', 90),
      statsRow('Profile', {}), T('M', '5"'), N('T', 4), T('SV', '4+'), N('W', 1), T('LD', '7+'), N('OC', 2),
      sectionRow('Ranged weapons', 'table', W), T('Fusil-lanterne', '24" | 2 | 4+ | 4 | 0 | 1'), T('Canon à brume', '36" | 4 | 4+ | 7 | -1 | 2\n[HEAVY] [BLAST]'), T('Lance-flammes froid', '12" | D6 | — | 4 | 0 | 1\n[TORRENT]'),
      sectionRow('Melee weapons', 'table', W), T('Baïonnette', 'Melee | 1 | 4+ | 4 | 0 | 1'),
      sectionRow('Abilities'), T('Rangs serrés', 'Each time this unit is attacked from more than 12", subtract 1 from the hit roll.'),
      sectionRow('Wargear & composition'), T('Composition', '1 Sergeant, 9 Lantern bearers'), T('Options', 'Up to 2 models can take a mist cannon.'),
      sectionRow('Costs', 'costs'), N('5 models', 50), N('10 models', 90), N('10 models (3rd+)', 100),
      sectionRow('Keywords', 'chips'), T('Keywords', 'Infantry, Line'), T('Faction', 'Fog Wardens'),
    ],
  },
  {
    id: 'walker', name: 'Marcheur de pierre', role: 'support', colour: '#7a3b2e',
    info: [
      N('Points', 180),
      statsRow('Profile', { w: 'heart' }), T('M', '8"'), N('T', 10), T('SV', '2+'), N('W', 14), T('LD', '7+'), N('OC', 4),
      sectionRow('Ranged weapons', 'table', W), T('Mortier de roche', '48" | D6+2 | 4+ | 8 | -2 | 2\n[INDIRECT] [BLAST]'), T('Jumelles à grêle', '24" | 6 | 3+ | 5 | -1 | 1\n[TWIN]'),
      sectionRow('Melee weapons', 'table', W), T('Pieds de granit', 'Melee | 4 | 4+ | 9 | -1 | 3'),
      sectionRow('Damaged – 1-5 wounds'), T('Damaged', 'While this model has 1-5 wounds left, subtract 1 from its hit rolls.'),
      sectionRow('Transport'), T('Transport', 'Can carry 6 infantry models.'),
      sectionRow('Costs', 'costs'), N('1 model', 180), N('1 model (2nd+)', 200),
      sectionRow('Keywords', 'chips'), T('Keywords', 'Vehicle, Walker, Transport'), T('Faction', 'Fog Wardens'),
    ],
  },
  {
    id: 'multi', name: 'Conclave des Brumes', role: 'elite', colour: '#5b3a8c',
    info: [
      N('Points', 110),
      statsRow('Profile – Voyante', { inv: 'shield' }), T('M', '6"'), N('T', 3), T('SV', '5+'), N('W', 4), T('LD', '6+'), N('OC', 1), T('INV', '5+'),
      statsRow('Profile – Familier', { w: 'round' }), T('M', '10"'), N('T', 3), T('SV', '6+'), N('W', 1), T('LD', '8+'), N('OC', 0),
      sectionRow('Psychic powers', 'table', ['Range', 'A', 'Hit', 'S', 'AP', 'D']), T('Murmure glacé', '18" | D3 | 3+ | 6 | -3 | D3\n[PSYCHIC]'),
      sectionRow('Abilities'), T('Lien du familier', 'While the Familiar is alive, the Seer re-rolls failed psychic tests.'),
      sectionRow('Costs', 'costs'), N('2 models', 110),
      sectionRow('Keywords', 'chips'), T('Keywords – all models', 'Infantry, Psyker'), T('Keywords – Voyante', 'Character'),
    ],
  },
  {
    id: 'legacy', name: 'Ancienne carte (lignes libres)', role: 'other', colour: '#33407a',
    info: [N('Points', 40), N('Endurance', 8), N('Moral', 6), T('Épée', 'Melee, 3 attacks'), T('Bouclier', '+1 save')],
  },
  { id: 'empty', name: 'Carte vide', role: 'other', colour: '#1d2a5b', info: [] },
];

export function CardsLab() {
  const t = useT();
  const L = useModuleLabel();
  const [added, setAdded] = useState<string | null>(null);
  const [cards, setCards] = useState<Record<string, InfoLine[]>>(() => Object.fromEntries(EXAMPLES.map((e) => [e.id, e.info])));
  const [pick, setPick] = useState(EXAMPLES[0].id);
  const [wide, setWide] = useState(false);
  useEffect(() => setPageMeta({ title: t('lab.title'), description: t('lab.lead'), noindex: true }), [t]);
  const ex = EXAMPLES.find((e) => e.id === pick)!;
  const lines = cards[pick];
  const templates = useMemo(() => blockTemplates(EXAMPLES.filter((e) => e.id !== pick).map((e) => ({ name: e.name, info: cards[e.id] }))), [cards, pick]);
  const card: CardView = { id: ex.id, name: ex.name, role: ex.role, colour: ex.colour, rows: lines.filter((x) => x.l.trim()) };
  const glossary = [
    { term: '[PIERCING]', text: 'Example term: improves the armour penetration of the attack.' },
    { term: 'Leader', text: 'Example term: this model can join a unit and lead it.' },
    { term: '[BLAST]', text: 'Example term: more attacks against big units.' },
  ];
  return (
    <div className="lab">
      <div className="page-head">
        <div>
          <h1>{t('lab.title')}</h1>
          <p className="lead">{t('lab.lead')}</p>
        </div>
      </div>
      <div className="lab-picks" role="tablist" aria-label={t('lab.examples')}>
        {EXAMPLES.map((e) => (
          <button key={e.id} role="tab" aria-selected={e.id === pick} className={`chip ${e.id === pick ? 'on' : ''}`} onClick={() => setPick(e.id)}>{e.name}</button>
        ))}
      </div>
      <div className="field-row wrap lab-tools">
        <button type="button" className="btn small ghost" onClick={() => setCards({ ...cards, [pick]: ex.info })}><Icon name="undo" size={14} /> {t('lab.reset')}</button>
        <label className="check"><input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} /> {t('lab.wide')}</label>
        <span className="hint small">{t('lab.nothingSaved')}</span>
      </div>
      <GlossaryProvider items={glossary}>
        <div className={`lab-grid ${wide ? 'wide' : ''}`}>
          <section className="card lab-editor">
            <h2>{t('lab.editor')}</h2>
            <CardBlocksEditor key={pick} lines={lines} onChange={(l) => setCards({ ...cards, [pick]: l })} unitName={ex.name} templates={templates}
              unitNames={EXAMPLES.map((e) => e.name)} />
          </section>
          <section className="lab-preview">
            <h2>{t('lab.preview')}</h2>
            <UnitCard card={card} />
          </section>
        </div>
        <section className="lab-modules">
          <h2>{t('lab.modules')}</h2>
          <p className="hint">{t('lab.modulesLead')}</p>
          {added && <p className="notice small" role="status"><Icon name="check" size={14} /> {t('lab.added', { name: added, card: ex.name })}</p>}
          {MODULE_GROUPS.map((g) => (
            <div key={g} className="lab-mod-group">
              <h3>{t(k(`mod.group.${g}`))}</h3>
              <div className="lab-mod-grid">
                {MODULES.filter((m) => m.group === g).map((m) => {
                  const blocks = m.build(L);
                  const name = t(k(`mod.${m.id}.name`));
                  const view: CardView = { id: m.id, name, role: 'other', colour: '#1d2a5b', rows: fromBlocks([], blocks).filter((x) => x.l.trim()) };
                  return (
                    <article key={m.id} className="lab-mod">
                      <header>
                        <b>{name}</b>
                        <small className="muted">{t(k(`mod.${m.id}.desc`))}</small>
                      </header>
                      <div className="lab-mod-preview"><UnitCard card={view} /></div>
                      <button type="button" className="btn small" disabled={lines.length + moduleSize(blocks) > MAX_LINES}
                        onClick={() => { setCards({ ...cards, [pick]: [...lines, ...fromBlocks([], blocks)] }); setAdded(name); }}>
                        <Icon name="plus" size={13} /> {t('lab.addToCard')}
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      </GlossaryProvider>
    </div>
  );
}
