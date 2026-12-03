/**
 * "King of the Colosseum" game mode (owner request 2026-12-02), 11th edition version published by
 * its creators, Play On Tabletop (official page checked 2026-12-03, rules dated September 2026).
 * Summarised in our own words for players; the official page stays the reference and is linked.
 * English and French texts; the other languages show the English one.
 */

export const COLOSSEUM_SOURCE = 'https://playontabletop.com/kotc/';
export const COLOSSEUM_CHECKED = '2026-12-03';

interface Section { title: string; items: string[] }
interface Content { intro: string; sections: Section[]; twists: [string, string][]; faq: [string, string][] }

const en: Content = {
  intro: 'A fast 600-point game on a small battlefield shaped like an arena: a ring of walls with four openings, four ruins in the middle and four small ruins in the corners. Terrain and objectives are always in the same place, so every game starts on equal ground.',
  sections: [
    {
      title: 'Building your army (11th edition, Incursion)',
      items: [
        'Use the Incursion battle size rules, with a 600-point maximum.',
        'One detachment only, of any detachment point cost.',
        'Include a CHARACTER unit to be your Warlord, and two INFANTRY units (CHARACTER units count).',
        'Each datasheet once only; BATTLELINE and DEDICATED TRANSPORT datasheets up to twice.',
        'No EPIC HERO datasheets.',
        'No datasheet with Toughness above 9, and at most one datasheet with Toughness 9.',
      ],
    },
    {
      title: 'Playing a game',
      items: [
        'Play the Chapter Approved 2026 missions and follow the usual Chapter Approved sequence (force dispositions, primary mission, deployment).',
        'Tactical secondary missions only (no fixed secondaries).',
        'After the mission is determined, add a mission twist: the player whose detachment costs fewer detachment points picks it; on a tie, roll off.',
        'Score every round on the score sheet: primary, secondary and the painted army bonus.',
      ],
    },
    {
      title: 'Terrain',
      items: [
        'Every terrain piece taller than 2" is dense terrain and solid; parts lower than 2" are light terrain.',
        'The four ruins inside the arena are tall enough for plunging fire from their second level.',
        'The outer arena walls are ordinary dense terrain in this edition: infantry, swarms, beasts and models able to cross terrain (Mobile) move through them following the standard rules.',
        'Climbing the main wall: a model at its foot spends about 7" to get over (3.5" up, then 3.5" plus its base down).',
      ],
    },
    {
      title: 'Objectives',
      items: [
        'Five objectives: one in the centre (no terrain there, so it blocks no line of sight and gives no cover) and four terrain-area objectives along the arena walls.',
        'Each player has a home objective (on the wall on their side) and an expansion objective (on a side wall).',
        'The wall pieces touching an objective\'s terrain area are part of it: a model touching those walls, on either side, counts as being on that objective.',
      ],
    },
    {
      title: 'Deployment and territories',
      items: [
        'Each player deploys within 8" of their own battlefield edge.',
        'Each player\'s territory is their half of the battlefield.',
      ],
    },
    {
      title: 'Tips',
      items: [
        'Few units: every one counts.',
        'Killing helps, scoring wins.',
        'Scout, infiltrate and deep strike can win or lose a game on such a small table.',
        'Units that hold objectives are precious, but they can also be a trap.',
      ],
    },
  ],
  twists: [
    ['Martial Pride', 'A BATTLELINE unit may start an action after advancing, and may shoot in a turn it started an action.'],
    ['Night Fighting', 'Units are only visible to enemies within 18", and indirect fire only targets units within 18".'],
    ['Nowhere to Hide', 'Terrain features lose the Solid rule.'],
    ['Ruinscape', 'During normal and advance moves, models have the Mobile keyword.'],
    ['Mirrored World', 'Both players use the same primary mission: one they agree on among Battlefield Dominance, Meatgrinder, Outmaneuver, Gather Intel and Sabotage, otherwise rolled on a D6 (6: roll again).'],
    ['Scrambled Communications', 'The players swap primary mission cards.'],
  ],
  faq: [['How far must a beast or swarm climb to cross the main wall?', 'About 7" from the foot of the wall: 3.5" up, then 3.5" plus the base size down.']],
};

