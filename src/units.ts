// Les figurines de Cendrelune. Noms et histoires provisoires : à réinventer avec le futur maître du jeu.
export type Kind = 'garde' | 'hache' | 'lanterne' | 'brume' | 'capitaine' | 'chantre' | 'voleur' | 'releve';
export interface Attack {
  type: 'melee' | 'shot' | 'magic';
  /** animation, et moment exact (en secondes) où le coup porte */
  clip: string; at: number;
  /** version spectaculaire quand le coup est fatal */
  finisher?: string; finAt?: number;
  color?: string; reach?: number;
}
export interface UnitDef {
  model: string; name: string; lore: string; side: 0 | 1; hp: number; paint: string;
  /** cases de la palette [colonne, ligne] par matière */
  cloth: number[][]; metal: number[][]; leather: number[][]; bone?: number[][];
  /** visage dans l'ombre du casque ou du capuchon, avec des yeux qui luisent */
  shadowFace?: string; metalCol?: string; leatherCol?: string; eyes?: string; head?: number;
  gear?: [string, string][]; idle: string; attack: Attack; guard: 'block' | 'dodge';
}

const advMetal = [[3, 0], [4, 0], [2, 1], [3, 1], [4, 1]];
const bony = {
  cloth: [[2, 2], [5, 0], [1, 2]],
  metal: [[3, 0], [4, 0], [3, 1], [4, 1], [6, 2]],
  leather: [[6, 0], [7, 0], [5, 1], [6, 1], [3, 2], [4, 2], [5, 2]],
  bone: [[1, 1], [2, 1]],
  metalCol: '#7d7468', leatherCol: '#4a372c',
};

export const UNITS: Record<Kind, UnitDef> = {
  garde: {
    model: 'Knight', name: 'Garde de la Lune', lore: 'Tient la ligne quand tous les autres reculent.', side: 0, hp: 3, paint: '#2f62b8',
    cloth: [[0, 1], [1, 1], [0, 2]], metal: [...advMetal, [7, 0]], leather: [[6, 0], [5, 1], [6, 1], [7, 1]], metalCol: '#a3b0bf', shadowFace: '#7fc4ff',
    idle: 'Idle_Combat', guard: 'block',
    attack: { type: 'melee', clip: '1H_Melee_Attack_Slice_Diagonal', at: 0.42, finisher: '1H_Melee_Attack_Jump_Chop', finAt: 0.68 },
  },
  hache: {
    model: 'Barbarian', name: 'Hache-Tempête', lore: 'Frappe d’abord. Frappe ensuite aussi.', side: 0, hp: 3, paint: '#b8472b',
    cloth: [[0, 1], [1, 1], [2, 2]], metal: advMetal, leather: [[5, 0], [6, 0], [5, 1], [6, 1], [7, 1], [3, 2]],
    idle: '2H_Melee_Idle', guard: 'dodge',
    attack: { type: 'melee', clip: '2H_Melee_Attack_Chop', at: 0.75, finisher: '2H_Melee_Attack_Spin', finAt: 1.0, reach: 2.25 },
  },
  lanterne: {
    model: 'Mage', name: 'Porte-Lanterne', lore: 'Sa lumière montre le chemin, ou le fait fondre.', side: 0, hp: 2, paint: '#5a3fa8',
    cloth: [[0, 1], [1, 1], [7, 1], [2, 1], [1, 2]], metal: [[3, 1], [4, 1]], leather: [[6, 0], [5, 1], [6, 1], [3, 2]], shadowFace: '#ffbe55',
    idle: 'Idle_B', guard: 'dodge',
    attack: { type: 'magic', clip: 'Spellcast_Shoot', at: 0.42, color: '#ffb54a' },
  },
  brume: {
    model: 'Rogue_Hooded', name: 'Ombre des Brumes', lore: 'Son carreau arrive avant le bruit.', side: 0, hp: 2, paint: '#1f7a5c',
    cloth: [[0, 1], [1, 1], [1, 2]], metal: [[3, 0], [3, 1], [2, 1], [4, 1]], leather: [[5, 0], [6, 0], [5, 1], [6, 1], [7, 1], [3, 2], [5, 2]], shadowFace: '#7dffc0',
    idle: '2H_Melee_Idle', guard: 'dodge',
    attack: { type: 'shot', clip: '2H_Ranged_Shoot', at: 0.16, color: '#cfe4ff' },
  },
  capitaine: {
    ...bony, model: 'Skeleton_Warrior', name: 'Capitaine Sans-Repos', lore: 'Mort trois fois. Toujours en service.', side: 1, hp: 3, paint: '#8f1f33',
    eyes: '#ff5a1e', gear: [['handslotr', 'Skeleton_Axe'], ['handslotl', 'Skeleton_Shield_Large_A']],
    idle: 'Idle_Combat', guard: 'block',
    attack: { type: 'melee', clip: '1H_Melee_Attack_Chop', at: 0.5, finisher: '1H_Melee_Attack_Jump_Chop', finAt: 0.68 },
  },
  chantre: {
    ...bony, model: 'Skeleton_Mage', name: 'Chantre d’Os', lore: 'Chante faux, et la terre s’ouvre.', side: 1, hp: 2, paint: '#3d2d6b',
    eyes: '#5cff9a', gear: [['handslotr', 'Skeleton_Staff']],
    idle: 'Idle_B', guard: 'dodge',
    attack: { type: 'magic', clip: 'Spellcast_Shoot', at: 0.42, color: '#4dff9a' },
  },
  voleur: {
    ...bony, model: 'Skeleton_Rogue', name: 'Voleur de Souffle', lore: 'Il vise bien, pour quelqu’un sans yeux.', side: 1, hp: 2, paint: '#4b5a2a',
    eyes: '#ffd24a', gear: [['handslotr', 'Skeleton_Crossbow']],
    idle: '2H_Melee_Idle', guard: 'dodge',
    attack: { type: 'shot', clip: '2H_Ranged_Shoot', at: 0.16, color: '#ffd9a0' },
  },
  releve: {
    ...bony, model: 'Skeleton_Minion', name: 'Relevé', lore: 'Sorti de terre ce matin. Déjà en colère.', side: 1, hp: 1, paint: '#54405c',
    eyes: '#ff8a2a', gear: [['handslotr', 'Skeleton_Blade'], ['handslotl', 'Skeleton_Shield_Small_A']],
    idle: 'Idle_Combat', guard: 'block',
    attack: { type: 'melee', clip: '1H_Melee_Attack_Chop', at: 0.5 },
  },
};

export const PAINTS: [string, string][] = [
  ['#2f62b8', 'Bleu nuit'], ['#b8472b', 'Rouge braise'], ['#1f7a5c', 'Vert mousse'], ['#5a3fa8', 'Violet lune'], ['#c79a2e', 'Ocre doré'],
];

/** [figurine, x, z] */
export const DEPLOY: [Kind, number, number][] = [
  ['garde', -1.2, 6.2], ['hache', 3.4, 7.2], ['lanterne', -4.8, 8.6], ['brume', 1.4, 10.2],
  ['capitaine', 0.8, -6], ['chantre', 4.8, -8.8], ['voleur', -4.9, -8.2], ['releve', -2.6, -5.2], ['releve', 3.9, -4.8], ['releve', -0.8, -9.4],
];
