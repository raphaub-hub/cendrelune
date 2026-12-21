// Les règles, sans aucun affichage : une partie est un simple objet, qu'on pourra envoyer d'un téléphone à l'autre.
import { ARMIES, FAMILIES, UNITS, type ArmyId, type Kind, type Side } from './units';

export const BOARD = { w: 75, d: 100 }, TURNS = 5, CHARGE = 13, STEP = 2.35;
/** La place de l'Ange : qui y a le plus de figurines à la fin de son tour marque des points. */
export const SHRINE = { r: 11, points: 25 };
export interface Squad { id: number; kind: Kind; side: Side; hp: number[]; size: number; x: number; z: number; face: number; moved: boolean; acted: boolean; /** place de chaque figurine par rapport au centre, quand le décor a déformé les rangs */ spots?: [number, number][]; /** tient la position jusqu'à son prochain tour */ hold?: boolean }
export interface Game { turn: number; side: Side; squads: Squad[]; over?: Side | 2; /** armée qui a joué en premier */ first: Side; /** points gagnés à la place de l'Ange */ held: [number, number]; /** grand pouvoir déjà utilisé, par camp */ used: [boolean, boolean]; /** l'armée de chaque camp */ armies: [ArmyId, ArmyId]; /** escouades qui ont entendu le Cri de guerre, jusqu'à la fin du tour */ rage?: number[] }
export interface Disc { x: number; z: number; r: number }
export interface Fight { ranged: boolean; dice: number[]; need: number; hits: number; back: number[]; backNeed: number; backHits: number; /** figurines perdues et blessées sans mourir, de chaque côté */ dead: number; hurt: number; backDead: number; backHurt: number; /** points de vie perdus */ lost: number; backLost: number; /** ce qui a aidé ou gêné l'attaque */ why: { base: string; dice: string[]; ease: string[]; hard: string[] } }
export interface Mend { dice: number[]; need: number; hits: number; /** figurines remises debout, et points de vie rendus en tout */ raised: number; given: number }

export const def = (s: Squad) => UNITS[s.kind];
export const alive = (s: Squad) => s.hp.length > 0;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Places dans l'escouade : [vers la droite, vers l'arrière], en quinconce. */
export function formation(n: number): [number, number][] {
  const w = n <= 3 ? n : n <= 6 ? 3 : n <= 8 ? 4 : 5, rows = Math.ceil(n / w), out: [number, number][] = [];
  for (let i = 0; i < n; i++) { const r = Math.floor(i / w), inRow = r === rows - 1 ? n - r * w : w; out.push([((i % w) - (inRow - 1) / 2) * STEP + (inRow === w && r % 2 ? 0.35 : 0), (r - (rows - 1) / 2) * STEP]); }
  return out;
}
export const radius = (n: number) => (n === 1 ? 1.2 : Math.max(...formation(n).map(([a, b]) => Math.hypot(a, b))) + 1.1);
export function place(s: Squad, i: number, n = s.hp.length) {
  if (s.spots?.length === n) return { x: s.x + s.spots[i][0], z: s.z + s.spots[i][1] };
  const [r, b] = formation(n)[i], c = Math.cos(s.face), k = Math.sin(s.face);
  return { x: s.x - r * c - b * k, z: s.z + r * k - b * c };
}
/** Le pion le plus avancé : celui du premier rang le plus proche du milieu. */
export function leader(n: number) {
  const f = formation(n), front = Math.min(...f.map(p => p[1]));
  return f.reduce((b, p, i) => (p[1] === front && (f[b][1] !== front || Math.abs(p[0]) < Math.abs(f[b][0])) ? i : b), 0);
}
export const ahead = (n: number) => -formation(n)[leader(n)][1];
export const gap = (a: Squad, b: Squad) => Math.hypot(a.x - b.x, a.z - b.z) - radius(a.hp.length) - radius(b.hp.length);

/** Écart permis à une figurine pour contourner le décor, et distance maximale à sa plus proche voisine. */
const SLACK = 2.4, BOND = 3.6;
/**
 * Comme sur une vraie table : chaque figurine prend sa place dans les rangs ; si une tombe ou un mur la gêne, elle se décale un peu,
 * sans s'éloigner de ses camarades. Rend la place de chacune, ou null si l'escouade ne tient pas là.
 */
