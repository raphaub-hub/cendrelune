// Mémoire graphique prise par les images de chaque modèle : node tools/memoire.mjs
import fs from 'node:fs'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }); let all = 0;
for (const f of fs.readdirSync('public/models').filter(f => /^[a-z]/.test(f) && f !== 'anims.glb')) { const d = await io.read('public/models/' + f), t = d.getRoot().listTextures().map(t => t.getSize()), mo = t.reduce((s, [w, h]) => s + w * h * 4 * 1.333, 0) / 1048576; all += mo;
  const tri = d.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
  console.log(f.padEnd(16), (fs.statSync('public/models/' + f).size >> 10) + ' Ko', t.length, 'images', mo.toFixed(0) + ' Mo', tri + ' tri', t.map(s => s[0]).join(',')); }
console.log('total', all.toFixed(0), 'Mo');
