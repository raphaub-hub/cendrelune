// La mise en scène des combats d'escouades. Les dés ont déjà tout décidé : on répartit les combattants en duels,
// chacun parfois à plusieurs contre un, et chaque duel joue son propre échange de coups jusqu'au résultat prévu.
import * as THREE from 'three';
import type { Rig } from './camera';
import type { Dice } from './dice';
import type { Fx } from './fx';
import { TRAY, type World } from './world';
import { clock, ease, tween, until, wait } from './clock';
import { play } from './sound';
import { turn, type Fighter } from './fighter';
import { BOARD, def, type Fight, type Squad } from './rules';

export interface Stage {
  rig: Rig; dice: Dice; fx: Fx; world: World;
  banner(t: string, sub?: string): void; fade(on: boolean): void; flash(k: number): void;
  /** Donne vie à une escouade : ses figurines quittent leurs socles. */
  wake(s: Squad): Fighter[];
  /** Cache les autres escouades trop proches de l'action. */
  bystanders(near: THREE.Vector3, r: number): void;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), at = (p: THREE.Vector3, y: number) => V(p.x, y, p.z);
const R = (a: number, b: number) => a + Math.random() * (b - a), pick = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const mean = (l: Fighter[]) => l.reduce((v, f) => v.add(f.pos), V()).divideScalar(l.length || 1);

/** 1. Les dés, dans leur plateau. */
export async function throwDice(s: Stage, A: Squad, D: Squad, f: Fight) {
  const p = s.rig.portrait, c = V(TRAY.x, TRAY.y, TRAY.z);
  s.fade(true); await wait(0.22);
  s.world.focusShadow(TRAY.x, TRAY.z, 11);
  s.rig.shot(V(c.x, p ? 27 : 17, c.z + (p ? 11 : 8)), V(c.x, 0, c.z + (p ? 0.5 : 0.8)), 42, { cut: true, range: 40 });
  s.rig.toPos.y -= 1.5;
  s.fade(false);
  const groups = [{ values: f.dice, side: A.side, need: f.need }];
  if (f.back.length) groups.push({ values: f.back, side: D.side, need: f.backNeed });
  await s.dice.roll(groups, TRAY);
  await wait(0.2);
  const n = (k: number) => (k === 0 ? 'Raté' : k === 1 ? '1 touche' : `${k} touches`);
  s.banner(f.back.length ? `${f.hits} contre ${f.backHits}` : n(f.hits) + (f.hits ? ' !' : ''), f.back.length ? `${def(A).name} : ${f.need}+   ·   riposte : ${f.backNeed}+` : `il fallait ${f.need} ou plus`);
  if (f.hits) play('drum');
  await s.dice.highlight();
  await wait(1.15);
  s.fade(true); await wait(0.24);
  s.banner('');
  s.dice.clear();
}

type Res = 'parry' | 'hurt' | 'dead';
interface Duel { a: Fighter[]; d: Fighter[]; c: THREE.Vector3; axis: THREE.Vector3; doomA: Fighter[]; doomD: Fighter[]; hurtA: Fighter[]; hurtD: Fighter[]; climax: number }
const standing = (l: Fighter[]) => l.filter(f => !f.down);

