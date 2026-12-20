// La mise en scène d'une attaque : dés, puis film de l'action. Le résultat est fixé avant que le film commence.
import * as THREE from 'three';
import type { Rig } from './camera';
import type { Dice } from './dice';
import type { Fx } from './fx';
import type { Mini } from './mini';
import type { World } from './world';
import { clock, ease, tween, wait } from './clock';
import { play } from './sound';

export interface Stage {
  rig: Rig; dice: Dice; fx: Fx; world: World; minis: Mini[];
  banner(t: string, sub?: string): void; pop(p: THREE.Vector3, t: string): void; fade(on: boolean): void; bars(on: boolean): void; flash(k: number): void;
}
const UP = new THREE.Vector3(0, 1, 0);
const at = (p: THREE.Vector3, y: number) => new THREE.Vector3(p.x, y, p.z);
export const TO_HIT = 4;

export async function attack(s: Stage, a: Mini, t: Mini, roll: number[]) {
  const ok = roll.map(v => v >= TO_HIT), hits = ok.filter(Boolean).length;
  const damage = Math.min(hits, t.hp), fatal = hits >= t.hp;
  const d = at(t.home, 0).sub(at(a.home, 0)).normalize();

  // 1. Les dés, vus de haut, entre les deux figurines
  const mid = a.home.clone().lerp(t.home, 0.5);
  s.world.clear(mid.clone().addScaledVector(d, -5), mid.clone().addScaledVector(d, 3), 2.4);
  hideOthers(s, a, t, mid.clone().addScaledVector(d, -4), mid, 2.6);
  s.world.focusShadow(mid.x, mid.z, 8);
  const high = s.rig.portrait ? 13 : 8;
  s.rig.shot(at(mid, high).addScaledVector(d, -high * 0.52), at(mid, 0.4), 40, { speed: 5, range: 6 });
  await wait(0.35);
  await s.dice.roll(roll, a.def.side, at(a.home, 4).lerp(at(mid, 4), 0.35), at(mid, 0), s.rig.portrait ? 1.3 : 1.6);
  await wait(0.15);
  s.banner(hits === 0 ? 'Raté !' : hits === 1 ? '1 touche' : `${hits} touches !`, `${TO_HIT} ou plus pour toucher`);
  if (hits) play('drum');
  await s.dice.highlight(ok);
  await wait(0.8);

  // 2. Le film
  s.fade(true);
  await wait(0.24);
  s.banner('');
  s.dice.clear();
  s.world.showAll();
  for (const m of s.minis) m.group.visible = m.base.visible = true;
  s.bars(true);
  for (const m of [a, t]) { m.awake = true; m.lookAt(m === a ? t.home : a.home); }
  if (a.def.attack.type === 'melee') await melee(s, a, t, d, hits, damage, fatal);
  else await ranged(s, a, t, d, hits, damage, fatal);

  // 3. Retour à la table, chacun sur son socle
  s.fade(true);
  await wait(0.26);
  clock.scale = 1;
  s.bars(false);
  s.world.showAll();
  for (const m of s.minis) m.group.visible = m.base.visible = true;
  a.rest();
  t.rest();
  s.world.focusShadow(0, 0, 21);
  return { hits, fatal };
}

/** Écarte les figurines qui boucheraient le plan. */
function hideOthers(s: Stage, a: Mini, t: Mini, from: THREE.Vector3, to: THREE.Vector3, w: number) {
  const line = new THREE.Line3(at(from, 0), at(to, 0)), q = new THREE.Vector3();
  for (const m of s.minis) if (m !== a && m !== t) {
    line.closestPointToPoint(m.home, true, q);
    if (q.distanceTo(m.home) < w) m.group.visible = m.base.visible = false;
  }
}
/** Place la caméra en dégageant la vue, et choisit le côté le moins encombré. */
function frame(s: Stage, a: Mini, t: Mini, subject: THREE.Vector3, d: THREE.Vector3, angle: number, dist: number, y: number, look: number, fov: number, o: Parameters<Rig['shot']>[3] = {}) {
  const pos = at(subject, y).addScaledVector(d.clone().applyAxisAngle(UP, angle), dist);
  s.world.clear(pos, subject, 1);
  hideOthers(s, a, t, pos, subject, 1.3);
  s.rig.shot(pos, at(subject, look), fov, o);
}
function side(s: Stage, c: THREE.Vector3, d: THREE.Vector3) {
  const score = (k: number) => { const p = c.clone().addScaledVector(d.clone().applyAxisAngle(UP, k), 4); return s.world.scenery.reduce((n, o) => n + (Math.hypot(o.x - p.x, o.z - p.z) < 3 + o.r ? 1 : 0), 0); };
  return score(Math.PI / 2) <= score(-Math.PI / 2) ? 1 : -1;
}

/** Carreau d'arbalète */
function quarrel() {
  const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.8 }), steel = new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 1, roughness: 0.35 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), wood));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), steel);
  tip.position.y = 0.52;
  g.add(tip);
  for (const r of [0, Math.PI / 2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.008), wood); f.position.y = -0.36; f.rotation.y = r; g.add(f); }
  return g;
}

