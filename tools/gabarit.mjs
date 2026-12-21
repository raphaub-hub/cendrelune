// Gabarit pour placer les articulations d'un modèle sans squelette : vues de face et de profil, sans perspective, quadrillées.
// node tools/gabarit.mjs <sortie.jpg> <fichier.glb> [pas de la grille] [x0,x1,y0,y1 : zone à agrandir, de face]
// Les nombres sont dans les coordonnées du fichier, celles qu'attend figurines-liste.mjs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core';
const [,, out, file, step0, zone] = process.argv, T = path.resolve('node_modules/three'), S = 760;
const html = `<meta charset="utf-8"><style>body{margin:0;background:#222}canvas{display:block;position:absolute;left:0;top:0}</style><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'; import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'; import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const S=${S}, r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}); r.setSize(S*3,S); r.localClippingEnabled=true; document.body.append(r.domElement); r.setScissorTest(true);
const o=document.createElement('canvas'); o.width=S*3; o.height=S; document.body.append(o); const x2=o.getContext('2d');
const env=new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture; r.toneMapping=THREE.ACESFilmicToneMapping;
const g=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/f'); const s=new THREE.Scene(); s.environment=env; s.background=new THREE.Color('#3a3f48'); s.add(g.scene);
g.scene.updateMatrixWorld(true); const b=new THREE.Box3().setFromObject(g.scene), size=b.getSize(new THREE.Vector3()), c=b.getCenter(new THREE.Vector3());
const Z=${zone ? JSON.stringify(zone.split(',').map(Number)) : 'null'};
const nice=v=>{ const p=10**Math.floor(Math.log10(v)), k=v/p; return (k<1.5?1:k<3.5?2:k<7.5?5:10)*p; };
// deux vues : de face (on regarde vers -z, x à droite) et de profil (on regarde vers -x, z à gauche)
const views=[{ pos:[0,0,1], h:'x', sign:1 }, { pos:[1,0,0], h:'z', sign:-1, keep:1, label:'PROFIL côté gauche (x>0) : z+ à gauche' }, { pos:[1,0,0], h:'z', sign:-1, keep:-1, label:'PROFIL côté droit (x<0) : z+ à gauche' }];
views.forEach((v,i)=>{
  let h0,h1,v0,v1;
  if(Z&&i===0){ [h0,h1,v0,v1]=Z; } else { const span=Math.max(size.y, i? size.z : size.x)*0.56; h0=c[v.h]-span; h1=c[v.h]+span; v0=c.y-span; v1=c.y+span; if(Z){ v0=Z[2]; v1=Z[3]; const m=(v1-v0)/2; h0=c[v.h]-m; h1=c[v.h]+m; } }
  const w=(h1-h0), hh=(v1-v0), cam=new THREE.OrthographicCamera(-w/2,w/2,hh/2,-hh/2,-1e5,1e5), mid=new THREE.Vector3(); mid[v.h]=(h0+h1)/2; mid.y=(v0+v1)/2;
  if(v.h==='x'){ mid.z=c.z; } else { mid.x=c.x; }
  cam.position.copy(mid).add(new THREE.Vector3(...v.pos).multiplyScalar(size.length()*2)); cam.lookAt(mid); cam.updateMatrixWorld();
  r.clippingPlanes = v.keep ? [new THREE.Plane(new THREE.Vector3(v.keep,0,0), -v.keep*c.x)] : [];
  r.setViewport(i*S,0,S,S); r.setScissor(i*S,0,S,S); r.render(s,cam);
  const step=${+step0 || 0}||nice(hh/16), px=a=>i*S+ (v.sign>0? (a-h0)/w : (h1-a)/w)*S, py=a=>(v1-a)/hh*S;
  x2.font='11px Arial'; x2.lineWidth=1;
  for(let a=Math.ceil(v0/step)*step;a<=v1;a+=step){ x2.strokeStyle=Math.abs(a)<1e-9?'#ff5':'#ffffff40'; x2.beginPath(); x2.moveTo(i*S,py(a)); x2.lineTo(i*S+S,py(a)); x2.stroke(); x2.fillStyle='#ff8'; x2.fillText(+a.toFixed(3),i*S+2,py(a)-2); }
  for(let a=Math.ceil(Math.min(h0,h1)/step)*step;a<=Math.max(h0,h1);a+=step){ x2.strokeStyle=Math.abs(a)<1e-9?'#ff5':'#ffffff40'; x2.beginPath(); x2.moveTo(px(a),0); x2.lineTo(px(a),S); x2.stroke(); x2.fillStyle='#8ff'; x2.fillText(+a.toFixed(3),px(a)+2,S-4); }
  x2.fillStyle='#fff'; x2.font='bold 14px Arial'; x2.fillText(v.label ?? 'FACE : horizontal = x', i*S+8, 18);
});
window.info=[b.min.toArray().map(v=>+v.toFixed(3)).join(','), b.max.toArray().map(v=>+v.toFixed(3)).join(',')].join(' / '); window.fini=true;</script>`;
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0]; if (u === '/') { s.setHeader('content-type', 'text/html'); return s.end(html); }
  const p = u === '/f' ? file : u.startsWith('/three/') ? path.join(T, u.slice(6)) : null; if (!p || !fs.existsSync(p)) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); fs.createReadStream(p).pipe(s); }).listen(0);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: S * 3, height: S } });
p.on('pageerror', e => console.log('ERR', e.message)); await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.fini, null, { timeout: 60000 }).catch(() => console.log('délai'));
console.log('boîte', await p.evaluate(() => window.info)); await p.screenshot({ path: out, type: 'jpeg', quality: 88 }); await b.close(); srv.close(); process.exit(0);
