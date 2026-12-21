// Les figurines de Cendrelune. Noms, histoires et valeurs provisoires. Distances en unités de plateau : 1 unité = 1,5 cm sur une vraie table.
export type Kind = 'paladin' | 'cuirasse' | 'soldat' | 'masque' | 'peste' | 'stele' | 'seigneur' | 'chevalier' | 'culte' | 'squelette' | 'chef' | 'chaman' | 'guerrier' | 'lanceur' | 'brute';
export type ArmyId = 'vivants' | 'morts' | 'horde';
export type Side = 0 | 1;
/** un coup : animation, délai avant que la lame porte, et instant de départ si on prend l'animation en route */
export type Blow = [string, number, number?];
export type Family = 'heros' | 'troupe' | 'lourd' | 'tir' | 'magie';
/** Cinq familles en boucle : chacune en domine une et en craint une autre. Et chacune a un seul talent. */
export const FAMILIES: Record<Family, { name: string; many: string; beats: Family; skill: string; text: string }> = {
  troupe: { name: 'Troupe', many: 'la troupe', beats: 'heros', skill: 'Submerger', text: '3 dés de plus en corps à corps contre un ennemi au moins trois fois moins nombreux.' },
  heros: { name: 'Héros', many: 'les héros', beats: 'tir', skill: 'Meneur', text: 'les unités alliées proches de lui attaquent avec 2 dés de plus.' },
  tir: { name: 'Tireurs', many: 'les tireurs', beats: 'magie', skill: 'Viser', text: 'ils touchent plus facilement de loin s’ils n’ont pas bougé ce tour.' },
  magie: { name: 'Magie', many: 'la magie', beats: 'lourd', skill: 'Soigner', text: 'au lieu d’attaquer, il soigne une unité alliée et relève ses morts.' },
  lourd: { name: 'Lourds', many: 'les lourds', beats: 'troupe', skill: 'Tenir', text: 'au lieu d’attaquer, ils tiennent la position : meilleure armure et riposte complète jusqu’au prochain tour.' },
};
export interface UnitDef {
  name: string; lore: string; /** ce que fait l'unité, en quelques mots */ role: string; family: Family; army: ArmyId; sign: string;
  hp: number; points: number; move: number;
  /** dés lancés par figurine, force (plus elle est haute, plus on touche), armure (plus elle est haute, moins on est touché), dégâts par touche */
  dice: number; force: number; armour: number; damage: number;
  /** portée du tir ou du sort ; absent = corps à corps seulement */
  range?: number; magic?: boolean; color?: string;
  /** ce que lancent les tireurs : carreau d'arbalète (par défaut), lame spectrale, javelot */
  shot?: 'bolt' | 'blade' | 'spear';
  /** dés de soin : rend des points de vie aux alliés, à la place d'une attaque */
  heal?: number;
  /** pose de repos, et garde quand l'ennemi approche */
  idle: string; guard: string;
  /** coups possibles au corps à corps */
  strikes: Blow[];
  defend: 'shield' | 'parry' | 'dodge';
  reach: number; bones?: boolean;
}
const SLASH: Blow[] = [['Sword_Regular_A', 0.25], ['Sword_Regular_B', 0.27], ['Sword_Attack', 0.43]], LUNGE: Blow = ['Sword_Dash_RM', 0.33], BASH: Blow = ['Shield_Dash_RM', 0.18], POMMEL: Blow = ['Melee_Hook', 0.2], CHOP: Blow = ['TreeChopping_Loop', 0.48, 0.62], CLAW: Blow = ['Zombie_Scratch', 0.4, 0.18], SWEEP: Blow = ['Sword_Regular_C', 0.68];
const FAST = [...SLASH, LUNGE, BASH], HEAVY = [...SLASH, SWEEP, LUNGE, CHOP, POMMEL], WILD = [...SLASH, CLAW, LUNGE, POMMEL], STAFF: Blow[] = [['Sword_Attack', 0.43], CHOP, SWEEP];

