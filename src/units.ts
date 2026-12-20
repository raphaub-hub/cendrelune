// Les figurines de Cendrelune. Noms, histoires et valeurs provisoires. Distances en unités de plateau : 1 unité = 1,5 cm sur une vraie table.
export type Kind = 'paladin' | 'cuirasse' | 'soldat' | 'masque' | 'peste' | 'stele' | 'seigneur' | 'chevalier' | 'culte' | 'squelette';
export type Side = 0 | 1;
export interface UnitDef {
  name: string; lore: string; /** ce que fait l'unité, en quelques mots */ role: string; side: Side; sign: string;
  hp: number; points: number; move: number;
  /** dés lancés par figurine, force (plus elle est haute, plus on touche), armure (plus elle est haute, moins on est touché), dégâts par touche */
  dice: number; force: number; armour: number; damage: number;
  /** portée du tir ou du sort ; absent = corps à corps seulement */
  range?: number; magic?: boolean; color?: string;
  /** dés de soin : rend des points de vie aux alliés, à la place d'une attaque */
  heal?: number;
  /** pose de repos, et garde quand l'ennemi approche */
  idle: string; guard: string;
  /** coups possibles : animation et instant où la lame porte */
  strikes: [string, number][];
  defend: 'shield' | 'parry' | 'dodge';
  reach: number; bones?: boolean;
}
const FAST: [string, number][] = [['Sword_Regular_A', 0.25], ['Sword_Regular_B', 0.27], ['Sword_Attack', 0.43]], HEAVY: [string, number][] = [['Sword_Attack', 0.43], ['Sword_Regular_C', 0.68], ['Sword_Regular_B', 0.27]];

export const UNITS: Record<Kind, UnitDef> = {
  paladin: { name: 'Le Veilleur Cornu', lore: 'Il a juré de mourir debout. La mort attend toujours.', role: 'Corps à corps · héros', side: 0, sign: '♚', hp: 6, points: 160, move: 14, dice: 6, force: 3, armour: 2, damage: 2, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.35 },
  cuirasse: { name: 'Dames Cendre', lore: 'Sous le casque, plus personne ne se souvient de leur visage.', role: 'Corps à corps · élite', side: 0, sign: '⚔', hp: 2, points: 30, move: 14, dice: 2, force: 2, armour: 2, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.2 },
  soldat: { name: 'Garde-Rempart', lore: 'Le mur est tombé. Eux, non.', role: 'Corps à corps · boucliers', side: 0, sign: '⛨', hp: 1, points: 12, move: 13, dice: 1, force: 1, armour: 1, damage: 1, idle: 'Idle_Shield_Loop', guard: 'Idle_Shield_Loop', strikes: FAST, defend: 'shield', reach: 2.1 },
  masque: { name: 'Les Corbeaux', lore: 'Un carreau, une prière. Jamais dans cet ordre.', role: 'Tir à distance · arbalètes', side: 0, sign: '➹', hp: 1, points: 15, move: 13, dice: 1, force: 1, armour: 0, damage: 1, range: 34, color: '#ffe0b0', idle: 'Pistol_Idle_Loop', guard: 'Pistol_Idle_Loop', strikes: [['Melee_Hook', 0.2]], defend: 'dodge', reach: 1.7 },
  peste: { name: 'Le Médecin des Fosses', lore: 'Son encens chasse la peste. Ou bien il la nourrit.', role: 'Soigneur · magie à distance', side: 0, sign: '✠', hp: 4, points: 90, move: 13, dice: 5, force: 2, armour: 1, damage: 1, range: 26, magic: true, heal: 6, color: '#ff9a2e', idle: 'Idle_Torch_Loop', guard: 'Idle_Torch_Loop', strikes: [['Sword_Attack', 0.43]], defend: 'dodge', reach: 2.3 },
  stele: { name: 'Le Roi sous la Stèle', lore: 'On a gravé son nom dans la pierre pour qu’il ne revienne pas.', role: 'Corps à corps · héros', side: 1, sign: '♛', hp: 7, points: 170, move: 12, dice: 6, force: 3, armour: 2, damage: 2, idle: 'Idle_Torch_Loop', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.9 },
  seigneur: { name: 'Sans-Repos', lore: 'Morts trois fois. Toujours en service.', role: 'Corps à corps · élite', side: 1, sign: '☠', hp: 2, points: 32, move: 13, dice: 2, force: 2, armour: 2, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.2 },
  chevalier: { name: 'Chevaliers Noyés', lore: 'L’armure a rouillé. La haine, jamais.', role: 'Corps à corps · boucliers', side: 1, sign: '⚓', hp: 2, points: 28, move: 13, dice: 2, force: 1, armour: 2, damage: 1, idle: 'Idle_Shield_Loop', guard: 'Idle_Shield_Loop', strikes: FAST, defend: 'shield', reach: 2.2 },
  culte: { name: 'Frère Silence', lore: 'Il murmure, et les tombes l’écoutent.', role: 'Magie à distance', side: 1, sign: '☽', hp: 4, points: 90, move: 13, dice: 5, force: 2, armour: 0, damage: 1, range: 26, magic: true, color: '#3dff8e', idle: 'Idle_Torch_Loop', guard: 'Idle_Torch_Loop', strikes: [['Sword_Attack', 0.43]], defend: 'dodge', reach: 2.3 },
  squelette: { name: 'Les Relevés', lore: 'Sortis de terre cette nuit. Déjà au combat.', role: 'Corps à corps · en nombre', side: 1, sign: '☥', hp: 1, points: 9, move: 14, dice: 1, force: 1, armour: 0, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: FAST, defend: 'shield', reach: 2.1, bones: true },
};
export const SIDES = ['Les Vivants', 'Les Morts'];
export const SIDE_COLORS = ['#3f74ff', '#9a45ff'];

/** [figurine, nombre, x, z] */
export const DEPLOY: [Kind, number, number, number][] = [
  ['paladin', 1, 1, 20], ['soldat', 10, -11, 27], ['cuirasse', 5, 12, 27], ['masque', 8, -24, 33], ['peste', 1, 0, 37],
  ['stele', 1, -1, -20], ['squelette', 12, 12, -26], ['chevalier', 5, -11, -27], ['seigneur', 5, 24, -31], ['culte', 1, 0, -37],
];
