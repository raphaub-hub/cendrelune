// Une figurine qui a pris vie : elle joue ses animations, recule sous les coups, pare, tombe.
import * as THREE from 'three';
import { character } from './models';
import { UNITS, type Kind } from './units';

const UP = new THREE.Vector3(0, 1, 0);
export const turn = (v: THREE.Vector3, a: number) => v.clone().applyAxisAngle(UP, a);
const R = (a: number, b: number) => a + Math.random() * (b - a);

export class Fighter {
  def; body; group = new THREE.Group(); mixer: THREE.AnimationMixer;
  current?: THREE.AnimationAction; clip = '';
  /** position au sol voulue par la mise en scène */
  pos = new THREE.Vector3();
  face = 0; private wantFace = 0;
  /** recul et bascule sous les chocs, qui s'amortissent tout seuls */
  private shove = new THREE.Vector3(); private tilt = new THREE.Vector2();
  down = false; busy = 0;
  /** renversé, pas encore relevé */
  floored = false;
  /** chancelle sans tomber : on a encore besoin de lui tout de suite */
  steady = false;
  /** dernier geste de combat, pour ne pas le refaire aussitôt */
  last = '';
  /** tête rejetée vers le ciel, de 0 à 1 */
  gaze = 0;
  private censer?: THREE.Object3D; private swing = 0; private before = new THREE.Vector3();

  constructor(public kind: Kind, detail: number) {
    this.def = UNITS[kind];
    this.body = character(kind, detail);
    this.censer = this.body.bones.arme_encensoir;
    this.mixer = new THREE.AnimationMixer(this.body.root);
    this.group.rotation.order = 'YXZ';
    this.group.add(this.body.root);
  }
  reset(x: number, z: number, face: number, y = 0) {
    this.mixer.stopAllAction(); this.current = undefined; this.clip = ''; this.down = this.floored = this.steady = false; this.busy = this.gaze = 0;
    this.pos.set(x, y, z); this.face = this.wantFace = face; this.shove.set(0, 0, 0); this.tilt.set(0, 0); this.swing = 0;
    this.group.visible = true;
    this.idle(0);
    this.sync();
  }
  has(name: string) { return name in this.body.clips; }
  duration(name: string) { return this.body.clips[name].duration; }
  play(name: string, o: { fade?: number; once?: boolean; speed?: number; at?: number } = {}) {
    const c = this.body.clips[name];
    if (!c) throw new Error('Animation inconnue : ' + name);
    const a = this.mixer.clipAction(c), prev = this.current;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1);
    a.timeScale = o.speed ?? 1; a.time = o.at ?? 0;
    a.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = true;
    a.play();
    if (prev && prev !== a) { if (o.fade === 0) prev.stop(); else prev.crossFadeTo(a, o.fade ?? 0.18, false); }
    this.current = a; this.clip = name;
    return c.duration / (o.speed ?? 1);
  }
  idle(fade = 0.25) { this.play(this.def.idle, { fade, at: R(0, 1.2), speed: R(0.9, 1.1) }); }
  guard(fade = 0.22) { if (!this.down && !this.floored && this.clip !== this.def.guard) this.play(this.def.guard, { fade, at: R(0, 1.2), speed: R(0.95, 1.25) }); }
  lookAt(p: THREE.Vector3, now = false) { this.wantFace = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); if (now) this.face = this.wantFace; }
  lookTo(a: number) { this.wantFace = a; }
  /** choc reçu : d = direction, k = force */
  knock(d: THREE.Vector3, k: number) { this.shove.addScaledVector(d, k); const f = Math.atan2(d.x, d.z) - this.face; this.tilt.x += Math.cos(f) * k * 0.32; this.tilt.y -= Math.sin(f) * k * 0.32; }

  private sync() { this.group.position.copy(this.pos).add(this.shove); this.group.rotation.set(this.tilt.x, this.face, this.tilt.y); }
  update(dt: number) {
    if (!this.group.visible) return;
    this.mixer.update(dt);
    if (this.gaze) { this.body.bones.neck.rotateX(-0.45 * this.gaze); this.body.bones.head.rotateX(-0.5 * this.gaze); }
    let d = this.wantFace - this.face; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (!this.down && !this.floored) this.face += d * (1 - Math.exp(-11 * dt));
    const k = Math.exp(-dt * 5.5); this.shove.multiplyScalar(k); this.tilt.multiplyScalar(Math.exp(-dt * 7));
    this.sync();
    this.hang(dt);
  }
  /** L'encensoir pend toujours vers le bas et se balance. */
  private hang(dt: number) {
    const c = this.censer;
    if (!c) return;
    this.group.updateWorldMatrix(true, true);
    const p = c.getWorldPosition(new THREE.Vector3());
    if (dt > 0) { const v = Math.min(1, p.distanceTo(this.before) / dt / 3); this.swing += (v - this.swing) * Math.min(1, dt * 3); }
    this.before.copy(p);
    const a = performance.now() / 420, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * (0.06 + this.swing * 0.7), this.face, Math.cos(a * 0.8) * 0.05));
    c.quaternion.copy(c.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
  }
}
