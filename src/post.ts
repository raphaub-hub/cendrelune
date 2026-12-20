// Rendu final : flou de maquette selon la distance, halo des lumières, étalonnage. Tout le flou se fait au quart de la taille.
import * as THREE from 'three';
const vs = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  main: THREE.WebGLRenderTarget; a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; c: THREE.WebGLRenderTarget; d: THREE.WebGLRenderTarget;
  quad: THREE.Mesh; scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  down: THREE.ShaderMaterial; blur: THREE.ShaderMaterial; final: THREE.ShaderMaterial;
  constructor(public r: THREE.WebGLRenderer) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4);
    this.a = new THREE.WebGLRenderTarget(1, 1, o); this.b = this.a.clone(); this.c = this.a.clone(); this.d = this.a.clone();
    const m = (fs: string, u: Record<string, unknown>) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false,
      uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])) });
    this.down = m(`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float th;
      void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1., i<2?-1.:1.); c+=min(texture2D(t,v+o*px).rgb,vec3(12.)); } c*=.25;
      float l=max(c.r,max(c.g,c.b)); c*=th>0.?smoothstep(th,th+1.2,l):1.; gl_FragColor=vec4(c,1.); }`, { t: null, px: new THREE.Vector2(), th: 0 });
    this.blur = m(`varying vec2 v; uniform sampler2D t; uniform vec2 dir;
      void main(){ vec3 c=texture2D(t,v).rgb*.227; c+=(texture2D(t,v+dir*1.385).rgb+texture2D(t,v-dir*1.385).rgb)*.316; c+=(texture2D(t,v+dir*3.231).rgb+texture2D(t,v-dir*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }`, { t: null, dir: new THREE.Vector2() });
    this.final = m(`varying vec2 v; uniform sampler2D t,dt,soft,glow; uniform float near,far,focus,range,time,hit,asp;
      float dist(vec2 p){ float z=texture2D(dt,p).x; return near*far/(far-z*(far-near)); }
      vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
      void main(){ float d=dist(v); float k=smoothstep(range*.45,range*1.9,abs(d-focus));
        vec3 c=mix(texture2D(t,v).rgb,texture2D(soft,v).rgb,k); c+=texture2D(glow,v).rgb*.85;
        c=film(c*.92); float l=dot(c,vec3(.3,.59,.11));
        c=mix(c,c*vec3(.84,.97,1.08),(1.-l)*.6); c=mix(c,c*vec3(1.05,1.,.9),l*.5); c=mix(vec3(l),c,.9); c=mix(c,c*c*(3.-2.*c),.45);
        vec2 q=(v-.5)*vec2(min(asp,1.)*.6+.4,1.); c*=1.-smoothstep(.22,.78,length(q))*.72;
        c+=vec3(1.,.85,.6)*hit; c=pow(c,vec3(1./2.2)); c+=(h(v)-.5)*.022; gl_FragColor=vec4(c,1.); }`,
      { t: null, dt: null, soft: null, glow: null, near: 0.1, far: 300, focus: 30, range: 12, time: 0, hit: 0, asp: 1 });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  size(w: number, h: number) {
    this.main.setSize(w, h); const q = [Math.max(1, w >> 2), Math.max(1, h >> 2)];
    for (const t of [this.a, this.b, this.c, this.d]) t.setSize(q[0], q[1]);
    this.final.uniforms.asp.value = w / h;
  }
  pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  soften(src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget, n: number) {
    for (let i = 0; i < n; i++) { const s = 1 + i * 0.9;
      this.blur.uniforms.t.value = src.texture; this.blur.uniforms.dir.value.set(s / src.width, 0); this.pass(this.blur, tmp);
      this.blur.uniforms.t.value = tmp.texture; this.blur.uniforms.dir.value.set(0, s / src.height); this.pass(this.blur, src); }
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, focus: number, range: number, time: number, hit: number) {
    this.r.setRenderTarget(this.main); this.r.render(scene, cam);
    const u = this.down.uniforms; u.t.value = this.main.texture; u.px.value.set(1 / this.main.width, 1 / this.main.height);
    u.th.value = 0; this.pass(this.down, this.a); u.th.value = 1.05; this.pass(this.down, this.c);
    this.soften(this.a, this.b, 2); this.soften(this.c, this.d, 4);
    const f = this.final.uniforms; f.t.value = this.main.texture; f.dt.value = this.main.depthTexture; f.soft.value = this.a.texture; f.glow.value = this.c.texture;
    f.near.value = cam.near; f.far.value = cam.far; f.focus.value = focus; f.range.value = range; f.time.value = time % 10; f.hit.value = hit;
    this.pass(this.final, null);
  }
}