async function melee(s: Stage, a: Mini, t: Mini, d: THREE.Vector3, hits: number, damage: number, fatal: boolean) {
  const k = a.def.attack, reach = k.reach ?? 1.9, p = s.rig.portrait;
  const stop = at(t.home, 0).addScaledVector(d, -reach), clash = stop.clone().lerp(at(t.home, 0), 0.5), sd = side(s, clash, d);
  s.world.clear(a.home, t.home, 0.9);
  hideOthers(s, a, t, a.home, t.home, 1);
  s.world.focusShadow(a.home.x, a.home.z, 7);

  // elle descend de son socle et prend vie
  frame(s, a, t, at(a.home, 0), d, sd * 0.5, p ? 5.6 : 4.2, 1, 1.35, p ? 46 : 36, { cut: true });
  s.rig.toPos.addScaledVector(d, -0.7);
  s.fade(false);
  a.play('Sword_Idle', { fade: 0 });
  t.play(t.def.idle, { fade: 0 });
  s.fx.motes(at(a.home, 0.3), 26, a.def.side ? '#ff4a22' : '#9fb8e0');
  play('whoosh');
  await wait(0.95);

  // la course
  a.pos.y = 0; // elle saute du socle
  const from = a.pos.clone(), len = from.distanceTo(stop), dur = Math.max(0.6, len / 7.4);
  a.play('Sprint_Loop', { speed: 1.05, fade: 0.14 });
  let foot = 0;
  const back = d.clone().applyAxisAngle(UP, Math.PI - sd * 0.5);
  s.rig.shot(at(from, 2).addScaledVector(back, p ? 6 : 4.6), at(from, 1.3).addScaledVector(d, 2), p ? 52 : 44, { cut: true, speed: 9, range: 9 });
  await tween(dur, u => {
    a.pos.lerpVectors(from, stop, u * 0.85 + ease(u) * 0.15);
    s.rig.toPos.copy(at(a.pos, 1.8)).addScaledVector(back, p ? 6 : 4.6);
    s.rig.toLook.copy(at(a.pos, 1.3)).addScaledVector(d, 2);
    if (u * dur > foot) { foot += 0.31; play('step'); s.fx.puff(a.pos, 4); }
  });

  // le choc, caméra fixe
  s.world.focusShadow(clash.x, clash.z, 5);
  frame(s, a, t, clash, d, sd * (p ? 1.42 : 1.5), p ? 8.2 : 5.6, p ? 1.7 : 1.25, 1.15, p ? 50 : 40, { cut: true, speed: 1.2 });
  s.rig.toPos.lerp(s.rig.toLook, 0.14);
  for (const m of s.minis) if (m !== a && m !== t && Math.min(m.home.distanceTo(stop), m.home.distanceTo(clash)) < 2.6) m.group.visible = m.base.visible = false;
  const name = fatal && k.finisher ? k.finisher : k.clip, sp = (k.speed ?? 1) * 0.9, hit = (fatal && k.finAt ? k.finAt : k.at) / sp;
  a.play(name, { once: true, fade: 0.08, speed: sp });
  play('whoosh');
  if (!hits && t.def.guard === 'block') t.play('Sword_Block', { once: true, speed: 1.5, fade: 0.08 });
  if (fatal) { await wait(hit * 0.55); clock.scale = 0.35; await wait(hit * 0.45); } else await wait(hit);
  await impact(s, t, d, hits, damage, fatal, '#ffb050');
  await wait(Math.min(0.8, Math.max(0.35, a.duration(name) / sp - hit - 0.3)));
  if (fatal) { a.play('Sword_Idle', { fade: 0.4 }); s.rig.speed = 2.5; s.rig.toLook.lerp(at(a.pos, 1.25), 0.75); await wait(1.2); } else await wait(0.35);
}

