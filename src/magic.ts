// Les ingrédients des sorts : cercle de runes, orbes en fusion, colonnes de feu ou de lumière.
// Tout est dessiné par de petits programmes graphiques : rien à télécharger, et les couleurs se choisissent sort par sort.
import * as THREE from 'three';
import { ease, easeOut, tween } from './clock';

const NOISE = `float h3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return n3(p)*.55+n3(p*2.1)*.3+n3(p*4.3)*.15; }`;
const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };

/** Cercle gravé de runes inventées : anneaux, signes faits de traits, étoile. Blanc sur noir, coloré ensuite. */
function runes() {
  const c = document.createElement('canvas'), S = 1024, g = c.getContext('2d')!;
  c.width = c.height = S;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  const ring = (r: number, w: number) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); };
  ring(492, 7); ring(398, 4); ring(384, 9); ring(212, 5);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) { // signes entre les deux anneaux
    g.save(); g.rotate(i / 22 * Math.PI * 2); g.translate(0, -445); g.lineWidth = 8;
    g.beginPath(); g.moveTo(0, -28); g.lineTo(0, 28);
    for (let k = 0; k < 3; k++) { const y = -28 + rnd() * 40, s = rnd() < 0.5 ? -1 : 1; g.moveTo(0, y); g.lineTo(s * (12 + rnd() * 10), y + (rnd() - 0.3) * 30); }
    g.stroke(); g.restore();
  }
  g.lineWidth = 5; // étoile à sept branches
  g.beginPath();
  for (let i = 0; i <= 7; i++) { const a = i * 3 / 7 * Math.PI * 2 - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 380, Math.sin(a) * 380); }
  g.stroke();
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 - Math.PI / 2; g.fillStyle = '#000'; g.beginPath(); g.arc(Math.cos(a) * 298, Math.sin(a) * 298, 30, 0, 7); g.fill(); g.lineWidth = 5; g.stroke(); }
  return new THREE.CanvasTexture(c);
}