function fitAt(s: Squad, px: number, pz: number, face: number, near: Disc[], crowd: { x: number; z: number }[]): [number, number][] | null {
  const n = s.hp.length, t: Squad = { ...s, x: px, z: pz, face, spots: undefined };
  const put: { x: number; z: number }[] = [];
  const open = (x: number, z: number) => Math.abs(x) < BOARD.w / 2 - 1 && Math.abs(z) < BOARD.d / 2 - 1 && !near.some(w => Math.hypot(x - w.x, z - w.z) < w.r + 0.55) && !put.some(p => Math.hypot(x - p.x, z - p.z) < 1.95) && !crowd.some(p => Math.hypot(x - p.x, z - p.z) < 2.6);
  const l = leader(n), order = s.hp.map((_, i) => i).sort((a, b) => (a === l ? -1 : b === l ? 1 : 0) || Math.hypot(place(t, a).x - place(t, l).x, place(t, a).z - place(t, l).z) - Math.hypot(place(t, b).x - place(t, l).x, place(t, b).z - place(t, l).z));
  const out: [number, number][] = Array(n);
  for (const i of order) {
    const q = place(t, i); let ok = false;
    for (let ring = 0; ring <= SLACK / 0.4 && !ok; ring++) for (let k = 0, m = ring ? ring * 6 : 1; k < m && !ok; k++) {
      const a = k / m * Math.PI * 2 + ring, x = q.x + Math.sin(a) * ring * 0.4, z = q.z + Math.cos(a) * ring * 0.4;
      if (open(x, z)) { put.push({ x, z }); out[i] = [x - px, z - pz]; ok = true; }
    }
    if (!ok) return null;
  }
  // personne ne reste isolé
  if (n > 1 && put.some(p => !put.some(o => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < BOND))) return null;
  return out;
}
/** Point le plus proche de (x, z) où l'escouade tient vraiment, avec la place de chaque figurine ; null si c'est impossible. */
export function settle(g: Game, s: Squad, x: number, z: number, walls: Disc[], max = def(s).move, face?: number) {
  const d = Math.hypot(x - s.x, z - s.z);
  if (d > max) { x = s.x + (x - s.x) * max / d; z = s.z + (z - s.z) * max / d; }
  // on s'éloigne en cercles du point demandé jusqu'à la première place libre
  // le décor et les figurines du voisinage, une fois pour toutes
  const r = radius(s.hp.length), zone = r + SLACK + 12, near = walls.filter(w => Math.hypot(w.x - x, w.z - z) < w.r + zone), crowd: { x: number; z: number }[] = [], others: Disc[] = [];
  for (const o of g.squads) if (o.id !== s.id && alive(o) && Math.hypot(o.x - x, o.z - z) < radius(o.hp.length) + zone) { o.hp.forEach((_, i) => crowd.push(place(o, i))); others.push({ x: o.x, z: o.z, r: radius(o.hp.length) + r - 1.2 }); }
  for (let ring = 0; ring <= 20; ring++) for (let k = 0, n = ring ? ring * 6 : 1; k < n; k++) {
    const a = k / n * Math.PI * 2, px = x + Math.sin(a) * ring * 0.5, pz = z + Math.cos(a) * ring * 0.5;
    if (Math.hypot(px - s.x, pz - s.z) > max + 0.05 || others.some(o => Math.hypot(px - o.x, pz - o.z) < o.r)) continue;
    const f = face ?? (Math.hypot(px - s.x, pz - s.z) > 0.6 ? Math.atan2(px - s.x, pz - s.z) : s.face), spots = fitAt(s, px, pz, f, near, crowd);
    if (spots) return { x: px, z: pz, face: f, spots };
  }
  return null;
}
/** Après des pertes ou des renforts, l'escouade resserre ses rangs sur place. */
export function regroup(g: Game, s: Squad) {
  if (!alive(s)) return;
  s.spots = undefined;
  const p = settle(g, s, s.x, s.z, relief, 6, s.face);
  if (p) Object.assign(s, p);
}

/** Le camp du bas (0) se déploie tel que décrit ; celui du haut (1), retourné. */
export const DEFAULT_ARMIES: [ArmyId, ArmyId] = ['vivants', 'morts'];
export function newGame(walls: Disc[], first: Side = 0, armies: [ArmyId, ArmyId] = DEFAULT_ARMIES): Game {
  const g: Game = { turn: 1, side: first, first, squads: [], held: [0, 0], used: [false, false], armies: [...armies] };
  relief = walls;
  for (const side of [0, 1] as Side[]) for (const [kind, n, x0, z0] of ARMIES[armies[side]].deploy) {
    const x = side ? -x0 : x0, z = side ? -z0 : z0, s: Squad = { id: g.squads.length, kind, side, hp: Array(n).fill(UNITS[kind].hp), size: n, x, z, face: side ? 0 : Math.PI, moved: false, acted: false };
    g.squads.push(s);
    if (!n) continue; // en réserve
    const p = settle(g, s, x, z, walls, 12, s.face);
    if (p) Object.assign(s, p);
  }
  return g;
}
export const armyName = (g: Game, side: Side) => ARMIES[g.armies[side]].name;