export const UNITS: Record<Kind, UnitDef> = {
  paladin: { name: 'Le Veilleur Cornu', lore: 'Il a juré de mourir debout. La mort attend toujours.', role: 'corps à corps', family: 'heros', army: 'vivants', sign: '♚', hp: 10, points: 160, move: 14, dice: 6, force: 3, armour: 3, damage: 2, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.35 },
  cuirasse: { name: 'Garde Cendrée', lore: 'Sous le casque, plus personne ne se souvient de leur visage.', role: 'corps à corps', family: 'lourd', army: 'vivants', sign: '⚔', hp: 2, points: 30, move: 14, dice: 2, force: 2, armour: 2, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.2 },
  soldat: { name: 'Garde-Rempart', lore: 'Le mur est tombé. Eux, non.', role: 'corps à corps', family: 'troupe', army: 'vivants', sign: '⛨', hp: 1, points: 12, move: 13, dice: 1, force: 1, armour: 1, damage: 1, idle: 'Idle_Shield_Loop', guard: 'Idle_Shield_Loop', strikes: FAST, defend: 'shield', reach: 2.1 },
  masque: { name: 'Les Corbeaux', lore: 'Un carreau, une prière. Jamais dans cet ordre.', role: 'à distance', family: 'tir', army: 'vivants', sign: '➹', hp: 1, points: 15, move: 13, dice: 1, force: 1, armour: 0, damage: 1, range: 28, color: '#ffe0b0', idle: 'Pistol_Idle_Loop', guard: 'Pistol_Idle_Loop', strikes: [['Melee_Hook', 0.2]], defend: 'dodge', reach: 1.7 },
  peste: { name: 'Le Médecin des Fosses', lore: 'Son encens chasse la peste. Ou bien il la nourrit.', role: 'à distance, soigne', family: 'magie', army: 'vivants', sign: '✠', hp: 6, points: 90, move: 13, dice: 4, force: 2, armour: 1, damage: 1, range: 24, magic: true, heal: 6, color: '#ff9a2e', idle: 'Idle_Torch_Loop', guard: 'Idle_Torch_Loop', strikes: STAFF, defend: 'dodge', reach: 2.3 },
  stele: { name: 'Le Roi sous la Stèle', lore: 'On a gravé son nom dans la pierre pour qu’il ne revienne pas.', role: 'corps à corps', family: 'heros', army: 'morts', sign: '♛', hp: 9, points: 160, move: 12, dice: 6, force: 3, armour: 3, damage: 2, idle: 'Idle_Torch_Loop', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.9 },
  seigneur: { name: 'Sans-Repos', lore: 'Morts trois fois. Leurs lames volent encore.', role: 'à distance', family: 'tir', army: 'morts', shot: 'blade', sign: '☠', hp: 2, points: 28, move: 13, dice: 1, force: 2, armour: 1, damage: 1, range: 24, color: '#8fa8ff', idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.2 },
  chevalier: { name: 'Chevaliers Noyés', lore: 'L’armure a rouillé. La haine, jamais.', role: 'corps à corps', family: 'lourd', army: 'morts', sign: '⚓', hp: 2, points: 28, move: 13, dice: 2, force: 1, armour: 2, damage: 1, idle: 'Idle_Shield_Loop', guard: 'Idle_Shield_Loop', strikes: FAST, defend: 'shield', reach: 2.2 },
  culte: { name: 'Frère Silence', lore: 'Il murmure, et les tombes l’écoutent.', role: 'à distance, soigne', family: 'magie', army: 'morts', sign: '☽', hp: 6, points: 90, move: 13, dice: 4, force: 2, armour: 0, damage: 1, range: 24, magic: true, heal: 6, color: '#3dff8e', idle: 'Idle_Torch_Loop', guard: 'Idle_Torch_Loop', strikes: STAFF, defend: 'dodge', reach: 2.3 },
  squelette: { name: 'Les Relevés', lore: 'Sortis de terre cette nuit. Déjà au combat.', role: 'corps à corps', family: 'troupe', army: 'morts', sign: '☥', hp: 1, points: 10, move: 14, dice: 1, force: 1, armour: 0, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: WILD, defend: 'shield', reach: 2.1, bones: true },
  // --- La Horde
  chef: { name: 'Grand-Croc', lore: 'Il a mangé son premier chef. Puis le suivant.', role: 'corps à corps', family: 'heros', army: 'horde', sign: '♜', hp: 12, points: 160, move: 14, dice: 6, force: 3, armour: 2, damage: 2, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.5 },
  guerrier: { name: 'Les Crocs-Rouges', lore: 'Ils ne savent pas reculer. Personne n’a essayé de leur apprendre.', role: 'corps à corps', family: 'troupe', army: 'horde', sign: '⚒', hp: 1, points: 12, move: 13, dice: 1, force: 2, armour: 1, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: WILD, defend: 'parry', reach: 2.2 },
  lanceur: { name: 'Les Piqueurs', lore: 'Petits, méchants, et ils visent les genoux.', role: 'à distance', family: 'tir', army: 'horde', shot: 'spear', sign: '➶', hp: 1, points: 13, move: 14, dice: 1, force: 1, armour: 0, damage: 1, range: 24, color: '#ffd27a', idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: FAST.slice(0, 3), defend: 'dodge', reach: 2 },
  brute: { name: 'Les Brise-Murs', lore: 'Quand la porte résiste, on les envoie. Ensuite, il n’y a plus de porte.', role: 'corps à corps', family: 'lourd', army: 'horde', sign: '⛰', hp: 3, points: 33, move: 12, dice: 2, force: 2, armour: 1, damage: 1, idle: 'Sword_Idle', guard: 'Sword_Idle', strikes: HEAVY, defend: 'parry', reach: 2.5 },
  chaman: { name: 'Vieux-Os', lore: 'Il parle aux esprits. Les esprits ont peur de lui.', role: 'à distance, soigne', family: 'magie', army: 'horde', sign: '❂', hp: 6, points: 90, move: 13, dice: 4, force: 2, armour: 0, damage: 1, range: 24, magic: true, heal: 6, color: '#ff5a2a', idle: 'Idle_Torch_Loop', guard: 'Idle_Torch_Loop', strikes: STAFF, defend: 'dodge', reach: 2.5 },
};

