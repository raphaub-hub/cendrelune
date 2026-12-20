import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { character, ground, prop, rimLight } from './models';
import { UNITS, type Kind } from './units';

const SIDE = ['#5d7590', '#8e1f1a'];
const rimGeo = new THREE.CylinderGeometry(0.93, 1.02, 0.18, 48);
const lineGeo = new THREE.TorusGeometry(0.975, 0.02, 8, 56).rotateX(Math.PI / 2);
const hitGeo = new THREE.CylinderGeometry(1.15, 1.15, 3, 10);
const ringGeo = new THREE.RingGeometry(1.1, 1.3, 48).rotateX(-Math.PI / 2);
const matRim = new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.38 });
const matLine = SIDE.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.5 }));
let matTop: THREE.MeshStandardMaterial | undefined;
/** dessus de socle : terre bosselée et cailloux, modelés une fois puis tournés différemment pour chacun */
let topGeo: THREE.BufferGeometry | undefined;
function soil() {
  if (topGeo) return topGeo;
  const g = new THREE.CircleGeometry(0.925, 40, 0, Math.PI * 2).rotateX(-Math.PI / 2), disc = new THREE.PlaneGeometry(1.86, 1.86, 18, 18).rotateX(-Math.PI / 2), p = disc.attributes.position as THREE.BufferAttribute;
  g.dispose();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.93, z = p.getZ(i) / 0.93, a = x * Math.sqrt(1 - z * z / 2), b = z * Math.sqrt(1 - x * x / 2), r = Math.hypot(a, b); // carré → disque
    p.setXYZ(i, a * 0.925, (Math.sin(a * 7 + 1) * Math.cos(b * 6) * 0.016 + 0.022) * (1 - r ** 4), b * 0.925);
  }
  const rocks = [0, 1, 2, 3, 4, 5].map(i => {
    const q = new THREE.DodecahedronGeometry(0.1, 1), v = q.attributes.position as THREE.BufferAttribute, o = new THREE.Object3D(), a = i * 2.4;
    for (let k = 0; k < v.count; k++) { const n = 1 + 0.25 * Math.sin(v.getX(k) * 60 + i) * Math.cos(v.getZ(k) * 50 + v.getY(k) * 30); v.setXYZ(k, v.getX(k) * n, v.getY(k) * n * 0.7, v.getZ(k) * n); }
    o.position.set(Math.cos(a) * (0.62 + (i % 2) * 0.16), 0.03, Math.sin(a) * (0.62 + (i % 2) * 0.16)); o.scale.setScalar(0.5 + (i % 3) * 0.35); o.rotation.set(i, a, 0); o.updateMatrix();
    return q.applyMatrix4(o.matrix);
  });
  topGeo = mergeGeometries([disc.toNonIndexed(), ...rocks.map(r => (r.index ? r.toNonIndexed() : r))]);
  topGeo.computeVertexNormals();
  return topGeo;
}

export class Mini {
  def; hp: number; body; face: number;
  group = new THREE.Group();
  base = new THREE.Group();
  home = new THREE.Vector3();
  mixer: THREE.AnimationMixer;
  current?: THREE.AnimationAction;
  awake = false;
  hit: THREE.Mesh;
  ring: THREE.Mesh;
  private censer?: THREE.Object3D;
  private swing = 0;
  private before = new THREE.Vector3();

  constructor(public kind: Kind, x: number, z: number, public id: number) {
    this.def = UNITS[kind];
    this.hp = this.def.hp;
    this.body = character(kind);
    this.censer = this.body.bones.arme_encensoir;
    this.home.set(x, 0, z);
    this.face = (this.def.side === 0 ? Math.PI : 0) + Math.sin(id * 2.3) * 0.28;
    this.mixer = new THREE.AnimationMixer(this.body.root);
    this.group.add(this.body.root);
    this.base.position.copy(this.home);
    if (!matTop) { matTop = new THREE.MeshStandardMaterial({ map: ground.cendre, normalMap: ground.cendre_n, roughness: 1, color: '#b9aea4' }); rimLight(matTop, 0.3); rimLight(matRim, 0.8); }
    const top = new THREE.Mesh(soil(), matTop), rim = new THREE.Mesh(rimGeo, matRim), line = new THREE.Mesh(lineGeo, matLine[this.def.side]);
    top.position.y = 0.182; top.rotation.y = id * 1.3; rim.position.y = 0.09; line.position.y = 0.172;
    this.base.add(top, rim, line);
    if (id % 3 === 0 || this.def.bones) { const s = prop('crane'); s.position.set(Math.cos(id) * 0.62, 0.17, Math.abs(Math.sin(id)) * 0.5 * (this.def.side ? 1 : -1)); s.rotation.set(-0.2, id + (this.def.side ? 0 : Math.PI), 0.25); this.base.add(s); }
    top.receiveShadow = rim.castShadow = rim.receiveShadow = true;
    this.hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.hit.position.y = 1.4;
    this.hit.visible = false; // invisible à l'écran, mais interrogé directement par le toucher
    this.hit.userData.mini = this;
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#e03a18').multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.ring.position.y = 0.05;
    this.ring.visible = false;
    this.base.add(this.hit, this.ring);
    this.rest();
  }

  get alive() { return this.hp > 0; }
  get pos() { return this.group.position; }
  duration(name: string) { return this.body.clips[name].duration; }

  play(name: string, o: { fade?: number; once?: boolean; speed?: number; at?: number } = {}) {
    const c = this.body.clips[name];
    if (!c) throw new Error('Animation inconnue : ' + name);
    const a = this.mixer.clipAction(c), prev = this.current;
    a.reset();
    a.enabled = true;
    a.setEffectiveWeight(1);
    a.timeScale = o.speed ?? 1;
    a.time = o.at ?? 0;
    a.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = true;
    a.play();
    if (prev && prev !== a) { if (o.fade === 0) prev.stop(); else prev.crossFadeTo(a, o.fade ?? 0.18, false); }
    this.current = a;
    return c.duration / (o.speed ?? 1);
  }

  /** Debout sur son socle, figée comme une vraie figurine. */
  rest() {
    this.mixer.stopAllAction();
    this.current = undefined;
    this.awake = false;
    this.pos.set(this.home.x, 0.195, this.home.z);
    this.group.rotation.y = this.face;
    if (this.alive) this.play(this.def.idle, { fade: 0, at: (this.id * 0.37) % this.duration(this.def.idle) });
    else this.play('Death01', { fade: 0, once: true, at: this.duration('Death01') - 0.01 });
    this.mixer.update(0);
    this.swing = 0;
    this.hang(0);
  }

  lookAt(p: THREE.Vector3) { this.group.rotation.y = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  /** L'encensoir pend toujours vers le bas et se balance. */
  private hang(dt: number) {
    const c = this.censer;
    if (!c) return;
    const p = c.getWorldPosition(new THREE.Vector3());
    if (dt > 0) { const v = Math.min(1, p.distanceTo(this.before) / dt / 3); this.swing += (v - this.swing) * Math.min(1, dt * 3); }
    this.before.copy(p);
    const a = performance.now() / 420, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * (0.06 + this.swing * 0.7), this.group.rotation.y, Math.cos(a * 0.8) * 0.05));
    c.quaternion.copy(c.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
  }
  update(dt: number) { if (this.awake) { this.mixer.update(dt); this.hang(dt); } }
}
