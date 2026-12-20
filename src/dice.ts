import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tween, easeOut } from './clock';
import { play } from './sound';

const SIZE = 0.95;
// Faces de la boîte dans l'ordre de three.js : +x, -x, +y, -y, +z, -z (les faces opposées font 7)
const VALUES = [3, 4, 1, 6, 2, 5];
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(n => new THREE.Vector3(...(n as [number, number, number])));
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

function face(v: number, bg: string, edge: string, pip: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 20, 64, 64, 92);
  r.addColorStop(0, bg); r.addColorStop(1, edge);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  g.fillStyle = pip;
  for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(64 + x * 31, 64 + y * 31, v === 1 ? 17 : 12.5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Dice {
  sets: THREE.Material[][];
  meshes: THREE.Mesh[] = [];
  geo = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 4, 0.13);
  constructor(public scene: THREE.Scene) {
    const mk = (bg: string, edge: string, pip: string) => VALUES.map(v => new THREE.MeshStandardMaterial({ map: face(v, bg, edge, pip), roughness: 0.28, metalness: 0.05 }));
    this.sets = [mk('#2b3442', '#11161e', '#d5dbe4'), mk('#b9a884', '#6f5d3f', '#3a0806')];
  }
  /** Montre un dé de chaque couleur hors de vue, le temps de préparer leurs matières. */
  warm() { this.clear(); for (const set of this.sets) { const m = new THREE.Mesh(this.geo, set); m.position.y = -4; m.frustumCulled = false; this.scene.add(m); this.meshes.push(m); } }
  clear() { for (const m of this.meshes) this.scene.remove(m); this.meshes = []; }

  /** Lance les dés vers `to`. Le résultat est déjà connu : le mouvement est construit pour finir dessus. */
  async roll(values: number[], side: number, from: THREE.Vector3, to: THREE.Vector3, gap = 1.6) {
    this.clear();
    const dir = to.clone().sub(from).setY(0).normalize(), right = new THREE.Vector3(-dir.z, 0, dir.x);
    await Promise.all(values.map((v, i) => {
      const m = new THREE.Mesh(this.geo, this.sets[side]);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.meshes.push(m);
      const end = to.clone().addScaledVector(right, (i - (values.length - 1) / 2) * gap).addScaledVector(dir, i % 2 ? 0.6 : -0.4);
      const start = from.clone().addScaledVector(right, (i - 1) * 0.5);
      // face voulue vers le haut, avec un angle libre autour de la verticale
      const up = new THREE.Quaternion().setFromUnitVectors(NORMALS[VALUES.indexOf(v)], new THREE.Vector3(0, 1, 0));
      const rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 0.9).multiply(up);
      const axis = right.clone().multiplyScalar(1).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(0.8)).normalize();
      const q = new THREE.Quaternion(), turns = 9 + Math.random() * 4;
      const hits = [0.34, 0.6, 0.78, 0.9, 1]; // instants des rebonds
      let next = 0;
      return tween(1.25 + i * 0.12, k => {
        m.position.lerpVectors(start, end, easeOut(k));
        while (next < hits.length - 1 && k >= hits[next]) { next++; play('die'); }
        const a = next ? hits[next - 1] : 0, b = hits[next], u = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1);
        const h = next ? [0, 1.5, 0.65, 0.22, 0.05][next] * 4 * u * (1 - u) : start.y * (1 - u * u);
        const spin = (1 - k) ** 1.6;
        m.position.y = SIZE / 2 + Math.max(0, h) + Math.min(0.2, spin * 0.5);
        m.quaternion.copy(q.setFromAxisAngle(axis, -turns * spin)).multiply(rest);
      });
    }));
  }
  /** Fait ressortir les dés qui touchent. */
  async highlight(ok: boolean[]) {
    const from = this.meshes.map(m => m.position.y);
    await tween(0.3, k => this.meshes.forEach((m, i) => { m.scale.setScalar(ok[i] ? 1 + 0.22 * k : 1 - 0.3 * k); m.position.y = from[i] + (ok[i] ? 0.4 * k : 0); }));
  }
}