export const reachOf = (s: Squad) => def(s).range ?? CHARGE;
/** Ennemis que l'escouade peut attaquer depuis sa place. */
export const targets = (g: Game, s: Squad) => (s.acted || !alive(s) ? [] : g.squads.filter(o => alive(o) && o.side !== s.side && gap(s, o) <= reachOf(s)));
/** Au contact on se bat au corps à corps, même avec une arbalète. */
export const isRanged = (a: Squad, b: Squad) => !!def(a).range && gap(a, b) > 2;

/** Obstacles de la table : fixes, ils ne voyagent pas avec la partie. */
let relief: Disc[] = [];
/** 1 si la famille de a domine celle de b, -1 si elle la craint, 0 sinon. */
export const edge = (a: Squad, b: Squad) => (FAMILIES[def(a).family].beats === def(b).family ? 1 : FAMILIES[def(b).family].beats === def(a).family ? -1 : 0);
/** À couvert : la moitié de l'unité touche une ruine ou une tombe. Les héros et les lourds sont trop voyants pour se cacher. */
export function covered(s: Squad) {
  if (def(s).family === 'heros' || def(s).family === 'lourd') return false;
  return s.hp.filter((_, i) => { const p = place(s, i); return relief.some(w => Math.hypot(p.x - w.x, p.z - w.z) < w.r + 1.7); }).length * 2 >= s.hp.length;
}
export const led = (g: Game, s: Squad) => g.squads.some(o => o !== s && o.side === s.side && alive(o) && def(o).family === 'heros' && gap(o, s) < 8);
/** La troupe submerge l'ennemi quand elle est au moins trois fois plus nombreuse. */
const swarming = (a: Squad, b: Squad) => def(a).family === 'troupe' && a.hp.length >= 3 * b.hp.length;
export const diceOf = (s: Squad) => Math.min(12, s.hp.length * def(s).dice);
/** Combien de dés, quel score pour toucher, et pourquoi. */
export function odds(g: Game, a: Squad, b: Squad) {
  const ranged = isRanged(a, b), e = edge(a, b), dice: string[] = [], ease: string[] = [], hard: string[] = [];
  let n = diceOf(a), need = 4 + def(b).armour - def(a).force - e;
  const base = `${a.hp.length > 1 ? `${a.hp.length} figurines × ${def(a).dice} dés` : `${def(a).dice} dés`}`;
  if (led(g, a)) { const k = Math.min(2, a.hp.length); n += k; dice.push(`+${k} : un héros mène l’attaque`); }
  if (!ranged && swarming(a, b)) { const k = Math.min(3, a.hp.length); n += k; dice.push(`+${k} : trois fois plus nombreux, ils submergent l’ennemi`); }
  if (!ranged && g.rage?.includes(a.id)) { const k = Math.min(RAGE, a.hp.length); n += k; dice.push(`+${k} : le Cri de guerre les rend furieux`); }
  if (e > 0) ease.push(`${FAMILIES[def(a).family].many} bat ${FAMILIES[def(b).family].many}`.replace(/^(les .*) bat/, '$1 battent'));
  if (e < 0) hard.push(`${FAMILIES[def(a).family].many} craint ${FAMILIES[def(b).family].many}`.replace(/^(les .*) craint/, '$1 craignent'));
  if (ranged && def(a).family === 'tir' && !a.moved) { need--; ease.push('ils ont pris le temps de viser'); }
  if (ranged && covered(b)) { need++; hard.push('la cible est à couvert'); }
  if (b.hold) { need++; hard.push('la cible tient la position'); }
  return { ranged, n, base, need: clamp(need, 2, 6), dice, ease, hard };
}
/** Riposte au corps à corps : un peu plus de la moitié des dés, tous si l'unité tient la position. */
const reply = (a: Squad, b: Squad) => ({ n: b.hold ? diceOf(b) : Math.ceil(diceOf(b) * 0.6), need: clamp(4 + def(a).armour - def(b).force - edge(b, a), 2, 6) });