async function ranged(s: Stage, a: Mini, t: Mini, d: THREE.Vector3, hits: number, damage: number, fatal: boolean) {
  const k = a.def.attack, p = s.rig.portrait, magic = k.type === 'magic', col = k.color ?? '#ffffff', sd = side(s, a.home, d);
  s.world.clear(a.home, t.home, 0.7);
  hideOthers(s, a, t, a.home, t.home, 0.9);
  s.world.focusShadow(a.home.x, a.home.z, 6);
  t.play(t.def.idle, { fade: 0 });

  // préparation, de face
  frame(s, a, t, at(a.home, 0), d, sd * 0.55, p ? 5.4 : 4.2, magic ? 0.8 : 1.3, 1.45, p ? 46 : 36, { cut: true, speed: 1 });
  s.rig.toPos.lerp(s.rig.toLook, 0.18);
  s.fade(false);
  if (magic) {
    a.play('Spell_Simple_Idle_Loop', { fade: 0 });
    play('charge');
    let n = 0;
    await tween(1.25, u => { if (u * 30 > n) { n++; s.fx.motes(at(a.home, 0.4), 3, col, 1.1); } s.fx.flash.position.copy(at(a.home, 2.4)); s.fx.flash.color.set(col); s.fx.flash.intensity = 8 + u * 22; });
  } else {
    a.play('Pistol_Idle_Loop', { fade: 0 });
    await wait(1.05);
  }

  // le tir, par-dessus l'épaule
  s.world.focusShadow((a.home.x + t.home.x) / 2, (a.home.z + t.home.z) / 2, a.home.distanceTo(t.home) / 2 + 3);
  frame(s, a, t, at(a.home, 0).addScaledVector(d, 1), d, Math.PI - sd * 0.42, p ? 5.2 : 4.4, 2.3, 1.4, p ? 50 : 42, { cut: true, range: 12 });
  a.play(k.clip, { once: true, fade: 0.08 });
  await wait(k.at);
  play(magic ? 'blast' : 'shot');
  const start = at(a.pos, 1.45).addScaledVector(d, 1), miss = hits === 0;
  const end = at(t.home, miss ? 1.9 : 1.25).addScaledVector(d, miss ? 5 : -0.35).addScaledVector(d.clone().applyAxisAngle(UP, Math.PI / 2), miss ? 1.1 : 0);
  const bolt = magic ? new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(7) })) : quarrel();
  if (!magic) bolt.quaternion.setFromUnitVectors(UP, d);
  s.world.scene.add(bolt);
  s.fx.sparks(start, d, magic ? 24 : 12, col);
  const len = start.distanceTo(end), dur = len / (magic ? 13 : 21), behind = d.clone().applyAxisAngle(UP, Math.PI - sd * 0.28);
  let dodged = false;
  await tween(dur, u => {
    bolt.position.lerpVectors(start, end, u);
    if (magic) bolt.position.y += Math.sin(u * Math.PI) * 0.8;
    s.fx.trail(bolt.position, col, magic ? 0.65 : 0.16);
    if (magic) { s.fx.flash.position.copy(bolt.position); s.fx.flash.intensity = 26; }
    if (u > 0.12 && bolt.position.distanceTo(t.home) > (p ? 3.5 : 2.5) && u < 0.7) { s.rig.speed = 7; s.rig.toPos.copy(bolt.position).addScaledVector(behind, p ? 5 : 3.8).setY(2.2); s.rig.toLook.copy(at(t.home, 1.2)); }
    if (miss && !dodged && u > 0.45) { dodged = true; t.play(t.def.guard === 'block' ? 'Sword_Block' : 'Roll', { once: true, speed: 1.3 }); }
  });
  s.world.scene.remove(bolt);
  if (bolt instanceof THREE.Mesh) { bolt.geometry.dispose(); (bolt.material as THREE.Material).dispose(); }

  // l'impact, caméra fixe
  if (!miss) {
    frame(s, a, t, at(t.home, 0), d, Math.PI - sd * 0.85, p ? 5.6 : 4.6, 1.5, 1.1, p ? 46 : 38, { cut: true, speed: 1.2 });
    s.world.focusShadow(t.home.x, t.home.z, 5);
    if (magic) play('blast');
    if (fatal) clock.scale = 0.35;
  }
  await impact(s, t, d, hits, damage, fatal, col, !miss);
  await wait(fatal ? 1.3 : 0.75);
}

async function impact(s: Stage, t: Mini, d: THREE.Vector3, hits: number, damage: number, fatal: boolean, col: string, contact = true) {
  const p = at(t.home, 1.3).addScaledVector(d, -0.45);
  if (!hits) {
    if (contact) { play('clang'); s.fx.sparks(p, d.clone().negate(), 26, '#cfe0ff'); s.rig.trauma = 0.4; if (t.def.guard === 'dodge') t.play('Roll', { once: true, fade: 0.05, speed: 1.2 }); }
    s.banner(contact && t.def.guard === 'block' ? 'Paré !' : 'Esquivé !');
    await wait(0.7);
    s.banner('');
    return;
  }
  t.hp -= damage;
  play('hit'); play('clang');
  s.flash(fatal ? 0.2 : 0.11);
  s.rig.trauma = fatal ? 1 : 0.7;
  s.fx.sparks(p, d, fatal ? 80 : 46, col);
  s.fx.shock(t.home, col);
  s.fx.puff(t.home, fatal ? 22 : 10, t.def.side ? '#b7a98a' : '#8d8071');
  s.pop(at(t.home, 2.5), '−' + damage);
  const from = t.pos.clone(), to = from.clone().addScaledVector(d, fatal ? 0.35 : 0.2);
  if (fatal) { t.play('Death01', { once: true, fade: 0.06, speed: 1.15 }); if (t.def.bones) play('bones'); } else t.play(hits > 1 ? 'Hit_Head' : 'Hit_Chest', { once: true, fade: 0.04 });
  // l'image se fige un instant au moment du choc
  const before = clock.scale;
  clock.scale = 0.06;
  await wait(0.006);
  clock.scale = before;
  if (!fatal) void wait(0.9).then(() => { if (t.alive && t.awake) t.play('Sword_Idle', { fade: 0.25 }); });
  await tween(fatal ? 0.3 : 0.22, u => t.pos.lerpVectors(from, to, ease(u)));
  clock.scale = 1;
}