type Uniforms = Record<string, THREE.IUniform>;
export interface Spell { mesh: THREE.Mesh; u: Uniforms }
export class Magic {
  private tex = runes(); private live = new Set<Spell>(); private geo = {
    plane: new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), tube: new THREE.CylinderGeometry(1, 1, 1, 28, 12, true).translate(0, 0.5, 0), ball: new THREE.IcosahedronGeometry(1, 4),
  };
  private mats: Record<'runes' | 'fire' | 'light' | 'orb' | 'wave', THREE.ShaderMaterial>;
  constructor(public scene: THREE.Scene) {
    const mat = (uniforms: Uniforms, vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ ...glow, uniforms: { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Color() }, ...uniforms }, vertexShader, fragmentShader });
    const UV = 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
    this.mats = {
      // le tracé se dessine en tournant, puis les deux couronnes glissent en sens inverse
      runes: mat({ map: { value: this.tex } }, UV, `varying vec2 v; uniform sampler2D map; uniform float t,k; uniform vec3 c; vec2 rot(vec2 p,float a){ float s=sin(a),o=cos(a); return mat2(o,-s,s,o)*p; }
        void main(){ vec2 p=v-.5; float d=length(p)*2.; if(d>1.) discard; float dir=d>.765?1.:-1.; float m=texture2D(map,rot(p,t*.35*dir)+.5).r; float a=atan(p.y,p.x)/6.2832+.5; float open=min(k*1.6,1.); m*=smoothstep(a-.02,a+.02,open*1.06-.02);
        float edge=exp(-abs(a-open)*38.)*step(open,.999)*step(.74,d); float fade=min(1.,(1.-k)*5.); float pulse=.8+.2*sin(t*7.); gl_FragColor=vec4(c*c*((m*pulse*1.9+edge*m*8.)+pow(max(0.,1.-d),1.5)*.3*open)*fade,1.); }`),
      // langues de feu qui montent, blanches au coeur
      fire: mat({}, `varying vec2 v; varying vec3 w; uniform float t,k; ${NOISE} void main(){ v=uv; vec3 p=position; float n=fbm(vec3(p.x*1.4,p.y*3.-t*3.4,p.z*1.4)); p.xz*=(1.-uv.y*.45)*(.65+n*.75); w=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
        `varying vec2 v; varying vec3 w; uniform float t,k; uniform vec3 c; ${NOISE} void main(){ float n=fbm(vec3(w.x*2.2,v.y*4.5-t*4.,w.z*2.2)); float up=smoothstep(0.,.18,k)*(1.-smoothstep(.55,1.,k)); float a=smoothstep(v.y*1.05,v.y*1.05+.35,n*1.25*up+.12*up); a*=smoothstep(0.,.06,v.y); float heat=smoothstep(.42,.8,n*(1.25-v.y)); vec3 col=mix(c*vec3(.75,.28,.2),c*.95,heat)+vec3(.5,.42,.2)*smoothstep(.75,1.,heat); gl_FragColor=vec4(col*a*.62,1.); }`),
      // rais de lumière verticaux
      light: mat({}, UV, `varying vec2 v; uniform float t,k; uniform vec3 c; ${NOISE} void main(){ float up=smoothstep(0.,.25,k)*(1.-smoothstep(.65,1.,k)); float s=n3(vec3(v.x*26.,v.y*.8-t*.7,t*.3)); s=pow(max(0.,s),2.2); float a=(s*1.5+.16)*pow(max(0.,1.-v.y),1.5)*up; gl_FragColor=vec4(c*a*.62,1.); }`),
      // boule en fusion
      orb: mat({}, `varying vec3 w,nn,e; uniform float t; ${NOISE} void main(){ w=position; float n=fbm(position*2.3+vec3(0.,-t*1.6,0.)); vec3 p=position*(.78+n*.5); vec4 m=modelViewMatrix*vec4(p,1.); nn=normalize(normalMatrix*normal); e=normalize(-m.xyz); gl_Position=projectionMatrix*m; }`,
        `varying vec3 w,nn,e; uniform float t; uniform vec3 c; ${NOISE} void main(){ float n=fbm(w*3.2+vec3(0.,-t*2.2,t)); float f=abs(dot(normalize(nn),e)); vec3 col=mix(c*vec3(.8,.45,.4),mix(c*1.5,vec3(1.4,1.25,1.),.45),smoothstep(.38,.72,n)*f); gl_FragColor=vec4(col*(.5+f*.8),1.); }`),
      // onde qui court sur le sol
      wave: mat({}, UV, `varying vec2 v; uniform float t,k; uniform vec3 c; ${NOISE} void main(){ vec2 p=(v-.5)*2.; float d=length(p), n=n3(vec3(p*9.,t*2.)); float w=.16*(1.-k)+.03; float r=smoothstep(w,0.,abs(d-k*.94-n*.05)); float scorch=smoothstep(k,k-.5,d)*pow(1.-k,2.)*n; gl_FragColor=vec4(c*(r*2.8+scorch*1.6)*(1.-k),1.); }`),
    };
    // l'orbe est pleine : elle reste nette au lieu de se noyer dans le flou de l'arrière-plan
    Object.assign(this.mats.orb, { transparent: false, depthWrite: true, blending: THREE.NormalBlending, side: THREE.FrontSide });
  }
  private make(kind: keyof Magic['mats'], geo: keyof Magic['geo'], col: string): Spell {
    const mat = this.mats[kind].clone(), mesh = new THREE.Mesh(this.geo[geo], mat), s = { mesh, u: mat.uniforms };
    if (kind === 'runes') mat.uniforms.map.value = this.tex;
    mat.uniforms.c.value.set(col); mat.uniforms.t.value = Math.random() * 9;
    mesh.renderOrder = 2;
    this.scene.add(mesh); this.live.add(s);
    return s;
  }
  remove(s: Spell) { this.scene.remove(s.mesh); (s.mesh.material as THREE.Material).dispose(); this.live.delete(s); }
  clear() { for (const s of [...this.live]) this.remove(s); }
  /** Montre chaque effet une fois, hors de vue, pour que le premier sort ne fasse pas sauter l'image. */
  warm() { for (const [k, g] of [['runes', 'plane'], ['fire', 'tube'], ['light', 'tube'], ['orb', 'ball'], ['wave', 'plane']] as const) { const s = this.make(k, g, '#ffffff'); s.mesh.position.y = -6; s.mesh.frustumCulled = false; } }

  private async run(s: Spell, dur: number) { await tween(dur, k => { s.u.k.value = k; }); this.remove(s); }
  /** Cercle de runes : se trace, tourne, s'éteint. */
  circle(p: THREE.Vector3, r: number, col: string, dur: number) { const s = this.make('runes', 'plane', col); s.mesh.position.set(p.x, 0.08, p.z); s.mesh.scale.setScalar(r); return this.run(s, dur); }
  wave(p: THREE.Vector3, r: number, col: string, dur = 0.8) { const s = this.make('wave', 'plane', col); s.mesh.position.set(p.x, 0.1, p.z); s.mesh.scale.setScalar(r); return this.run(s, dur); }
  /** Deux flammes emboîtées, pour l'épaisseur. */
  fire(p: THREE.Vector3, r: number, h: number, col: string, dur = 1.2) { return Promise.all([1, 0.62].map((m, i) => { const s = this.make('fire', 'tube', col); s.mesh.position.set(p.x, 0, p.z); s.mesh.rotation.y = i * 2 + Math.random() * 6; s.mesh.scale.set(r * m, h * (i ? 1.15 : 1), r * m); return this.run(s, dur * (i ? 0.85 : 1)); })); }
  /** force : en dessous de 1, un simple halo qui laisse voir les figurines */
  light(p: THREE.Vector3, r: number, h: number, col: string, dur = 2, force = 1) { return Promise.all([1, 0.55].map(m => { const s = this.make('light', 'tube', col); (s.u.c.value as THREE.Color).multiplyScalar(force); s.mesh.position.set(p.x, 0.05, p.z); s.mesh.scale.set(r * m, h, r * m); return this.run(s, dur); })); }
  /** Orbe à guider soi-même ; à retirer avec remove(). */
  orb(p: THREE.Vector3, r: number, col: string) { const s = this.make('orb', 'ball', col); s.mesh.position.copy(p); s.mesh.scale.setScalar(0.001); void tween(0.35, k => s.mesh.scale.setScalar(r * easeOut(k))); return s; }
  update(dt: number) { for (const s of this.live) s.u.t.value += dt; }
}
/** Chemin en cloche : monte haut puis plonge. */
export const arc = (a: THREE.Vector3, b: THREE.Vector3, h: number, side: THREE.Vector3, k: number) => a.clone().lerp(b, k).addScaledVector(side, Math.sin(k * Math.PI)).add(new THREE.Vector3(0, Math.sin(Math.PI * Math.min(1, k * 0.92 + 0.04)) * h * (1 - k * 0.15), 0));
export { ease };