function wound(hp: number[], hits: number, dmg: number) {
  const h = hp.slice().sort((a, b) => a - b), max = Math.max(...hp); let dead = 0;
  for (let i = 0; i < hits && h.length; i++) { h[0] -= dmg; if (h[0] <= 0) { h.shift(); dead++; } }
  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  return { left: h, dead, lost: sum(hp) - sum(h), hurt: h.length && hits && h[0] < max && dead < hits ? 1 : 0 };
}
/** Calcule tout le combat d'avance ; l'écran ne fait ensuite que le raconter. */
export function fight(g: Game, a: Squad, b: Squad, rnd = Math.random, forced?: { dice?: number[]; back?: number[] }) {
  const die = () => 1 + Math.floor(rnd() * 6), o = odds(g, a, b), { ranged, need } = o, r = reply(a, b), backNeed = r.need;
  const dice = forced?.dice ?? Array.from({ length: o.n }, die), back = ranged ? [] : forced?.back ?? Array.from({ length: r.n }, die);
  const hits = dice.filter(v => v >= need).length, backHits = back.filter(v => v >= backNeed).length;
  const w = wound(b.hp, hits, def(a).damage), v = wound(a.hp, backHits, def(b).damage);
  const f: Fight = { ranged, dice, need, hits, back, backNeed, backHits, dead: w.dead, hurt: w.hurt, backDead: v.dead, backHurt: v.hurt, lost: w.lost, backLost: v.lost, why: o };
  return { f, left: w.left, backLeft: v.left };
}
/**
 * Ce que l'attaque change sur la table : les pertes, les rangs qui se resserrent, et au corps à corps
 * l'attaquant qui reste au contact (ou avance sur la place, s'il n'y a plus personne).
 */
