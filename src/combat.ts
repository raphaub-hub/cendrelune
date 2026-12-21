// La mise en scène des combats d'escouades. Les dés ont déjà tout décidé : on répartit les combattants en duels,
// chacun parfois à plusieurs contre un, et chaque duel joue son propre échange de coups jusqu'au résultat prévu.
import * as THREE from 'three';
import type { Rig } from './camera';
import type { Dice } from './dice';
import type { Fx } from './fx';
import { TRAY, type World } from './world';
import { clock, ease, easeOut, tween, until, wait } from './clock';
import { background, play } from './sound';
import { arc, type Magic } from './magic';
import { turn, type Fighter } from './fighter';
import { BOARD, def, type Fight, type Mend, type Squad } from './rules';
import { ARMIES } from './units';


/** Écran de résultat : un titre, au plus une ligne et des pastilles, et l'explication derrière un « ? ». */
export interface Result { title: string; sub?: string; chips?: { side: 0 | 1; text: string }[]; help: string }

export interface Stage {
  rig: Rig; dice: Dice; fx: Fx; world: World;
  magic: Magic;
  /** Affiche un résultat le temps de le lire ; un appui l'abrège, le « ? » le retient. */
  result(r: Result, seconds: number): Promise<void>;
  banner(t: string, sub?: string): void; fade(on: boolean): void; flash(k: number): void;
  /** Donne vie à une escouade : ses figurines quittent leurs socles. */
  wake(s: Squad): Fighter[];
  /** Cache les autres escouades trop proches de l'action. */
  bystanders(near: THREE.Vector3, r: number): void;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), at = (p: THREE.Vector3, y: number) => V(p.x, y, p.z);
const R = (a: number, b: number) => a + Math.random() * (b - a), pick = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const mean = (l: Fighter[]) => l.reduce((v, f) => v.add(f.pos), V()).divideScalar(l.length || 1);

