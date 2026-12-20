import * as THREE from 'three';
import { BOARD } from './world';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Deux façons de filmer : « table » (le joueur tourne, glisse et zoome) et « film » (plans imposés pendant une attaque). */
export class Rig {
  cam = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  mode: 'table' | 'film' = 'table';
  focus = V(); dist = 40; yaw = 0; pitch = 0.85;
  zoomed = false;
  /** flou : largeur de la zone nette autour du sujet */
  range = 14;
  speed = 4;
  private pos = V(0, 30, 40);
  private look = V();
  private fov = 42;
  toPos = V(); toLook = V(); toFov = 42;
  trauma = 0;
  private time = 0;
  private shift = 0;

  resize(w: number, h: number) {
    this.cam.aspect = w / h;
    if (this.mode === 'table' && !this.zoomed) this.dist = this.fit();
  }
  get portrait() { return this.cam.aspect < 0.85; }
  get tableFov() { return this.portrait ? 46 : 40; }

  /** Distance à laquelle tout le plateau tient à l'écran, quel que soit le téléphone. */
  fit() {
    const v = THREE.MathUtils.degToRad(this.tableFov) / 2, h = Math.atan(Math.tan(v) * this.cam.aspect);
    return Math.max((BOARD.w / 2 - 0.4) / Math.tan(h) + 4, 13.5 / Math.tan(v) * 0.86);
  }
  wholeTable() {
    this.mode = 'table'; this.zoomed = false; this.focus.set(0, 0, this.portrait ? 0.5 : 1.2); this.yaw = 0; this.pitch = this.portrait ? 0.92 : 0.74;
    this.dist = this.fit(); this.range = this.dist * 0.42; this.speed = 3.2;
  }
  zoomOn(x: number, z: number, dist = 9, yaw = this.yaw) {
    this.mode = 'table'; this.zoomed = true; this.focus.set(x, 1, z); this.yaw = yaw; this.pitch = 0.34;
    this.dist = this.portrait ? dist * 1.15 : dist; this.range = this.dist * 0.36; this.speed = 3.6;
  }
  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.005;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.14, 1.25);
    if (!this.zoomed) this.yaw = THREE.MathUtils.clamp(this.yaw, -0.75, 0.75);
    this.speed = 14;
  }
  pinch(k: number) { this.dist = THREE.MathUtils.clamp(this.dist / k, 5, this.fit() * 1.15); this.range = this.dist * 0.4; this.speed = 14; }
  pan(dx: number, dy: number) {
    const s = this.dist * 0.0016, c = Math.cos(this.yaw), n = Math.sin(this.yaw);
    this.focus.x = THREE.MathUtils.clamp(this.focus.x - (dx * c + dy * n) * s, -9, 9);
    this.focus.z = THREE.MathUtils.clamp(this.focus.z - (dy * c - dx * n) * s, -14, 14);
    this.speed = 14;
  }

  /** Plan imposé. cut = changement de plan immédiat, sinon la caméra glisse. */
  shot(pos: THREE.Vector3, look: THREE.Vector3, fov: number, o: { cut?: boolean; speed?: number; range?: number } = {}) {
    this.mode = 'film';
    this.toPos.copy(pos); this.toLook.copy(look); this.toFov = fov;
    this.speed = o.speed ?? 3;
    this.range = o.range ?? Math.max(2.2, pos.distanceTo(look) * 0.45);
    if (o.cut) { this.pos.copy(pos); this.look.copy(look); this.fov = fov; }
  }
  get focusDistance() { return this.pos.distanceTo(this.look); }

  update(dt: number) {
    this.time += dt;
    if (this.mode === 'table') {
      const c = Math.cos(this.pitch);
      this.toPos.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c).multiplyScalar(this.dist).add(this.focus);
      this.toPos.y = Math.max(0.7, this.toPos.y);
      this.toLook.copy(this.focus);
      // en zoom, le sujet monte un peu pour laisser la place à sa fiche
      if (this.zoomed) this.toLook.y -= this.portrait ? this.dist * 0.1 : 0.1;
      this.toFov = this.tableFov;
    }
    const k = 1 - Math.exp(-this.speed * dt);
    this.pos.lerp(this.toPos, k);
    this.look.lerp(this.toLook, k);
    this.fov += (this.toFov - this.fov) * k;
    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.look);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const s = this.trauma ** 2, t = this.time * 34;
    this.cam.position.x += Math.sin(t) * s * 0.24;
    this.cam.position.y += Math.sin(t * 1.31 + 2) * s * 0.2;
    this.cam.rotateZ(Math.sin(t * 0.87 + 1) * s * 0.05);
    this.cam.fov = this.fov;
    // en paysage la fiche est à droite : on décale l'image pour garder la figurine visible
    this.shift += ((this.mode === 'table' && this.zoomed && !this.portrait ? 0.17 : 0) - this.shift) * k;
    if (this.shift > 0.002) { const w = 1000 * this.cam.aspect; this.cam.setViewOffset(w, 1000, this.shift * w, 0, w, 1000); } else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }
}