/** Les armées : nom, couleurs, voix, et leur déploiement vu du camp du bas (z > 0) ; [figurine, nombre, x, z] */
export interface Army {
  name: string; color: string; deep: string; trim: string; metal: string; /** étoffe de l'étendard */ flag: [string, string]; /** pastilles et jetons : dégradé et liseré */ mark: [string, string, string];
  /** étincelles quand on les touche, poussière, lueur des âmes, lumière du soin */
  spark: string; dust: string; glow: string; heal: string; pale: string;
  voice: 'homme' | 'rale';
  /** titre de victoire */ win: string;
  deploy: [Kind, number, number, number][];
}
export const ARMIES: Record<ArmyId, Army> = {
  vivants: { name: 'Les Vivants', mark: ['#2f5ee0', '#0f2468', '#e2a530'], flag: ['#1c44b4', '#0b1c55'], color: '#3f74ff', deep: '#16338c', trim: '#e8b64a', metal: '#e2a530', spark: '#ffb050', dust: '#8d8071', glow: '#9fb8ff', heal: '#ffc766', pale: '#fff3d0', voice: 'homme', win: 'Les vivants ont tenu',
    deploy: [['paladin', 1, 1, 20], ['soldat', 10, -11, 27], ['cuirasse', 5, 12, 27], ['masque', 8, -24, 33], ['peste', 1, 0, 37]] },
  morts: { name: 'Les Morts', mark: ['#7a33cf', '#2a0d55', '#49e39a'], flag: ['#4a1a8c', '#1d0838'], color: '#a45cff', deep: '#43177f', trim: '#4dffa0', metal: '#a5642c', spark: '#8dffc0', dust: '#b7a98a', glow: '#3dff8e', heal: '#5dffa0', pale: '#dcffe9', voice: 'rale', win: 'Les morts l’emportent',
    // la dernière compagnie est celle que Frère Silence peut invoquer : vide tant qu'elle n'a pas surgi
    deploy: [['stele', 1, 1, 20], ['squelette', 11, -12, 26], ['chevalier', 5, 11, 27], ['seigneur', 5, -24, 31], ['culte', 1, 0, 37], ['squelette', 0, 0, 40]] },
  horde: { name: 'La Horde', mark: ['#c8321a', '#4a0c05', '#f0b648'], flag: ['#8c1a0e', '#2e0804'], color: '#e0452a', deep: '#5e1208', trim: '#f3c34a', metal: '#8a8f99', spark: '#ff7a3a', dust: '#8f7a5c', glow: '#ff9a4a', heal: '#ff7a3a', pale: '#ffd9b0', voice: 'homme', win: 'La Horde a tout ravagé',
    deploy: [['chef', 1, 1, 20], ['guerrier', 11, -11, 26], ['brute', 5, 12, 27], ['lanceur', 8, -24, 32], ['chaman', 1, 0, 37]] },
};
export const ARMY_IDS = Object.keys(ARMIES) as ArmyId[];
export const armyOf = (k: Kind) => ARMIES[UNITS[k].army];

