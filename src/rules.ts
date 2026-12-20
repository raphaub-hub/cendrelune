// Les règles, sans aucun affichage : une partie est un simple objet, qu'on pourra envoyer d'un téléphone à l'autre.
import { DEPLOY, FAMILIES, UNITS, type Kind, type Side } from './units';

export const BOARD = { w: 75, d: 100 }, TURNS = 5, CHARGE = 13, STEP = 2.35;
/** La place de l'Ange : qui y a le plus de figurines à la fin de son tour marque des points. */
export const SHRINE = { r: 11, points: 25 };
export interface Squad { id: number; kind: Kind; side: Side; hp: number[]; size: number; x: number; z: number; face: number; moved: boolean; acted: boolean; /** tient la position jusqu'à son prochain tour */ hold?: boolean }
export interface Game { turn: number; side: Side; squads: Squad[]; over?: Side | 2; /** points gagnés à la place de l'Ange */ held: [number, number] }
export interface Disc { x: number; z: number; r: number }
export interface Fight { ranged: boolean; dice: number[]; need: number; hits: number; back: number[]; backNeed: number; backHits: number; /** figurines perdues et blessées sans mourir, de chaque côté */ dead: number; hurt: number; backDead: number; backHurt: number; /** points de vie perdus */ lost: number; backLost: number; /** ce qui a aidé ou gêné l'attaque */ why: { dice: string[]; ease: string[]; hard: string[] } }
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
  const [r, b] = formation(n)[i], c = Math.cos(s.face), k = Math.sin(s.face);
  return { x: s.x - r * c - b * k, z: s.z + r * k - b * c };
}
export const gap = (a: Squad, b: Squad) => Math.hypot(a.x - b.x, a.z - b.z) - radius(a.hp.length) - radius(b.hp.length);

/** Point le plus proche de (x, z) où l'escouade tient vraiment ; null si c'est impossible. */
export function settle(g: Game, s: Squad, x: number, z: number, walls: Disc[], max = def(s).move, face?: number) {
  const r = radius(s.hp.length), others = g.squads.filter(o => o !== s && alive(o)).map(o => ({ x: o.x, z: o.z, r: radius(o.hp.length) + 0.3 + r }));
  const free = (px: number, pz: number) => {
    if (others.some(o => Math.hypot(px - o.x, pz - o.z) < o.r)) return false;
    // les obstacles se jugent figurine par figurine : une escouade peut encadrer une tombe
    const t = { ...s, x: px, z: pz, face: face ?? (Math.hypot(px - s.x, pz - s.z) > 0.6 ? Math.atan2(px - s.x, pz - s.z) : s.face) };
    return s.hp.every((_, i) => { const p = place(t, i); return Math.abs(p.x) < BOARD.w / 2 - 1 && Math.abs(p.z) < BOARD.d / 2 - 1 && !walls.some(w => Math.hypot(p.x - w.x, p.z - w.z) < w.r + 0.55); });
  };
  const d = Math.hypot(x - s.x, z - s.z);
  if (d > max) { x = s.x + (x - s.x) * max / d; z = s.z + (z - s.z) * max / d; }
  // on s'éloigne en cercles du point demandé jusqu'à la première place libre
  for (let ring = 0; ring <= 24; ring++) for (let k = 0, n = ring ? ring * 6 : 1; k < n; k++) {
    const a = k / n * Math.PI * 2, px = x + Math.sin(a) * ring * 0.4, pz = z + Math.cos(a) * ring * 0.4;
    if (Math.hypot(px - s.x, pz - s.z) <= max + 0.05 && free(px, pz)) return { x: px, z: pz };
  }
  return null;
}

export function newGame(walls: Disc[]): Game {
  const g: Game = { turn: 1, side: 0, squads: [], held: [0, 0] };
  relief = walls;
  DEPLOY.forEach(([kind, n, x, z], id) => {
    const u = UNITS[kind], s: Squad = { id, kind, side: u.side, hp: Array(n).fill(u.hp), size: n, x, z, face: u.side ? 0 : Math.PI, moved: false, acted: false };
    g.squads.push(s);
    const p = settle(g, s, x, z, walls, 12, s.face);
    if (p) { s.x = p.x; s.z = p.z; }
  });
  return g;
}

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
const swarming = (g: Game, a: Squad, b: Squad) => def(a).family === 'troupe' && g.squads.some(o => o.id !== a.id && o.side === a.side && alive(o) && gap(o, b) < 3);
export const diceOf = (s: Squad) => Math.min(12, s.hp.length * def(s).dice);
/** Combien de dés, quel score pour toucher, et pourquoi. */
export function odds(g: Game, a: Squad, b: Squad) {
  const ranged = isRanged(a, b), e = edge(a, b), dice: string[] = [], ease: string[] = [], hard: string[] = [];
  let n = diceOf(a), need = 4 + def(b).armour - def(a).force - e;
  if (led(g, a)) { n += 2; dice.push('un héros mène l’attaque'); }
  if (!ranged && swarming(g, a, b)) { n += 3; dice.push('l’ennemi est submergé'); }
  if (e > 0) ease.push(`${FAMILIES[def(a).family].many} bat ${FAMILIES[def(b).family].many}`.replace(/^(les .*) bat/, '$1 battent'));
  if (e < 0) hard.push(`${FAMILIES[def(a).family].many} craint ${FAMILIES[def(b).family].many}`.replace(/^(les .*) craint/, '$1 craignent'));
  if (ranged && def(a).family === 'tir' && !a.moved) { need--; ease.push('ils ont pris le temps de viser'); }
  if (ranged && covered(b)) { need++; hard.push('la cible est à couvert'); }
  if (b.hold) { need++; hard.push('la cible tient la position'); }
  return { ranged, n, need: clamp(need, 2, 6), dice, ease, hard };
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
export function endTurn(g: Game) {
  const scored = holder(g) === g.side;
  if (scored) g.held[g.side] += SHRINE.points;
  if (g.side === 1) g.turn++;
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
