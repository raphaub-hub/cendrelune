import * as THREE from 'three';
import { ground, prop, propMesh, propParts, rimLight } from './models';
import { BOARD, type Disc } from './rules';

export { BOARD };
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const R = (a: number, b: number) => a + rnd() * (b - a);
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
const fbm = (x: number, y: number) => vn(x, y) * 0.5 + vn(x * 2.1, y * 2.1) * 0.27 + vn(x * 4.3, y * 4.3) * 0.15 + vn(x * 9, y * 9) * 0.08;
const step = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const pathX = (z: number) => Math.sin(z * 0.075) * 7, pathZ = (x: number) => Math.sin(x * 0.09 + 1) * 4;

/** Où se trouvent les pavés (rouge), la cendre (vert), les flaques (bleu). */
function maskMap() {
  const W = 450, H = 600, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, a = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x / W - 0.5) * BOARD.w, pz = (y / H - 0.5) * BOARD.d, f = fbm(px * 0.5 + 3, pz * 0.5), k = (y * W + x) * 4, e = (f - 0.5) * 6;
    const square = 1 - step(7, 10.5, Math.hypot(px, pz) + e), road = 1 - step(2.4, 4.2, Math.abs(px - pathX(pz)) + e * 0.6), cross = 1 - step(1.8, 3.4, Math.abs(pz - pathZ(px)) + e * 0.7);
    const yard = 1 - step(5, 8, Math.min(Math.hypot(px - 27, pz + 39), Math.hypot(px + 27, pz - 39)) + e);
    a.data[k] = Math.max(square, road, cross * 0.9, yard) * 255;
    a.data[k + 1] = step(0.48, 0.64, fbm(px * 0.16 + 9, pz * 0.16)) * 255;
    a.data[k + 2] = step(0.6, 0.7, fbm(px * 0.4 + 40, pz * 0.4 + 11)) * 255;
    a.data[k + 3] = 255;
  }
  g.putImageData(a, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}
function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: maskMap(), normalMap: ground.boue_n, roughness: 1 });
  m.onBeforeCompile = s => {
    for (const k of ['boue', 'paves', 'cendre'] as const) { s.uniforms[k] = { value: ground[k] }; s.uniforms[k + 'N'] = { value: ground[k + '_n'] }; }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vW; uniform sampler2D boue,paves,cendre,boueN,pavesN,cendreN; vec3 mixN; float wet;`)
      .replace('#include <map_fragment>', `{ vec3 k=texture2D(map,vMapUv).rgb; vec2 a=vec2(vW.x,-vW.y); vec2 u=a*.17, v=a*.21+.37, w=a*.15+.61;
        vec3 A=texture2D(boue,u).rgb, B=texture2D(paves,v).rgb, C=texture2D(cendre,w).rgb;
        float hb=dot(B,vec3(.33)), p=smoothstep(.36,.64,k.r*.8+hb*.75-.12), e=smoothstep(.3,.7,k.g+(.5-dot(A,vec3(.33)))*.7);
        A=mix(vec3(dot(A,vec3(.3,.59,.11))),A,.8)*.5; B=mix(vec3(dot(B,vec3(.3,.59,.11))),B,.6)*vec3(.4,.39,.4); C=mix(vec3(dot(C,vec3(.3,.59,.11))),C,.5)*.42;
        vec3 c=mix(mix(A,C,e),B,p);
        mixN=mix(mix(texture2D(boueN,u).xyz,texture2D(cendreN,w).xyz,e),texture2D(pavesN,v).xyz,p)*2.-1.;
        wet=smoothstep(.3,1.,k.b-hb*p*.8)*.55; c*=mix(1.,.5,wet); mixN=mix(mixN*vec3(1.6,1.6,1.),vec3(0.,0.,1.),wet*.85);
        float edge=smoothstep(0.,2.5,37.5-abs(vW.x))*smoothstep(0.,2.5,50.-abs(vW.y)); float big=texture2D(cendre,a*.021).g; diffuseColor.rgb=c*mix(.5,1.,edge)*(.72+big*.9); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.92,.5,wet);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(tbn*normalize(mixN));');
  };
  return m;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const glowing = (c: string, k: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), fog });

