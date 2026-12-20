// Les figurines de Cendrelune. Noms et histoires provisoires : à réinventer avec le futur maître du jeu.
export type Kind = 'paladin' | 'cuirasse' | 'soldat' | 'masque' | 'peste' | 'stele' | 'seigneur' | 'chevalier' | 'culte' | 'squelette';
export interface Attack {
  type: 'melee' | 'shot' | 'magic';
  /** animation, et moment exact (en secondes) où le coup porte */
  clip: string; at: number;
  /** version spectaculaire quand le coup est fatal */
  finisher?: string; finAt?: number;
  color?: string; reach?: number; speed?: number;
}
export interface UnitDef {
  name: string; lore: string; side: 0 | 1; hp: number; idle: string; attack: Attack; guard: 'block' | 'dodge'; bones?: boolean;
}
const A = { clip: 'Sword_Regular_A', at: 0.25 }, C = { finisher: 'Sword_Regular_C', finAt: 0.68 }, J = { finisher: 'Sword_Attack', finAt: 0.43 };

export const UNITS: Record<Kind, UnitDef> = {
  paladin: { name: 'Le Veilleur Cornu', lore: 'Il a juré de mourir debout. La mort attend toujours.', side: 0, hp: 4, idle: 'Sword_Idle', guard: 'block', attack: { type: 'melee', ...A, ...C, reach: 2.3 } },
  cuirasse: { name: 'Dame Cendre', lore: 'Sous le casque, plus personne ne se souvient de son visage.', side: 0, hp: 3, idle: 'Sword_Idle', guard: 'block', attack: { type: 'melee', clip: 'Sword_Regular_B', at: 0.27, ...J, reach: 2.2 } },
  soldat: { name: 'Garde-Rempart', lore: 'Le mur est tombé. Lui, non.', side: 0, hp: 3, idle: 'Idle_Shield_Loop', guard: 'block', attack: { type: 'melee', ...A, ...J, reach: 2.1 } },
  masque: { name: 'Le Corbeau', lore: 'Un carreau, une prière. Jamais dans cet ordre.', side: 0, hp: 2, idle: 'Pistol_Idle_Loop', guard: 'dodge', attack: { type: 'shot', clip: 'Pistol_Shoot', at: 0.03, color: '#ffe0b0' } },
  peste: { name: 'Le Médecin des Fosses', lore: 'Son encens chasse la peste. Ou bien il la nourrit.', side: 0, hp: 2, idle: 'Idle_Torch_Loop', guard: 'dodge', attack: { type: 'magic', clip: 'Spell_Simple_Shoot', at: 0.14, color: '#a8e03c' } },
  stele: { name: 'Le Roi sous la Stèle', lore: 'On a gravé son nom dans la pierre pour qu’il ne revienne pas.', side: 1, hp: 4, idle: 'Idle_Torch_Loop', guard: 'block', attack: { type: 'melee', ...A, ...C, reach: 3, speed: 0.85 } },
  seigneur: { name: 'Seigneur Sans-Repos', lore: 'Mort trois fois. Toujours en service.', side: 1, hp: 3, idle: 'Sword_Idle', guard: 'block', attack: { type: 'melee', clip: 'Sword_Regular_B', at: 0.27, ...C, reach: 2.2 } },
  chevalier: { name: 'Chevalier Noyé', lore: 'L’armure a rouillé. La haine, jamais.', side: 1, hp: 3, idle: 'Idle_Shield_Loop', guard: 'block', attack: { type: 'melee', ...A, ...J, reach: 2.2 } },
  culte: { name: 'Frère Silence', lore: 'Il murmure, et les tombes l’écoutent.', side: 1, hp: 2, idle: 'Idle_Torch_Loop', guard: 'dodge', attack: { type: 'magic', clip: 'Spell_Simple_Shoot', at: 0.14, color: '#59c8ff' } },
  squelette: { name: 'Relevé', lore: 'Sorti de terre cette nuit. Déjà au combat.', side: 1, hp: 1, idle: 'Sword_Idle', guard: 'block', bones: true, attack: { type: 'melee', ...A, ...J, reach: 2.1 } },
};

/** [figurine, x, z] */
export const DEPLOY: [Kind, number, number][] = [
  ['paladin', 0.4, 6], ['soldat', -3.4, 6.6], ['cuirasse', 4.2, 7], ['masque', -5.6, 9.6], ['peste', 1.8, 10],
  ['stele', 0.2, -6.4], ['seigneur', 4, -5.4], ['chevalier', -3.8, -5.6], ['culte', -5.4, -8.6], ['squelette', -1.8, -3.6], ['squelette', 2, -3], ['squelette', 2.6, -9.2],
];
