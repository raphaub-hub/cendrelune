// Met toutes les figurines sur un même squelette : node tools/figurines.mjs <dossier des modèles> [noms...]
// Chaque modèle d'origine a son squelette et sa pose. On le remet bras en croix, puis on le relie aux articulations
// de la bibliothèque d'animations (Quaternius, CC0) : toutes les figurines savent alors jouer toutes les actions.
import fs from 'node:fs';
import * as THREE from 'three'; import { peindre, carte } from './peinture.mjs';
import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, prune, weld, resample, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { FIGS } from './figurines-liste.mjs';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [,, SRC, ...only] = process.argv, OUT = 'public/models';
const V = (a) => new THREE.Vector3(...a), HEIGHT = 2.3;
export const BONES = [ // nom, parent, nom dans la bibliothèque d'animations
  ['hips', null, 'DEF-hips'], ['spine1', 'hips', 'DEF-spine.001'], ['spine2', 'spine1', 'DEF-spine.002'], ['chest', 'spine2', 'DEF-spine.003'], ['neck', 'chest', 'DEF-neck'], ['head', 'neck', 'DEF-head'],
  ...['L', 'R'].flatMap(s => [['shoulder' + s, 'chest', 'DEF-shoulder.' + s], ['arm' + s, 'shoulder' + s, 'DEF-upper_arm.' + s], ['fore' + s, 'arm' + s, 'DEF-forearm.' + s], ['hand' + s, 'fore' + s, 'DEF-hand.' + s],
    ['thigh' + s, 'hips', 'DEF-thigh.' + s], ['shin' + s, 'thigh' + s, 'DEF-shin.' + s], ['foot' + s, 'shin' + s, 'DEF-foot.' + s], ['toe' + s, 'foot' + s, 'DEF-toe.' + s]]),
];
const PARENT = Object.fromEntries(BONES.map(b => [b[0], b[1]]));
// --- squelette de référence
const lib = await io.read(`${SRC}/a1.glb`), REF = {};
for (const [n, , d] of BONES) {
  const m = new THREE.Matrix4().fromArray(lib.getRoot().listNodes().find(x => x.getName() === d).getWorldMatrix()), p = new THREE.Vector3(), q = new THREE.Quaternion();
  m.decompose(p, q, new THREE.Vector3());
  REF[n] = { p, q };
}
const ROOT = new THREE.Quaternion(); new THREE.Matrix4().fromArray(lib.getRoot().listNodes().find(x => x.getName() === 'DEF-hips').getParentNode().getWorldMatrix()).decompose(new THREE.Vector3(), ROOT, new THREE.Vector3());
const refDir = (a, b) => REF[b].p.clone().sub(REF[a].p).normalize();

async function image(tex, size, fn, q = 82) {
  let s = sharp(Buffer.from(tex.getImage())).resize(size, size, { fit: 'fill', kernel: 'lanczos3' });
  if (fn) s = await fn(s);
  return new Uint8Array(await s.webp({ quality: q, alphaQuality: 90 }).toBuffer());
}