const some = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`;
/** 1. Les dés, dans leur plateau. */
async function cast(s: Stage, groups: { values: number[]; side: 0 | 1; need: number }[], r: Result, good: boolean) {
  const p = s.rig.portrait, c = V(TRAY.x, TRAY.y, TRAY.z);
  s.fade(true); await wait(0.22);
  s.world.focusShadow(TRAY.x, TRAY.z, 11);
  s.rig.shot(V(c.x, p ? 33 : 18, c.z + (p ? 13 : 8)), V(c.x, 0, c.z + (p ? 0.5 : 0.8)), 42, { cut: true, range: 40 });
  s.rig.toPos.y -= 1.5;
  s.fade(false);
  await s.dice.roll(groups, TRAY);
  await wait(0.15);
  if (good) play('tambour');
  void s.dice.highlight();
  await s.result(r, 3.2);
  s.fade(true); await wait(0.24);
  s.dice.clear();
}
export function throwDice(s: Stage, A: Squad, D: Squad, f: Fight) {
  const miss = f.dice.length - f.hits, groups = [{ values: f.dice, side: A.side, need: f.need }];
  if (f.back.length) groups.push({ values: f.back, side: D.side, need: f.backNeed });
  return cast(s, groups, {
    title: f.hits ? `${some(f.hits, 'touche')}${miss ? ` et ${some(miss, 'parade')}` : ''} !` : 'Tout est paré !',
    sub: f.back.length ? `Riposte : ${f.backHits ? some(f.backHits, 'touche') : 'aucune touche'}` : undefined,
help: `Chaque dé est un coup : ici il faut ${f.need} ou plus pour toucher.${f.why.ease.length ? ` ▲ Plus facile : ${f.why.ease.join(', ')}.` : ''}${f.why.hard.length ? ` ▼ Plus dur : ${f.why.hard.join(', ')}.` : ''}${f.dice.length > 1 ? ` ${f.dice.length} dés : ${f.why.base}${f.why.dice.length ? ', ' + f.why.dice.join(', ') : ''}.` : ''}${f.back.length ? ` Les ${f.back.length} dés de l’autre couleur sont la riposte de l’ennemi, en même temps : lui a besoin de ${f.backNeed} ou plus.` : ' De loin, pas de riposte.'}`,
  }, f.hits > 0);
}
export function mendDice(s: Stage, A: Squad, m: Mend) {
  return cast(s, [{ values: m.dice, side: A.side, need: m.need }], { title: m.hits ? `${some(m.hits, 'soin')} !` : 'Le soin échoue…', help: `Chaque dé de ${m.need} ou plus rend un point de vie : d’abord aux blessés, puis pour relever un compagnon tombé.` }, m.hits > 0);
}

/** La voix de chacun : cris d'hommes, râles d'outre-tombe, ou cliquetis d'os. */
function voice(f: Fighter, dead: boolean) {
  if (f.def.bones) play('os', dead ? 1 : 0.5);
  else if (ARMIES[f.def.army].voice === 'rale') play('rale', dead ? 1 : 0.55);
  else play(dead ? 'mort' : 'homme');
}

type Res = 'parry' | 'hurt' | 'dead';
interface Duel { a: Fighter[]; d: Fighter[]; c: THREE.Vector3; axis: THREE.Vector3; doomA: Fighter[]; doomD: Fighter[]; hurtA: Fighter[]; hurtD: Fighter[]; climax: number }
const standing = (l: Fighter[]) => l.filter(f => !f.down);

// ---------------------------------------------------------------- Un échange de coups
/** Une pose de défense au hasard, jamais deux fois la même de suite. */
function fresh(f: Fighter, l: string[]) { const c = pick(l.filter(x => x !== f.last)) ?? l[0]; f.last = c; return c; }
/** Le défenseur réagit un peu avant l'impact : bouclier, lame en travers, tête baissée ou roulade. Rend vrai si le coup frappe dans le vide. */
function defend(f: Fighter, from: Fighter, d: THREE.Vector3): boolean {
  f.lookAt(from.pos);
  const how = fresh(f, f.def.defend === 'shield' ? ['leve', 'leve', 'cede', 'pousse', 'baisse'] : f.def.defend === 'parry' ? ['lame', 'lame', 'baisse', ...(f.def.family === 'heros' ? ['roule'] : [])] : ['baisse', 'cote', 'roule']);
  if (how === 'leve') f.play('Idle_Shield_Loop', { once: true, fade: 0.1, speed: 1.4 });
  else if (how === 'cede') f.play('Idle_Shield_Break', { once: true, fade: 0.08, speed: 1.1 });
  else if (how === 'pousse') f.play('Shield_OneShot', { once: true, fade: 0.08, speed: 1.2 });
  else if (how === 'lame') f.play('Sword_Block', { once: true, fade: 0.08, speed: 1.4, at: 0.05 });
  else if (how === 'baisse') { f.play('Crouch_Idle_Loop', { fade: 0.09 }); return true; } // la lame siffle au-dessus de sa tête
  else {
    const o = f.pos.clone(), roll = how === 'roule', side = turn(d, (Math.random() < 0.5 ? 1 : -1) * (roll ? 1.35 : 1.1)).multiplyScalar(roll ? 2.1 : 0.55);
    if (!roll) { f.play('Crouch_Idle_Loop', { fade: 0.1 }); void tween(0.2, k => f.pos.copy(o).addScaledVector(side, ease(k))).then(() => tween(0.45, k => f.pos.copy(o).addScaledVector(side, 1 - ease(k)))); return true; }
    f.busy++;
    f.lookAt(o.clone().add(side), true);
    f.play('Roll', { once: true, fade: 0.07, speed: 1.7, at: 0.1 });
    void tween(0.62, k => f.pos.copy(o).addScaledVector(side, easeOut(k))).then(async () => { f.lookAt(from.pos); await wait(0.16); f.busy--; if (!f.down && !f.busy) f.guard(0.2); });
    return true;
  }
  return false;
}
/** Enchaînement de trois coups : le défenseur recule pas à pas, le dernier l'ébranle. */
/** L'adversaire n'est plus là pour recevoir le coup : mort, ou renversé par un autre. */
const gone = (x: Fighter) => x.down || x.floored;
async function combo(s: Stage, by: Fighter, to: Fighter) {
  if (gone(to) || gone(by)) return;
  by.busy++; to.busy++; by.last = 'combo';
  by.lookAt(to.pos); to.lookAt(by.pos);
  const d = at(to.pos, 0).sub(at(by.pos, 0)).normalize(), speed = 1.15, shield = to.def.defend === 'shield';
  by.play('Sword_Regular_Combo', { once: true, fade: 0.1, speed });
  let t = 0;
  for (const [i, hit] of [0.25, 0.73, 1.61].entries()) {
    const gap = hit / speed - t; t = hit / speed;
    const o = by.pos.clone(), want = at(to.pos, 0).addScaledVector(d, -by.def.reach * 0.92);
    void tween(Math.min(gap, 0.3), k => by.pos.lerpVectors(o, want, ease(k)));
    await wait(gap - 0.12);
    if (gone(to) || gone(by)) { if (!by.down) by.guard(0.2); break; } // un autre l'a abattu entre-temps : on arrête la série
    play('souffle');
    to.play(i === 2 && shield ? 'Idle_Shield_Break' : shield ? 'Idle_Shield_Loop' : 'Sword_Block', { once: true, fade: 0.07, speed: 1.4 });
    await wait(0.12);
    play(shield ? 'bouclier' : 'epee'); s.fx.sparks(at(to.pos, 1.35).addScaledVector(d, -0.5), d.clone().negate(), i === 2 ? 24 : 12, '#ffd9a0', 0.6);
    to.knock(d, i === 2 ? 0.6 : 0.2);
    const b = to.pos.clone(), l = i === 2 ? 0.6 : 0.4;
    void tween(0.22, k => to.pos.copy(b).addScaledVector(d, l * easeOut(k)));
  }
  await wait(0.35);
  by.busy--; to.busy--;
  for (const x of [by, to]) if (!x.down && !x.busy) x.guard(0.3);
}
/** Lames bloquées : ils poussent l'un contre l'autre, puis se repoussent. */
async function clinch(s: Stage, by: Fighter, to: Fighter) {
  if (gone(to) || gone(by)) return;
  by.busy++; to.busy++; by.last = to.last = 'bloque';
  by.lookAt(to.pos); to.lookAt(by.pos);
  const d = at(to.pos, 0).sub(at(by.pos, 0)).normalize(), m = by.pos.clone().lerp(to.pos, 0.5).setY(0), a0 = by.pos.clone(), b0 = to.pos.clone(), near = 0.72;
  by.play('Sword_Block', { once: true, fade: 0.12, speed: 0.7 }); to.play('Sword_Block', { once: true, fade: 0.12, speed: 0.7 });
  await tween(0.22, k => { by.pos.lerpVectors(a0, m.clone().addScaledVector(d, -near), ease(k)); to.pos.lerpVectors(b0, m.clone().addScaledVector(d, near), ease(k)); });
  play('epee');
  const p = at(m, 1.55); let n = 0;
  await tween(0.75, k => {
    const w = Math.sin(k * 15) * 0.09;
    by.pos.copy(m).addScaledVector(d, w - near); to.pos.copy(m).addScaledVector(d, w + near);
    if (k > n * 0.16) { n++; s.fx.sparks(p, V(0, 0.6, 0), 5, '#ffd9a0', 0.35); }
  });
  play('epee'); s.fx.sparks(p, V(0, 1, 0), 20, '#ffd9a0', 0.7);
  by.knock(d, -0.35); to.knock(d, 0.35);
  const a1 = by.pos.clone(), b1 = to.pos.clone();
  await tween(0.25, k => { by.pos.copy(a1).addScaledVector(d, -0.5 * easeOut(k)); to.pos.copy(b1).addScaledVector(d, 0.5 * easeOut(k)); });
  by.busy--; to.busy--;
  for (const x of [by, to]) if (!x.down && !x.busy) x.guard(0.25);
}
async function strike(s: Stage, by: Fighter, to: Fighter, res: Res, big = false) {
  if (to.down || by.down || (res === 'parry' && gone(to))) return;
  // un coup de bouclier ou de pommeau bouscule, il ne tue pas ; le coup de grâce est toujours ample
  const all = by.def.strikes.filter(([c, t]) => (res !== 'dead' || !/Shield|Hook/.test(c)) && (!big || t > 0.3)), fresh_ = all.filter(([c]) => c !== by.last);
  const d = at(to.pos, 0).sub(at(by.pos, 0)).normalize(), [clip, t, from] = pick(fresh_.length ? fresh_ : all.length ? all : by.def.strikes), dash = clip === 'Sword_Dash_RM', bash = clip === 'Shield_Dash_RM';
  by.last = clip;
  const speed = R(0.92, 1.08), hit = t / speed, lead = Math.min(hit, 0.16);
  by.busy++; to.busy++;
  by.lookAt(to.pos);
  const o = by.pos.clone(), want = at(to.pos, 0).addScaledVector(d, -by.def.reach * 0.92); // il entre dans la distance
  by.play(clip, { once: from === undefined, fade: 0.1, speed, at: from });
  void tween(hit, k => { by.pos.lerpVectors(o, want, ease(k)); if (dash) by.pos.addScaledVector(d, -Math.sin(k * Math.PI) * 0.9); }); // la fente prend de l'élan
  if (Math.random() < 0.7) play('souffle');
  await wait(hit - lead);
  let missed = false;
  if (res === 'parry' && gone(to)) missed = true; // il est tombé sous un autre coup : la lame passe dans le vide
  else if (res === 'parry') missed = defend(to, by, d); else to.lookAt(by.pos);
  await wait(lead);
  const p = at(to.pos, 1.35).addScaledVector(d, -0.5);
  if (res === 'parry' || to.down) {
    if (missed || to.down) play('souffle');
    else { to.knock(d, bash ? 0.45 : 0.16); by.knock(d, -0.1); play(to.def.defend === 'shield' || bash ? 'bouclier' : 'epee'); s.fx.sparks(p, d.clone().negate(), 12, '#ffd9a0', 0.5); }
  } else {
    play('touche');
    s.fx.sparks(p, d, res === 'dead' ? 26 : 16, ARMIES[to.def.army].spark, 0.6);
    s.fx.puff(to.pos, 4, ARMIES[to.def.army].dust);
    if (res === 'dead') die(s, to, d);
    else {
      voice(to, false);
      if (to.def.family === 'heros' || (!to.steady && Math.random() < 0.6)) void topple(s, to, d);
      else {
        to.play(pick(['Hit_Chest', 'Hit_Head']), { once: true, fade: 0.05, speed: 0.95 });
        to.knock(d, 0.75);
        const b = to.pos.clone();
        void tween(0.3, k => to.pos.copy(b).addScaledVector(d, 0.45 * ease(k)));
      }
    }
  }
  await wait(0.26);
  // la lame revient en garde
  const rec = clip + '_Rec';
  if (!by.down) { if (by.has(rec)) by.play(rec, { once: true, fade: 0.12, speed: 1.3 }); else if (by.clip === clip && (t < 0.6 || from !== undefined)) by.guard(0.3); }
  void wait(0.42).then(() => { by.busy--; to.busy--; if (!by.down && !by.busy) by.guard(0.25); if (!to.down && !to.busy) to.guard(0.25); });
  await wait(R(0, 0.08));
}
/** Renversé par le choc : il tombe sur le dos, encaisse, roule sur le côté, prend appui sur un genou et se redresse. */
async function topple(s: Stage, x: Fighter, d: THREE.Vector3, push = 0.6) {
  x.floored = true; x.busy++;
  const o = x.pos.clone();
  x.play('Hit_Knockback', { once: true, fade: 0.05 });
  void tween(0.45, k => x.pos.copy(o).addScaledVector(d, push * easeOut(k)));
  void wait(0.38).then(() => { play('chute'); s.fx.puff(x.pos, 9, '#8d8071'); });
  await wait(0.83);
  await rise(x);
}
/** Il marche sur son adversaire à terre, l'arme prête. */
async function stalk(by: Fighter, to: Fighter) {
  if (by.down || by.busy) return;
  const o = by.pos.clone(), d = at(to.pos, 0).sub(at(o, 0)), want = at(to.pos, 0).addScaledVector(d.clone().normalize(), -by.def.reach * 1.25), l = o.distanceTo(want);
  if (l < 0.5 || d.length() < by.def.reach * 1.25) return;
  by.busy++; by.lookAt(to.pos);
  by.play('Walk_Loop', { fade: 0.2, speed: 1.1 });
  await tween(l / 2.2, k => by.pos.lerpVectors(o, want, k));
  by.busy--;
  if (!by.down && !by.busy) by.guard(0.25);
}
async function rise(x: Fighter) {
  await wait(R(0.25, 0.45));
  if (!x.down) { x.play('LayToIdle', { once: true, fade: 0.22, speed: 1.08 }); await wait(1.38); }
  x.floored = false; x.busy--;
  if (!x.busy) x.guard(0.35);
}
function die(s: Stage, f: Fighter, d: THREE.Vector3) {
  if (f.down) return;
  f.down = true;
  f.play('Death01', { once: true, fade: 0.07, speed: R(1.05, 1.35) });
  f.knock(d, 0.5);
  const o = f.pos.clone(), l = R(0.5, 1.1);
  void tween(0.5, k => f.pos.copy(o).addScaledVector(d, l * ease(k)));
  void wait(0.75).then(() => s.fx.puff(f.pos, 7, '#8d8071'));
  // l'âme s'échappe
  void wait(0.9).then(() => s.fx.motes(at(f.pos, 0.3), 12, ARMIES[f.def.army].glow, 0.6));
  voice(f, true);
}

// ---------------------------------------------------------------- Répartition en duels
function arrange(A: Fighter[], D: Fighter[], f: Fight, dir: THREE.Vector3): { duels: Duel[]; cheer: Fighter[] } {
  const K = Math.min(A.length, D.length, 10), right = turn(dir, -Math.PI / 2), lat = (x: Fighter) => x.pos.dot(right), few = K <= 2;
  const front = (l: Fighter[], k: number) => l.slice().sort((x, y) => k * (x.pos.dot(dir) - y.pos.dot(dir)));
  const mainA = front(A, -1).slice(0, K).sort((x, y) => lat(x) - lat(y)), mainD = front(D, 1).slice(0, K);
  const more = [...A, ...D].filter(x => !mainA.includes(x) && !mainD.includes(x));
  // une mêlée, pas une ligne : elle garde la forme de l'escouade attaquée, en plus aéré, et chacun s'avance de deux ou trois pas au-devant de l'assaut
  const d0 = mean(mainD), reach = Math.max(...A.map(x => x.def.reach));
  const duels: Duel[] = mainD.map(d => {
    const rel = d.pos.clone().sub(d0), j = few ? 0 : 0.4, axis = turn(dir, few ? 0 : R(-0.45, 0.45));
    const slot = at(d0, 0).addScaledVector(right, rel.dot(right) * 1.7 + R(-j, j)).addScaledVector(dir, rel.dot(dir) * 1.4 - 1.8 + R(-j, j));
    slot.x = THREE.MathUtils.clamp(slot.x, 3.5 - BOARD.w / 2, BOARD.w / 2 - 3.5);
    slot.z = THREE.MathUtils.clamp(slot.z, 3.5 - BOARD.d / 2, BOARD.d / 2 - 3.5);
    const c = slot.addScaledVector(axis, -(Math.max(reach, d.def.reach) / 2 + 0.05));
    return { a: [], d: [d], c, axis, doomA: [], doomD: [], hurtA: [], hurtD: [], climax: 0 };
  });
  // chaque attaquant prend l'adversaire le plus en face de lui, pour que les courses ne se croisent pas
  duels.slice().sort((x, y) => x.c.dot(right) - y.c.dot(right)).forEach((u, i) => u.a.push(mainA[i]));
  // les autres viennent prendre l'ennemi en tenaille, jusqu'à 3 de plus (6 contre une figurine seule)
  const cheer: Fighter[] = [], cap = few ? 6 : 3;
  for (const x of more) {
    const mine = (u: Duel) => (A.includes(x) ? u.a : u.d);
    const u = duels.slice().sort((p, q) => mine(p).length - mine(q).length || p.c.distanceTo(x.pos) - q.c.distanceTo(x.pos))[0];
    if (mine(u).length <= cap) mine(u).push(x); else cheer.push(x);
  }
  // qui tombe, qui est blessé : une victime par duel avant d'en donner une deuxième, et d'abord là où l'ennemi est en surnombre
  const taken = (u: Duel) => [...u.doomA, ...u.doomD, ...u.hurtA, ...u.hurtD];
  const share = (n: number, list: (u: Duel) => Fighter[], out: (u: Duel) => Fighter[], against: (u: Duel) => Fighter[]) => {
    for (let i = 0; i < n; i++) {
      const u = duels.filter(q => list(q).some(x => !taken(q).includes(x))).sort((p, q) => taken(p).length - taken(q).length || against(q).length - against(p).length || Math.random() - 0.5)[0];
      if (!u) return;
      out(u).push(list(u).slice().reverse().find(x => !taken(u).includes(x))!);
    }
  };
  share(f.dead, u => u.d, u => u.doomD, u => u.a);
  share(f.backDead, u => u.a, u => u.doomA, u => u.d);
  share(f.hurt, u => u.d, u => u.hurtD, u => u.a);
  share(f.backHurt, u => u.a, u => u.hurtA, u => u.d);
  // les moments forts s'enchaînent au lieu de tomber tous ensemble
  let t = few ? 2.6 : 1.6;
  for (const u of duels.slice().sort(() => Math.random() - 0.5)) { u.climax = t + R(0, 0.2); if (taken(u).length) t += few ? 0 : 0.38; }
  return { duels, cheer };
}
/** Places autour de l'adversaire : de face, puis sur les flancs, puis dans le dos. */
const FLANKS = [0, 1.25, -1.25, 2.3, -2.3, 3.05, 0.62, -0.62];
function slots(u: Duel) {
  const out = new Map<Fighter, THREE.Vector3>(), A = u.a[0], D = u.d[0], half = Math.max(A.def.reach, D.def.reach) / 2 + 0.05;
  const pa = u.c.clone().addScaledVector(u.axis, -half), pd = u.c.clone().addScaledVector(u.axis, half);
  out.set(A, pa);
  out.set(D, pd);
  u.a.slice(1).forEach((x, i) => out.set(x, pd.clone().addScaledVector(turn(u.axis, FLANKS[i + 1]), -x.def.reach - 0.15)));
  u.d.slice(1).forEach((x, i) => out.set(x, pa.clone().addScaledVector(turn(u.axis, FLANKS[i + 1]), x.def.reach + 0.15)));
  return out;
}
async function run(f: Fighter, to: THREE.Vector3, delay: number, time: number, clip: string, s: Stage, face: THREE.Vector3, loud = false) {
  await wait(delay);
  const from = f.pos.clone(), len = from.distanceTo(to), dur = Math.max(0.35, time - delay);
  if (len < 0.3) { f.lookAt(face); await wait(dur); return; }
  f.lookAt(to);
  f.play(clip, { fade: 0.14, at: R(0, 0.5), speed: THREE.MathUtils.clamp(len / dur / (clip === 'Sprint_Loop' ? 7 : 4.6), 0.7, 1.6) });
  const bend = turn(to.clone().sub(from).normalize(), Math.PI / 2).multiplyScalar(R(-0.35, 0.35) * Math.min(1, len / 8));
  let n = 0;
  await tween(dur, k => {
    f.pos.lerpVectors(from, to, k).addScaledVector(bend, Math.sin(k * Math.PI));
    f.pos.y = 0;
    if (k * dur > n * 0.3) { n++; if (loud) { play('pas', 1.5); s.fx.puff(f.pos, 1); } }
  });
  f.lookAt(face);
  if (f.clip === clip && !f.down && !f.floored) f.guard(0.2);
}

/** Le défenseur attend l'assaut : garde levée face à l'ennemi, il fait au plus quelques pas vers sa place, sans jamais tourner le dos. */
async function brace(x: Fighter, to: THREE.Vector3, enemy: THREE.Vector3, time: number) {
  await wait(time * 0.45 + R(0, 0.12));
  const from = x.pos.clone(), len = from.distanceTo(to), d = to.clone().sub(from).normalize();
  x.lookAt(enemy);
  if (len > 0.4) {
    const fwd = V(Math.sin(x.face), 0, Math.cos(x.face)).dot(d) > 0.5;
    if (fwd) { x.lookAt(to); x.play('Jog_Fwd_Loop', { fade: 0.15, speed: 0.9 }); } else x.play('Walk_Loop', { fade: 0.15, speed: 1.2 });
    await tween(time * 0.5, k => { x.pos.lerpVectors(from, to, ease(k)); if (!fwd) x.lookAt(enemy); });
  } else await wait(time * 0.5);
  x.lookAt(enemy);
  x.guard(0.15);
}
/** Un duel complet, jusqu'à son dénouement. */
async function duel(s: Stage, u: Duel, start: number, end: number, spare: (x: Fighter) => Fighter | undefined) {
  await wait(R(0, 0.12));
  const foes = (x: Fighter) => standing(u.a.includes(x) ? u.d : u.a), fated = [...u.doomD, ...u.doomA];
  let turnA = true;
  // premiers échanges : on se jauge, on pare
  const spar = async (limit: number, second = false) => {
    while (clock.time < limit) {
      if (!standing(u.a).length || !standing(u.d).length) return;
      const ready = (l: Fighter[]) => { const r = standing(l).filter(x => !x.floored), idle = r.filter(x => !x.busy); return idle.length ? idle : second ? [] : r; };
      const me = ready(turnA ? u.a : u.d), you = ready(turnA ? u.d : u.a);
      if (me.length && you.length) {
        const x = pick(me), y = pick(you), left = limit - clock.time, r = Math.random(), blades = y.def.defend !== 'dodge' && x.def.defend !== 'dodge' && !x.busy && !y.busy;
        if (blades && left > 1.9 && r < (x.def.family === 'heros' ? 0.45 : 0.16)) await combo(s, x, y);
        else if (blades && left > 1.3 && r > 0.82) await clinch(s, x, y);
        else await strike(s, x, y, 'parry');
      } else await wait(0.1);
      turnA = !turnA || Math.random() < 0.3;
      await wait(R(0, 0.1));
    }
  };
  // à plusieurs, deux échanges se croisent : personne n'attend son tour les bras ballants
  const crowd = u.a.length + u.d.length >= 4;
  if (crowd) void wait(0.35).then(() => spar(start + u.climax - 0.5, true));
  const up = async (...l: Fighter[]) => { while (l.some(x => x.floored)) await wait(0.05); };
  await spar(start + u.climax - 0.6);
  await until(start + u.climax);
  for (const x of [...u.hurtA, ...u.hurtD]) { const l = foes(x).filter(y => !y.floored); await up(x); if (l.length) { const by = pick(l); x.steady = fated.length > 0; await strike(s, by, x, 'hurt'); if (x.floored) void wait(0.3).then(() => stalk(by, x)); } }
  const doomed = fated.slice();
  while (doomed.length) {
    // on prend la première victime qu'on peut frapper sans laisser une autre victime sans adversaire
    const killers = (y: Fighter, but?: Fighter) => foes(y).filter(z => z !== but);
    let i = doomed.findIndex(x => killers(x).length && doomed.every(y => y === x || killers(y, x).length));
    if (i < 0) i = doomed.findIndex(x => killers(x).length);
    if (i < 0) i = 0;
    const x = doomed.splice(i, 1)[0], l = foes(x).filter(y => !y.floored);
    let by: Fighter | undefined = l.find(y => !doomed.includes(y)) ?? l[0] ?? foes(x)[0];
    if (!by) { // plus personne en face : un camarade d'un autre duel vient porter le coup
      by = spare(x);
      if (!by) { die(s, x, turn(u.axis, R(0, 6))); continue; }
      by.busy++;
      const to = at(x.pos, 0).addScaledVector(at(by.pos, 0).sub(at(x.pos, 0)).normalize(), by.def.reach * 0.95);
      await run(by, to, 0, THREE.MathUtils.clamp(by.pos.distanceTo(to) / 7, 0.5, 1.6), 'Sprint_Loop', s, x.pos);
      by.busy--;
    }
    await up(x, by);
    if (doomed.includes(by) && killers(by).length === 1) { // ils se tuent l'un l'autre : le coup mortel, la riposte du mourant, puis il s'effondre
      doomed.splice(doomed.indexOf(by), 1);
      x.steady = true;
      await strike(s, by, x, 'hurt');
      const k = at(by.pos, 0).sub(at(x.pos, 0)).normalize();
      await strike(s, x, by, 'dead', true);
      die(s, x, k.negate());
    } else await strike(s, by, x, 'dead', doomed.length === 0);
  }
  if (standing(u.a).length && standing(u.d).length) { if (crowd) void spar(end, true); await spar(end); await up(...standing(u.a), ...standing(u.d)); }
  else for (const x of [...standing(u.a), ...standing(u.d)]) if (!x.busy) x.guard();
}

// ---------------------------------------------------------------- Caméra
/** Cherche l'angle d'où personne ne bouche la vue. */
function shoot(s: Stage, all: Fighter[], subject: Fighter[], focus: THREE.Vector3, base: THREE.Vector3, angles: number[], dist: number, y: number, look: number, fov: number, o: Parameters<Rig['shot']>[3] = {}) {
  const near = V(), line = new THREE.Line3();
  const best = angles.map((a, i) => {
    const pos = at(focus, 0).addScaledVector(turn(base, a), dist);
    line.set(pos, at(focus, 0));
    let bad = i * 0.15 + (Math.abs(pos.x) > BOARD.w / 2 + 4 || Math.abs(pos.z) > BOARD.d / 2 + 4 ? 1 : 0);
    for (const f of all) if (!subject.includes(f) && f.group.visible) {
      line.closestPointToPoint(f.pos, true, near);
      const depth = near.distanceTo(pos) / dist;
      if (near.distanceTo(f.pos) < 0.5 + depth * 1.1) bad += f.down ? 0.2 : 1.6 - depth;
    }
    return { pos, bad };
  }).sort((a, b) => a.bad - b.bad)[0];
  s.world.clear(best.pos, focus, 1);
  s.rig.shot(at(best.pos, y), at(focus, look), fov, o);
}
const fitWidth = (s: Stage, w: number, fov: number) => Math.max(7, (w / 2 + 1.6) / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.min(1.5, s.rig.cam.aspect)));

// ---------------------------------------------------------------- 2. La mêlée
export async function melee(s: Stage, A: Squad, D: Squad, f: Fight) {
  const fa = s.wake(A), fd = s.wake(D), all = [...fa, ...fd], p = s.rig.portrait, a0 = mean(fa), d0 = mean(fd);
  const dir = at(d0, 0).sub(at(a0, 0)).normalize(), across = turn(dir, Math.PI / 2), solo = all.length <= 3;
  const { duels, cheer } = arrange(fa, fd, f, dir), place = new Map<Fighter, THREE.Vector3>();
  const center = duels.reduce((v, u) => v.add(u.c), V()).divideScalar(duels.length);
  for (const u of duels) for (const [k, v] of slots(u)) place.set(k, v);
  cheer.forEach((x, i) => place.set(x, center.clone().addScaledVector(dir, (fa.includes(x) ? -1 : 1) * 8).addScaledVector(across, (i - (cheer.length - 1) / 2) * 2)));
  const width = Math.max(5, ...[...place.values()].map(q => Math.abs(q.clone().sub(center).dot(across)) * 2));
  s.world.clear(a0, center, 3);
  s.world.clear(center, center, width / 2 + 2);
  s.bystanders(center, width / 2 + 3);
  const foe = (x: Fighter) => { const u = duels.find(u => u.a.includes(x) || u.d.includes(x)); return u ? (u.a.includes(x) ? u.d[0] : u.a[0]) : (fa.includes(x) ? fd : fa)[0]; };

  // avant la charge : les rangs s'ébranlent
  s.world.focusShadow(a0.x, a0.z, 9);
  for (const x of fa) { x.lookAt(d0, true); x.guard(0); }
  for (const x of fd) { x.lookAt(a0, true); x.idle(0); }
  const spread = Math.max(2.5, ...fa.map(x => x.pos.distanceTo(a0)));
  shoot(s, all, fa, a0, dir, [0.5, -0.5, 0.85, -0.85], p ? 6.6 + spread * 1.9 : 5.6 + spread * 1.4, 1.7, 1.3, p ? 48 : 38, { cut: true, range: 7 });
  s.rig.toPos.addScaledVector(dir, 0.9);
  s.fade(false);
  play('cor'); play('degaine', 1, 0.55);
  background('guerre', 0.55, 0.5);
  s.fx.motes(at(a0, 0.4), 20, ARMIES[def(A).army].glow, spread);
  // ceux d'en face lèvent boucliers et lames
  for (const x of fd) void wait(R(0.15, 0.45)).then(() => { if (!x.busy) x.play(x.def.defend === 'shield' ? 'Idle_Shield_Loop' : x.def.defend === 'parry' ? 'Sword_Block' : 'Crouch_Idle_Loop', { fade: 0.2, speed: x.def.defend === 'parry' ? 0.35 : 1, once: x.def.defend === 'parry' }); });
  await wait(0.35);

  // la charge part dans ce plan-ci, puis la caméra la suit par-derrière
  const far = Math.max(...fa.map(x => x.pos.distanceTo(place.get(x)!))), dur = THREE.MathUtils.clamp(far / 8.4, 0.9, 2.2) + 0.45, back = turn(dir, Math.PI * 0.86), mid = a0.clone();
  const charge = Promise.all([
    ...fa.map((x, i) => run(x, place.get(x)!, R(0, 0.18), dur, 'Sprint_Loop', s, place.get(foe(x))!, i < 3)),
    ...fd.map(x => brace(x, place.get(x)!, place.get(foe(x))!, dur)),
  ]);
  await wait(0.5);
  s.rig.shot(at(a0, 4.2).addScaledVector(back, p ? 13.5 + spread : 9.5 + spread), at(a0, 1).addScaledVector(dir, 5), p ? 54 : 46, { cut: true, speed: 8, range: 16 });
  s.world.clear(s.rig.toPos, a0, 2);
  s.world.focusShadow((a0.x + center.x) / 2, (a0.z + center.z) / 2, Math.max(12, a0.distanceTo(center) / 2 + 9));
  const from = mean(fa);
  void tween(dur - 0.5, k => {
    mid.lerpVectors(from, center, k);
    s.rig.toPos.copy(at(mid, 4.2 - k)).addScaledVector(back, (p ? 13.5 : 9.5) + spread * (1 - k));
    s.rig.toLook.copy(at(mid, 1)).addScaledVector(dir, 5 * (1 - k));
  });
  await charge;

  // le choc
  s.world.focusShadow(center.x, center.z, Math.max(7, width / 2 + 3));
  const start = clock.time, count = (u: Duel) => u.doomA.length + u.doomD.length + u.hurtA.length + u.hurtD.length;
  const loud = duels.filter(u => u.doomA.length + u.doomD.length).sort((x, y) => x.climax - y.climax), end = start + Math.max(2.3, ...duels.map(u => u.climax + 0.6 * count(u)));
  play('epee'); play('bouclier');
  background('clameur', 0.5, 0.4);
  s.rig.trauma = 0.7;
  s.fx.shock(center);
  for (const u of duels) s.fx.puff(u.c, 4);
  let over = false;
  const spare = (x: Fighter) => (fa.includes(x) ? fd : fa).filter(y => !y.down && !y.floored && !duels.some(u => [...u.doomA, ...u.doomD].includes(y) && !y.down)).sort((p, q) => p.pos.distanceTo(x.pos) - q.pos.distanceTo(x.pos))[0];
  const fights = Promise.all(duels.map(u => duel(s, u, start, end, spare))).then(() => { over = true; });
  for (const x of cheer) x.guard();
  const fov = p ? 52 : 42, sides = [Math.PI / 2, -Math.PI / 2, 2, -2, 1.2, -1.2];
  // en hauteur on filme la ligne de bataille depuis son extrémité, en largeur on la prend de trois quarts
  const wide = p ? width * 0.5 + 10.5 : fitWidth(s, width * 0.95, fov) + 1, views = p ? [1.25, -1.25, 1.9, -1.9] : [2.45, -2.45, 0.7, -0.7];
  if (!solo) shoot(s, [], [], center, dir, views, wide, wide * 0.4, 0.9, fov, { cut: true, range: wide * 1.2, speed: 1 });

  // gros plans sur deux ou trois duels, au moment où ils basculent
  // un héros encerclé : la caméra prend de la hauteur et change d'angle dès que quelqu'un bouche la vue
  const ring = duels.length === 1 && all.length > 3;
  if (ring) {
    const u = duels[0], hero = u.a.length <= u.d.length ? u.a[0] : u.d[0], round = Array.from({ length: 12 }, (_, i) => i * Math.PI / 6);
    await until(start + 1);
    while (!over) {
      const others = all.filter(x => !x.down && x !== hero).sort((x, y) => x.pos.distanceTo(hero.pos) - y.pos.distanceTo(hero.pos)), foe = others.find(x => x.busy) ?? others[0];
      const look = foe ? hero.pos.clone().lerp(foe.pos, 0.35) : hero.pos.clone();
      shoot(s, all, [hero], look, dir, round.slice().sort(() => Math.random() - 0.5), p ? 10.4 : 8, p ? 4.4 : 3.6, 1.05, p ? 48 : 42, { cut: true, speed: 1 });
      s.rig.toPos.lerp(s.rig.toLook, 0.1);
      await Promise.race([fights, wait(1.7)]);
    }
  }
  // la caméra accompagne le duel filmé quand il recule ou se déporte
  let watch: Duel | null = null; const mid2 = (u: Duel) => at(u.a[0].pos, 0).lerp(at(u.d[0].pos, 0), 0.5), was = V(); let pulled = 0;
  void tween(40, () => {
    if (!watch || over) return;
    const now = mid2(watch), step = now.clone().sub(was).multiplyScalar(0.12), wide = Math.max(0, watch.a[0].pos.distanceTo(watch.d[0].pos) - 2.6) * (p ? 1.9 : 0.9), pull = (wide - pulled) * 0.08;
    was.add(step); pulled += pull;
    s.rig.back(pull); // et prend du recul s'ils s'écartent
    s.rig.toPos.add(step); s.rig.toLook.add(step); s.rig.nudge(step);
  });
  const stars = ring ? [] : solo ? duels : loud.length > 3 ? [loud[0], loud[Math.floor(loud.length / 2)], loud[loud.length - 1]] : loud;
  for (const [i, u] of stars.entries()) {
    const t = start + u.climax - 0.75;
    if (!solo) { if (clock.time > t + 0.8) continue; await until(t); }
    shoot(s, all, [u.a[0], u.d[0]], u.c, u.axis, [...sides, 0.9, -0.9, 2.3, -2.3], (p ? 9.8 : 7) + (u.a.length + u.d.length) * 0.5, p ? 2.9 : 2.3, 1.1, p ? 48 : 40, { cut: true, speed: 1.2 });
    s.rig.toPos.lerp(s.rig.toLook, 0.12);
    was.copy(mid2(u)); pulled = 0; watch = u;
    if (i === stars.length - 1 && loud.includes(u)) { // ralenti sur le dernier coup
      await until(start + u.climax + 0.15);
      clock.scale = 0.4; await wait(0.42); clock.scale = 1;
      s.flash(0.1);
      s.rig.trauma = 0.8;
    }
    await wait(solo ? 0.2 : i === stars.length - 1 ? 0.5 : 1);
  }
  // tous les coups décisifs sont portés : le résultat s'affiche pendant que les blessés se relèvent
  const settled = async () => { while (duels.some(u => [...u.doomA, ...u.doomD].some(x => !x.down))) await wait(0.05); await until(end); await wait(0.25); };
  await Promise.race([fights, settled()]);
  watch = null;

  // ce qu'il reste
  const spot = solo ? mid2(duels[0]) : center, apart = solo ? duels[0].a[0].pos.distanceTo(duels[0].d[0].pos) * (p ? 1.6 : 0.8) : 0;
  shoot(s, [], [], spot, dir, solo ? sides : views, wide * 0.95 + apart, wide * 0.36, 0.8, fov, { cut: !solo, range: wide, speed: 0.8 });
  s.rig.toPos.lerp(s.rig.toLook, 0.14);
  if (!standing(fa).length || !standing(fd).length) for (const x of [...standing(fa), ...standing(fd)]) void wait(R(0.2, 0.6)).then(() => { if (!x.busy && !gone(x)) x.idle(0.5); }); // c'est fini : on baisse les armes
  await outcome(s, A, D, f);
}
/** Pertes d'un camp : figurines tombées, ou points de vie pour un personnage seul. */
const toll = (q: Squad, dead: number, hp: number) => ({ side: q.side, text: q.size === 1 ? (dead ? 'hors de combat' : `−${hp} ♥`) : dead ? some(dead, 'perte') : 'aucune perte' });
async function outcome(s: Stage, A: Squad, D: Squad, f: Fight) {
  const won = f.dead >= D.hp.length, beaten = f.backDead >= A.hp.length, none = !f.lost && !f.backLost;
  const title = won && beaten ? 'Plus personne…' : won ? (D.size === 1 ? 'Terrassé !' : 'Anéantis !') : beaten ? 'Quelle folie !' : none ? (f.ranged ? 'Manqué !' : 'Rien ne cède') : f.ranged ? 'Touchés !' : f.backDead > f.dead ? 'Retour de bâton' : D.hold && f.dead < 3 ? 'La ligne tient !' : f.dead >= 6 ? 'Quel carnage !' : 'Le choc';
  if (won) play('tambour');
  background('guerre', 0); background('clameur', 0);
  const chips = [toll(D, f.dead, f.lost)];
  if (!f.ranged) chips.push(toll(A, f.backDead, f.backLost));
  if (none) chips.length = 0;
  await s.result({ title, chips, help: `Chaque touche enlève ${def(A).damage > 1 ? `${def(A).damage} points de vie` : 'un point de vie'}. Une figurine qui n’en a plus tombe, et l’adversaire marque ses points.${f.hurt || f.backHurt ? ' Une figurine blessée reste debout, mais affaiblie.' : ''}` }, 2.4);
}

// ---------------------------------------------------------------- 3. Tirs et sorts
export async function volley(s: Stage, A: Squad, D: Squad, f: Fight) {
  if (def(A).magic) return spell(s, A, D, f);
  const shot = def(A).shot ?? 'bolt', ghost = shot !== 'bolt', fa = s.wake(A), fd = s.wake(D), all = [...fa, ...fd], u = def(A), p = s.rig.portrait, a0 = mean(fa), d0 = mean(fd), dir = at(d0, 0).sub(at(a0, 0)).normalize(), col = u.color ?? '#ffffff';
  const sa = Math.max(1.6, ...fa.map(x => x.pos.distanceTo(a0))), sd = Math.max(1.6, ...fd.map(x => x.pos.distanceTo(d0)));
  s.world.clear(a0, a0, sa + 2);
  s.world.clear(d0, d0, sd + 2);
  const kneel = new Set(ghost ? [] : fa.slice().sort((x, y) => y.pos.dot(dir) - x.pos.dot(dir)).slice(0, Math.ceil(fa.length / 2)));
  for (const x of fa) { x.lookAt(d0, true); x.guard(0); if (kneel.has(x)) void wait(R(0.2, 0.5)).then(() => x.play('Kneel_Aim', { fade: 0.35 })); }
  for (const x of fd) { x.lookAt(a0, true); x.idle(0); }
  // en joue
  s.world.focusShadow(a0.x, a0.z, sa + 5);
  shoot(s, all, fa, a0, dir, [0.6, -0.6, 0.95, -0.95], p ? 6 + sa * 2 : 4.8 + sa * 1.5, 1.8, 1.45, p ? 46 : 36, { cut: true, speed: 1, range: 6 });
  s.rig.toPos.lerp(s.rig.toLook, 0.14);
  s.fade(false);
  await wait(0.85);
  // la volée, par-dessus les épaules
  s.world.focusShadow((a0.x + d0.x) / 2, (a0.z + d0.z) / 2, a0.distanceTo(d0) / 2 + 7);
  s.rig.shot(at(a0, p ? 4 : 3.2).addScaledVector(turn(dir, Math.PI * 0.88), (p ? 9.5 : 7) + sa), at(d0, 1), p ? 44 : 36, { cut: true, range: 60, speed: 1 });
  s.world.clear(s.rig.toPos, a0, 1.6);
  // chaque projectile connaît déjà sa cible et son effet
  const dead = fd.map(x => ({ x, k: x.pos.distanceTo(d0) + R(0, 1.5) })).sort((x, y) => x.k - y.k).map(q => q.x).slice(0, f.dead), hurt = fd.filter(x => !dead.includes(x)).slice(0, f.hurt), n = Math.max(fa.length, dead.length + hurt.length);
  const aims: [Fighter, Res][] = [...dead.map(x => [x, 'dead'] as [Fighter, Res]), ...hurt.map(x => [x, 'hurt'] as [Fighter, Res])];
  while (aims.length < n) { const l = fd.filter(x => !dead.includes(x)); aims.push([pick(l.length ? l : fd), 'parry']); }
  const speed = ghost ? 24 : 30, release = ghost ? 0.42 : 0, flight = a0.distanceTo(d0) / speed;
  // ceux d'en face voient venir le coup : boucliers levés, ou têtes rentrées
  void wait(release + flight * 0.4).then(() => { for (const x of fd) if (!dead.includes(x)) void wait(R(0, 0.2)).then(() => x.play(x.def.defend === 'shield' ? 'Idle_Shield_Loop' : 'Crouch_Idle_Loop', { fade: 0.14 })); });
  const land = (x: Fighter, res: Res, d: THREE.Vector3) => {
    const c = at(x.pos, 1.3);
    if (x.down) return;
    if (res === 'parry') {
      x.knock(d, 0.2);
      void wait(0.9).then(() => { if (!x.down && !x.busy) x.guard(0.35); });
      if (x.def.defend === 'shield') { play('bouclier'); s.fx.sparks(c, d.clone().negate(), 9, '#ffd9a0', 0.4); } else s.fx.puff(at(x.pos, 0).addScaledVector(d, 1), 3);
      return;
    }
    play(shot === 'blade' ? 'epee' : 'carreau');
    s.fx.sparks(c, d, 18, col, 0.6);
    if (res === 'dead') die(s, x, d);
    else { voice(x, false); x.play('Hit_Chest', { once: true, fade: 0.05 }); x.knock(d, 0.7); void wait(0.6).then(() => x.guard()); }
  };
  const cutTo = () => {
    const fov = p ? 48 : 40;
    s.world.focusShadow(d0.x, d0.z, sd + 6);
    shoot(s, [], [], d0, dir, [2.2, -2.2, 1.8, -1.8, 2.6, -2.6], p ? 9 + sd * 1.1 : 7 + sd * 1.2, p ? 5.2 : 4.2, 0.9, fov, { cut: true, speed: 1, range: 20 });
  };
  {
    const shots = aims.map(async ([x, res], i) => {
      const by = fa[i % fa.length];
      await wait(R(0, 0.55) + Math.floor(i / fa.length) * 0.6);
      by.play(ghost ? 'OverhandThrow' : kneel.has(by) ? 'Kneel_Shoot' : 'Pistol_Shoot', { once: true, fade: 0.05, speed: ghost ? 1.1 : 1 });
      if (!ghost) by.knock(dir, -0.35); // le recul
      if (ghost) { // une lame spectrale naît dans la main avant de partir ; le javelot, lui, part simplement
        if (shot === 'blade') void tween(release, () => { s.fx.trail(by.body.bones.handR.getWorldPosition(V()), col, 0.4); });
        await wait(release);
      } else play('arbalete');
      play('file');
      const o = at(by.pos, 1.5).addScaledVector(dir, 0.9), e = at(x.pos, res === 'parry' ? R(0.5, 1.5) : 1.3), d = at(x.pos, 0).sub(at(by.pos, 0)).normalize(), b = shot === 'blade' ? wraithBlade(col) : shot === 'spear' ? javelin() : quarrel();
      s.world.scene.add(b);
      const way = e.clone().sub(o).normalize(), axis = V(way.z, 0, -way.x).normalize();
      b.quaternion.setFromUnitVectors(V(0, 1, 0), way);
      let braced = false; const trip = o.distanceTo(e) / speed;
    await tween(trip, k => { if (!braced && k > 1 - 0.25 / trip) { braced = true; if (res === 'parry' && !x.busy && !x.floored && !x.down) defend(x, by, d); } b.position.lerpVectors(o, e, k); b.position.y += Math.sin(k * Math.PI) * 0.9; if (shot === 'blade') { b.quaternion.setFromAxisAngle(axis, k * flight * 16 + i); for (let n = 0; n < 2; n++) s.fx.trail(b.position, col, 0.34); } else if (shot === 'spear') b.quaternion.setFromUnitVectors(V(0, 1, 0), e.clone().sub(o).add(V(0, Math.cos(k * Math.PI) * 0.9 * Math.PI, 0)).normalize()); else if (Math.random() < 0.5) s.fx.trail(b.position, col, 0.12); });
      s.world.scene.remove(b);
      land(x, res, d);
      await wait(0.3);
      if (ghost) by.guard(0.3); else by.play(kneel.has(by) ? 'Kneel_Reload' : 'Pistol_Reload', { once: true, fade: 0.25 }); // on recharge
    });
    await wait(0.35 + release + flight * 0.45);
    cutTo();
    await Promise.all(shots);
    await wait(0.9);
  }
  await outcome(s, A, D, f);
}
let blade: THREE.Group | undefined;
/** Lame spectrale : le fantôme d'une épée, tout en lumière. */
function wraithBlade(col: string) {
  if (!blade) {
    blade = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const edge = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.5, 4), m), guard = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.09), m), grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.08), m);
    edge.scale.z = 0.3; edge.position.y = 0.6; guard.position.y = -0.15; grip.position.y = -0.34;
    blade.add(edge, guard, grip);
  }
  return blade.clone();
}
let spear: THREE.Group | undefined;
/** Javelot de gobelin : une hampe grossière et une pointe de fer */
function javelin() {
  if (!spear) {
    spear = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.85 }), iron = new THREE.MeshStandardMaterial({ color: '#6f6a66', metalness: 0.9, roughness: 0.5 });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 4), iron);
    tip.position.y = 0.95;
    spear.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.6, 6), wood), tip);
  }
  return spear.clone();
}
let bolt: THREE.Group | undefined;
/** Carreau d'arbalète */
function quarrel() {
  if (!bolt) {
    bolt = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.8 }), red = new THREE.MeshStandardMaterial({ color: '#980d20' }), steel = new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 1, roughness: 0.35 });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), steel);
    tip.position.y = 0.52;
    bolt.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), wood), tip);
    for (const r of [0, Math.PI / 2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.008), red); f.position.y = -0.36; f.rotation.y = r; bolt.add(f); }
  }
  return bolt.clone();
}

// ---------------------------------------------------------------- 4. La magie
/** Le lanceur rassemble sa puissance : le cercle se trace, les orbes naissent et tournent de plus en plus vite. */
async function gather(s: Stage, all: Fighter[], by: Fighter, to: THREE.Vector3, col: string, n: number, sound: 'charge' | 'ames' | 'soin') {
  const p = s.rig.portrait, o = at(by.pos, 0), dir = at(to, 0).sub(o).normalize(), time = 2;
  by.lookAt(to, true);
  by.play('Spell_Simple_Idle_Loop', { fade: 0 });
  s.world.clear(o, o, 4);
  s.world.focusShadow(o.x, o.z, 7);
  shoot(s, all, [by], o, dir, [0.55, -0.55, 0.9, -0.9], p ? 10.5 : 8, 2.6, 1.9, p ? 46 : 40, { cut: true, speed: 0.8, range: 9 });
  s.rig.toPos.lerp(s.rig.toLook, 0.22);
  s.fade(false);
  play(sound);
  const dark = sound === 'ames', size = dark ? 0.36 : 0.27;
  void s.magic.circle(o, dark ? 4.6 : 3.2, col, time + 1.8);
  if (dark) void wait(0.5).then(() => s.magic.light(o, 1.7, 8, col, 2.6, 0.3));
  const orbs = Array.from({ length: n }, () => undefined as ReturnType<Magic['orb']> | undefined), seat = (i: number, t: number) => { const a = i / n * Math.PI * 2 + t * t * 2.6; return o.clone().add(V(Math.cos(a) * (1.55 - t * 0.2), 2.5 + Math.sin(a * 2 + t * 3) * 0.16 + t * 0.3, Math.sin(a) * (1.55 - t * 0.2))); };
  let m = 0;
  await tween(time, k => {
    const t = k * time;
    for (let i = 0; i < n; i++) {
      if (!orbs[i] && t > 0.35 + i * 0.16) { orbs[i] = s.magic.orb(seat(i, t), size, col); s.fx.sparks(seat(i, t), V(0, 1, 0), 6, col, 0.3); }
      if (orbs[i]) { orbs[i]!.mesh.position.copy(seat(i, t)); if (Math.random() < 0.5) s.fx.trail(seat(i, t), col, size * 0.6); }
    }
    while (m < t * 34) { // poussière de lumière aspirée en spirale
      m++;
      const a = Math.random() * 6.28, r = R(1.8, 3.2), q = o.clone().add(V(Math.cos(a) * r, R(0, 0.5), Math.sin(a) * r));
      s.fx.glow.add(q, V(-Math.cos(a) * r * 0.8 - Math.sin(a) * 2.2, R(1, 2.4), -Math.sin(a) * r * 0.8 + Math.cos(a) * 2.2), R(0.7, 1.2), R(0.06, 0.16), col, 3.5);
    }
    s.fx.light(at(o, 2.6), col, 6 + k * 18);
  });
  return { orbs: orbs.filter(Boolean) as ReturnType<Magic['orb']>[], dir };
}

export async function spell(s: Stage, A: Squad, D: Squad, f: Fight) {
  const fa = s.wake(A), fd = s.wake(D), all = [...fa, ...fd], by = fa[0], col = def(A).color ?? '#ffffff', fire = !A.side, p = s.rig.portrait, d0 = at(mean(fd), 0), sd = Math.max(1.6, ...fd.map(x => x.pos.distanceTo(d0)));
  for (const x of fd) { x.lookAt(by.pos, true); x.idle(0); }
  s.world.clear(d0, d0, sd + 3);
  const { orbs, dir } = await gather(s, all, by, d0, col, Math.min(7, f.dice.length), fire ? 'charge' : 'ames');

  // chaque orbe connaît sa cible : d'abord ceux qui résistent, les coups décisifs pour la fin
  const order = fire ? fd.slice().sort(() => Math.random() - 0.5) : fd.slice().sort((x, y) => x.pos.distanceTo(d0) - y.pos.distanceTo(d0)); // les âmes visent le coeur de l'unité
  const dead = order.slice(0, f.dead), hurt = order.filter(x => !dead.includes(x)).slice(0, f.hurt), rest = fd.filter(x => !dead.includes(x) && !hurt.includes(x));
  const aims: [Fighter, Res][] = [...hurt.map(x => [x, 'hurt'] as [Fighter, Res]), ...dead.map(x => [x, 'dead'] as [Fighter, Res])];
  while (aims.length < orbs.length) aims.unshift([pick(rest.length ? rest : fd), 'parry']);

  // le lancer, vu par-dessus l'épaule ; la caméra lève les yeux avec les comètes
  by.play('Spell_Simple_Shoot', { once: true, fade: 0.08 });
  play(fire ? 'lance' : 'ames');
  const o = at(by.pos, 0), far = o.distanceTo(d0), flight = THREE.MathUtils.clamp(far / 15, 1.15, 1.9), side = turn(dir, Math.PI / 2);
  void plume(s, by, dir, col, fire);
  if (!fire) { // le panache se regarde d'en bas, avant que les âmes ne partent
    shoot(s, all, [by], o, dir, [0.5, -0.5, 0.8, -0.8], p ? 15 : 12, 1.5, p ? 4.6 : 4, p ? 54 : 48, { cut: true, speed: 0.7, range: 14 });
    s.rig.trauma = 0.6;
    const seat = orbs.map(x => x.mesh.position.clone());
    await tween(1.25, k => orbs.forEach((x, i) => { const a = k * 5; x.mesh.position.copy(seat[i]).sub(o).applyAxisAngle(V(0, 1, 0), a).multiplyScalar(1 + k * 0.5).add(o); s.fx.trail(x.mesh.position, col, 0.4); }));
  }
  s.rig.shot(at(o, 4.4).addScaledVector(turn(dir, Math.PI * 0.87), p ? 11 : 8.5), at(d0, 1).lerp(at(o, 1), 0.3).setY(fire ? 4.5 : 2), p ? 54 : 44, { cut: true, range: 70, speed: 1.4 });
  s.rig.toLook.copy(at(d0, 1));
  s.world.clear(s.rig.toPos, o, 2);
  s.world.focusShadow((o.x + d0.x) / 2, (o.z + d0.z) / 2, far / 2 + 7);
  s.fx.sparks(at(o, 2.6), dir, 30, col, 1);
  s.rig.trauma = 0.35;

  const lifts: Promise<void>[] = [];
  const land = (x: Fighter, res: Res, last: boolean) => {
    const g = at(x.pos, 0), d = g.clone().sub(at(d0, 0));
    if (d.length() < 0.3) d.copy(dir);
    d.normalize();
    s.fx.light(at(g, 1.4), col, res === 'parry' ? 18 : 36);
    void s.magic.wave(g, res === 'parry' ? 2 : 3.6, col, 0.7);
    play(fire ? 'feu' : 'spectre', res === 'parry' ? 0.55 : 1);
    if (res === 'parry') { // l'orbe éclate sur le bouclier, ou à côté
      void wait(0.9).then(() => { if (!x.down && !x.busy && !x.floored) x.guard(0.35); });
      s.fx.sparks(at(g, 1.5), V(0, 1, 0), 22, col, 0.6);
      if (x.def.defend === 'shield') play('bouclier');
      x.knock(d, 0.3);
      return;
    }
    s.rig.trauma = last ? 1 : 0.6;
    s.fx.sparks(at(g, 1), V(0, 1.4, 0), 40, col, 1);
    s.fx.puff(g, 7, fire ? '#4a3b30' : '#2f4a3c');
    if (last) s.flash(0.14);
    if (fire) {
      void s.magic.fire(g, 1.15, 5, col, 1.4);
      if (res === 'dead') die(s, x, d); else { voice(x, false); lifts.push(topple(s, x, d, 1.2)); }
    } else lifts.push(lift(s, x, g, d, res === 'dead', col));
  };
  const gap = orbs.length > 1 ? 0.2 : 0;
  const all2 = orbs.map(async (orb, i) => {
    const a = orb.mesh.position.clone(), [x, res] = aims[i], lane = side.clone().multiplyScalar(((i % 2) * 2 - 1) * (1.2 + i * 0.5));
    await wait(i * gap);
    const from = a.clone();
    let old = from.clone(), braced = false;
    await tween(flight, k => {
      if (!braced && k > 1 - 0.3 / flight) { braced = true; if (res === 'parry' && !x.busy && !x.floored && !x.down) defend(x, by, dir); }
      const to = at(x.pos, fire ? 0.6 : 1.1), e = k * k * 0.35 + k * 0.65;
      // le feu monte haut puis s'abat ; les âmes serpentent au ras du sol
      const q = fire ? arc(from, to, 8 + i * 0.5, lane, e) : from.clone().lerp(to, e).addScaledVector(side, Math.sin(e * Math.PI * 3 + i * 2) * 1.7 * Math.sin(e * Math.PI)).setY(THREE.MathUtils.lerp(from.y, to.y, e) - Math.sin(e * Math.PI) * 1.2 + Math.sin(e * 14 + i) * 0.25);
      orb.mesh.position.copy(q);
      orb.mesh.scale.setScalar((fire ? 0.27 : 0.4) + 0.15 * k);
      for (let n = 0; n < 3; n++) s.fx.trail(old.clone().lerp(q, n / 3), col, fire ? 0.42 : 0.7);
      old = q;
      s.fx.light(q, col, 16);
    });
    s.magic.remove(orb);
    land(x, res, i === orbs.length - 1);
  });
  // ceux d'en face voient tomber le ciel
  await wait(flight * 0.5);
  const fov = p ? 50 : 42;
  s.world.focusShadow(d0.x, d0.z, sd + 7);
  shoot(s, [], [], d0, dir, [2.3, -2.3, 1.9, -1.9, 2.7, -2.7], (p ? 12 : 9) + sd * 1.15 + (fire ? 0 : 4), p ? 5 : 4, fire ? 1.8 : 3.2, fov, { cut: true, speed: 0.9, range: 26 });
  s.rig.toPos.lerp(s.rig.toLook, 0.12);
  void s.magic.circle(d0, sd + (fire ? 1.6 : 2.6), col, flight + (fire ? 2.2 : 3.4));
  if (!fire) void wait(flight * 0.4).then(() => { void void s.magic.wave(d0, sd + 6, col, 1.2); });
  for (const x of fd) void wait(R(0, 0.25)).then(() => { if (!x.down) x.play(x.def.defend === 'shield' ? 'Idle_Shield_Loop' : x.def.defend === 'parry' ? 'Sword_Block' : 'Crouch_Idle_Loop', { once: x.def.defend === 'parry', fade: 0.16 }); });
  if (f.dead) void wait((fire ? 0 : 1.85) + flight * 0.5 + (orbs.length - 1) * gap + 0.04).then(async () => { clock.scale = 0.4; await wait(0.4); clock.scale = 1; });
  await Promise.all(all2);
  await Promise.all([wait(fire ? 1.5 : 0.6), ...lifts]);
  for (const x of fd) if (!x.down) x.guard(0.4);
  await wait(0.3);
  await outcome(s, A, D, f);
}

/** Le panache qui jaillit du bâton : une gerbe de lumière, et autour d'elle des spectres qui montent en vrille. */
async function plume(s: Stage, by: Fighter, dir: THREE.Vector3, col: string, fire: boolean) {
  const o = at(by.pos, 0), tip = at(by.pos, 3.1).addScaledVector(dir, 0.5), n = fire ? 4 : 9, time = fire ? 0.6 : 1.5, pale = fire ? '#fff0c8' : '#dcffe9';
  void s.magic.wave(o, fire ? 5 : 8, col, 1.1);
  void s.magic.light(o, fire ? 1.4 : 2.6, fire ? 8 : 17, col, time + 1, fire ? 0.7 : 0.4);
  const ghosts = fire ? [] : Array.from({ length: 5 }, (_, i) => ({ a: i * 1.257, orb: s.magic.orb(tip, 0.3, i % 2 ? col : pale) }));
  let t = 0;
  await tween(time, k => {
    const now = k * time;
    for (; t < now; t += 1 / 60) for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, w = R(0.4, 2.6);
      s.fx.glow.add(tip, V(Math.cos(a) * w, R(6, 13), Math.sin(a) * w).addScaledVector(dir, R(0, 5)), R(0.5, 1.2), R(0.15, 0.5), i % 4 ? col : pale, 2.6, 4, 0.9);
    }
    ghosts.forEach((g, i) => {
      const a = g.a + k * 9, r = 0.6 + k * 3.2, q = tip.clone().add(V(Math.cos(a) * r, k * 8 + Math.sin(k * 9 + i) * 0.4, Math.sin(a) * r)).addScaledVector(dir, k * k * 6);
      g.orb.mesh.position.copy(q); g.orb.mesh.scale.setScalar(0.34 * (1 - k * 0.7));
      for (let m = 0; m < 2; m++) s.fx.trail(q, i % 2 ? col : pale, 0.6);
    });
    s.fx.light(at(tip, 4), col, 46 * (1 - k));
  });
  for (const g of ghosts) s.magic.remove(g.orb);
}
/** Les âmes arrachent leur proie du sol : bras en croix, tête vers le ciel, tout là-haut, puis la laissent tomber. */
async function lift(s: Stage, x: Fighter, g: THREE.Vector3, d: THREE.Vector3, dead: boolean, col: string) {
  const top = R(4.6, 5.6), up = 1, hang = dead ? 0.95 : 0.6, o = x.pos.clone(), phase = R(0, 6);
  x.floored = true; x.busy++;
  void s.magic.light(g, 1.25, 11, col, up + hang + 1.1, 0.5);
  void s.magic.circle(g, 1.9, col, up + hang + 0.6);
  s.fx.motes(at(g, 0.2), 26, col, 0.8);
  voice(x, false);
  x.play('A_TPose', { fade: 0.4 });
  let m = 0;
  await tween(up + hang, k => {
    const t = k * (up + hang), r = ease(Math.min(1, t / up));
    x.gaze = r;
    x.pos.set(o.x + Math.sin(t * 26 + phase) * 0.035 * r, top * r + Math.sin(t * 3 + phase) * 0.14 * r, o.z);
    for (; m < t * 40; m++) { const a = m * 0.7 + phase, h = Math.random(); s.fx.glow.add(V(x.pos.x + Math.cos(a) * (1.3 - h * 0.6), x.pos.y * h + h * 2.4, x.pos.z + Math.sin(a) * (1.3 - h * 0.6)), V(-Math.sin(a) * 2, 3, Math.cos(a) * 2), R(0.4, 0.8), R(0.12, 0.34), col, 2.6); }
  });
  // l'emprise se rompt
  s.fx.sparks(at(x.pos, x.pos.y + 1.4), V(0, 0.6, 0), 34, col, 1);
  play('spectre');
  if (dead) voice(x, true);
  x.play('Hit_Knockback', { once: true, fade: 0.1, speed: 1.5 });
  const h = x.pos.y;
  await tween(0.46, k => { x.pos.set(o.x + d.x * 0.8 * k, h * (1 - k * k), o.z + d.z * 0.8 * k); x.gaze = 1 - k; });
  x.pos.y = 0;
  play('chute');
  s.fx.puff(x.pos, 14, '#2f4a3c');
  void s.magic.wave(at(x.pos, 0), 2.6, col, 0.6);
  s.rig.trauma = 0.7;
  if (!dead) return rise(x);
  x.down = true; x.busy--;
  void wait(0.3).then(() => s.fx.motes(at(x.pos, 0.3), 14, '#9fb8ff', 0.6));
  await wait(0.8);
}

/** Les soins : une lumière chaude enveloppe les blessés, et les compagnons tombés se relèvent. D a déjà retrouvé ses forces. */
/** Le soin, ou l'Invocation (summon) : tous se dressent de terre. */
export async function healing(s: Stage, A: Squad, D: Squad, m: Mend, summon = false) {
  const fa = s.wake(A), fd = s.wake(D), by = fa[0], gold = ARMIES[def(A).army].heal, p = s.rig.portrait, d0 = at(mean(fd), 0), sd = Math.max(1.6, ...fd.map(x => x.pos.distanceTo(d0)));
  const raised = m.raised ? fd.slice(-m.raised) : [], eased = fd.filter(x => !raised.includes(x)).slice(0, m.given - m.raised);
  for (const x of fd) { x.lookAt(by.pos, true); x.idle(0); }
  for (const x of raised) x.play('LayToIdle', { once: true, fade: 0, speed: 0.0001 });
  s.world.clear(d0, d0, sd + 3);
  const { orbs, dir } = await gather(s, [...fa, ...fd], by, d0, gold, Math.max(1, Math.min(6, m.given)), summon ? 'ames' : 'soin');
  by.play('Spell_Simple_Shoot', { once: true, fade: 0.08, speed: 0.8 });
  const fov = p ? 48 : 42, flight = 1.25, side = turn(dir, Math.PI / 2), goals = [...raised, ...eased];
  shoot(s, [], [], d0, dir, [2.5, -2.5, 2.1, -2.1], p ? 11 + sd * 1.1 : 8.5 + sd * 1.2, p ? 4.8 : 4, 1.3, fov, { cut: true, speed: 0.7, range: 26 });
  s.rig.toPos.lerp(s.rig.toLook, 0.2);
  s.world.focusShadow(d0.x, d0.z, sd + 6);
  if (m.given) void s.magic.circle(d0, sd + 1.6, gold, 4.4);
  await Promise.all(orbs.map(async (orb, i) => {
    const x = goals[i % Math.max(1, goals.length)], from = at(d0, 7).addScaledVector(dir, -6).addScaledVector(side, (i - orbs.length / 2) * 1.4);
    await wait(i * 0.22);
    await tween(flight, k => {
      const to = x ? at(x.pos, 1.2) : at(d0, 3), q = from.clone().lerp(to, ease(k)).addScaledVector(side, Math.sin(k * 7 + i) * 0.8 * (1 - k));
      orb.mesh.position.copy(q); orb.mesh.scale.setScalar(0.3 * (1 - k * 0.5));
      s.fx.trail(q, gold, 0.34); s.fx.light(q, gold, 12);
    });
    s.magic.remove(orb);
    if (!x) return;
    play('releve');
    void s.magic.light(at(x.pos, 0), 1.25, 5.5, gold, 2.6);
    void s.magic.wave(at(x.pos, 0), 2.4, gold, 1);
    for (let n = 0; n < 4; n++) void wait(n * 0.3).then(() => s.fx.motes(at(x.pos, 0.2), 9, n % 2 ? gold : ARMIES[def(A).army].pale, 0.8));
    if (raised.includes(x)) { await wait(0.35); if (summon) { play('os'); s.fx.puff(x.pos, 10, '#6a5a44'); } x.play('LayToIdle', { once: true, fade: 0, speed: 1.15 }); }
    else { x.play('Idle_Shield_Break' in x.body.clips && x.def.defend === 'shield' ? 'Idle_Shield_Loop' : x.def.idle, { fade: 0.3 }); s.fx.light(at(x.pos, 1.5), gold, 30); }
  }));
  await wait(raised.length ? 1.9 : 1.3);
  for (const x of raised) x.idle(0.4);
  if (!m.given) for (const x of orbs) s.magic.remove(x);
  if (summon) { await s.result({ title: 'Ils se lèvent !', chips: [{ side: A.side, text: some(m.raised, 'Relevé') }], help: 'L’Invocation : une fois par partie, Frère Silence fait surgir une compagnie de la terre. Elle agira au prochain tour. Si l’adversaire la détruit, il marque ses points.' }, 2.4); return; }
  await s.result({ title: m.raised ? 'Debout !' : m.given ? 'Soulagés' : 'Sans effet', chips: m.given ? [{ side: A.side, text: D.size > 1 && m.raised ? `${some(m.raised, 'relevé')}` : `+${m.given} ♥` }] : [], help: 'Un mage soigne ou attaque, mais pas les deux dans le même tour. Les figurines relevées ne comptent plus dans les points de l’adversaire.' }, 2.2);
}

/** La Bénédiction : une onde d'or part du Médecin, et la lumière descend sur chaque allié soigné. */
export async function blessing(s: Stage, A: Squad, out: { squad: Squad; m: Mend }[]) {
  const by = s.wake(A)[0], gold = '#ffc766', p = s.rig.portrait, o = at(by.pos, 0), far = Math.max(8, ...out.map(r => Math.hypot(r.squad.x - o.x, r.squad.z - o.z)));
  const dir = out.length ? V(out[0].squad.x - o.x, 0, out[0].squad.z - o.z).normalize() : V(Math.sin(A.face), 0, Math.cos(A.face));
  s.world.clear(o, o, 4);
  shoot(s, [], [], o, dir, [Math.PI * 0.85, -Math.PI * 0.85, Math.PI * 0.7, -Math.PI * 0.7], (p ? 22 : 16) + far * 0.9, p ? 16 : 12, 1, p ? 54 : 46, { cut: true, speed: 0.5, range: 60 });
  s.fade(false);
  by.play('Spell_Simple_Enter', { once: true, fade: 0.1 });
  play('soin'); play('cor', 0.6, 0.3);
  void s.magic.circle(o, 3.2, gold, 4.4);
  await wait(0.7);
  by.play('Spell_Simple_Shoot', { once: true, fade: 0.08, speed: 0.8 });
  void s.magic.wave(o, far + 6, gold, 1.6);
  s.fx.light(at(o, 2), gold, 60);
  for (const [i, r] of out.entries()) void wait(0.4 + i * 0.35).then(() => {
    const c = V(r.squad.x, 0, r.squad.z), n = Math.max(1.6, Math.sqrt(r.squad.hp.length) * 1.4);
    play('releve');
    void s.magic.light(c, n, 7, gold, 2.8);
    for (let k = 0; k < 3; k++) void wait(k * 0.3).then(() => s.fx.motes(at(c, 0.3), 14, k % 2 ? gold : '#fff3d0', n));
  });
  await wait(1.2 + out.length * 0.35);
  const chips = out.filter(r => r.m.given).map(r => ({ side: A.side, text: `${def(r.squad).name.split(' ').pop()} : ${r.m.raised ? some(r.m.raised, 'relevé') : `+${r.m.given} ♥`}` }));
  await s.result({ title: chips.length ? 'Bénis !' : 'Personne à soigner', chips, help: `La Bénédiction : une fois par partie, chaque allié à moins de 24 cm du Médecin reçoit ${3} dés de soin. Chaque 4 ou plus rend un point de vie ou relève une figurine.` }, 2.4);
}

/** Le Cri de guerre : le chef lève son arme et hurle, une onde rouge part de lui, et chaque escouade proche s'embrase. */
export async function warcry(s: Stage, A: Squad, near: Squad[]) {
  const by = s.wake(A)[0], red = ARMIES[def(A).army].spark, p = s.rig.portrait, o = at(by.pos, 0), far = Math.max(8, ...near.map(r => Math.hypot(r.x - o.x, r.z - o.z)));
  const dir = V(-Math.sin(A.face), 0, -Math.cos(A.face));
  s.world.clear(o, o, 4);
  // de près d'abord : le chef qui hurle
  shoot(s, [by], [by], o, dir, [0.45, -0.45], p ? 9 : 7, 2.4, 1.9, p ? 44 : 38, { cut: true, speed: 0.4, range: 6 });
  s.fade(false);
  by.play('Sword_Regular_A', { once: true, fade: 0.1, speed: 0.7 });
  play('guerre'); play('tambour', 0.8, 0.2);
  await wait(0.55);
  play('clameur');
  s.fx.light(at(o, 2.2), red, 40);
  void s.magic.circle(o, 3, red, 3.6);
  await wait(0.8);
  // puis la table : l'onde gagne les alliés
  shoot(s, [], [], o, dir, [Math.PI * 0.85, -Math.PI * 0.85], (p ? 22 : 16) + far * 0.9, p ? 16 : 12, 1, p ? 54 : 46, { cut: true, speed: 0.5, range: 60 });
  void s.magic.wave(o, far + 6, red, 1.4);
  for (const [i, r] of near.entries()) void wait(0.35 + i * 0.3).then(() => {
    const c = V(r.x, 0, r.z), n = Math.max(1.6, Math.sqrt(r.hp.length) * 1.4);
    play('homme', 0.7);
    void s.magic.wave(c, n + 2, red, 0.9);
    for (let k = 0; k < 3; k++) void wait(k * 0.25).then(() => s.fx.motes(at(c, 0.3), 14, k % 2 ? red : '#ffd27a', n));
  });
  await wait(1.1 + near.length * 0.3);
  await s.result({ title: near.length ? 'À l’assaut !' : 'Personne ne l’entend', chips: near.length ? [{ side: A.side, text: `${near.length} ${near.length > 1 ? 'unités enragées' : 'unité enragée'}` }] : [], help: 'Le Cri de guerre : une fois par partie, les alliés à moins de 24 cm du Grand-Croc lancent jusqu’à 3 dés de plus au corps à corps, jusqu’à la fin du tour. Ils doivent encore attaquer pour en profiter.' }, 2.4);
}

// ---------------------------------------------------------------- 5. La marche
/** L'escouade descend de ses socles et marche vers sa nouvelle place, en contournant les obstacles. */
export async function march(s: Stage, f: Fighter[], to: { x: number; z: number }[], face: number, walls: { x: number; z: number; r: number }[]) {
  const from = f.map(x => x.pos.clone()), dur = Math.max(0.7, Math.max(...f.map((x, i) => Math.hypot(to[i].x - x.pos.x, to[i].z - x.pos.z))) / 6.4);
  let n = 0;
  await Promise.all(f.map(async (x, i) => {
    const e = V(to[i].x, 0, to[i].z), last = x.pos.clone();
    await wait(R(0, 0.25));
    x.play('Jog_Fwd_Loop', { fade: 0.15, at: R(0, 0.6), speed: R(1.2, 1.35) });
    await tween(dur, k => {
      x.pos.lerpVectors(from[i], e, k * 0.7 + ease(k) * 0.3);
      x.pos.y = 0;
      for (const w of walls) {
        const dx = x.pos.x - w.x, dz = x.pos.z - w.z, l = Math.hypot(dx, dz), r = w.r + 0.5;
        if (l < r && l > 0.01) { x.pos.x = w.x + dx / l * r; x.pos.z = w.z + dz / l * r; }
      }
      if (last.distanceTo(x.pos) > 0.02) x.lookAt(x.pos.clone().addScaledVector(x.pos.clone().sub(last), 10));
      last.copy(x.pos);
      if (i < 4 && k * dur > n * 0.3) { n++; play('pas'); s.fx.puff(x.pos, 2); }
    });
    x.lookTo(face);
    x.idle(0.3);
    await wait(0.35);
  }));
}
