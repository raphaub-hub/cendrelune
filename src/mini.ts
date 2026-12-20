import * as THREE from 'three';
import { character, clips, miniature } from './models';
import { UNITS, type Kind } from './units';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SIDE = ['#3d6fd0', '#b3202f'];
const topGeo = new THREE.CylinderGeometry(0.86, 0.9, 0.05, 40);
const rimGeo = new THREE.CylinderGeometry(0.9, 1, 0.17, 40);
const lineGeo = new THREE.TorusGeometry(0.955, 0.028, 8, 48).rotateX(Math.PI / 2);
const rockGeo = new THREE.DodecahedronGeometry(0.13, 0);
const hitGeo = new THREE.CylinderGeometry(1.15, 1.15, 3, 10);
const ringGeo = new THREE.RingGeometry(1.1, 1.32, 48).rotateX(-Math.PI / 2);
const matTop = new THREE.MeshStandardMaterial({ color: '#4a3b2c', roughness: 1 });
const matRim = new THREE.MeshStandardMaterial({ color: '#15141a', roughness: 0.42 });
const matRock = new THREE.MeshStandardMaterial({ color: '#8a8782', roughness: 0.95 });
const matLine = SIDE.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.5 }));
miniature(matTop, 0.6);
miniature(matRock, 0.8);

export class Mini {
  def; hp: number; paint: string; body; face: number;
  group = new THREE.Group();
  base = new THREE.Group();
  home = new THREE.Vector3();
  mixer: THREE.AnimationMixer;
  current?: THREE.AnimationAction;
  awake = false;
  hit: THREE.Mesh;
  ring: THREE.Mesh;

  constructor(public kind: Kind, x: number, z: number, public id: number) {
    this.def = UNITS[kind];
    this.hp = this.def.hp;
    this.paint = this.def.paint;
    this.body = character(kind);
    this.home.set(x, 0, z);
    this.face = this.def.side === 0 ? Math.PI : 0;
    this.mixer = new THREE.AnimationMixer(this.body.root);
    this.group.add(this.body.root);
    this.base.position.copy(this.home);
    const top = new THREE.Mesh(topGeo, matTop), rim = new THREE.Mesh(rimGeo, matRim), line = new THREE.Mesh(lineGeo, matLine[this.def.side]);
    top.position.y = 0.18; rim.position.y = 0.085; line.position.y = 0.17;
    this.base.add(top, rim, line);
    const rocks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Object3D(), a = id * 1.7 + i * 1.5;
      r.position.set(Math.cos(a) * 0.7, 0.22, Math.sin(a) * 0.7);
      r.rotation.set(i, a, 0);
      r.scale.setScalar(0.6 + ((i * 7 + id) % 5) / 6);
      r.updateMatrix();
      rocks.push(rockGeo.clone().applyMatrix4(r.matrix));
    }
    const stones = new THREE.Mesh(mergeGeometries(rocks), matRock);
    this.base.add(stones);
    top.receiveShadow = stones.receiveShadow = rim.castShadow = true;
    this.hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.hit.position.y = 1.4;
    this.hit.visible = false; // invisible à l'écran, mais interrogé directement par le toucher
    this.hit.userData.mini = this;
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a30').multiplyScalar(2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.ring.position.y = 0.05;
    this.ring.visible = false;
    this.base.add(this.hit, this.ring);
    this.rest();
  }

  get alive() { return this.hp > 0; }
  get pos() { return this.group.position; }

  play(name: string, o: { fade?: number; once?: boolean; speed?: number; at?: number } = {}) {
    const c = clips[name];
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
    if (prev && prev !== a) { if (o.fade === 0) prev.stop(); else prev.crossFadeTo(a, o.fade ?? 0.15, false); }
    this.current = a;
    return c.duration / (o.speed ?? 1);
  }

  /** Debout sur son socle, figée comme une vraie figurine. */
  rest() {
    this.mixer.stopAllAction();
    this.current = undefined;
    this.awake = false;
    this.pos.set(this.home.x, 0.2, this.home.z);
    this.group.rotation.y = this.face;
    if (this.alive) this.play(this.def.idle, { fade: 0, at: (this.id * 0.37) % 1 });
    else { const n = this.deathClip(); this.play(n, { fade: 0, once: true, at: clips[n].duration - 0.01 }); }
    this.mixer.update(0);
    this.shrinkHead();
  }

  deathClip() { return this.def.side === 1 ? 'Death_C_Skeletons' : 'Death_A'; }
  lookAt(p: THREE.Vector3) { this.group.rotation.y = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  /** Les têtes d'origine sont très grosses : on les réduit pour une allure plus héroïque. */
  shrinkHead() { this.body.bones.head.scale.setScalar(this.def.head ?? 0.74); }
  update(dt: number) { if (this.awake) { this.mixer.update(dt); this.shrinkHead(); } }
}