export function applyFight(g: Game, a: Squad, t: Squad, r: ReturnType<typeof fight>) {
  const dx = t.x - a.x, dz = t.z - a.z, l = Math.hypot(dx, dz) || 1;
  t.hp = r.left;
  a.hp = r.backLeft;
  a.moved = a.acted = true;
  a.face = Math.atan2(dx, dz);
  if (!r.f.ranged) t.face = Math.atan2(-dx, -dz);
  regroup(g, t);
  if (!r.f.ranged && alive(a)) {
    const d = alive(t) ? Math.max(0, l - radius(a.hp.length) - radius(t.hp.length) - 0.5) : l * 0.8;
    const to = settle(g, a, a.x + dx / l * d, a.z + dz / l * d, relief, 60, a.face);
    if (to) Object.assign(a, to); else regroup(g, a);
  }
  checkOver(g);
}
/** Le soin rendu : les relevés reprennent leur place dans les rangs. */
export function applyMend(g: Game, a: Squad, t: Squad, left: number[]) {
  t.hp = left;
  a.moved = a.acted = true;
  a.face = Math.atan2(t.x - a.x, t.z - a.z);
  regroup(g, t);
}
const missing = (s: Squad) => s.size * def(s).hp - s.hp.reduce((a, b) => a + b, 0);
/** Alliés blessés ou diminués que l'unité peut soigner depuis sa place. */
export const mendable = (g: Game, s: Squad) => (s.acted || !alive(s) || !def(s).heal ? [] : g.squads.filter(o => o !== s && alive(o) && o.side === s.side && missing(o) > 0 && gap(s, o) <= reachOf(s)));
/** Chaque dé réussi rend un point de vie : d'abord aux blessés, puis il relève un compagnon tombé. */
export function mend(a: Squad, b: Squad, rnd = Math.random, forced?: number[]): { m: Mend; left: number[] } {
  const dice = forced ?? Array.from({ length: def(a).heal! }, () => 1 + Math.floor(rnd() * 6)), need = 4, hits = dice.filter(v => v >= need).length, hp = b.hp.slice(), full = def(b).hp;
  let given = 0, raised = 0;
  for (let i = 0; i < hits; i++) {
    const w = hp.findIndex(v => v < full);
    if (w >= 0) hp[w]++; else if (hp.length < b.size) { hp.push(1); raised++; } else break;
    given++;
  }
  return { m: { dice, need, hits, raised, given }, left: hp };
}
export function points(g: Game, side: Side) { // points d'armée détruits chez l'ennemi
  return g.squads.filter(s => s.side !== side).reduce((n, s) => n + (s.size - s.hp.length) * def(s).points, g.held[side]);
}
/** Camp qui a le plus de figurines sur la place de l'Ange ; null si personne ou à égalité. */
export function holder(g: Game): Side | null {
  const n = [0, 0];
  for (const s of g.squads) s.hp.forEach((_, i) => { const p = place(s, i); if (Math.hypot(p.x, p.z) < SHRINE.r) n[s.side]++; });
  return n[0] === n[1] ? null : n[0] > n[1] ? 0 : 1;
}
/** L'unité plante ses boucliers : c'est son action du tour. */
export const canHold = (s: Squad) => alive(s) && !s.acted && def(s).family === 'lourd';
export function hold(s: Squad) { s.hold = s.moved = s.acted = true; }
/** Les grands pouvoirs : un par armée, une fois par partie ; c'est l'action du lanceur pour ce tour. */
export const POWERS: Partial<Record<Kind, { name: string; verb: string; text: string }>> = {
  culte: { name: 'Invocation', verb: 'Invoquer', text: 'une fois par partie, Frère Silence fait surgir de terre une compagnie de 5 Relevés près de lui ; elle agit au tour suivant.' },
  chef: { name: 'Cri de guerre', verb: 'Hurler', text: 'une fois par partie, les alliés à moins de 24 cm du Grand-Croc lancent jusqu’à 3 dés de plus au corps à corps jusqu’à la fin du tour.' },
  peste: { name: 'Bénédiction', verb: 'Bénir', text: 'une fois par partie, chaque allié à moins de 24 cm du Médecin reçoit 3 dés de soin : chaque 4 ou plus rend 1 ♥ ou relève une figurine.' },
};
export const SUMMONED = 5;
const reserve = (g: Game, side: Side) => g.squads.find(o => o.side === side && o.size === 0);
export const canPower = (g: Game, s: Squad) => g.over === undefined && alive(s) && !s.acted && !g.used[s.side] && !!POWERS[s.kind] && (s.kind !== 'culte' || !!reserve(g, s.side));
/** La compagnie surgit entre le nécromancien et l'ennemi le plus proche ; null s'il n'y a pas la place. */
export function summon(g: Game, s: Squad): Squad | null {
  const r = reserve(g, s.side), foe = g.squads.filter(o => o.side !== s.side && alive(o)).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
  if (!r || !canPower(g, s)) return null;
  const face = foe ? Math.atan2(foe.x - s.x, foe.z - s.z) : s.face, hp = def(r).hp;
  Object.assign(r, { size: SUMMONED, hp: Array(SUMMONED).fill(hp), x: s.x + Math.sin(face) * 7, z: s.z + Math.cos(face) * 7, face, spots: undefined });
  const p = settle(g, r, r.x, r.z, relief, 14, face);
  if (!p) { Object.assign(r, { size: 0, hp: [] }); return null; }
  Object.assign(r, p, { moved: true, acted: true });
  s.moved = s.acted = true;
  s.face = face;
  g.used[s.side] = true;
  return r;
}
/** Portée de la Bénédiction, d'escouade à escouade. */
export const BLESS = 16;
export const blessable = (g: Game, s: Squad) => g.squads.filter(o => o !== s && o.side === s.side && alive(o) && gap(s, o) <= BLESS);
export const BLESS_DICE = 3, RAGE = 3;
/** Le Cri de guerre : les alliés proches frapperont plus fort jusqu'à la fin du tour. */
export function roar(g: Game, s: Squad) {
  if (!canPower(g, s)) return [];
  const near = blessable(g, s);
  g.rage = near.map(o => o.id);
  g.used[s.side] = true;
  s.moved = s.acted = true;
  return near;
}
/** Tous les alliés proches reçoivent leurs dés de soin ; rend, pour chacun, le soin obtenu. */
export function bless(g: Game, s: Squad, rnd = Math.random, forced?: number[][]) {
  if (!canPower(g, s)) return [];
  const out = blessable(g, s).filter(o => missing(o) > 0).map((o, i) => {
    const dice = forced?.[i] ?? Array.from({ length: BLESS_DICE }, () => 1 + Math.floor(rnd() * 6)), r = mend(s, o, rnd, dice);
    applyMend(g, s, o, r.left);
    return { squad: o, ...r };
  });
  g.used[s.side] = true;
  s.moved = s.acted = true;
  return out;
}
export function endTurn(g: Game) {
  const scored = holder(g) === g.side;
  g.rage = undefined;
  if (scored) g.held[g.side] += SHRINE.points;
  if (g.side !== g.first) g.turn++;
  g.side = (1 - g.side) as Side;
  for (const s of g.squads) { s.moved = s.acted = false; if (s.side === g.side) s.hold = false; }
  checkOver(g);
  return scored;
}
export function checkOver(g: Game) {
  const left = [0, 1].map(k => g.squads.some(s => s.side === k && alive(s)));
  if (!left[0] || !left[1]) g.over = left[0] ? 0 : left[1] ? 1 : 2;
  else if (g.turn > TURNS) { const a = points(g, 0), b = points(g, 1); g.over = a === b ? 2 : a > b ? 0 : 1; }
}
