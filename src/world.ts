import * as THREE from 'three';
import { prop } from './models';

export const BOARD = { w: 20, d: 30 };
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const R = (a: number, b: number) => a + rnd() * (b - a);
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
const fbm = (x: number, y: number) => vn(x, y) * 0.5 + vn(x * 2.1, y * 2.1) * 0.27 + vn(x * 4.3, y * 4.3) * 0.15 + vn(x * 9, y * 9) * 0.08;
const mix = (p: number[], q: number[], k: number) => p.map((v, i) => v + (q[i] - v) * k);
const step = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const pathX = (z: number) => Math.sin(z * 0.21) * 2.6;

/** Terre, mousse et chemin pavé, dessinés par le code (couleur + relief). */
function groundMaps() {
  const W = 640, H = 960;
  const c = document.createElement('canvas'), b = document.createElement('canvas');
  c.width = b.width = W; c.height = b.height = H;
  const g = c.getContext('2d')!, h = b.getContext('2d')!, a = g.createImageData(W, H), m = h.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x / W - 0.5) * BOARD.w, pz = (y / H - 0.5) * BOARD.d;
    const n = fbm(px * 0.55 + 9, pz * 0.55), f = fbm(px * 3.1, pz * 3.1 + 5), s = hash(x, y);
    let col = mix([47, 36, 29], [86, 66, 48], f), bump = f * 110 + s * 22;
    col = mix(col, [64, 78, 40], step(0.48, 0.64, n + f * 0.12) * 0.85);
    col = mix(col, [118, 112, 106], step(0.7, 0.86, f) * 0.5);
    const on = 1 - step(1.15, 1.6, Math.abs(px - pathX(pz)) + (f - 0.5) * 1.3);
    if (on > 0) {
      let d1 = 9, d2 = 9, id = 0;
      const u = px * 1.75, v = pz * 1.75, iu = Math.floor(u), iv = Math.floor(v);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const d = Math.hypot(u - (iu + i + 0.15 + hash(iu + i, iv + j) * 0.7), v - (iv + j + 0.15 + hash(iv + j, iu + i + 40) * 0.7));
        if (d < d1) { d2 = d1; d1 = d; id = hash(iu + i + 3, iv + j); } else if (d < d2) d2 = d;
      }
      const stone = step(0.05, 0.2, d2 - d1);
      col = mix(col, mix([30, 25, 24], mix([104, 100, 100], [146, 136, 124], id), stone * (0.72 + f * 0.4)), on);
      bump = bump * (1 - on) + on * (stone * 190 + f * 40);
    }
    const k = (y * W + x) * 4;
    for (let i = 0; i < 3; i++) { a.data[k + i] = col[i] * (0.9 + s * 0.2); m.data[k + i] = bump; }
    a.data[k + 3] = m.data[k + 3] = 255;
  }
  g.putImageData(a, 0, 0); h.putImageData(m, 0, 0);
  const t = new THREE.CanvasTexture(c), u = new THREE.CanvasTexture(b);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = u.anisotropy = 8;
  return [t, u];
}

function woodMap() {
  const N = 512, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!, d = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const plank = Math.floor(x / 128), w = fbm(x * 0.07 + plank * 9, y * 0.006 + plank * 3), l = Math.sin(x * 0.16 + w * 26) * 0.5 + 0.5;
    const gap = Math.min(x % 128, 127 - (x % 128)) < 2 ? 0.35 : 1, k = (y * N + x) * 4, v = (0.55 + w * 0.5 + l * 0.16) * gap;
    d.data[k] = 92 * v; d.data[k + 1] = 55 * v; d.data[k + 2] = 33 * v; d.data[k + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 7);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const glowing = (c: string, k: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), fog });

export class World {
  scenery: { o: THREE.Object3D; x: number; z: number; r: number }[] = [];
  sun = new THREE.DirectionalLight('#ffd7a6', 3.6);
  fires: THREE.PointLight[] = [];
  mist: THREE.ShaderMaterial;
  /** les ombres ont changé : à recalculer */
  dirty = true;

