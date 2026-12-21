import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { Kind } from './units';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new THREE.TextureLoader();
const url = (n: string) => `${import.meta.env.BASE_URL}${n}`;
const library: THREE.AnimationClip[] = [];
const chars: Partial<Record<Kind, { scene: THREE.Object3D; clips: Record<string, THREE.AnimationClip> }>> = {}, props: Record<string, THREE.Object3D> = {};
export const ground: Record<string, THREE.Texture> = {};

/** Lumière froide qui détache les silhouettes du fond, comme un éclairage de vitrine. */
export function rimLight(m: THREE.MeshStandardMaterial, strength = 1) {
  m.onBeforeCompile = s => {
    s.uniforms.rimCol = { value: new THREE.Color('#8fa9d8').multiplyScalar(0.42 * strength) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimCol;')
      .replace('#include <opaque_fragment>', `{ float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.5);
          outgoingLight+=rimCol*fr*(.25+.75*saturate(normal.y+.35)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim';
}

/** Charge le décor, les animations et les figurines des armées de la partie (les autres viendront à la demande). */
export async function loadAll(kinds: Kind[], progress: (k: number) => void) {
  await MeshoptSimplifier.ready;
  const maps = ['boue', 'paves', 'cendre', 'table'].flatMap(n => [n, n + '_n']);
  const total = kinds.length + maps.length + 2;
  let n = 0;
  const step = <T>(x: T) => { progress(++n / total); return x; };
  const get = (f: string) => loader.loadAsync(url(`models/${f}.glb`)).then(step);
  const [, pr] = await Promise.all([get('anims').then(a => { library.push(...a.animations); ready(); }), get('props'), need(kinds, () => step(0))]);
  await Promise.all(maps.map(async k => {
    const t = step(await pictures.loadAsync(url(`sol/${k}.webp`)));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (!k.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace;
    ground[k] = t;
  }));
  for (const c of pr.scene.children.slice()) if (c.name.startsWith('P_')) props[c.name.slice(2)] = c;
  prepare(pr.scene, 0.35);
}
const seen = new Set<THREE.Material>(), prepare = (o: THREE.Object3D, rim: number) => o.traverse(x => {
    const m = x as THREE.Mesh, s = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    if (seen.has(s)) return;
    seen.add(s);
    for (const t of [s.map, s.normalMap]) if (t) t.anisotropy = 4;
    if (s.emissiveMap) s.emissiveIntensity = 2.6;
    rimLight(s, rim);
  });
const loading: Partial<Record<Kind, Promise<void>>> = {}, anims = new Promise<void>(r => { ready = r; });
let ready!: () => void;
/** Les figurines de ces sortes, chargées une seule fois chacune. */
export function need(kinds: Kind[], step: () => void = () => {}) {
  return Promise.all(kinds.map(kind => loading[kind] ??= (async () => {
    const c = await loader.loadAsync(url(`models/${kind}.glb`));
    step();
    await anims;
    prepare(c.scene, 1);
    // les déplacements du bassin sont enregistrés pour une hanche à hauteur 1 : on les ramène à la taille de la figurine
    const hip = c.scene.getObjectByName('hips')!.position.y, clips: Record<string, THREE.AnimationClip> = {};
    for (const a of library) { const k = a.clone(); for (const t of k.tracks) if (t.name === 'hips.position') t.values = t.values.map(v => v * hip); clips[a.name] = k; }
    kneeling(clips);
    chars[kind] = { scene: c.scene, clips };
  })()));
}

/** Accroupi pour viser : les jambes figées dans la pose accroupie, le haut du corps qui vise, tire ou recharge. */
function kneeling(clips: Record<string, THREE.AnimationClip>) {
  const legs = /^(hips|thigh|shin|foot|toe)/, pose = clips.Crouch_Idle_Loop;
  if (!pose) return;
  const when = 0;
  const still = pose.tracks.filter(t => legs.test(t.name)).map(t => {
    const n = t.getValueSize(); let i = 0;
    while (i < t.times.length - 1 && t.times[i + 1] <= when) i++;
    return new (t.constructor as typeof THREE.KeyframeTrack)(t.name, [0], Array.from(t.values.slice(i * n, i * n + n)));
  });
  for (const [name, from] of [['Kneel_Aim', 'Pistol_Idle_Loop'], ['Kneel_Shoot', 'Pistol_Shoot'], ['Kneel_Reload', 'Pistol_Reload']]) {
    const c = clips[from];
    if (c) clips[name] = new THREE.AnimationClip(name, c.duration, [...c.tracks.filter(t => !legs.test(t.name)).map(t => t.clone()), ...still.map(t => t.clone())]);
  }
}

/** Envoie toutes les images à la puce graphique avant de jouer (aucun à-coup ensuite), puis libère leurs copies. */
export async function uploadTextures(r: THREE.WebGLRenderer, root: THREE.Object3D, progress: (k: number) => void) {
  const all = new Set<THREE.Texture>();
  root.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat()) if (m) for (const v of Object.values(m)) if ((v as THREE.Texture)?.isTexture && !(v as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) all.add(v as THREE.Texture); });
  let n = 0;
  for (const t of all) {
    r.initTexture(t);
    const i = t.image as { close?: () => void } | undefined;
    i?.close?.();
    if (++n % 6 === 0) { progress(n / all.size); await new Promise(f => setTimeout(f)); }
  }
}

export function prop(name: string) {
  const s = props[name];
  if (!s) throw new Error('Décor inconnu : ' + name);
  const g = new THREE.Group(), o = s.clone();
  g.add(o);
  return g;
}
export function propParts(name: string) { if (!props[name]) throw new Error('Décor inconnu : ' + name); const l: THREE.Mesh[] = []; props[name].updateMatrixWorld(true); props[name].traverse(o => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); }); return l; }
export function propMesh(name: string) { let m!: THREE.Mesh; props[name].traverse(o => { if ((o as THREE.Mesh).isMesh) m = o as THREE.Mesh; }); props[name].updateMatrixWorld(true); return m; }

/** Version allégée d'une forme : mêmes points, moins de triangles. `keep` = part gardée. */
const lods = new Map<string, THREE.BufferGeometry>();
export function lighter(g: THREE.BufferGeometry, keep: number) {
  if (keep >= 1 || !g.index) return g;
  const key = g.uuid + keep, had = lods.get(key);
  if (had) return had;
  const p = g.attributes.position, P = new Float32Array(p.count * 3), v = new THREE.Vector3(), I = new Uint32Array(g.index.array);
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).toArray(P, i * 3);
  const [idx] = MeshoptSimplifier.simplify(I, P, 3, Math.max(36, Math.floor((I.length * keep) / 3) * 3), 0.2), out = new THREE.BufferGeometry();
  for (const k in g.attributes) out.setAttribute(k, g.attributes[k]);
  out.setIndex(new THREE.BufferAttribute(p.count > 65535 ? idx : new Uint16Array(idx), 1));
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
  lods.set(key, out);
  return out;
}

export function character(kind: Kind, detail = 1) {
  const c = chars[kind]!, root = cloneSkinned(c.scene) as THREE.Object3D, bones: Record<string, THREE.Object3D> = {};
  root.traverse(o => { bones[o.name] = o; o.frustumCulled = false; const m = o as THREE.Mesh; if (m.isMesh) m.geometry = lighter(m.geometry, detail); });
  return { root, bones, clips: c.clips };
}

export interface Statue { geo: THREE.BufferGeometry; mat: THREE.Material }
/** Fige une pose en une forme simple, dessinable en série : c'est ce qui permet des dizaines de figurines à l'écran. */
export function statue(kind: Kind, clip: string, time: number, keep: number): Statue[] {
  const { root, clips } = character(kind, keep), mx = new THREE.AnimationMixer(root), a = mx.clipAction(clips[clip]);
  a.play(); a.time = time; mx.update(0); root.updateMatrixWorld(true);
  const out: Statue[] = [], v = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) m.skeleton.update();
    const g = m.geometry, idx = g.index!.array, map = new Map<number, number>(), I: number[] = [], P: number[] = [], N: number[] = [], U: number[] = [], uv = g.attributes.uv, nrm = g.attributes.normal, pos = g.attributes.position;
    for (const i of idx) {
      let j = map.get(i);
      if (j === undefined) {
        map.set(i, (j = map.size));
        v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nrm, i).normalize();
        // la normale suit la peau : on déplace un second point juste au-dessus du premier
        const e = m.isSkinnedMesh ? 0.01 / (new THREE.Vector3().setFromMatrixScale(m.bindMatrix).x || 1) : 0.01; w.copy(v).addScaledVector(n, e);
        if (m.isSkinnedMesh) { m.applyBoneTransform(i, v); m.applyBoneTransform(i, w); }
        v.applyMatrix4(m.matrixWorld); w.applyMatrix4(m.matrixWorld).sub(v).normalize();
        P.push(v.x, v.y, v.z); N.push(w.x, w.y, w.z); U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      }
      I.push(j);
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N.map(x => Math.round(x * 127))), 3, true)); b.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    b.setIndex(I);
    out.push({ geo: b, mat: m.material as THREE.Material });
  });
  mx.uncacheRoot(root);
  return out;
}
