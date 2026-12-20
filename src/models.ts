import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { DEPLOY, type Kind } from './units';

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
  m.customProgramCacheKey = () => 'rim' + strength;
}

export async function loadAll(progress: (k: number) => void) {
  const kinds = [...new Set(DEPLOY.map(d => d[0]))], maps = ['boue', 'paves', 'cendre', 'table'].flatMap(n => [n, n + '_n']);
  const total = kinds.length + maps.length + 2;
  let n = 0;
  const step = <T>(x: T) => { progress(++n / total); return x; };
  const get = (f: string) => loader.loadAsync(url(`models/${f}.glb`)).then(step);
  const [an, pr, ...cs] = await Promise.all([get('anims'), get('props'), ...kinds.map(get)]);
  await Promise.all(maps.map(async k => {
    const t = step(await pictures.loadAsync(url(`sol/${k}.webp`)));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (!k.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace;
    ground[k] = t;
  }));
  library.push(...an.animations);
  for (const c of pr.scene.children.slice()) if (c.name.startsWith('P_')) props[c.name.slice(2)] = c;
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
  prepare(pr.scene, 0.35);
  cs.forEach((c, i) => {
    prepare(c.scene, 1);
    // les déplacements du bassin sont enregistrés pour une hanche à hauteur 1 : on les ramène à la taille de la figurine
    const hip = c.scene.getObjectByName('hips')!.position.y, clips: Record<string, THREE.AnimationClip> = {};
    for (const a of library) { const k = a.clone(); for (const t of k.tracks) if (t.name === 'hips.position') t.values = t.values.map(v => v * hip); clips[a.name] = k; }
    chars[kinds[i]] = { scene: c.scene, clips };
  });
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
export function propMesh(name: string) { let m!: THREE.Mesh; props[name].traverse(o => { if ((o as THREE.Mesh).isMesh) m = o as THREE.Mesh; }); props[name].updateMatrixWorld(true); return m; }

export function character(kind: Kind) {
  const c = chars[kind]!, root = cloneSkinned(c.scene) as THREE.Object3D, bones: Record<string, THREE.Object3D> = {};
  root.traverse(o => { bones[o.name] = o; o.frustumCulled = false; });
  return { root, bones, clips: c.clips };
}
