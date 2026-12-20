// Indique quelles cases de couleur (colonne,ligne) chaque partie d'un modèle utilise
import { NodeIO } from '@gltf-transform/core';
const [,,...files]=process.argv;const io=new NodeIO();
for(const f of files){const d=await io.read(f);console.log('##',f.split('/').pop());
 for(const n of d.getRoot().listNodes()){const m=n.getMesh();if(!m)continue;const c={};for(const p of m.listPrimitives()){const uv=p.getAttribute('TEXCOORD_0');if(!uv)continue;const e=[0,0];for(let i=0;i<uv.getCount();i++){uv.getElement(i,e);const k=Math.floor(e[0]*8)+','+Math.floor(e[1]*4);c[k]=(c[k]||0)+1}}
 console.log('  ',n.getName().padEnd(28),Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+':'+v).join('  '))}}
