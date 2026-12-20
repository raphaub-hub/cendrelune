import * as THREE from 'three';
import { ground, prop, propMesh, rimLight } from './models';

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
const step = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const pathX = (z: number) => Math.sin(z * 0.21) * 2.6;

/** Où se trouvent les pavés (rouge), la cendre (vert), les flaques (bleu). */
function maskMap() {
  const W = 320, H = 480, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, a = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x / W - 0.5) * BOARD.w, pz = (y / H - 0.5) * BOARD.d, n = fbm(px * 0.45 + 9, pz * 0.45), f = fbm(px * 1.3 + 3, pz * 1.3), k = (y * W + x) * 4;
    const square = 1 - step(2.6, 4.4, Math.hypot(px * 0.9, pz) + (f - 0.5) * 3.2), road = 1 - step(1.2, 2.3, Math.abs(px - pathX(pz)) + (f - 0.5) * 2.2);
    const yard = 1 - step(3, 5, Math.hypot(px - 6, pz + 10.5) + (f - 0.5) * 2);
    a.data[k] = Math.max(square, road, yard) * 255;
    a.data[k + 1] = step(0.5, 0.66, n) * 255;
    a.data[k + 2] = step(0.6, 0.7, fbm(px * 0.8 + 40, pz * 0.8 + 11)) * 255;
    a.data[k + 3] = 255;
  }
  g.putImageData(a, 0, 0);
  return new THREE.CanvasTexture(c);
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
        A=mix(vec3(dot(A,vec3(.3,.59,.11))),A,.55)*.5; B=mix(vec3(dot(B,vec3(.3,.59,.11))),B,.45)*.4; C=mix(vec3(dot(C,vec3(.3,.59,.11))),C,.5)*.42;
        vec3 c=mix(mix(A,C,e),B,p);
        mixN=mix(mix(texture2D(boueN,u).xyz,texture2D(cendreN,w).xyz,e),texture2D(pavesN,v).xyz,p)*2.-1.;
        wet=smoothstep(.3,1.,k.b-hb*p*.8)*.75; c*=mix(1.,.5,wet); mixN=mix(mixN*vec3(1.6,1.6,1.),vec3(0.,0.,1.),wet*.85);
        float edge=smoothstep(0.,1.6,10.-abs(vW.x))*smoothstep(0.,1.6,15.-abs(vW.y)); diffuseColor.rgb=c*mix(.55,1.,edge); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.92,.38,wet);')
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
  sun = new THREE.DirectionalLight('#cfd9ec', 3.1);
  /** lumière de vitrine : suit la caméra pour que les figurines se lisent toujours */
  key = new THREE.DirectionalLight('#ffe9cf', 1.5);
  fires: THREE.PointLight[] = [];
  mist: THREE.ShaderMaterial;
  /** les ombres ont changé : à recalculer */
  dirty = true;

  constructor(public scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.background = new THREE.Color('#07080b');
    scene.fog = new THREE.Fog('#090b0f', 55, 150);
    this.reflections(renderer);
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.03;
    const back = new THREE.DirectionalLight('#7f97c4', 1.5);
    back.position.set(12, 13, -22);
    scene.add(s, s.target, back, new THREE.HemisphereLight('#8e9ab0', '#3a2d24', 1), this.key, this.key.target);
    this.focusShadow(0, 0, 21);

    for (const k of ['table', 'table_n']) ground[k].repeat.set(9, 9);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), std({ map: ground.table, normalMap: ground.table_n, roughness: 0.9, color: '#9a8472' }));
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
      for (const j of [-1, 1]) box(1, 1.34, 1, i * (w + 0.25), -0.47, j * (d + 0.25), iron);
    }
    // le fond : une nuit de brume, pour que les plans rapprochés ne flottent pas dans le noir
    const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 20), new THREE.ShaderMaterial({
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
        void main(){ vec2 q=p*.26+vec2(t*.05,t*.02); float a=n(q)*.6+n(q*2.3-t*.04)*.4; a=smoothstep(.4,.95,a)*mix(.5,.2,smoothstep(-12.,4.,p.y));
          a*=smoothstep(0.,3.,10.-abs(p.x))*smoothstep(0.,3.,15.-abs(p.y)); gl_FragColor=vec4(.2,.225,.26,a*.75); }`,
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
    const s = this.sun, c = s.shadow.camera;
    s.position.set(x - 13, 18, z + 8);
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
    return o;
  }
  /** feu posé quelque part : flamme et lumière vacillante */
  fire(x: number, y: number, z: number, c = '#ff7a26', k = 30, size = 1) {
    const l = new THREE.PointLight(c, k, 10, 1.7);
    l.position.set(x, y + 0.5, z);
    l.userData.k = k;
    this.fires.push(l);
    this.scene.add(l);
    const f = flame(c, this.fires.length);
    f.position.set(x, y, z);
    f.scale.setScalar(size);
    this.scene.add(f);
    this.scenery.push({ o: f, x, z, r: 0.8 });
  }
  brazier(x: number, z: number, c?: string, k = 26) { this.put('brasero', x, z, x, 1.05, 0, 0.7); this.fire(x, 0.62, z, c, k, 0.95); }

  decorate() {
    const p = this.put.bind(this);
    // au fond : l'abbaye en ruine et la crypte, derrière l'armée des morts
    p('abbaye', -3.4, -12.4, 0.04, 0.92, 0, 4); p('crypte', 7, -12, -0.5, 0.92, 0, 2.6); p('eboulis', -8.4, -8.6, 0.6, 0.9, -0.05, 1.5);
    // au milieu : l'ange, les pierres levées, les colonnes
    p('ange', 6.9, 0.4, -0.75, 1.05, 0, 1); p('menhir', -7.4, 0.4, 1.3, 1, -0.1, 2); p('colonneA', -4.6, 1.6, 0.4, 0.9, 0, 0.6); p('colonneB', 8.6, -4.2, 1.2, 1, 0, 0.6);
    p('piles', 8, 4.8, 0.3, 0.85, 0, 1.8); p('eboulis', 4.6, 1.8, 2.4, 0.62, -0.05, 1); p('eboulis', -8.7, 5, 1.4, 0.7, -0.05, 1.1);
    // cimetière
    p('croix', -7.6, -5, 0.5, 1, 0, 0.8); p('tombeA', -6.4, -3.1, 0.25, 1, 0, 0.6); p('tombeB', 6.8, -6.8, -0.3, 1, 0, 0.6); p('tombeC', 7, -2.6, -0.45, 1, 0, 0.7); p('petiteCroix', 9, -7, -1.9, 1, 0, 0.6);
    p('stele', -9, -2.2, -1.2, 1.1, 0, 0.6); p('terre', 5.7, -2.3, -0.4, 1, 0, 0.9); p('terre', -7.4, -2.6, 0.3, 1, 0, 0.9); p('sarcoB', 7.8, 8.6, 0.35, 0.95, 0, 1.3); p('sarcoA', -8.2, 8.2, -0.2, 0.95, 0, 1.3); p('tombeau', -6.8, 12.8, 1.2, 0.85, 0, 1.5);
    p('mur', -2.6, 13.9, 0, 0.8, 0, 1.4); p('mur', 8, 13.6, Math.PI, 0.8, 0, 1.4); p('tombeB', 4.6, 13.2, Math.PI + 0.3, 0.9, 0, 0.6); p('grille', -8.8, -0.9, 1.5, 0.8, 0, 1);
    // arbres morts
    p('arbre', -8.3, 11, 0.6, 0.86, 0, 1.2); p('arbre', 8.5, -9, 2.2, 0.8, 0, 1.2); p('vieilArbre', 8.8, 11.2, 1.2, 0.92, 0, 1); p('vieilArbre', -9, -5.9, 2.6, 0.9, 0, 1);
    // crânes
    const sk = propMesh('crane');
    (sk.material as THREE.MeshStandardMaterial).color.set('#8f8a82');
    const im = new THREE.InstancedMesh(sk.geometry, sk.material, 58), m = new THREE.Object3D();
    const piles: [number, number, number][] = [[5.1, -10, 16], [-5.8, -3.6, 7], [6.2, 1.6, 8], [-6.6, 1.9, 6], [1.2, -11, 7]];
    let i = 0;
    for (const [x, z, n] of piles) for (let k = 0; k < n; k++) { const a = k * 2.4, r = Math.sqrt(k) * 0.17; m.position.set(x + Math.cos(a) * r, Math.max(0, 0.26 - r * 0.45) * (k % 2 ? 1 : 0.5), z + Math.sin(a) * r); m.rotation.set(R(-0.5, 0.3), R(0, 6), R(-0.5, 0.5)); m.scale.setScalar(R(0.85, 1.1)); m.updateMatrix(); im.setMatrixAt(i++, sk.matrixWorld.clone().premultiply(m.matrix)); }
    while (i < 58) { m.position.set(R(-9.4, 9.4), 0, R(-14, 14)); m.rotation.set(R(-0.4, 0.2), R(0, 6), R(-0.6, 0.6)); m.scale.setScalar(R(0.8, 1.05)); m.updateMatrix(); im.setMatrixAt(i++, sk.matrixWorld.clone().premultiply(m.matrix)); }
    im.castShadow = im.receiveShadow = true;
    this.scene.add(im);
    // lumières
    this.brazier(-2.9, 3.1); this.brazier(3.4, -0.9); this.brazier(5.2, -8.6, '#4fc48c', 13); this.brazier(-6.6, 6.6);
    this.fire(6.2, 0.08, 1.9, '#ff9a4a', 8, 0.22); this.fire(6.6, 0.08, 2.2, '#ff9a4a', 5, 0.17);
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
    const N = 520, im = new THREE.InstancedMesh(g, std({ roughness: 1 }), N), m = new THREE.Object3D(), c = new THREE.Color();
    const dry = ['#5b5136', '#6e6240', '#454630', '#57452e'];
    for (let i = 0, guard = 0; i < N && guard < 20000; guard++) {
      const x = R(-9.7, 9.7), z = R(-14.7, 14.7);
      if (fbm(x * 0.55 + 9, z * 0.55) < 0.46 || Math.abs(x - pathX(z)) < 1.6 || Math.hypot(x * 0.9, z) < 3.6) continue;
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

  /** La table autour du plateau : bougies, crânes, dés oubliés. */
  around() {
    const wax = std({ color: '#786a50', roughness: 0.7 }), add = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y - 1.1, z); o.traverse(m => { m.castShadow = m.receiveShadow = true; }); this.scene.add(o); return o; };
    const candles: [number, number, number, number][] = [[-13.4, -12, 2.6, 0.5], [-14.6, -10.6, 1.5, 0.42], [13.8, -13.6, 3, 0.55], [15, -12, 1.7, 0.45], [13.6, 11.6, 1.4, 0.5], [-13.2, 13.4, 1.1, 0.5], [-14.3, 12.2, 1.9, 0.45]];
    for (const [x, z, h, r] of candles) {
      const pts = [[0, h - 0.12], [r * 0.6, h - 0.1], [r * 0.95, h], [r, h - 0.15], [r * 0.97, h * 0.5], [r * 1.1, h * 0.2], [r * 1.5, 0.08], [r * 1.7, 0]].map(([a, b]) => new THREE.Vector2(a, b)).reverse();
      add(new THREE.Mesh(new THREE.LatheGeometry(pts, 20), wax), x, 0, z);
      const f = flame('#ff8a30', x);
      f.position.set(x, h - 1.2, z);
      f.scale.setScalar(1.15);
      this.scene.add(f);
    }
    for (const [x, z, r, s] of [[-13.2, -8, 0.9, 6], [13.6, 8.4, -0.8, 5.5]]) { const o = add(prop('crane'), x, 0, z); o.scale.setScalar(s); o.rotation.y = r; }
    for (let i = 0; i < 18; i++) { // lueurs de la pièce, toujours floues
      const s = new THREE.Mesh(new THREE.SphereGeometry(R(0.25, 0.7), 8, 6), glowing(i % 4 ? '#ff7a30' : '#5f78b0', R(1, 3), false)), a = R(0, 6.28);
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

  update(t: number, cam: THREE.Camera) {
    this.key.position.set(-0.75, 0.7, 1).applyQuaternion(cam.quaternion);
    time.value = t;
    this.fires.forEach((f, i) => { f.intensity = f.userData.k * (0.8 + 0.2 * Math.sin(t * 11 + i * 2) * Math.sin(t * 6.3 + i)); });
  }
}
