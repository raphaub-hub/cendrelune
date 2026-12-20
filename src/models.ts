import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { UNITS, type Kind } from './units';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = (n: string) => `${import.meta.env.BASE_URL}models/${n}.glb`;
export const clips: Record<string, THREE.AnimationClip> = {};
const chars: Record<string, THREE.Object3D> = {}, props: Record<string, THREE.Object3D> = {};

export async function loadAll(progress: (k: number) => void) {
  const names = [...new Set(Object.values(UNITS).map(u => u.model))];
  const total = names.length + 2;
  let n = 0;
  const get = async (f: string) => { const g = await loader.loadAsync(url(f)); progress(++n / total); return g; };
  const [an, pr, ...cs] = await Promise.all([get('anims'), get('props'), ...names.map(get)]);
  for (const c of an.animations) {
    c.tracks = c.tracks.filter(t => !t.name.startsWith('head.scale'));
    clips[c.name] = c;
  }
  for (const c of pr.scene.children.slice()) if (c.name.startsWith('P_')) props[c.name.slice(2)] = c;
  const seen = new Set<THREE.Material>();
  pr.scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const s = m.material as THREE.MeshStandardMaterial;
    if (seen.has(s)) return;
    seen.add(s);
    s.roughness = 0.88; s.metalness = 0;
    if (s.map) s.map.anisotropy = 4;
    miniature(s, 0.5);
  });
  cs.forEach((c, i) => { chars[names[i]] = c.scene; });
}

export function prop(name: string) {
  const s = props[name];
  if (!s) throw new Error('Décor inconnu : ' + name);
  const o = s.clone();
  o.position.set(0, 0, 0);
  o.traverse(m => { if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true; });
  const g = new THREE.Group();
  g.add(o);
  return g;
}

/** Aspect « figurine peinte » : arêtes éclaircies au pinceau sec, traces de peinture, liseré de lumière. */
export function miniature(m: THREE.MeshStandardMaterial, strength = 1) {
  const rim = { value: new THREE.Color('#7f9dff').multiplyScalar(0.5 * strength) };
  m.onBeforeCompile = s => {
    s.uniforms.rimCol = rim;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObj; uniform vec3 rimCol;
        float h3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 nn=normalize(vNormal);
          float cu=length(fwidth(nn))/max(length(fwidth(vViewPosition)),1e-4);
          float edge=smoothstep(2.,9.,cu)*${strength.toFixed(2)};
          float st=n3(vObj*vec3(26.,7.,26.))*.6+n3(vObj*55.)*.4;
          diffuseColor.rgb*=.84+.32*st;
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.7+.05,edge*.55*smoothstep(.25,.7,st)); }`)
      .replace('#include <opaque_fragment>', `{ float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
          outgoingLight+=rimCol*fr*(.4+.6*saturate(normal.y+.4)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'mini' + strength;
}

const CELL = 64;
function shade(c: string, k: number) {
  const x = new THREE.Color(c), hsl = { h: 0, s: 0, l: 0 };
  x.getHSL(hsl);
  x.setHSL(hsl.h, Math.min(1, hsl.s * (k < 0 ? 1.05 : 0.9)), THREE.MathUtils.clamp(hsl.l * (1 + k), 0, 0.96));
  return '#' + x.getHexString();
}

/** Repeint les cases de couleur d'un modèle : c'est la base du futur atelier de peinture. */
export function paintTexture(kind: Kind, src: CanvasImageSource, cloth: string, into?: THREE.CanvasTexture) {
  const u = UNITS[kind];
  const cv = (into?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  cv.width = cv.height = CELL * 8;
  const g = cv.getContext('2d')!;
  g.drawImage(src, 0, 0, cv.width, cv.height);
  const fill = (cells: number[][], c: string, top = 0.75, low = -0.72) => {
    for (const [x, y] of cells) {
      const gr = g.createLinearGradient(0, y * 128, 0, y * 128 + 128);
      gr.addColorStop(0, shade(c, top)); gr.addColorStop(0.45, c); gr.addColorStop(1, shade(c, low));
      g.fillStyle = gr;
      g.fillRect(x * CELL, y * 128, CELL, 128);
    }
  };
  fill(u.metal, u.metalCol ?? '#8b97a3', 0.6, -0.65);
  fill(u.leather, u.leatherCol ?? '#6b452c', 0.5, -0.6);
  fill(u.cloth, cloth);
  if (u.bone) fill(u.bone, '#a8946c', 0.35, -0.7);
  if (u.shadowFace) { fill([[0, 0], [1, 0]], '#14121a', 0.1, -0.5); fill([[2, 0]], u.shadowFace, 0.2, -0.1); }
  const t = into ?? new THREE.CanvasTexture(cv);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function metalTexture(kind: Kind) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(0,205,0)'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgb(0,92,215)';
  for (const [x, y] of UNITS[kind].metal) g.fillRect(x * 8, y * 16, 8, 16);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter;
  return t;
}

/** Seule la case des yeux émet de la lumière. */
function eyeTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.fillRect(16, 0, 8, 16);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter;
  return t;
}

export function character(kind: Kind) {
  const u = UNITS[kind], root = cloneSkinned(chars[u.model]) as THREE.Object3D;
  const mat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 1 });
  const eyes = new THREE.MeshBasicMaterial({ color: new THREE.Color(u.eyes ?? '#ffffff').multiplyScalar(3) });
  const bones: Record<string, THREE.Object3D> = {};
  let src: CanvasImageSource | undefined, tex: THREE.CanvasTexture | undefined;
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) { bones[o.name] = o; return; }
    const old = m.material as THREE.MeshStandardMaterial;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    if (old.name === 'Glow') { m.material = eyes; return; }
    if (!src) {
      src = old.map!.image as CanvasImageSource;
      tex = paintTexture(kind, src, u.paint);
      mat.map = tex;
      mat.metalnessMap = mat.roughnessMap = metalTexture(kind);
      if (u.shadowFace) { mat.emissiveMap = eyeTexture(); mat.emissive.set(u.shadowFace); mat.emissiveIntensity = 3.5; }
      miniature(mat);
    }
    m.material = mat;
  });
  for (const [slot, name] of u.gear ?? []) bones[slot].add(prop(name));
  root.scale.set(1, 1.1, 1);
  return { root, bones, mat, repaint: (c: string) => { paintTexture(kind, src!, c, tex); } };
}