/** Flammes dessinées par le code, toujours tournées vers la caméra. */
const flameGeo = new THREE.PlaneGeometry(1, 1.9).translate(0, 0.8, 0), time = { value: 0 };
function flame(color: string, id: number) {
  const c = new THREE.Color(color), m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: time, c: { value: c }, id: { value: id } },
    vertexShader: `varying vec2 v; void main(){ v=uv; vec3 s=vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),1.);
      vec4 o=modelViewMatrix*vec4(0.,0.,0.,1.); vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); o.xyz+=vec3(1.,0.,0.)*position.x*s.x+up*position.y*s.y; o.z+=.25; gl_Position=projectionMatrix*o; }`,
    fragmentShader: `varying vec2 v; uniform float t,id; uniform vec3 c; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ vec2 p=v; float T=t*1.7+id*9.; p.x+=(n(vec2(p.y*3.-T*1.6,id))-.5)*.42*p.y; float w=mix(.36,.02,pow(p.y,.8)); float d=abs(p.x-.5)/w;
        float f=n(vec2(p.x*6.+id,p.y*4.-T*2.4))*.6+n(vec2(p.x*13.,p.y*9.-T*4.))*.4; float a=smoothstep(1.,.15,d)*smoothstep(1.,.35,p.y+(1.-f)*.6)*smoothstep(0.,.1,p.y);
        vec3 k=mix(c*1.2,mix(c,vec3(1.),.65)*3.2,pow(a,1.6)); gl_FragColor=vec4(k*a*2.2,a); }`,
  });
  const o = new THREE.Mesh(flameGeo, m);
  o.renderOrder = 3;
  return o;
}

export class World {
  scenery: { o: THREE.Object3D; x: number; z: number; r: number }[] = [];
  /** éléments posés en série : une seule forme dessinée pour tous les exemplaires */
  private kit = new Map<string, THREE.Matrix4[]>(); private series: { mesh: THREE.InstancedMesh; m: THREE.Matrix4[]; from: THREE.Matrix4 }[] = [];
  private items: { name: string; i: number; x: number; z: number; r: number; on: boolean }[] = [];
  /** obstacles que les escouades contournent */
  walls: Disc[] = [];
  /** feux : beaucoup de flammes, mais seules les plus proches du regard éclairent vraiment */
  private hearths: { p: THREE.Vector3; c: THREE.Color; k: number }[] = [];
  sun = new THREE.DirectionalLight('#cfd9ec', 3.1);
  /** lumière de vitrine : suit la caméra pour que les figurines se lisent toujours */
  key = new THREE.DirectionalLight('#ffe9cf', 1.5);
  fires: THREE.PointLight[] = [];
  mist: THREE.ShaderMaterial;
  /** les ombres ont changé : à recalculer */
  dirty = true;

