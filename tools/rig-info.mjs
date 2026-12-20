// Décrit le squelette et les maillages d'un fichier : node tools/rig-info.mjs <fichier.glb> [filtre]
import { NodeIO, getBounds } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const d = await io.read(process.argv[2]), re = new RegExp(process.argv[3] ?? '.', 'i'), f = a => a.map(v => +v.toFixed(3)).join(',');
const J = new Set(d.getRoot().listSkins().flatMap(s => s.listJoints()));
const go = (n, i) => { const m = n.getMesh(); if ((J.has(n) || m) && re.test(n.getName())) console.log(' '.repeat(i) + n.getName(), 'W', f(n.getWorldTranslation()), m ? 'MESH ' + m.listPrimitives().map(p => p.getMaterial()?.getName() + ':' + (p.getIndices()?.getCount() ?? 0) / 3).join(' ') + ' ' + (n.getSkin() ? 'peau' : 'b ' + f(getBounds(n).min) + ' / ' + f(getBounds(n).max)) : ''); n.listChildren().forEach(c => go(c, i + 1)); };
d.getRoot().listScenes()[0].listChildren().forEach(n => go(n, 0));
for (const a of d.getRoot().listAnimations()) console.log('ANIM', a.getName(), Math.max(...a.listSamplers().map(s => s.getInput().getMax([])[0])).toFixed(2));
for (const m of d.getRoot().listMaterials()) { const t = x => x ? (x.getSize() ?? []).join('x') + ' ' + (x.getImage().length / 1e6).toFixed(1) + 'Mo' : '-'; console.log('MAT', m.getName(), m.getAlphaMode(), 'col', f(m.getBaseColorFactor()), t(m.getBaseColorTexture()), 'nor', t(m.getNormalTexture()), 'mr', m.getMetallicFactor(), m.getRoughnessFactor(), t(m.getMetallicRoughnessTexture()), 'em', f(m.getEmissiveFactor()), t(m.getEmissiveTexture()), 'ext', m.listExtensions().map(e => e.extensionName).join()); }