const fr: Content = {
  intro: 'Une partie rapide à 600 points sur un petit champ de bataille en forme d’arène : un anneau de murs ouvert en quatre endroits, quatre ruines au centre et quatre petites ruines dans les coins. Décors et objectifs sont toujours au même endroit : chaque partie commence à égalité.',
  sections: [
    {
      title: 'Construire son armée (11ᵉ édition, Incursion)',
      items: [
        'Règles de la taille de partie Incursion, 600 points maximum.',
        'Un seul détachement, de n’importe quel coût en points de détachement.',
        'Une unité PERSONNAGE comme seigneur de guerre, et deux unités d’INFANTERIE (les PERSONNAGES comptent).',
        'Chaque fiche une seule fois ; les fiches LIGNE DE BATAILLE et TRANSPORT ASSIGNÉ jusqu’à deux fois.',
        'Aucune fiche HÉROS ÉPIQUE.',
        'Aucune fiche d’Endurance supérieure à 9, et une seule fiche d’Endurance 9 au plus.',
      ],
    },
    {
      title: 'Déroulement d’une partie',
      items: [
        'Missions Chapter Approved 2026, avec la séquence habituelle de Chapter Approved (dispositions de force, mission principale, déploiement).',
        'Missions secondaires tactiques uniquement (pas de secondaires fixes).',
        'Une fois la mission tirée, ajoutez un rebondissement (twist) : le joueur dont le détachement coûte le moins de points de détachement le choisit ; à égalité, jet de dé.',
        'Notez chaque tour sur la feuille de score : primaire, secondaire et bonus d’armée peinte.',
      ],
    },
    {
      title: 'Décors',
      items: [
        'Tout élément de plus de 2" est un décor dense et solide ; les parties de moins de 2" sont des décors légers.',
        'Les quatre ruines à l’intérieur de l’arène sont assez hautes pour le tir plongeant depuis leur deuxième niveau.',
        'Les murs extérieurs de l’arène sont des décors denses ordinaires dans cette édition : infanterie, nuées, bêtes et figurines capables de traverser les décors (Mobile) les franchissent selon les règles standard.',
        'Escalader le mur principal : une figurine à son pied dépense environ 7" pour passer (3,5" pour monter, puis 3,5" plus son socle pour descendre).',
      ],
    },
    {
      title: 'Objectifs',
      items: [
        'Cinq objectifs : un au centre (sans décor : il ne bloque pas les lignes de vue et ne donne pas de couvert) et quatre objectifs de zone de décor le long des murs de l’arène.',
        'Chaque joueur a un objectif « maison » (sur le mur de son côté) et un objectif « d’expansion » (sur un mur latéral).',
        'Les murs qui touchent la zone d’un objectif en font partie : une figurine qui touche ces murs, d’un côté ou de l’autre, est sur cet objectif.',
      ],
    },
    {
      title: 'Déploiement et territoires',
      items: [
        'Chaque joueur se déploie à 8" ou moins de son bord de table.',
        'Le territoire de chaque joueur est sa moitié du champ de bataille.',
      ],
    },
    {
      title: 'Conseils',
      items: [
        'Peu d’unités : chacune compte.',
        'Tuer aide, marquer fait gagner.',
        'Scout, infiltration et frappe en profondeur peuvent gagner ou perdre la partie sur une si petite table.',
        'Les unités qui tiennent les objectifs sont précieuses, mais peuvent aussi être un piège.',
      ],
    },
  ],
  twists: [
    ['Martial Pride', 'Une unité LIGNE DE BATAILLE peut commencer une action après avoir avancé, et tirer pendant un tour où elle a commencé une action.'],
    ['Night Fighting', 'Les unités ne sont visibles qu’à 18" ou moins, et le tir indirect ne cible qu’à 18" ou moins.'],
    ['Nowhere to Hide', 'Les éléments de décor perdent la règle Solide.'],
    ['Ruinscape', 'Pendant les mouvements normaux et d’avance, les figurines ont le mot-clé Mobile.'],
    ['Mirrored World', 'Les deux joueurs jouent la même mission principale : celle qu’ils choisissent parmi Battlefield Dominance, Meatgrinder, Outmaneuver, Gather Intel et Sabotage, sinon tirée au D6 (6 : relancer).'],
    ['Scrambled Communications', 'Les joueurs échangent leurs cartes de mission principale.'],
  ],
  faq: [['Quelle distance pour qu’une bête ou une nuée franchisse le mur principal ?', 'Environ 7" depuis le pied du mur : 3,5" pour monter, puis 3,5" plus la taille du socle pour descendre.']],
};

export const colosseumContent = (lang: string): Content => (lang === 'fr' ? fr : en);