  constructor(public scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.background = new THREE.Color('#07080b');
    scene.fog = new THREE.Fog('#0b0e14', 200, 520);
    this.reflections(renderer);
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.03;
    const back = new THREE.DirectionalLight('#7f97c4', 1.5);
    back.position.set(12, 13, -22);
    scene.add(s, s.target, back, new THREE.HemisphereLight('#8e9ab0', '#3a2d24', 1), this.key, this.key.target);
    this.focusShadow(0, 0, 60);

    for (const k of ['table', 'table_n']) ground[k].repeat.set(20, 20);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(460, 460).rotateX(-Math.PI / 2), std({ map: ground.table, normalMap: ground.table_n, roughness: 0.9, color: '#9a8472' }));
    table.position.y = -1.1;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.d).rotateX(-Math.PI / 2), groundMaterial());
    table.receiveShadow = board.receiveShadow = true;
    scene.add(table, board);
    const frame = std({ color: '#17120f', roughness: 0.45 }), iron = std({ color: '#4a4744', metalness: 1, roughness: 0.42 });
    rimLight(frame, 0.3);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      scene.add(b);
    };
    const w = BOARD.w / 2, d = BOARD.d / 2;
    for (const i of [-1, 1]) {
      box(0.6, 1.25, BOARD.d + 1.2, i * (w + 0.3), -0.5, 0, frame);
      box(BOARD.w, 1.25, 0.6, 0, -0.5, i * (d + 0.3), frame);
      for (const j of [-1, 1]) box(1.4, 1.5, 1.4, i * (w + 0.25), -0.47, j * (d + 0.25), iron);
    }
    // le fond : une nuit de brume, pour que les plans rapprochés ne flottent pas dans le noir
    const sky = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 p; float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 d=normalize(p); vec2 q=d.xz/(abs(d.y)+.35)*2.2; float c=n(q)*.5+n(q*2.1+4.)*.3+n(q*4.7)*.2; float e=d.y;
          vec3 k=mix(vec3(.075,.085,.105),vec3(.012,.015,.022),smoothstep(0.,.75,e)); k*=.45+1.1*smoothstep(.25,.8,c); k+=vec3(.06,.022,.008)*smoothstep(.25,0.,abs(e-.02));
          gl_FragColor=vec4(k,1.); }` }));
    sky.renderOrder = -1;
    scene.add(sky);
    this.decorate();
    this.tufts();
    this.around();

    this.mist = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: time },
      vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform float t;
        float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 q=p*.14+vec2(t*.05,t*.02); float a=n(q)*.6+n(q*2.3-t*.04)*.4; a=smoothstep(.4,.95,a)*mix(.18,.5,smoothstep(0.,34.,abs(p.y)));
          a*=smoothstep(0.,5.,37.5-abs(p.x))*smoothstep(0.,5.,50.-abs(p.y)); gl_FragColor=vec4(.2,.225,.26,a*.75); }`,
    });
    for (const y of [0.3, 0.65]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.d).rotateX(-Math.PI / 2), this.mist);
      m.position.y = y;
      m.renderOrder = 2;
      scene.add(m);
    }
  }

  /** Ce que reflètent les armures : une salle sombre, une fenêtre froide, un feu. */
  reflections(renderer: THREE.WebGLRenderer) {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#0c0e13');
    const panel = (c: string, k: number, x: number, y: number, z: number, s: number) => {
      const m = glowing(c, k);
      m.side = THREE.DoubleSide;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), m);
      p.position.set(x, y, z);
      p.lookAt(0, 0, 0);
      room.add(p);
    };
    panel('#d5e0f5', 13, -6, 7, 3, 4.5);
    panel('#7f9ad0', 6, 7, 4, -5, 6);
    panel('#ff8236', 5, 4, 0.5, 8, 3.2);
    panel('#b9c4d8', 1.6, 0, 9, 0, 9);
    this.scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 1.3;
  }

  /** Concentre les ombres sur une zone : plus elle est petite, plus elles sont nettes. */
  focusShadow(x: number, z: number, r: number) {
    const s = this.sun, c = s.shadow.camera, k = Math.max(1, r / 18);
    s.position.set(x - 13 * k, 18 * k, z + 8 * k);
    s.target.position.set(x, 0, z);
    s.target.updateMatrixWorld();
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 55 * k;
    c.updateProjectionMatrix();
    s.shadow.normalBias = r > 30 ? 0.12 : 0.03;
    s.shadow.radius = r > 12 ? 2 : 4;
    this.dirty = true;
  }

  /** Pose un élément ; wall = rayon infranchissable (0 = on passe à travers). */
  put(name: string, x: number, z: number, rot = 0, s = 1, r = 1, wall = 0, y = 0) {
    const l = this.kit.get(name) ?? []; this.kit.set(name, l);
    this.items.push({ name, i: l.length, x, z, r: r * s, on: true });
    l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(s, s, s)));
    if (wall) this.walls.push({ x, z, r: wall });
  }
  fire(x: number, y: number, z: number, c = '#ff7a26', k = 30, size = 1) {
    this.hearths.push({ p: new THREE.Vector3(x, y + 0.6, z), c: new THREE.Color(c), k });
    const f = flame(c, this.hearths.length);
    f.position.set(x, y, z);
    f.scale.setScalar(size);
    this.scene.add(f);
    this.scenery.push({ o: f, x, z, r: 0.8 });
  }
  brazier(x: number, z: number, c?: string, k = 40) { this.put('brasero', x, z, x, 1.35, 0.7, 0.9); this.fire(x, 0.8, z, c, k, 1.25); }

  /** Deux moitiés symétriques, pour que la table soit juste pour les deux joueurs. */
  decorate() {
    const both = (n: string, x: number, z: number, rot = 0, s = 1, r = 1, wall = 0, y = 0) => { this.put(n, x, z, rot, s, r, wall, y); this.put(n, -x, -z, rot + Math.PI, s, r, wall, y); };
    const wallOf = (x: number, z: number, rot: number, half: number, n: number, r: number) => { for (const k of [1, -1]) for (let i = 0; i < n; i++) { const t = (i / (n - 1) * 2 - 1) * half; this.walls.push({ x: k * (x + Math.cos(rot) * t), z: k * (z - Math.sin(rot) * t), r }); } };
    // la place centrale et son ange
    this.put('ange', 0, 0, 0.4, 1.55, 1.2, 1.9);
    for (const [x, z] of [[6.5, 5], [-6.5, 5], [0, 8.6]]) both('colonneA', x, z, x, 1.15, 0.6, 0.8);
    both('colonneB', 9.6, 1.8, 1, 1.2, 0.6, 0.8); both('eboulis', 7.2, -4.4, 2, 0.8, 1.2, 0);
    // l'abbaye, en travers du champ de bataille
    both('abbaye', -24, 6, 0.5, 1.45, 5.5); wallOf(-24, 6, 0.5, 8.6, 7, 1.7); both('eboulis', -13.2, 1.4, 0.8, 1.2, 1.6, 1.4);
    both('piles', 20, 11, 0.9, 1.3, 2, 2.4); both('eboulis', 25, 13, 2.4, 1, 1.3, 1.2);
    // les cimetières
    for (const [n, x, z, a, k] of [['croix', 15, -14, 0.2, 1.25], ['tombeA', 18.4, -13, 0.1, 1], ['tombeB', 21.4, -13.6, -0.15, 1.1], ['tombeC', 24.4, -13.2, 0.2, 1], ['petiteCroix', 18, -17.4, 1.4, 1.1], ['stele', 21.2, -17.8, -1.4, 1.2], ['tombeA', 24.2, -17.6, -0.1, 1.1], ['tombeC', 27.6, -16.6, -0.3, 1.1], ['tombeB', 28, -12.4, 0.3, 1]] as const) both(n, x, z, a, k, 0.6, 0.6);
    both('terre', 18.4, -11.4, 0.1, 1, 0.9); both('terre', 24.4, -11.6, 0.2, 1, 0.9); both('sarcoB', 14, -18.6, 0.5, 1.1, 1.3, 1.5); both('sarcoA', 30.6, -20, -0.3, 1.1, 1.3, 1.5);
    both('grille', 12.2, -15.6, 1.6, 1.1, 1, 0.8); both('mur', 31.6, -14, 1.5, 1.2, 1.4, 1.4);
    // les pierres levées
    both('menhir', 33, 24, 0.2, 1.4, 2.2, 2.4); both('menhir', 28.6, 29, 1.3, 1.2, 2, 2);
    // la crypte, dans l'angle de chaque camp
    both('crypte', 28.5, -42, -0.5, 1.5, 3.2, 4.8); both('tombeau', 19.8, -43.6, 0.3, 1.1, 1.5, 1.6); both('stele', 34.6, -33.5, 0.9, 1.3, 0.7, 0.7);
    // bords
    both('mur', -8, 47.6, 0, 1.3, 1.4, 1.6); both('mur', -13, 47.4, 0, 1.3, 1.4, 1.6); both('sarcoB', -34, 33, 0.2, 1.1, 1.3, 1.5); both('tombeB', 12, 47, 3, 1.2, 0.6, 0.6);
    for (const [n, x, z, a, k] of [['arbre', -33.6, 20, 0.6, 1.5], ['arbre', 33, 43, 2.2, 1.4], ['vieilArbre', 34.5, 4, 1.2, 1.35], ['vieilArbre', -30, 45, 2.6, 1.3], ['arbre', 12.8, -32, 4, 1.15], ['vieilArbre', -19.5, 18, 0.3, 1.1]] as const) both(n, x, z, a, k, 1.2, 1);
    // braseros : orange au centre, feu des morts près de leur crypte
    for (const [x, z] of [[4.6, 4.2], [-4.6, 4.2]]) { this.brazier(x, z); this.brazier(-x, -z); }
    this.brazier(8, 23); this.brazier(-18, 40); this.brazier(-24, 45, '#ff7a26'); this.brazier(-8, -23, '#4fffa0', 26); this.brazier(18, -40, '#4fffa0', 26); this.brazier(24, -46, '#4fffa0', 26);
    // crânes
    (propMesh('crane').material as THREE.MeshStandardMaterial).color.set('#8f8a82');
    for (const [x, z, n] of [[21, -39, 18], [-13, -2, 9], [7.4, -5.8, 8], [17, -20, 7], [-27, 24, 8], [2, -14, 6]]) for (let k = 0; k < n; k++) { const a = k * 2.4, r = Math.sqrt(k) * 0.2; this.put('crane', x + Math.cos(a) * r, z + Math.sin(a) * r, R(0, 6), R(1, 1.3), 0.4, 0, Math.max(0, 0.3 - r * 0.45) * (k % 2)); }
    for (let k = 0; k < 60; k++) this.put('crane', R(-36, 36), R(-48, 48), R(0, 6), R(0.9, 1.2), 0.4);
    for (const [name, l] of this.kit) for (const part of propParts(name)) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material as THREE.Material, l.length);
      l.forEach((m, i) => mesh.setMatrixAt(i, m.clone().multiply(part.matrixWorld)));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.series.push({ mesh, m: l, from: part.matrixWorld.clone() });
      mesh.userData.name = name;
      this.scene.add(mesh);
    }
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight('#ff7a26', 0, 17, 1.6); this.fires.push(l); this.scene.add(l); }
  }
  private setItem(i: World['items'][number], on: boolean) {
    if (i.on === on) return;
    i.on = on;
    for (const s of this.series) if (s.mesh.userData.name === i.name) { s.mesh.setMatrixAt(i.i, on ? s.m[i.i].clone().multiply(s.from) : new THREE.Matrix4().makeScale(0, 0, 0)); s.mesh.instanceMatrix.needsUpdate = true; }
  }

  /** Herbes sèches. */
  tufts() {
    const g = new THREE.BufferGeometry(), v: number[] = [], n: number[] = [];
    for (let i = 0; i < 11; i++) {
      const a = i * 0.6, c = Math.cos(a), s = Math.sin(a), r = 0.04 + (i % 3) * 0.04, h = 0.14 + (i % 4) * 0.06, w = 0.013;
      const L = [c * r - s * w, 0, s * r + c * w], M = [c * r + s * w, 0, s * r - c * w], T = [c * r * 3.2, h, s * r * 3.2];
      v.push(...L, ...M, ...T, ...M, ...L, ...T);
      for (let k = 0; k < 6; k++) n.push(c * 0.3, 0.95, s * 0.3);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    const N = 2600, im = new THREE.InstancedMesh(g, std({ roughness: 1 }), N), m = new THREE.Object3D(), c = new THREE.Color();
    const dry = ['#5b5136', '#6e6240', '#454630', '#57452e'];
    for (let i = 0, guard = 0; i < N && guard < 60000; guard++) {
      const x = R(-37, 37), z = R(-49.5, 49.5);
      if (fbm(x * 0.3 + 9, z * 0.3) < 0.47 || Math.abs(x - pathX(z)) < 3.2 || Math.hypot(x, z) < 8.5) continue;
      m.position.set(x, 0, z);
      m.rotation.y = R(0, 6);
      m.scale.setScalar(R(0.7, 1.8));
      m.updateMatrix();
      im.setMatrixAt(i, m.matrix);
      im.setColorAt(i++, c.set(dry[Math.floor(R(0, 4))]));
    }
    im.receiveShadow = true;
    this.scene.add(im);
  }

  /** La table autour du plateau : bougies, crânes, et le plateau à dés. */
  around() {
    const wax = std({ color: '#786a50', roughness: 0.7 }), add = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y - 1.1, z); o.traverse(m => { m.castShadow = m.receiveShadow = true; }); this.scene.add(o); return o; };
    const candle = (x: number, z: number, h: number, r: number, size = 1.15) => {
      const pts = [[0, h - 0.12], [r * 0.6, h - 0.1], [r * 0.95, h], [r, h - 0.15], [r * 0.97, h * 0.5], [r * 1.1, h * 0.2], [r * 1.5, 0.08], [r * 1.7, 0]].map(([a, b]) => new THREE.Vector2(a, b)).reverse();
      add(new THREE.Mesh(new THREE.LatheGeometry(pts, 20), wax), x, 0, z);
      const f = flame('#ff8a30', x + z); f.position.set(x, h - 1.2, z); f.scale.setScalar(size); this.scene.add(f);
    };
    for (const [x, z, h, r] of [[-43, -44, 6, 1.4], [-46, -40, 3.6, 1.1], [43, -45, 7, 1.5], [46.5, -41, 4, 1.2], [44, 42, 4, 1.3], [-44, 45, 3, 1.3], [-47, 41, 5, 1.2]]) candle(x, z, h, r, 2.4);
    for (const [x, z, r, s] of [[-44, -34, 0.9, 13], [44, 34, -0.8, 12]]) { const o = add(prop('crane'), x, 0, z); o.scale.setScalar(s); o.rotation.y = r; }
    // plateau à dés : cuir rouge sombre et bois
    const T = TRAY, leather = std({ color: '#4a0f12', roughness: 0.85, normalMap: ground.cendre_n, normalScale: new THREE.Vector2(0.35, 0.35) }), wood = std({ color: '#2a1a10', roughness: 0.45 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(T.w, T.d).rotateX(-Math.PI / 2), leather); add(floor, T.x, 1.1, T.z);
    for (const [w, d, x, z] of [[T.w + 1.6, 0.8, 0, T.d / 2 + 0.4], [T.w + 1.6, 0.8, 0, -T.d / 2 - 0.4], [0.8, T.d, T.w / 2 + 0.4, 0], [0.8, T.d, -T.w / 2 - 0.4, 0]]) add(new THREE.Mesh(new THREE.BoxGeometry(w, 2.6, d), wood), T.x + x, 1, T.z + z);
    candle(T.x - T.w / 2 - 3, T.z - T.d / 2 - 1, 3.4, 0.9, 1.6); candle(T.x + T.w / 2 + 2.6, T.z - T.d / 2 + 1, 2.2, 0.8, 1.5);
    this.hearths.push({ p: new THREE.Vector3(T.x - T.w / 2 - 2, 4.5, T.z - T.d / 2), c: new THREE.Color('#ff9a4a'), k: 90 });
    for (let i = 0; i < 18; i++) { // lueurs de la pièce, toujours floues
      const s = new THREE.Mesh(new THREE.SphereGeometry(R(1, 2.6), 8, 6), glowing(i % 4 ? '#ff7a30' : '#5f78b0', R(1, 3), false)), a = R(0, 6.28);
      s.position.set(Math.cos(a) * R(170, 260), R(10, 90), Math.sin(a) * R(170, 260));
      this.scene.add(s);
    }
  }

  /** Cache ce qui gênerait la caméra ou la course entre deux points. */
  clear(a: THREE.Vector3, b: THREE.Vector3, w: number) {
    this.dirty = true;
    const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1;
    const hit = (s: { x: number; z: number; r: number }) => { const k = Math.min(1, Math.max(0, ((s.x - a.x) * dx + (s.z - a.z) * dz) / l)); return Math.hypot(s.x - a.x - dx * k, s.z - a.z - dz * k) < w + s.r * 0.85; };
    for (const s of this.scenery) if (hit(s)) s.o.visible = false;
    for (const i of this.items) if ((i.name !== 'crane' || w > 2.5) && hit(i)) this.setItem(i, false);
  }
  /** Pendant les scènes : aucun élément du décor ne reste collé à l'objectif, où il remplirait l'écran d'un grand flou. */
  guard(cam: THREE.Camera) {
    const p = cam.position, d = cam.getWorldDirection(new THREE.Vector3()), dx = d.x * 3, dz = d.z * 3, l = dx * dx + dz * dz || 1;
    const hit = (s: { x: number; z: number; r: number }) => { const k = Math.min(1, Math.max(0, ((s.x - p.x) * dx + (s.z - p.z) * dz) / l)); return Math.hypot(s.x - p.x - dx * k, s.z - p.z - dz * k) < 1.3 + s.r * 0.85; };
    let changed = false;
    for (const s of this.scenery) if (s.o.visible && hit(s)) { s.o.visible = false; changed = true; }
    for (const i of this.items) if (i.on && i.name !== 'crane' && hit(i)) { this.setItem(i, false); changed = true; }
    if (changed) this.dirty = true;
  }
  showAll() { this.dirty = true; for (const s of this.scenery) s.o.visible = true; for (const i of this.items) this.setItem(i, true); }

  update(t: number, cam: THREE.Camera, focus: THREE.Vector3) {
    this.key.position.set(-0.75, 0.7, 1).applyQuaternion(cam.quaternion);
    time.value = t;
    const near = this.hearths.map(h => ({ h, d: h.p.distanceToSquared(focus) })).sort((a, b) => a.d - b.d);
    this.fires.forEach((f, i) => { const h = near[i].h; f.position.copy(h.p); f.color.copy(h.c); f.intensity = h.k * (0.8 + 0.2 * Math.sin(t * 11 + h.p.x) * Math.sin(t * 6.3 + h.p.z)); });
  }
}
export const TRAY = { x: 56, z: 0, y: 0, w: 15, d: 13 };
