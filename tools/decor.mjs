// Allège et regroupe le décor : node tools/decor.mjs <dossier des modèles> [noms...]
import fs from 'node:fs'; import * as THREE from 'three'; import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, prune, weld, simplifyPrimitive } from '@gltf-transform/functions'; import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const SRC = process.argv[2], stone = i => i.modulate({ brightness: 0.78, saturation: 0.55 }), g = (pick, h, o = {}) => ({ file: 'graves', pick, h, size: 512, tint: i => i.modulate({ brightness: 0.75, saturation: 0.6 }), ...o });
export const DECOR = {
  crypte: { file: 'crypt', h: 5.4, tris: 9000, size: 1024, tint: i => i.modulate({ brightness: 0.85, saturation: 0.5 }), drop: /ground|plane|circle|disk|zeml/i },
  abbaye: { file: 'abbey', h: 4.2, tris: 14000, size: 1024, tint: stone, clip: p => p.x > -21 },
  eboulis: { file: 'abbey', h: 1.15, tris: 4000, size: 1024, tint: stone, clip: p => p.x <= -21, share: 'abbey' },
  ange: { file: 'angel', h: 3.5, tris: 6000, size: 512, tint: i => i.modulate({ brightness: 0.85, saturation: 0.5 }) },
  mur: g(/^Fence_LP/, 1.6), grille: g(/^fence_low/, 2), croix: g(/^Mogila_tipB/, 2.5), tombeA: g(/^Mogila_tipA/, 1.35), tombeB: g(/^LP_tip_c/, 1.1), tombeC: g(/^Grave_Tip_D/, 1.5), terre: g(/^Graund/, 0.24), sarcoA: g(/sarcophagus_tip_A/, 0.62), sarcoB: g(/sarcophagus_tip_B/, 0.65),
  colonneA: { file: 'columns', pick: /^round pillar low/, h: 3.1, size: 512, tint: stone }, colonneB: { file: 'columns', pick: /^rpund/, h: 2, size: 512, tint: stone },
  tombeau: { file: 'stones', pick: /^Grave1/, h: 0.75, size: 512, tint: stone }, stele: { file: 'stones', pick: /^Grave2/, h: 1.15, size: 512, tint: stone }, petiteCroix: { file: 'stones', pick: /^Grave3/, h: 1.45, size: 512, tint: stone }, 
  piles: { file: 'arc', h: 2.7, size: 512, tint: i => i.modulate({ brightness: 0.6, saturation: 0.35 }) },
  arbre: { file: 'tree', h: 5.4, size: 512, color: [0.06, 0.048, 0.04, 1] }, vieilArbre: { file: 'oldtree', h: 5.6, size: 512, drop: /Tree_1_/, tint: i => i.modulate({ brightness: 0.5, saturation: 0.5 }), cut: /Tree_2/ },
  brasero: { file: 'brazier', h: 0.85, size: 512, tint: i => i.modulate({ brightness: 0.8 }) },
  menhir: { file: 'ruinrocks', h: 1.9, size: 512, tint: i => i.modulate({ brightness: 0.75 }) },
  crane: { file: 'skull', h: 0.3, tris: 700, size: 256, tint: i => i.modulate({ brightness: 0.75, saturation: 0.9 }) },
};
const only = process.argv.slice(3), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), mats = new Map(), files = {}, v = new THREE.Vector3();
doc.createExtension(EXTTextureWebP).setRequired(true);
const tex = async (t, n, fn, q = 80) => { let s = sharp(Buffer.from(t.getImage())).resize(n, n, { fit: 'fill' }); if (fn) s = fn(s); return doc.createTexture().setMimeType('image/webp').setImage(new Uint8Array(await s.webp({ quality: q }).toBuffer())); };
for (const [name, D] of Object.entries(DECOR)) {
  if (only.length && !only.includes(name)) continue;
  const src = files[D.file] ??= await io.read(`${SRC}/${D.file}.glb`), groups = new Map(), box = new THREE.Box3();
  for (const n of src.getRoot().listNodes()) {
    if (!n.getMesh() || (D.pick && !D.pick.test(n.getName())) || D.drop?.test(n.getName())) continue;
    const m = new THREE.Matrix4().fromArray(n.getWorldMatrix()), flip = m.determinant() < 0;
    for (const p of n.getMesh().listPrimitives()) {
      const mat = p.getMaterial(); if (!groups.has(mat)) groups.set(mat, { P: [], N: [], U: [], I: [] });
      const G = groups.get(mat), pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), I = p.getIndices() ? p.getIndices().getArray() : [...Array(pos.getCount()).keys()], map = new Map(), W = [];
      for (let i = 0; i < pos.getCount(); i++) W.push(new THREE.Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(m));
      for (let i = 0; i < I.length; i += 3) {
        const t = flip ? [I[i], I[i + 2], I[i + 1]] : [I[i], I[i + 1], I[i + 2]];
        if (D.clip && !D.clip(W[t[0]])) continue;
        for (const k of t) { if (!map.has(k)) { map.set(k, G.P.length / 3); G.P.push(...W[k].toArray()); box.expandByPoint(W[k]); v.fromArray(nor.getElement(k, [])).transformDirection(m); G.N.push(v.x, v.y, v.z); G.U.push(...(uv ? uv.getElement(k, []).slice(0, 2) : [0, 0])); } G.I.push(map.get(k)); }
      }
    }
  }
  const c = box.getCenter(new THREE.Vector3()), z = box.getSize(new THREE.Vector3()), k = D.h / z.y, mesh = doc.createMesh(name), a = (t, arr) => doc.createAccessor().setType(t).setArray(arr).setBuffer(buf);
  for (const [mat, G] of groups) {
    for (let i = 0; i < G.P.length; i += 3) { G.P[i] = (G.P[i] - c.x) * k; G.P[i + 1] = (G.P[i + 1] - box.min.y) * k; G.P[i + 2] = (G.P[i + 2] - c.z) * k; }
    const key = D.file + (mat?.getName() ?? ''); let nm = mats.get(key);
    if (!nm) {
      nm = doc.createMaterial(key).setRoughnessFactor(mat.getRoughnessFactor()).setMetallicFactor(mat.getMetallicRoughnessTexture() ? mat.getMetallicFactor() : 0); if (D.color) nm.setBaseColorFactor(D.color);
      if (mat.getBaseColorTexture()) nm.setBaseColorTexture(await tex(mat.getBaseColorTexture(), D.size, D.tint)); if (mat.getNormalTexture()) nm.setNormalTexture(await tex(mat.getNormalTexture(), D.size, s => s.removeAlpha(), 82));
      if (mat.getMetallicRoughnessTexture()) nm.setMetallicRoughnessTexture(await tex(mat.getMetallicRoughnessTexture(), D.size >> 1, s => s.removeAlpha(), 72)); if (D.cut?.test(mat.getName())) nm.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
      mats.set(key, nm);
    }
    mesh.addPrimitive(doc.createPrimitive().setMaterial(nm).setAttribute('POSITION', a('VEC3', new Float32Array(G.P))).setAttribute('NORMAL', a('VEC3', new Float32Array(G.N))).setAttribute('TEXCOORD_0', a('VEC2', new Float32Array(G.U))).setIndices(a('SCALAR', new Uint32Array(G.I))));
  }
  scene.addChild(doc.createNode('P_' + name).setMesh(mesh));
  const count = () => mesh.listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0), n0 = count();
  await doc.transform(weld());
  if (D.tris && n0 > D.tris) for (const p of mesh.listPrimitives()) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: D.tris / n0, error: 0.02 });
  console.log(name.padEnd(12), z.clone().multiplyScalar(k).toArray().map(x => x.toFixed(1)).join(' x '), n0, '→', count());
}
await doc.transform(prune({ keepLeaves: true, keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const out = only.length ? process.env.OUT ?? 'public/models/props-test.glb' : 'public/models/props.glb'; await io.write(out, doc); console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + ' Ko');