// ---------------------------------------------------------------- Un échange de coups
/** Le défenseur réagit un peu avant l'impact : bouclier levé, lame en travers ou pas de côté. */
function defend(f: Fighter, from: Fighter, d: THREE.Vector3) {
  f.lookAt(from.pos);
  if (f.def.defend === 'shield') f.play(Math.random() < 0.6 ? 'Idle_Shield_Loop' : 'Sword_Block', { once: true, fade: 0.1, speed: 1.4 });
  else if (f.def.defend === 'parry') f.play('Sword_Block', { once: true, fade: 0.08, speed: 1.4, at: 0.05 });
  else {
    f.play('Crouch_Idle_Loop', { fade: 0.1 });
    const o = f.pos.clone(), side = turn(d, Math.random() < 0.5 ? 1.1 : -1.1).multiplyScalar(0.55);
    void tween(0.2, k => f.pos.copy(o).addScaledVector(side, ease(k))).then(() => tween(0.45, k => f.pos.copy(o).addScaledVector(side, 1 - ease(k))));
  }
}
async function strike(s: Stage, by: Fighter, to: Fighter, res: Res, big = false) {
  const d = at(to.pos, 0).sub(at(by.pos, 0)).normalize(), [clip, t] = big ? by.def.strikes[by.def.strikes.length > 1 ? 1 : 0] : pick(by.def.strikes);
  const speed = R(0.92, 1.08), hit = t / speed, lead = Math.min(hit, 0.16);
  by.busy++; to.busy++;
  by.lookAt(to.pos);
  const o = by.pos.clone(), want = at(to.pos, 0).addScaledVector(d, -by.def.reach * 0.92); // il entre dans la distance
  by.play(clip, { once: true, fade: 0.1, speed });
  void tween(hit, k => by.pos.lerpVectors(o, want, ease(k)));
  if (Math.random() < 0.6) play('whoosh');
  await wait(hit - lead);
  if (res === 'parry') defend(to, by, d); else to.lookAt(by.pos);
  await wait(lead);
  const p = at(to.pos, 1.35).addScaledVector(d, -0.5);
  if (res === 'parry') {
    to.knock(d, 0.16); by.knock(d, -0.1);
    if (to.def.defend !== 'dodge') { play('clang'); s.fx.sparks(p, d.clone().negate(), 12, '#ffd9a0', 0.5); }
  } else {
    play('hit');
    s.fx.sparks(p, d, res === 'dead' ? 26 : 16, to.def.side ? '#8dffc0' : '#ffb050', 0.6);
    s.fx.puff(to.pos, 4, to.def.side ? '#b7a98a' : '#8d8071');
    if (res === 'dead') die(s, to, d);
    else {
      to.play(pick(['Hit_Chest', 'Hit_Head', 'Hit_Knockback']), { once: true, fade: 0.05, speed: 0.95 });
      to.knock(d, 0.75);
      const b = to.pos.clone();
      void tween(0.3, k => to.pos.copy(b).addScaledVector(d, 0.45 * ease(k)));
    }
  }
  await wait(0.34);
  // la lame revient en garde
  const rec = clip + '_Rec';
  if (!by.down) { if (by.has(rec)) by.play(rec, { once: true, fade: 0.12, speed: 1.3 }); else if (by.clip === clip && t < 0.6) by.guard(0.3); }
  void wait(0.42).then(() => { by.busy--; to.busy--; if (!by.down && !by.busy) by.guard(0.25); if (!to.down && !to.busy) to.guard(0.25); });
  await wait(R(0.1, 0.3));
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
  void wait(0.9).then(() => s.fx.motes(at(f.pos, 0.3), 12, f.def.side ? '#3dff8e' : '#9fb8ff', 0.6));
  if (f.def.bones) play('bones');
}

// ---------------------------------------------------------------- Répartition en duels
function arrange(A: Fighter[], D: Fighter[], f: Fight, center: THREE.Vector3, dir: THREE.Vector3): { duels: Duel[]; cheer: Fighter[] } {
  const K = Math.min(A.length, D.length, 10), right = turn(dir, -Math.PI / 2), lat = (x: Fighter) => x.pos.dot(right), few = K <= 2;
  const front = (l: Fighter[], k: number) => l.slice().sort((x, y) => k * (x.pos.dot(dir) - y.pos.dot(dir)));
  const mainA = front(A, -1).slice(0, K).sort((x, y) => lat(x) - lat(y)), mainD = front(D, 1).slice(0, K).sort((x, y) => lat(x) - lat(y));
  const more = [...A, ...D].filter(x => !mainA.includes(x) && !mainD.includes(x)), per = Math.min(K, 5), rows = Math.ceil(K / per), gap = more.length ? 4.9 : 4;
  const duels: Duel[] = mainA.map((_, i) => {
    const row = Math.floor(i / per), n = row === rows - 1 ? K - row * per : per, j = few ? 0 : 0.35;
    const c = at(center, 0).addScaledVector(right, ((i % per) - (n - 1) / 2) * gap + (row % 2 ? 1.6 : 0) + R(-j, j)).addScaledVector(dir, (row - (rows - 1) / 2) * 4.7 + R(-j, j));
    c.x = THREE.MathUtils.clamp(c.x, 3.5 - BOARD.w / 2, BOARD.w / 2 - 3.5);
    c.z = THREE.MathUtils.clamp(c.z, 3.5 - BOARD.d / 2, BOARD.d / 2 - 3.5);
    return { a: [], d: [], c, axis: turn(dir, few ? 0 : R(-0.5, 0.5)), doomA: [], doomD: [], hurtA: [], hurtD: [], climax: 0 };
  });
  // chacun prend la place la plus en face de lui, pour que les courses ne se croisent pas
  duels.slice().sort((x, y) => x.c.dot(right) - y.c.dot(right)).forEach((u, i) => { u.a.push(mainA[i]); u.d.push(mainD[i]); });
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
  let t = few ? 1.7 : 1.9;
  for (const u of duels.slice().sort(() => Math.random() - 0.5)) { u.climax = t + R(0, 0.2); if (taken(u).length) t += few ? 0 : 0.42; }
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
    if (k * dur > n * 0.3) { n++; if (loud) { play('step'); s.fx.puff(f.pos, 1); } }
  });
  f.lookAt(face);
}

