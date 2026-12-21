// Les figurines au repos, dessinées en série, leurs socles et les bannières des escouades.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground, rimLight, statue } from './models';
import { ARMIES, UNITS, type Kind, type Side } from './units';

const MAX = 40;
const rimGeo = new THREE.CylinderGeometry(0.93, 1.02, 0.18, 28), lineGeo = new THREE.TorusGeometry(0.975, 0.035, 6, 36).rotateX(Math.PI / 2);
/** dessus de socle : terre bosselée et cailloux */
function soil() {
  const disc = new THREE.PlaneGeometry(1.86, 1.86, 10, 10).rotateX(-Math.PI / 2), p = disc.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.93, z = p.getZ(i) / 0.93, a = x * Math.sqrt(1 - z * z / 2), b = z * Math.sqrt(1 - x * x / 2), r = Math.hypot(a, b); // carré → disque
    p.setXYZ(i, a * 0.925, (Math.sin(a * 7 + 1) * Math.cos(b * 6) * 0.016 + 0.022) * (1 - r ** 4), b * 0.925);
  }
  const rocks = [0, 1, 2, 3].map(i => {
    const q = new THREE.DodecahedronGeometry(0.1, 0), o = new THREE.Object3D(), a = i * 2.4;
    o.position.set(Math.cos(a) * (0.62 + (i % 2) * 0.16), 0.03, Math.sin(a) * (0.62 + (i % 2) * 0.16)); o.scale.set(0.6 + (i % 3) * 0.4, 0.5, 0.8); o.rotation.set(i, a, 0); o.updateMatrix();
    return q.applyMatrix4(o.matrix);
  });
  const g = mergeGeometries([disc.toNonIndexed(), ...rocks.map(r => (r.index ? r.toNonIndexed() : r))]);
  g.computeVertexNormals();
  return g;
}

/** Deux finesses : de près et de loin. */
const DETAIL = [0.34, 0.09], POSES = 2;
export interface Figure { kind: Kind; x: number; z: number; y?: number; face: number; pose: number; near: boolean }

export class Crowd {
  private sets = new Map<string, THREE.InstancedMesh[]>();
  private soil: THREE.InstancedMesh; private rim: THREE.InstancedMesh; private lines: THREE.InstancedMesh[];
  private o = new THREE.Object3D();
  constructor(public scene: THREE.Scene) {
    const top = new THREE.MeshStandardMaterial({ map: ground.cendre, normalMap: ground.cendre_n, roughness: 1, color: '#b9aea4' }), dark = new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.38 });
    rimLight(top, 0.3); rimLight(dark, 0.8);
    this.soil = this.make(soil(), top, MAX * 3); this.rim = this.make(rimGeo, dark, MAX * 3);
    this.lines = [0, 1].map(() => this.make(lineGeo, new THREE.MeshStandardMaterial({ emissiveIntensity: 0.55, roughness: 0.5 }), MAX * 2));
  }
  /** Le liseré des socles prend la couleur de l'armée de chaque camp. */
  colors(c: [string, string]) { this.lines.forEach((m, i) => { const t = m.material as THREE.MeshStandardMaterial; t.color.set(c[i]); t.emissive.set(c[i]); }); }
  private make(g: THREE.BufferGeometry, m: THREE.Material, n: number) {
    const i = new THREE.InstancedMesh(g, m, n);
    i.count = 0; i.castShadow = i.receiveShadow = true; i.frustumCulled = false;
    this.scene.add(i);
    return i;
  }
  /** Prépare à l'avance toutes les statues d'une sorte. */
  prepare(kind: Kind) {
    const u = UNITS[kind];
    for (let p = 0; p < POSES; p++) for (let l = 0; l < 2; l++) this.sets.set(`${kind}${p}${l}`, statue(kind, u.idle, p ? 1 : 0.15, DETAIL[l]).map(s => this.make(s.geo, s.mat, MAX)));
  }
  set(figures: Figure[], bases: { side: Side; x: number; z: number }[]) {
    for (const l of this.sets.values()) for (const m of l) m.count = 0;
    for (const f of figures) {
      this.o.position.set(f.x, f.y ?? 0.195, f.z); this.o.rotation.set(0, f.face, 0); this.o.updateMatrix();
      for (const m of this.sets.get(`${f.kind}${f.pose % POSES}${f.near ? 0 : 1}`)!) if (m.count < MAX) { m.setMatrixAt(m.count++, this.o.matrix); m.instanceMatrix.needsUpdate = true; }
    }
    for (const m of [this.soil, this.rim, ...this.lines]) m.count = 0;
    bases.forEach((b, i) => {
      for (const [m, y] of [[this.soil, 0.182], [this.rim, 0.09], [this.lines[b.side], 0.172]] as const) { this.o.position.set(b.x, y, b.z); this.o.rotation.set(0, m === this.soil ? i * 1.3 : 0, 0); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix); m.instanceMatrix.needsUpdate = true; }
    });
  }
  show(on: boolean) { for (const l of this.sets.values()) for (const m of l) m.visible = on; for (const m of [this.soil, this.rim, ...this.lines]) m.visible = on; }
}

/** Étendard planté derrière l'escouade, pour la reconnaître de loin. */
export function banner(kind: Kind) {
  const u = UNITS[kind], g = new THREE.Group(), c = document.createElement('canvas'), hero = u.family === 'heros', a = ARMIES[u.army];
  c.width = 128; c.height = 224;
  const x = c.getContext('2d')!, [base, deep, trim] = [...a.flag, a.trim];
  const shade = x.createLinearGradient(0, 0, 0, 224); shade.addColorStop(0, base); shade.addColorStop(1, deep);
  x.beginPath(); x.moveTo(4, 0); x.lineTo(124, 0); x.lineTo(124, 180); x.lineTo(94, 206); x.lineTo(64, 178); x.lineTo(34, 220); x.lineTo(4, 184); x.closePath();
  x.fillStyle = shade; x.fill(); x.lineWidth = 9; x.strokeStyle = trim; x.stroke();
  x.fillStyle = trim; x.font = '84px "Segoe UI Symbol","Noto Sans Symbols 2",serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(u.sign + '\uFE0E', 64, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(1.5, 2.6, 8, 10).translate(0, -1.3, 0), p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3.2 + p.getY(i) * 1.6) * 0.1 * (-p.getY(i) / 2.6 + 0.15));
  geo.computeVertexNormals();
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.22 }));
  const wood = new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 0.7 }), gold = new THREE.MeshStandardMaterial({ color: a.metal, metalness: 1, roughness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 5, 8).translate(0, 2.5, 0), wood), bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 8).rotateZ(Math.PI / 2).translate(0, 4.6, 0), gold), tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6).translate(0, 5.2, 0), gold);
  cloth.position.set(0, 4.6, 0.07);
  g.add(cloth, pole, bar, tip);
  if (hero) g.scale.setScalar(1.15);
  g.traverse(o => { o.castShadow = true; });
  return g;
}