async function build(name, F) {
  const src = await io.read(`${SRC}/${F.file ?? name}.glb`), root = src.getRoot(), nodes = root.listNodes();
  // 1. Sommets dans la pose d'origine, avec leurs poids par articulation d'origine
  const prims = [];
  for (const n of nodes) {
    const mesh = n.getMesh();
    if (!mesh) continue;
    const skin = n.getSkin();
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial()?.getName() ?? '';
      if ((F.drop ?? []).some(r => r.test(n.getName()) || r.test(mat))) continue;
      const held = Object.entries(F.gear ?? {}).find(([, g]) => g.from && g.from.test(n.getName()));
      const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), N = pos.getCount();
      const P = new Float32Array(N * 3), Q = new Float32Array(N * 3), W = [], v = new THREE.Vector3(), el = [];
      const joints = skin?.listJoints() ?? [], ibm = skin?.getInverseBindMatrices();
      const M = joints.map((j, i) => { const b = new THREE.Matrix4().fromArray(ibm.getElement(i, [])); return F.pose === 'bind' ? new THREE.Matrix4() : new THREE.Matrix4().fromArray(j.getWorldMatrix()).multiply(b); });
      const world = new THREE.Matrix4().fromArray(n.getWorldMatrix());
      const J = [p.getAttribute('JOINTS_0'), p.getAttribute('JOINTS_1')], K = [p.getAttribute('WEIGHTS_0'), p.getAttribute('WEIGHTS_1')];
      for (let i = 0; i < N; i++) {
        const w = [];
        if (skin) for (let s = 0; s < 2; s++) if (J[s]) { const a = J[s].getElement(i, []), b = K[s].getElement(i, []); for (let k = 0; k < 4; k++) if (b[k] > 0.004) w.push([a[k], b[k]]); }
        const t = w.reduce((a, b) => a + b[1], 0) || 1, m = new THREE.Matrix4();
        if (skin) { m.elements.fill(0); for (const [j, k] of w) for (let e = 0; e < 16; e++) m.elements[e] += M[j].elements[e] * k / t; } else m.copy(world);
        v.fromArray(pos.getElement(i, el)).applyMatrix4(m).toArray(P, i * 3);
        if (nor) v.fromArray(nor.getElement(i, el)).transformDirection(m).toArray(Q, i * 3);
        W.push(skin ? w.map(([j, k]) => [joints[j].getName(), k / t]) : null);
      }
      let idx = p.getIndices() ? [...p.getIndices().getArray()] : [...Array(N).keys()];
      const uvs = new Float32Array(N * 2); if (uv) for (let i = 0; i < N; i++) uvs.set(uv.getElement(i, []).slice(0, 2), i * 2);
      if (skin && (F.cut || Object.values(F.gear ?? {}).some(g => g.joint))) { // retire ou détache les parties commandées par certaines articulations
        const main = W.map(w => w.reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])[0]), tri = (re, inv) => { const o = []; for (let i = 0; i < idx.length; i += 3) { const n2 = [0, 1, 2].filter(k => re.test(main[idx[i + k]])).length; if ((n2 >= 2) !== inv) o.push(idx[i], idx[i + 1], idx[i + 2]); } return o; };
        if (F.cut) idx = tri(F.cut, true);
        for (const [gk, g] of Object.entries(F.gear ?? {})) if (g.joint) { const part = tri(g.joint, false); if (part.length) { idx = tri(g.joint, true); prims.push({ P: P.slice(), Q: Q.slice(), W, uv: uvs, idx: part, mat: p.getMaterial(), held: gk, rigid: null, n, part: true }); } }
      }
      prims.push({ P, Q, W, uv: uvs, idx, mat: p.getMaterial(), held: held?.[0], rigid: skin ? null : n.getName(), n });
    }
  }
  // 2. Articulations d'origine, dans la même pose
  const at = {};
  const skin0 = root.listSkins();
  for (const s of skin0) s.listJoints().forEach((j, i) => {
    const m = F.pose === 'bind' ? new THREE.Matrix4().fromArray(s.getInverseBindMatrices().getElement(i, [])).invert() : new THREE.Matrix4().fromArray(j.getWorldMatrix());
    at[j.getName()] = new THREE.Vector3().setFromMatrixPosition(m);
  });
  const find = (r) => { const k = Object.keys(at).filter(n => r.test(n)); if (!k.length) throw new Error(`${name} : articulation absente ${r}`); return k[0]; };
  const jsrc = {}, S = {};
  for (const [b] of BONES) {
    const m = F.map[b];
    if (!m) throw new Error(name + ' : ' + b + ' non décrit'); if (Array.isArray(m)) { if (typeof m[0] === 'number') S[b] = V(m); } else { jsrc[b] = find(m); S[b] = at[jsrc[b]].clone(); }
  }
  // 3. Orientation et taille : gauche = +X, haut = +Y, devant = +Z, pieds à 0
  const up = S.head.clone().sub(S.hips).normalize(), left = S.armL.clone().sub(S.armR); left.addScaledVector(up, -left.dot(up)).normalize();
  if (F.up) { up.set(0, 1, 0); left.y = 0; left.normalize(); }
  const front = left.clone().cross(up), B = new THREE.Matrix4().makeBasis(left, up, front).invert();
  for (const b in S) S[b].applyMatrix4(B);
  for (const k in at) at[k].applyMatrix4(B);
  const v = new THREE.Vector3(), tail = S.head.y - Math.min(S.footL.y, S.footR.y);
  for (const [b] of BONES) { const m = F.map[b]; if (!Array.isArray(m) || typeof m[0] === 'number') continue; S[b] = m[0] === '+' ? S[m[1]].clone().addScaledVector(V(m[2]), tail) : S[m[0]].clone().lerp(S[m[1]], m[2]); }
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) { v.fromArray(p.P, i).applyMatrix4(B).toArray(p.P, i); v.fromArray(p.Q, i).transformDirection(B).toArray(p.Q, i); }
  // 4. Quelle articulation commande quel sommet
  const byName = {};
  if (Object.keys(at).length) {
    const node = Object.fromEntries(nodes.map(n => [n.getName(), n])), inv = Object.fromEntries(Object.entries(jsrc).map(([b, j]) => [j, b]));
    for (const j of Object.keys(at)) {
      const o = (F.also ?? []).find(([r]) => r.test(j));
      let n = node[j], t = o?.[1];
      while (!t && n) { t = inv[n.getName()]; n = n.getParentNode?.(); }
      byName[j] = t ?? 'hips';
    }
  }
  const curl = {}; // doigts repliés autour de l'arme
  // 5. Pose de référence : bras en croix, jambes droites
  const T = {}, D = {}, I = new THREE.Quaternion(), dirs = { armL: 'foreL', foreL: 'handL', armR: 'foreR', foreR: 'handR', thighL: 'shinL', shinL: 'footL', thighR: 'shinR', shinR: 'footR', ...(F.straight ? { hips: 'spine1', spine1: 'spine2', spine2: 'chest', chest: 'neck', neck: 'head' } : {}) };
  for (const [b, par] of BONES) {
    if (dirs[b]) D[b] = new THREE.Quaternion().setFromUnitVectors(S[dirs[b]].clone().sub(S[b]).normalize(), refDir(b, dirs[b]));
    else if (/hand/.test(b)) { D[b] = D[par].clone(); const tw = F.twist?.[b]; if (tw) D[b].premultiply(new THREE.Quaternion().setFromAxisAngle(V([1, 0, 0]), tw * Math.PI / 180)); }
    else if (/foot/.test(b)) { // pied à plat, pointe devant
      const t = b.replace('foot', 'toe'), a = S[t].clone().sub(S[b]), yaw = Math.atan2(a.x, a.z) * 0.6; D[b] = new THREE.Quaternion().setFromAxisAngle(V([0, 1, 0]), -yaw); if (F.foot) D[b].premultiply(new THREE.Quaternion().setFromAxisAngle(V([1, 0, 0]), F.foot * Math.PI / 180));
    } else if (/toe/.test(b)) D[b] = D[par].clone();
    else if (b === 'head' && F.straight) D[b] = D.neck.clone().slerp(I, F.straight === true ? 0 : F.straight);
    else D[b] = I.clone();
    T[b] = par ? T[par].clone().add(S[b].clone().sub(S[par]).applyQuaternion(D[par])) : S[b].clone();
  }
  // doigts : rotation supplémentaire, articulation par articulation
  if (F.fingers) for (const s of ['L', 'R']) {
    const bend = (F.bend?.[s] ?? 1), chain = Object.keys(at).filter(j => F.fingers.test(j) && byName[j] === 'hand' + s), sgn = s === 'L' ? -1 : 1, node = Object.fromEntries(nodes.map(n => [n.getName(), n]));
    for (const j of chain) {
      const list = []; let n = node[j]; while (n && chain.includes(n.getName())) { list.unshift(n.getName()); n = n.getParentNode(); }
      let m = new THREE.Matrix4();
      list.forEach((f, i) => {
        const thumb = /thumb|Finger0|1_?$^/i.test(f), p = at[f].clone().sub(S['hand' + s]).applyQuaternion(D['hand' + s]);
        const a = (thumb ? [18, 30, 40, 0] : [70, 85, 55, 0])[Math.min(i, 3)] * bend * Math.PI / 180, ax = thumb ? V([0.2 , sgn * 0.75, sgn * 0.65]).normalize() : V([0, 0, sgn]);
        m = m.multiply(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)).multiply(new THREE.Matrix4().makeRotationAxis(ax, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      });
      curl[j] = new THREE.Matrix4().makeTranslation(...T['hand' + s]).multiply(m).multiply(new THREE.Matrix4().makeRotationFromQuaternion(D['hand' + s])).multiply(new THREE.Matrix4().makeTranslation(...S['hand' + s].clone().negate()));
    }
  }
  const G = {};
  for (const [b] of BONES) G[b] = new THREE.Matrix4().makeTranslation(...T[b]).multiply(new THREE.Matrix4().makeRotationFromQuaternion(D[b])).multiply(new THREE.Matrix4().makeTranslation(...S[b].clone().negate()));
  // poids calculés pour les modèles sans squelette : proximité des os, pièces d'armure rigides
  const seg = (a, b) => [S[a], S[b]], SEG = { hips: seg('hips', 'spine1'), spine1: seg('spine1', 'spine2'), spine2: seg('spine2', 'chest'), chest: seg('chest', 'neck'), neck: seg('neck', 'head'), head: [S.head, S.head.clone().add(S.head.clone().sub(S.neck).multiplyScalar(1.6))] };
  for (const s of ['L', 'R']) { SEG['shoulder' + s] = seg('shoulder' + s, 'arm' + s); SEG['arm' + s] = seg('arm' + s, 'fore' + s); SEG['fore' + s] = seg('fore' + s, 'hand' + s); SEG['hand' + s] = [S['hand' + s], S['hand' + s].clone().add(S['hand' + s].clone().sub(S['fore' + s]).multiplyScalar(0.5))]; SEG['thigh' + s] = seg('thigh' + s, 'shin' + s); SEG['shin' + s] = seg('shin' + s, 'foot' + s); SEG['foot' + s] = seg('foot' + s, 'toe' + s); SEG['toe' + s] = [S['toe' + s], S['toe' + s].clone().add(new THREE.Vector3(0, 0, 0.02))]; }
  const size = S.head.y - S.footL.y, line = new THREE.Line3(), q = new THREE.Vector3();
  const auto = (x) => {
    const w = [];
    for (const [b] of BONES) { if (/shoulder/.test(b)) continue; line.set(...SEG[b]); line.closestPointToPoint(x, true, q); w.push([b, 1 / (q.distanceTo(x) / size + 0.012) ** (F.sharp ?? 7)]); }
    if (F.rule) F.rule(x, w, S);
    w.sort((a, b) => b[1] - a[1]); w.length = 4;
    const t = w.reduce((a, b) => a + b[1], 0); return w.map(([b, k]) => [b, k / t]);
  };
  for (const p of prims) {
    if (p.held) continue;
    const N = p.P.length / 3;
    if (!p.rigid) { p.B = p.W.map(w => { const m = {}; for (const [j, k] of w) { const key = curl[j] ? '*' + j : byName[j]; m[key] = (m[key] ?? 0) + k; } return Object.entries(m); }); continue; }
    if (F.pieces) { const r = F.pieces.find(([r]) => r.test(p.rigid)); if (r) { p.B = Array.from({ length: N }, () => [[r[1], 1]]); continue; } }
    // morceaux reliés : soudés par position
    const key = new Map(), par = Int32Array.from({ length: N }, (_, i) => i), up2 = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let i = 0; i < N; i++) { const k = [0, 1, 2].map(c => Math.round(p.P[i * 3 + c] / size * 4000)).join(); if (key.has(k)) par[up2(i)] = up2(key.get(k)); else key.set(k, i); }
    for (let i = 0; i < p.idx.length; i += 3) { par[up2(p.idx[i])] = up2(p.idx[i + 1]); par[up2(p.idx[i])] = up2(p.idx[i + 2]); }
    const groups = new Map(); for (let i = 0; i < N; i++) { const r = up2(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
    p.B = Array(N); let rigid = 0;
    for (const g of groups.values()) {
      const b = new THREE.Box3(), c = new THREE.Vector3(); for (const i of g) b.expandByPoint(v.fromArray(p.P, i * 3)); b.getCenter(c);
      const s = b.getSize(new THREE.Vector3()).length() / size;
      if (s < (F.rigidUnder ?? 0.22)) { rigid++; const t = {}; for (const i of g) for (const [k, w] of auto(v.fromArray(p.P, i * 3).clone())) t[k] = (t[k] ?? 0) + w; const best = Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 2), tot = best.reduce((a, b) => a + b[1], 0), w = best[0][1] / tot > 0.7 ? [[best[0][0], 1]] : best.map(([k, x]) => [k, x / tot]); for (const i of g) p.B[i] = w; }
      else for (const i of g) p.B[i] = auto(v.fromArray(p.P, i * 3).clone());
    }
    // doigts posés sur la cuisse dans le modèle d'origine : on coupe les triangles à cheval entre main et jambe
    if (F.sever) { const kind = i => { const b = p.B[i].reduce((a, c) => (c[1] > a[1] ? c : a))[0]; return /^(fore|hand)/.test(b) ? 1 : /^(thigh|shin|foot|toe|hips)/.test(b) ? 2 : 0; }, keep = [];
      for (let t = 0; t < p.idx.length; t += 3) { const k = [0, 1, 2].map(j => kind(p.idx[t + j])); if (!(k.includes(1) && k.includes(2))) keep.push(p.idx[t], p.idx[t + 1], p.idx[t + 2]); }
      if (keep.length < p.idx.length) console.log(`  ${name} ${p.rigid} : ${(p.idx.length - keep.length) / 3} triangles coupés entre main et jambe`); p.idx = keep; }
    console.log(`  ${name} ${p.rigid} : ${groups.size} morceaux dont ${rigid} rigides`);
  }
  // 6. Application de la nouvelle pose, puis mise à l'échelle
  const m = new THREE.Matrix4(), low = { y: 1e9 }, top = { y: -1e9 };
  for (const p of prims) {
    if (p.held) continue;
    for (let i = 0; i < p.B.length; i++) {
      m.elements.fill(0); for (const [b, k] of p.B[i]) { const g = b[0] === '*' ? curl[b.slice(1)] : G[b]; for (let e = 0; e < 16; e++) m.elements[e] += g.elements[e] * k; }
      v.fromArray(p.P, i * 3).applyMatrix4(m).toArray(p.P, i * 3); if (v.y < low.y) low.y = v.y; if (v.y > top.y) top.y = v.y;
      v.fromArray(p.Q, i * 3).transformDirection(m).toArray(p.Q, i * 3);
    }
  }
  const k = (F.height ?? HEIGHT) / ((F.tall ?? (S.head.y - low.y) * 1.16)), cx = T.hips.x, cz = T.hips.z;
  const fit = (x) => x.set((x.x - cx) * k, (x.y - low.y) * k, (x.z - cz) * k);
  for (const b in T) fit(T[b]);
  for (const p of prims) if (!p.held) for (let i = 0; i < p.P.length; i += 3) fit(v.fromArray(p.P, i)).toArray(p.P, i);

  // 7. Écriture : squelette commun, textures allégées
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), R = {}, skin = doc.createSkin(), inv = [];
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const bodyRoot = doc.createNode(name); scene.addChild(bodyRoot);
  for (const [b, par] of BONES) {
    const pq = par ? REF[par].q.clone().invert() : new THREE.Quaternion(), l = par ? T[b].clone().sub(T[par]).applyQuaternion(pq) : T[b].clone(), r = pq.multiply(REF[b].q);
    R[b] = doc.createNode(b).setTranslation(l.toArray()).setRotation(r.toArray()); (par ? R[par] : bodyRoot).addChild(R[b]); skin.addJoint(R[b]);
    inv.push(...new THREE.Matrix4().compose(T[b], REF[b].q, V([1, 1, 1])).invert().elements);
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(inv)).setBuffer(buf));
  const order = Object.fromEntries(BONES.map((b, i) => [b[0], i])), mats = new Map();
  // mémoire des téléphones : seule la matière qui couvre le plus de surface garde la pleine finesse
  const area = new Map(); for (const p of prims) if (!p.held) { let s = 0; const A = [0, 1, 2].map(() => new THREE.Vector3()); for (let i = 0; i < p.idx.length; i += 3) { A.forEach((a, k) => a.fromArray(p.P, p.idx[i + k] * 3)); s += A[1].sub(A[0]).cross(A[2].sub(A[0])).length(); } area.set(p.mat, (area.get(p.mat) ?? 0) + s); }
  const main = [...area].sort((a, b) => b[1] - a[1])[0]?.[0];
  const material = async (old) => {
    if (mats.has(old)) return mats.get(old);
    const o = F.mats?.find(([r]) => r.test(old?.getName() ?? ''))?.[1] ?? {}, nm = doc.createMaterial(old?.getName() ?? 'm').setRoughnessFactor(o.rough ?? old?.getRoughnessFactor() ?? 1).setMetallicFactor(o.metal ?? old?.getMetallicFactor() ?? 0).setDoubleSided(o.double ?? false);
    const zones = Object.entries(F.peinture ?? {}).find(([r]) => new RegExp(r).test(old?.getName() ?? ''))?.[1];
    if (zones && old?.getBaseColorTexture()) {
      const n = old === main ? F.size ?? 1024 : 512, T = await peindre(old, n, zones, F, body ? carte(prims.filter(p => !p.held && p.mat === old)) : null), im = d => doc.createTexture().setMimeType('image/webp').setImage(d), t = im(T.orm);
      nm.setBaseColorTexture(im(T.couleur)).setMetallicRoughnessTexture(t).setRoughnessFactor(1).setMetallicFactor(1); if (old.getMetallicRoughnessTexture() && old.getOcclusionTexture() === old.getMetallicRoughnessTexture()) nm.setOcclusionTexture(t);
      if (old.getNormalTexture()) nm.setNormalTexture(im(await image(old.getNormalTexture(), n, s => s.removeAlpha(), 88))).setNormalScale(o.normal ?? 1.15);
      if (T.feu) nm.setEmissiveTexture(im(T.feu)).setEmissiveFactor([1, 1, 1]); else if (old.getEmissiveTexture() && o.glow !== 0) nm.setEmissiveTexture(im(await image(old.getEmissiveTexture(), 256))).setEmissiveFactor([1, 1, 1]);
      if (o.cut) nm.setAlphaMode('MASK').setAlphaCutoff(0.5);
      mats.set(old, nm); return nm;
    }
    const tex = async (t, size, fn, q) => doc.createTexture().setMimeType('image/webp').setImage(await image(t, size, fn, q));
    const size = o.size ?? (old === main ? F.size ?? 1024 : 512), adjust = o.grade ?? F.grade;
    if (old?.getBaseColorTexture()) nm.setBaseColorTexture(await tex(old.getBaseColorTexture(), size, adjust ? s => adjust(s) : null, 84));
    if (o.color) nm.setBaseColorFactor(o.color);
    if (old?.getNormalTexture()) nm.setNormalTexture(await tex(old.getNormalTexture(), size, s => s.removeAlpha(), 88)).setNormalScale(o.normal ?? 1.15);
    if (old?.getMetallicRoughnessTexture()) { const t = await tex(old.getMetallicRoughnessTexture(), old === main ? 512 : 256, s => s.removeAlpha(), 80); nm.setMetallicRoughnessTexture(t); if (old.getOcclusionTexture() === old.getMetallicRoughnessTexture()) nm.setOcclusionTexture(t); }
    if (old?.getEmissiveTexture() && o.glow !== 0) nm.setEmissiveTexture(await tex(old.getEmissiveTexture(), 256)).setEmissiveFactor([1, 1, 1]);
    if (o.cut) nm.setAlphaMode('MASK').setAlphaCutoff(0.5);
    mats.set(old, nm); return nm;
  };
  let body = true;
  const prim = async (p, skinned) => {
    body = skinned;
    const a = (t, arr) => doc.createAccessor().setType(t).setArray(arr).setBuffer(buf);
    const q = doc.createPrimitive().setMaterial(await material(p.mat)).setAttribute('POSITION', a('VEC3', p.P)).setAttribute('NORMAL', a('VEC3', p.Q)).setAttribute('TEXCOORD_0', a('VEC2', p.uv)).setIndices(a('SCALAR', new Uint32Array(p.idx)));
    if (skinned) {
      const J = new Uint8Array(p.B.length * 4), W = new Float32Array(p.B.length * 4);
      p.B.forEach((w, i) => { const s = {}; for (const [b, x] of w) { const t = b[0] === '*' ? byName[b.slice(1)] : b; s[t] = (s[t] ?? 0) + x; } const l = Object.entries(s).sort((a, b) => b[1] - a[1]).slice(0, 4), t = l.reduce((a, b) => a + b[1], 0); l.forEach(([b, x], k) => { J[i * 4 + k] = order[b]; W[i * 4 + k] = x / t; }); });
      q.setAttribute('JOINTS_0', a('VEC4', J)).setAttribute('WEIGHTS_0', a('VEC4', W));
    }
    return q;
  };
  const corps = doc.createMesh(name); for (const p of prims) if (!p.held) corps.addPrimitive(await prim(p, true));
  bodyRoot.addChild(doc.createNode(name + '_corps').setMesh(corps).setSkin(skin));
  // 8. Armes : centrées sur la poignée, lame vers +Y
  const gears = {};
  for (const [key, g] of Object.entries(F.gear ?? {})) {
    let parts = prims.filter(p => p.held === key);
    if (g.file) { const d = await io.read(`${SRC}/${g.file}.glb`); parts = d.getRoot().listNodes().filter(n => n.getMesh() && (!g.pick || g.pick.test(n.getName()))).flatMap(n => n.getMesh().listPrimitives().map(p => { const w = new THREE.Matrix4().fromArray(n.getWorldMatrix()), pos = p.getAttribute('POSITION'), no = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), N = pos.getCount(), P = new Float32Array(N * 3), Q = new Float32Array(N * 3), U = new Float32Array(N * 2); for (let i = 0; i < N; i++) { v.fromArray(pos.getElement(i, [])).applyMatrix4(w).toArray(P, i * 3); v.fromArray(no.getElement(i, [])).transformDirection(w).toArray(Q, i * 3); if (uv) U.set(uv.getElement(i, []).slice(0, 2), i * 2); } return { P, Q, uv: U, idx: p.getIndices() ? [...p.getIndices().getArray()] : [...Array(N).keys()], mat: p.getMaterial() }; })); }
    if (!parts.length) throw new Error(`${name} : arme vide ${key}`);
    for (const p of parts) if (p.part) { const u = [...new Set(p.idx)], at2 = new Map(u.map((x, i) => [x, i])), cp = (a, n) => { const o = new Float32Array(u.length * n); u.forEach((x, i) => { for (let k = 0; k < n; k++) o[i * n + k] = a[x * n + k]; }); return o; }; p.P = cp(p.P, 3); p.Q = cp(p.Q, 3); p.uv = cp(p.uv, 2); p.idx = p.idx.map(x => at2.get(x)); p.part = false; }
    const b = new THREE.Box3(); for (const p of parts) for (let i = 0; i < p.P.length; i += 3) b.expandByPoint(v.fromArray(p.P, i));
    const c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3());
    // axe long → Y, axe fin → Z
    let ax = g.axes ? g.axes.map(V) : null;
    if (!ax) { // axes principaux par covariance
      const C = new THREE.Matrix3(), e = [0, 0, 0, 0, 0, 0], mean = new THREE.Vector3(); let n = 0; for (const p of parts) for (let i = 0; i < p.P.length; i += 3) { mean.add(v.fromArray(p.P, i)); n++; } mean.divideScalar(n);
      for (const p of parts) for (let i = 0; i < p.P.length; i += 3) { v.fromArray(p.P, i).sub(mean); e[0] += v.x * v.x; e[1] += v.y * v.y; e[2] += v.z * v.z; e[3] += v.x * v.y; e[4] += v.x * v.z; e[5] += v.y * v.z; }
      const mul = (u) => new THREE.Vector3(e[0] * u.x + e[3] * u.y + e[4] * u.z, e[3] * u.x + e[1] * u.y + e[5] * u.z, e[4] * u.x + e[5] * u.y + e[2] * u.z); let y = new THREE.Vector3(0.3, 1, 0.2).normalize(); for (let i = 0; i < 60; i++) y = mul(y).normalize();
      let x = new THREE.Vector3(1, 0.1, 0.4); for (let i = 0; i < 60; i++) { x.addScaledVector(y, -x.dot(y)).normalize(); x = mul(x); } x.addScaledVector(y, -x.dot(y)).normalize(); ax = [x, y, x.clone().cross(y)]; void C;
    }
    const inv2 = new THREE.Matrix4().makeBasis(...ax).invert(), bb = new THREE.Box3();
    for (const p of parts) for (let i = 0; i < p.P.length; i += 3) { v.fromArray(p.P, i).sub(c).applyMatrix4(inv2); if (g.flip) { v.y *= -1; v.x *= -1; } v.toArray(p.P, i); bb.expandByPoint(v); const t = new THREE.Vector3().fromArray(p.Q, i).transformDirection(inv2); if (g.flip) { t.y *= -1; t.x *= -1; } t.toArray(p.Q, i); }
    const L = bb.max.y - bb.min.y, s = g.length / L, grip = bb.min.y + L * (g.grip ?? 0.1);
    for (const p of parts) for (let i = 0; i < p.P.length; i += 3) { p.P[i] = (p.P[i] - (g.side ?? 0) * L) * s; p.P[i + 1] = (p.P[i + 1] - grip) * s; p.P[i + 2] = (p.P[i + 2] - (g.depth ?? 0) * L) * s; }
    const gm = doc.createMesh(key); for (const p of parts) gm.addPrimitive(await prim(p, false));
    // place dans la main : en bras en croix, la lame pointe devant (+Z), paume vers le bas
    const h = g.bone ?? 'handR', sx = h.endsWith('L') ? 1 : -1, W = new THREE.Matrix4();
    // épée : lame devant, tranchant dans l'axe du bras ; bouclier : sur le dos de l'avant-bras ; arbalète : pointée dans l'axe du bras
    const base = g.hold === 'world' ? new THREE.Matrix4() : g.hold === 'shield' ? new THREE.Matrix4().makeBasis(V([-1, 0, 0]), V([0, 0, 1]), V([0, 1, 0])) : g.hold === 'gun' ? new THREE.Matrix4().makeBasis(V([0, sx, 0]), V([sx, 0, 0]), V([0, 0, -1])) : new THREE.Matrix4().makeBasis(V([1, 0, 0]), V([0, 0, 1]), V([0, -1, 0]));
    const off = g.at ?? [0.1, -0.035, 0], rr = g.turn ?? [0, 0, 0];
    W.makeTranslation(T[h].x + sx * off[0], T[h].y + off[1], T[h].z + off[2]).multiply(base).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rr.map(a => a * Math.PI / 180))));
    const loc = new THREE.Matrix4().compose(T[h], REF[h].q, V([1, 1, 1])).invert().multiply(W), lp = new THREE.Vector3(), lq = new THREE.Quaternion(); loc.decompose(lp, lq, new THREE.Vector3());
    R[h].addChild(doc.createNode('arme_' + key).setMesh(gm).setTranslation(lp.toArray()).setRotation(lq.toArray())); gears[key] = z.toArray().map(x => +x.toFixed(2)).join('x');
  }
  await doc.transform(weld());
  const tris = () => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((a, p) => a + p.getIndices().getCount() / 3, 0), before = tris();
  if (F.tris && before > F.tris) for (const me of doc.getRoot().listMeshes()) for (const p of me.listPrimitives()) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: F.tris / before, error: 0.01 });
  await doc.transform(prune({ keepLeaves: true, keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${name}.glb`, doc);
  console.log(name.padEnd(10), (fs.statSync(`${OUT}/${name}.glb`).size / 1024).toFixed(0) + ' Ko', Math.round(before) + ' → ' + Math.round(tris()) + ' triangles', 'haut. casque', ((top.y - low.y) * k).toFixed(2), JSON.stringify(gears));
}

/** Animations : mêmes rotations pour tous, seul le déplacement du bassin est gardé (hauteur du mannequin = 1). */
export async function animations(keep) {
  const doc = await io.read(`${SRC}/a1.glb`), two = await io.read(`${SRC}/a2.glb`), out = new Document(), buf = out.createBuffer(), scene = out.createScene(), N = {};
  for (const [b, par] of BONES) { N[b] = out.createNode(b); (par ? N[par] : scene).addChild(N[b]); const r = par ? REF[par].q.clone().invert().multiply(REF[b].q) : REF[b].q; N[b].setRotation(r.toArray()); }
  const hip = REF.hips.p.y;
  for (const [name, o] of Object.entries(keep)) {
    const a = [...doc.getRoot().listAnimations(), ...two.getRoot().listAnimations()].find(x => x.getName() === (o.from ?? name));
    if (!a) { console.warn('animation absente', name); continue; }
    const an = out.createAnimation(name);
    // certains noms de la seconde bibliothèque diffèrent : on relie par le nom de l'os
    for (const c of a.listChannels()) {
      const t = c.getTargetNode().getName(), b = BONES.find(x => x[2] === t || UE[t] === x[0])?.[0], path = c.getTargetPath();
      if (!b || !(path === 'rotation' || (path === 'translation' && b === 'hips'))) continue;
      const s = c.getSampler(), inp = s.getInput().getArray().slice(), arr = Float32Array.from(s.getOutput().getArray());
      if (path === 'translation') for (let i = 0; i < arr.length; i += 3) new THREE.Vector3().fromArray(arr, i).applyQuaternion(ROOT).divideScalar(hip).toArray(arr, i);
      else if (b === 'hips') for (let i = 0; i < arr.length; i += 4) new THREE.Quaternion().fromArray(arr, i).premultiply(ROOT).normalize().toArray(arr, i);
      const ns = out.createAnimationSampler().setInterpolation(s.getInterpolation()).setInput(out.createAccessor().setType('SCALAR').setArray(inp).setBuffer(buf)).setOutput(out.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(arr).setBuffer(buf));
      an.addSampler(ns).addChannel(out.createAnimationChannel().setTargetNode(N[b]).setTargetPath(path).setSampler(ns));
    }
    if (!an.listChannels().length) console.warn('animation vide', name);
  }
  await out.transform(resample(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/anims.glb`, out);
  console.log('anims', (fs.statSync(`${OUT}/anims.glb`).size / 1024).toFixed(0) + ' Ko', out.getRoot().listAnimations().length);
}
const UE = { pelvis: 'hips', spine_01: 'spine1', spine_02: 'spine2', spine_03: 'chest', neck_01: 'neck', Head: 'head', ...Object.fromEntries(['l', 'r'].flatMap(s => [['clavicle', 'shoulder'], ['upperarm', 'arm'], ['lowerarm', 'fore'], ['hand', 'hand'], ['thigh', 'thigh'], ['calf', 'shin'], ['foot', 'foot'], ['ball', 'toe']].map(([a, b]) => [a + '_' + s, b + s.toUpperCase()]))) };
for (const n of (await io.read(`${SRC}/a2.glb`)).getRoot().listNodes()) if (UE[n.getName()]) { const q = new THREE.Quaternion(); new THREE.Matrix4().fromArray(n.getWorldMatrix()).decompose(new THREE.Vector3(), q, new THREE.Vector3()); const a = q.angleTo(REF[UE[n.getName()]].q) * 57.3; if (a > 2) console.warn('repos différent', n.getName(), a.toFixed(0) + '°'); }
export const KEEP = ['Idle_Loop', 'Sword_Idle', 'Sword_Attack', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Regular_Combo', 'Sword_Block', 'Idle_Shield_Loop', 'Shield_OneShot', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Walk_Formal_Loop',
  'Sword_Regular_A_Rec', 'Sword_Regular_B_Rec', 'Sword_Dash_RM', 'Shield_Dash_RM', 'Idle_Shield_Break', 'Walk_Loop', 'Crouch_Idle_Loop', 'Melee_Hook', 'Melee_Hook_Rec', 'Pistol_Aim_Neutral', 'Pistol_Idle_Loop', 'Pistol_Shoot', 'Pistol_Reload', 'Spell_Simple_Enter', 'Spell_Simple_Idle_Loop', 'Spell_Simple_Shoot', 'Spell_Simple_Exit', 'Hit_Chest', 'Hit_Head', 'Hit_Knockback', 'Death01',
  'Zombie_Idle_Loop', 'Zombie_Scratch', 'Zombie_Walk_Fwd_Loop', 'TreeChopping_Loop', 'OverhandThrow', 'Idle_Lantern_Loop', 'Idle_Torch_Loop', 'Roll', 'LayToIdle', 'A_TPose'];
if (!only.length || only.includes('anims')) await animations(Object.fromEntries(KEEP.map(k => [k, {}])));
for (const [n, f] of Object.entries(FIGS)) if (!only.length || only.includes(n)) try { await build(n, f); } catch (e) { console.error('ÉCHEC', n, e.message, process.env.DEBUG ? e.stack : ''); }