  constructor(public scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.background = new THREE.Color('#080a14');
    scene.fog = new THREE.Fog('#080a14', 70, 170);
    this.reflections(renderer);

    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.035;
    const back = new THREE.DirectionalLight('#6d8cff', 1.5);
    back.position.set(14, 12, -22);
    scene.add(s, s.target, back, new THREE.HemisphereLight('#8ea4e8', '#4a2f1c', 0.8));
    this.focusShadow(0, 0, 21);

    const table = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), std({ map: woodMap(), roughness: 0.55 }));
    table.position.y = -1.1;
    const [map, bumpMap] = groundMaps();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.d).rotateX(-Math.PI / 2), std({ map, bumpMap, bumpScale: 4, roughness: 0.96 }));
    table.receiveShadow = ground.receiveShadow = true;
    scene.add(table, ground);

    const wood = std({ color: '#2b1a12', roughness: 0.4 }), brass = std({ color: '#c08a3e', metalness: 1, roughness: 0.32 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      scene.add(b);
    };
    const w = BOARD.w / 2, d = BOARD.d / 2;
    for (const i of [-1, 1]) {
      box(0.6, 1.25, BOARD.d + 1.2, i * (w + 0.3), -0.5, 0, wood);
      box(BOARD.w, 1.25, 0.6, 0, -0.5, i * (d + 0.3), wood);
      for (const j of [-1, 1]) box(1, 1.34, 1, i * (w + 0.25), -0.47, j * (d + 0.25), brass);
    }
    this.decorate();
    this.tufts();
    this.around();

    this.mist = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform float t;
        float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 q=p*.28+vec2(t*.05,t*.02); float a=n(q)*.6+n(q*2.3-t*.04)*.4; a=smoothstep(.42,.95,a)*.34;
          a*=smoothstep(0.,3.,10.-abs(p.x))*smoothstep(0.,3.,15.-abs(p.y)); gl_FragColor=vec4(.32,.38,.56,a); }`,
    });
    for (const y of [0.3, 0.6]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.d).rotateX(-Math.PI / 2), this.mist);
      m.position.y = y;
      m.renderOrder = 2;
      scene.add(m);
    }
  }

  /** Ce que reflètent les armures : une petite pièce avec une lampe chaude et une fenêtre bleue. */
  reflections(renderer: THREE.WebGLRenderer) {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#10131f');
    const panel = (c: string, k: number, x: number, y: number, z: number, s: number) => {
      const m = glowing(c, k);
      m.side = THREE.DoubleSide;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), m);
      p.position.set(x, y, z);
      p.lookAt(0, 0, 0);
      room.add(p);
    };
    panel('#ffcf90', 14, -6, 7, 3, 4);
    panel('#6f8dff', 6, 7, 4, -5, 6);
    panel('#ff8a40', 3, 0, 1, 9, 4);
    this.scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 0.75;
  }

  /** Concentre les ombres sur une zone : plus elle est petite, plus elles sont nettes. */
  focusShadow(x: number, z: number, r: number) {
    const s = this.sun, c = s.shadow.camera;
    s.position.set(x - 13, 19, z + 9);
    s.target.position.set(x, 0, z);
    s.target.updateMatrixWorld();
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 55;
    c.updateProjectionMatrix();
    s.shadow.radius = r > 12 ? 2 : 4;
    this.dirty = true;
  }

  put(n: string, x: number, z: number, rot = 0, s = 1, y = 0, r = 1) {
    const o = prop(n);
    o.position.set(x, y, z);
    o.rotation.y = rot;
    o.scale.setScalar(s);
    this.scene.add(o);
    this.scenery.push({ o, x, z, r });
  }

  fire(x: number, y: number, z: number, c = '#ff9a45', k = 26) {
    const l = new THREE.PointLight(c, k, 11, 1.7);
    l.position.set(x, y, z);
    l.userData.k = k;
    this.fires.push(l);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), glowing(c, 9));
    b.position.copy(l.position);
    this.scene.add(l, b);
    this.scenery.push({ o: b, x, z, r: 0.8 });
  }

  decorate() {
    const p = this.put.bind(this);
    // ruines
    p('crypt', 6.6, -12.2, -0.45, 0.62, 0, 3); p('arch', pathX(-13.4), -13.4, 0, 1, 0, 2.2);
    p('wall_broken', -7.6, 0.6, 0.25, 0.8, 0, 1.8); p('wall_cracked', -4.9, -0.2, 0.12, 0.8, 0, 1.8);
    p('rubble_half', -8, 2.6, 1.2, 0.5, 0, 1.4); p('column', -3, 1.2, 0.3, 1, 0, 0.7);
    p('wall_half', 7.9, 1.8, -0.3, 0.8, 0, 1.3); p('wall_broken', 5.9, 1.3, -0.15, 0.8, 0, 1.8);
    p('rubble_large', 7.4, -0.6, 2.7, 0.38, 0, 1.6); p('pillar', 3.4, 0.2, 0.2, 0.72, 0, 0.8);
    // arbres
    p('tree_dead_large', -8.4, -5.4, 1, 0.95); p('tree_dead_medium', 8.6, -4.8, 0.4, 0.9); p('tree_dead_small', -7.9, 12.8, 2);
    p('tree_pine_orange_large', 8, 11.8, 0.5, 0.72, 0, 1.6); p('tree_pine_orange_medium', 8.4, 7.9, 2, 0.72, 0, 1.3);
    p('tree_pine_orange_small', 6.4, 13.4, 1, 0.8); p('tree_pine_orange_medium', -8.4, 6, 1, 0.75, 0, 1.3); p('tree_pine_orange_small', -8.6, 9.2, 3, 0.8);
    // cimetière
    p('grave_A', -7.4, -10.4, 0.2); p('grave_B', -4.6, -11.8, -0.15); p('grave_A_destroyed', -7.8, -13, 0.4); p('gravestone', -2.6, -12.4, 0.2);
    p('gravemarker_A', 8.4, -7.2, -0.3); p('gravemarker_B', -8.6, -8, 0.5); p('gravestone', 2.8, -11.4, -0.25);
    p('ribcage', -6.6, -3.2, 0.7, 1, 0.3); p('bone_A', 6.3, -3.3, 1, 1, 0.12); p('bone_B', -5.5, -3, 2, 1, 0.09);
    p('skull', -2.3, -2.2, 0.5, 0.55); p('skull_candle', 7.2, -9, -0.6, 0.6); p('sword_shield_broken', 2.4, 2.2, 0.5, 0.75, 0.55);
    p('fence', -6.2, 14, 0, 0.9, 0, 1.8); p('fence_broken', 2.4, 14.1, 0, 0.9, 0, 1.8); p('barrier_half', -6.2, 4, 0.3, 1, 0, 1.1);
    // lumières
    p('post_lantern', pathX(3) - 2.4, 3.4, 1.4, 0.85); this.fire(pathX(3) - 2.3, 2.1, 2.6);
    p('post_lantern', pathX(-3.4) + 2.5, -3.2, -1.7, 0.85); this.fire(pathX(-3.4) + 2.4, 2.1, -2.5);
    p('shrine_candles', 5.6, -11, 0, 0.8); this.fire(4.9, 1.2, -9.9, '#4dff9a', 14);
    p('candle_triple', -3.4, 12.2, 0, 0.9); this.fire(-3.4, 0.9, 12.2, '#ffa550', 12);
  }

  tufts() {
    const g = new THREE.BufferGeometry(), v: number[] = [], n: number[] = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, c = Math.cos(a), s = Math.sin(a), r = 0.05 + (i % 3) * 0.04, h = 0.13 + (i % 4) * 0.045, w = 0.018;
      const L = [c * r - s * w, 0, s * r + c * w], M = [c * r + s * w, 0, s * r - c * w], T = [c * r * 2.8, h, s * r * 2.8];
      v.push(...L, ...M, ...T, ...M, ...L, ...T); // les deux faces, avec la même lumière
      for (let k = 0; k < 6; k++) n.push(c * 0.3, 0.95, s * 0.3);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    const N = 620, im = new THREE.InstancedMesh(g, std({ roughness: 1 }), N), m = new THREE.Object3D(), c = new THREE.Color();
    const greens = ['#6c7a38', '#8a8440', '#4f6a3a', '#9a7038'];
    for (let i = 0, guard = 0; i < N && guard < 20000; guard++) {
      const x = R(-9.7, 9.7), z = R(-14.7, 14.7);
      if (fbm(x * 0.55 + 9, z * 0.55) < 0.47 || Math.abs(x - pathX(z)) < 1.5) continue;
      m.position.set(x, 0, z);
      m.rotation.y = R(0, 6);
      m.scale.setScalar(R(0.7, 1.9));
      m.updateMatrix();
      im.setMatrixAt(i, m.matrix);
      im.setColorAt(i++, c.set(greens[Math.floor(R(0, 4))]));
    }
    im.receiveShadow = true;
    this.scene.add(im);
  }

  /** La table autour du plateau : pots de peinture, pinceau, bougies, pièces. */
  around() {
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y - 1.1, z);
      o.castShadow = o.receiveShadow = true;
      this.scene.add(o);
      return o;
    };
    const pot = new THREE.CylinderGeometry(0.95, 0.85, 1.5, 24), paint = new THREE.CylinderGeometry(0.8, 0.8, 0.06, 24), glass = std({ color: '#d8d2c8', roughness: 0.25 });
    const pots: [string, number, number][] = [['#2f62b8', -12.8, 9.5], ['#b8472b', -13.9, 12], ['#c79a2e', -12.4, 14.3], ['#1f7a5c', 13.2, 13.4], ['#5a3fa8', 12.8, 10.6]];
    for (const [c, x, z] of pots) { add(pot, glass, x, 0.75, z); add(paint, std({ color: c, roughness: 0.15 }), x, 1.5, z); }
    // pinceau posé devant le joueur
    const brush = new THREE.Group();
    const part = (g: THREE.BufferGeometry, c: string, x: number, rough: number, metal = 0) => { const o = new THREE.Mesh(g.rotateZ(Math.PI / 2), std({ color: c, roughness: rough, metalness: metal })); o.position.x = x; o.castShadow = true; brush.add(o); };
    part(new THREE.CylinderGeometry(0.13, 0.2, 6.5, 12), '#7c1f28', 0, 0.25);
    part(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 12), '#c9ccd2', -3.8, 0.3, 1);
    part(new THREE.ConeGeometry(0.2, 1.2, 12), '#2f62b8', -4.9, 0.6);
    brush.position.set(1.6, -0.9, 18.2);
    brush.rotation.y = 0.16;
    this.scene.add(brush);
    const candles: [number, number, number][] = [[-14, -11, 3], [14.2, -13, 3.4], [-13.5, -15.5, 2.4]];
    for (const [x, z, s] of candles) {
      this.put('candle_lit', x, z, 0, s, -1.1, 0.1);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), glowing('#ffa040', 8));
      f.scale.y = 1.7;
      f.position.set(x, -1.1 + s * 0.98, z);
      this.scene.add(f);
    }
    this.put('coin_stack_medium', 13.4, 4.5, 0.4, 1.4, -1.1);
    this.put('bottle_A_brown', -14.2, -3, 0, 3.2, -1.1);
    // lueurs de la pièce, toujours floues
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(R(0.3, 0.9), 8, 6), glowing(i % 3 ? '#ff9440' : '#5f7dff', R(1.5, 4), false)), a = R(0, 6.28);
      s.position.set(Math.cos(a) * R(48, 75), R(3, 26), Math.sin(a) * R(48, 75));
      this.scene.add(s);
    }
  }

  /** Cache ce qui gênerait la caméra ou la course entre deux points. */
  clear(a: THREE.Vector3, b: THREE.Vector3, w: number) {
    this.dirty = true;
    const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1;
    for (const s of this.scenery) {
      const k = Math.min(1, Math.max(0, ((s.x - a.x) * dx + (s.z - a.z) * dz) / l));
      if (Math.hypot(s.x - a.x - dx * k, s.z - a.z - dz * k) < w + s.r * 0.8) s.o.visible = false;
    }
  }
  showAll() { this.dirty = true; for (const s of this.scenery) s.o.visible = true; }

  update(t: number) {
    this.mist.uniforms.t.value = t;
    this.fires.forEach((f, i) => { f.intensity = f.userData.k * (0.82 + 0.18 * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i)); });
  }
}