/** Un duel complet, jusqu'à son dénouement. */
async function duel(s: Stage, u: Duel, start: number, end: number) {
  await wait(R(0, 0.25));
  const foes = (x: Fighter) => standing(u.a.includes(x) ? u.d : u.a), fated = [...u.doomA, ...u.doomD];
  let turnA = true;
  // premiers échanges : on se jauge, on pare
  const spar = async (limit: number) => {
    while (clock.time < limit) {
      const me = standing(turnA ? u.a : u.d), you = standing(turnA ? u.d : u.a);
      if (!me.length || !you.length) return;
      await strike(s, pick(me), turnA ? you[0] : pick(you), 'parry');
      turnA = !turnA || Math.random() < 0.3;
      await wait(R(0.05, 0.3));
    }
  };
  await spar(start + u.climax - 0.7);
  await until(start + u.climax);
  for (const x of [...u.hurtA, ...u.hurtD]) { const l = foes(x); if (l.length) await strike(s, pick(l), x, 'hurt'); }
  const doomed = fated.slice();
  while (doomed.length) {
    // on garde pour la fin les victimes dont on a encore besoin pour frapper
    let i = doomed.findIndex(x => foes(x).some(y => !fated.includes(y)));
    if (i < 0) i = 0;
    const x = doomed.splice(i, 1)[0], l = foes(x), by = l.find(y => !fated.includes(y)) ?? l[0];
    if (!by) { die(s, x, turn(u.axis, R(0, 6))); continue; }
    if (doomed.length === 1 && doomed[0] === by && foes(by).length === 1) { // ils se tuent l'un l'autre
      doomed.pop();
      const k = at(by.pos, 0).sub(at(x.pos, 0)).normalize();
      await Promise.all([strike(s, by, x, 'dead', true), wait(0.5).then(() => { play('hit'); s.fx.sparks(at(by.pos, 1.3), k, 16, '#ffb050', 0.6); die(s, by, k); })]);
    } else await strike(s, by, x, 'dead', doomed.length === 0);
  }
  if (standing(u.a).length && standing(u.d).length) await spar(end);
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
  const depth = 1.2 + Math.max(...fd.map(x => Math.abs(x.pos.clone().sub(d0).dot(dir)))), center = at(d0, 0).addScaledVector(dir, -Math.min(depth, 3.5));
  const { duels, cheer } = arrange(fa, fd, f, center, dir), place = new Map<Fighter, THREE.Vector3>();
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
  shoot(s, all, fa, a0, dir, [0.5, -0.5, 0.85, -0.85], p ? 4.5 + spread * 1.7 : 4 + spread * 1.1, 1.1, 1.3, p ? 48 : 38, { cut: true, range: 7 });
  s.rig.toPos.addScaledVector(dir, 0.9);
  s.fade(false);
  play('horn');
  s.fx.motes(at(a0, 0.4), 20, A.side ? '#b06aff' : '#7fa4ff', spread);
  await wait(solo ? 0.85 : 1);

  // la charge : les attaquants courent chacun vers leur adversaire, les défenseurs avancent d'un pas et se mettent en garde
  const far = Math.max(...fa.map(x => x.pos.distanceTo(place.get(x)!))), dur = THREE.MathUtils.clamp(far / 7.6, 0.9, 2.6), back = turn(dir, Math.PI * 0.86), mid = a0.clone();
  s.rig.shot(at(a0, 3.2).addScaledVector(back, p ? 11 + spread : 7.5 + spread), at(a0, 1).addScaledVector(dir, 5), p ? 54 : 46, { cut: true, speed: 8, range: 16 });
  s.world.clear(s.rig.toPos, a0, 2);
  s.world.focusShadow((a0.x + center.x) / 2, (a0.z + center.z) / 2, Math.max(12, a0.distanceTo(center) / 2 + 9));
  void tween(dur, k => {
    mid.lerpVectors(a0, center, k);
    s.rig.toPos.copy(at(mid, 3.2 - k)).addScaledVector(back, (p ? 11 : 7.5) + spread * (1 - k));
    s.rig.toLook.copy(at(mid, 1)).addScaledVector(dir, 5 * (1 - k));
  });
  await Promise.all([
    ...fa.map((x, i) => run(x, place.get(x)!, R(0, 0.22), dur, 'Sprint_Loop', s, place.get(foe(x))!, i < 3)),
    ...fd.map(x => run(x, place.get(x)!, dur * 0.35 + R(0, 0.15), dur * 0.92, 'Jog_Fwd_Loop', s, place.get(foe(x))!).then(() => x.guard(0.15))),
  ]);

  // le choc
  s.world.focusShadow(center.x, center.z, Math.max(7, width / 2 + 3));
  const start = clock.time, count = (u: Duel) => u.doomA.length + u.doomD.length + u.hurtA.length + u.hurtD.length;
  const loud = duels.filter(u => u.doomA.length + u.doomD.length).sort((x, y) => x.climax - y.climax), end = start + Math.max(2.6, ...duels.map(u => u.climax + 0.6 * count(u)));
  play('clang');
  s.rig.trauma = 0.7;
  s.fx.shock(center);
  for (const u of duels) s.fx.puff(u.c, 4);
  let over = false;
  const fights = Promise.all(duels.map(u => duel(s, u, start, end))).then(() => { over = true; });
  for (const x of cheer) x.guard();
  const fov = p ? 52 : 42, sides = [Math.PI / 2, -Math.PI / 2, 2, -2, 1.2, -1.2];
  // en hauteur on filme la ligne de bataille depuis son extrémité, en largeur on la prend de trois quarts
  const wide = p ? width * 0.42 + 8 : fitWidth(s, width * 0.8, fov), views = p ? [1.25, -1.25, 1.9, -1.9] : [2.45, -2.45, 0.7, -0.7];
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
      shoot(s, all, [hero], look, dir, round.slice().sort(() => Math.random() - 0.5), p ? 7.6 : 6, p ? 3.6 : 3, 1.05, p ? 48 : 42, { cut: true, speed: 1 });
      s.rig.toPos.lerp(s.rig.toLook, 0.1);
      await Promise.race([fights, wait(1.7)]);
    }
  }
  const stars = ring ? [] : solo ? duels : loud.length > 3 ? [loud[0], loud[Math.floor(loud.length / 2)], loud[loud.length - 1]] : loud;
  for (const [i, u] of stars.entries()) {
    const t = start + u.climax - 0.75;
    if (!solo) { if (clock.time > t + 0.8) continue; await until(t); }
    shoot(s, all, [u.a[0], u.d[0]], u.c, u.axis, [...sides, 0.9, -0.9, 2.3, -2.3], (p ? 7 : 5) + (u.a.length + u.d.length) * 0.45, p ? 2.3 : 1.8, 1.1, p ? 48 : 40, { cut: true, speed: 1.2 });
    s.rig.toPos.lerp(s.rig.toLook, 0.12);
    if (i === stars.length - 1 && loud.includes(u)) { // ralenti sur le dernier coup
      await until(start + u.climax + 0.15);
      clock.scale = 0.4; await wait(0.42); clock.scale = 1;
      s.flash(0.1);
      s.rig.trauma = 0.8;
    }
    await wait(solo ? 0.2 : 1);
  }
  await fights;

  // ce qu'il reste
  shoot(s, [], [], center, dir, solo ? sides : views, wide * 0.95, wide * 0.36, 0.8, fov, { cut: !solo, range: wide, speed: 0.8 });
  s.rig.toPos.lerp(s.rig.toLook, 0.14);
  if (!standing(fa).length || !standing(fd).length) for (const x of [...standing(fa), ...standing(fd)]) void wait(R(0, 0.4)).then(() => x.play('Sword_Regular_C', { once: true, fade: 0.3, speed: 0.8 }));
  await outcome(s, A, D, f);
}
const lost = (n: number, q: Squad) => (!n ? '' : q.size === 1 ? `${def(q).name} tombe` : `${def(q).name} : ${n} ${n > 1 ? 'pertes' : 'perte'}`);
async function outcome(s: Stage, A: Squad, D: Squad, f: Fight) {
  const l = [lost(f.dead, D), lost(f.backDead, A)].filter(Boolean), won = f.dead >= D.hp.length;
  s.banner(won ? (D.size === 1 ? 'Terrassé !' : 'Anéantis !') : f.dead + f.backDead ? (f.ranged ? 'Touchés !' : 'Le choc') : D.size === 1 ? 'Toujours debout' : 'Tous debout', l.join('   ·   ') || 'aucune perte');
  if (won) play('drum');
  await wait(1.6);
  s.banner('');
}

// ---------------------------------------------------------------- 3. Tirs et sorts
export async function volley(s: Stage, A: Squad, D: Squad, f: Fight) {
  const fa = s.wake(A), fd = s.wake(D), all = [...fa, ...fd], u = def(A), p = s.rig.portrait, a0 = mean(fa), d0 = mean(fd), dir = at(d0, 0).sub(at(a0, 0)).normalize(), col = u.color ?? '#ffffff';
  const sa = Math.max(1.6, ...fa.map(x => x.pos.distanceTo(a0))), sd = Math.max(1.6, ...fd.map(x => x.pos.distanceTo(d0)));
  s.world.clear(a0, a0, sa + 2);
  s.world.clear(d0, d0, sd + 2);
  for (const x of fa) { x.lookAt(d0, true); if (u.magic) x.play('Spell_Simple_Idle_Loop', { fade: 0 }); else x.guard(0); }
  for (const x of fd) { x.lookAt(a0, true); x.idle(0); }
  // en joue
  s.world.focusShadow(a0.x, a0.z, sa + 5);
  shoot(s, all, fa, a0, dir, [0.6, -0.6, 0.95, -0.95], p ? 4.2 + sa * 1.8 : 3.4 + sa * 1.3, u.magic ? 0.9 : 1.5, 1.45, p ? 46 : 36, { cut: true, speed: 1, range: 6 });
  s.rig.toPos.lerp(s.rig.toLook, 0.14);
  s.fade(false);
  if (u.magic) {
    play('charge');
    let n = 0;
    await tween(1.3, k => { if (k * 34 > n) { n++; s.fx.motes(at(a0, 0.4), 3, col, 1.1); } s.fx.light(at(a0, 2.4), col, 8 + k * 26); });
  } else await wait(1.05);
  // la volée, par-dessus les épaules
  s.world.focusShadow((a0.x + d0.x) / 2, (a0.z + d0.z) / 2, a0.distanceTo(d0) / 2 + 7);
  s.rig.shot(at(a0, p ? 4 : 3.2).addScaledVector(turn(dir, Math.PI * 0.88), (p ? 7.5 : 5.5) + sa), at(d0, 1), p ? 44 : 36, { cut: true, range: 60, speed: 1 });
  s.world.clear(s.rig.toPos, a0, 1.6);
  // chaque projectile connaît déjà sa cible et son effet
  const dead = fd.slice().sort(() => Math.random() - 0.5).slice(0, f.dead), hurt = fd.filter(x => !dead.includes(x)).slice(0, f.hurt), n = u.magic ? 1 : Math.max(fa.length, dead.length + hurt.length);
  const aims: [Fighter, Res][] = [...dead.map(x => [x, 'dead'] as [Fighter, Res]), ...hurt.map(x => [x, 'hurt'] as [Fighter, Res])];
  while (aims.length < n) { const l = fd.filter(x => !dead.includes(x)); aims.push([pick(l.length ? l : fd), 'parry']); }
  const speed = u.magic ? 15 : 30, flight = a0.distanceTo(d0) / speed;
  // ceux d'en face voient venir le coup : boucliers levés, ou têtes rentrées
  void wait(flight * 0.4).then(() => { for (const x of fd) if (!dead.includes(x)) void wait(R(0, 0.2)).then(() => x.play(x.def.defend === 'shield' ? 'Idle_Shield_Loop' : 'Crouch_Idle_Loop', { fade: 0.14 })); });
  const land = (x: Fighter, res: Res, d: THREE.Vector3) => {
    const c = at(x.pos, 1.3);
    if (x.down) return;
    if (res === 'parry') {
      x.knock(d, 0.2);
      void wait(0.8).then(() => { if (!x.down && !x.busy) x.guard(0.35); });
      if (x.def.defend === 'shield') { play('clang'); s.fx.sparks(c, d.clone().negate(), 9, '#ffd9a0', 0.4); } else s.fx.puff(at(x.pos, 0).addScaledVector(d, 1), 3);
      return;
    }
    play('hit');
    s.fx.sparks(c, d, 18, col, 0.6);
    if (res === 'dead') die(s, x, d);
    else { x.play('Hit_Chest', { once: true, fade: 0.05 }); x.knock(d, 0.7); void wait(0.6).then(() => x.guard()); }
  };
  const cutTo = () => {
    const fov = p ? 48 : 40;
    s.world.focusShadow(d0.x, d0.z, sd + 6);
    shoot(s, [], [], d0, dir, [2.2, -2.2, 1.8, -1.8, 2.6, -2.6], p ? 6.5 + sd * 0.8 : 5 + sd * 1.1, p ? 4.4 : 3.4, 0.9, fov, { cut: true, speed: 1, range: 20 });
  };
  if (u.magic) {
    for (const x of fa) x.play('Spell_Simple_Shoot', { once: true, fade: 0.08 });
    await wait(0.14);
    play('blast');
    const o = at(a0, 1.5).addScaledVector(dir, 1), e = at(d0, 0.9), ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(7) }));
    s.world.scene.add(ball);
    let cut = false;
    await tween(flight, k => {
      ball.position.lerpVectors(o, e, k);
      ball.position.y += Math.sin(k * Math.PI) * 3;
      s.fx.trail(ball.position, col, 0.9);
      s.fx.trail(ball.position, col, 0.6);
      s.fx.light(ball.position, col, 34);
      if (!cut && k > 0.6) { cut = true; cutTo(); }
    });
    s.world.scene.remove(ball);
    ball.geometry.dispose();
    ball.material.dispose();
    play('blast');
    s.flash(0.16);
    s.rig.trauma = 1;
    s.fx.shock(d0, col);
    s.fx.sparks(e, V(0, 1, 0), 70, col);
    s.fx.puff(d0, 16);
    for (const x of fd) {
      const r: Res = dead.includes(x) ? 'dead' : hurt.includes(x) ? 'hurt' : 'parry', d = at(x.pos, 0).sub(at(d0, 0));
      if (d.length() < 0.3) d.copy(dir);
      land(x, r, d.normalize());
      if (r === 'parry') x.knock(d, 0.4);
    }
    if (f.dead) { clock.scale = 0.4; await wait(0.35); clock.scale = 1; }
    await wait(1.5);
  } else {
    const shots = aims.map(async ([x, res], i) => {
      const by = fa[i % fa.length];
      await wait(R(0, 0.55) + Math.floor(i / fa.length) * 0.6);
      by.play('Pistol_Shoot', { once: true, fade: 0.05 });
      play('shot');
      const o = at(by.pos, 1.5).addScaledVector(dir, 0.9), e = at(x.pos, res === 'parry' ? R(0.5, 1.5) : 1.3), d = at(x.pos, 0).sub(at(by.pos, 0)).normalize(), b = quarrel();
      s.world.scene.add(b);
      b.quaternion.setFromUnitVectors(V(0, 1, 0), e.clone().sub(o).normalize());
      await tween(o.distanceTo(e) / speed, k => { b.position.lerpVectors(o, e, k); b.position.y += Math.sin(k * Math.PI) * 0.9; if (Math.random() < 0.5) s.fx.trail(b.position, col, 0.12); });
      s.world.scene.remove(b);
      land(x, res, d);
      await wait(0.3);
      by.guard(0.3);
    });
    await wait(0.35 + flight * 0.45);
    cutTo();
    await Promise.all(shots);
    await wait(1.1);
  }
  await outcome(s, A, D, f);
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

// ---------------------------------------------------------------- 4. La marche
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
      if (i < 4 && k * dur > n * 0.16) { n++; play('step'); s.fx.puff(x.pos, 2); }
    });
    x.lookTo(face);
    x.idle(0.3);
    await wait(0.35);
  }));
}
