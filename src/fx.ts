import * as THREE from 'three';
type P = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; size: number; col: THREE.Color; g: number; drag: number };
export class Pool {
  items: P[] = []; soft: boolean; geo = new THREE.BufferGeometry(); points: THREE.Points; mat: THREE.ShaderMaterial;
  constructor(public n: number, additive: boolean) {
    for (const [k, s] of [['position', 3], ['col', 4], ['size', 1]] as const) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage));
    this.soft = !additive;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 800 } },
      vertexShader: 'attribute vec4 col; attribute float size; varying vec4 c; uniform float h; void main(){ c=col; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=size*h*projectionMatrix[1][1]*.5/max(.1,-m.z); }',
      fragmentShader: `varying vec4 c; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=${additive ? 'pow(max(0.,1.-d),2.)' : '(1.-smoothstep(.0,1.,d))'}; gl_FragColor=vec4(c.rgb,c.a*a); }` });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false;
  }
  add(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number, col: THREE.ColorRepresentation, bright = 1, g = 0, drag = 0) {
    if (this.items.length >= this.n) this.items.shift();
    this.items.push({ p: p.clone(), v: v.clone(), life, max: life, size, col: new THREE.Color(col).multiplyScalar(bright), g, drag });
  }
  update(dt: number) {
    this.items = this.items.filter(i => (i.life -= dt) > 0);
    const a = this.geo.attributes as Record<string, THREE.BufferAttribute>;
    this.items.forEach((i, n) => {
      i.v.y -= i.g * dt; i.v.multiplyScalar(Math.exp(-i.drag * dt)); i.p.addScaledVector(i.v, dt);
      if (i.p.y < 0.03 && i.g > 0) { i.p.y = 0.03; i.v.y *= -0.35; i.v.x *= 0.6; i.v.z *= 0.6; }
      const k = i.life / i.max, al = (this.soft ? 0.4 : 1) * Math.min(1, k * 1.6) * Math.min(1, (1 - k) * 8 + 0.15);
      a.position.setXYZ(n, i.p.x, i.p.y, i.p.z); a.col.setXYZW(n, i.col.r, i.col.g, i.col.b, al); a.size.setX(n, i.size * (i.g > 0 ? 0.4 + k * 0.6 : 1.5 - k * 0.5));
    });
    this.geo.setDrawRange(0, this.items.length); for (const k in a) a[k].needsUpdate = true;
  }
}
const R = (a: number, b: number) => a + Math.random() * (b - a), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export class Fx {
  glow = new Pool(1500, true); dust = new Pool(240, false); flash: THREE.PointLight; ring: THREE.Mesh; ringT = 1;
  constructor(scene: THREE.Scene) {
    this.flash = new THREE.PointLight('#ffb060', 0, 14, 1.6);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc070', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(this.glow.points, this.dust.points, this.flash, this.ring);
  }
  sparks(p: THREE.Vector3, dir: THREE.Vector3, n = 46, col = '#ffb050', glow = 1) {
    for (let i = 0; i < n; i++) this.glow.add(p, dir.clone().multiplyScalar(R(0, 5)).add(V(R(-4, 4), R(0, 6), R(-4, 4))), R(0.25, 0.9), R(0.07, 0.2), i % 4 ? col : '#fff2d0', R(3, 8), 13, 0.6);
    this.glow.add(p, V(0, 0, 0), 0.12, 1.5 * glow, col, 2); this.flash.position.copy(p).y += 0.6; this.flash.color.set(col); this.flash.intensity = Math.max(this.flash.intensity, 32 * glow);
  }
  light(p: THREE.Vector3, col: string, k: number) { this.flash.position.copy(p); this.flash.color.set(col); this.flash.intensity = k; }
  shock(p: THREE.Vector3, col = '#ffc070') { this.ring.position.set(p.x, 0.07, p.z); (this.ring.material as THREE.MeshBasicMaterial).color.set(col); this.ringT = 0; }
  puff(p: THREE.Vector3, n = 10, col = '#8d8071') { for (let i = 0; i < n; i++) { const a = R(0, 6.28); this.dust.add(V(p.x, 0.15, p.z), V(Math.cos(a) * R(0.5, 2.4), R(0.2, 1), Math.sin(a) * R(0.5, 2.4)), R(0.5, 1.1), R(0.5, 1.2), col, 0.3, 0, 2.2); } }
  motes(p: THREE.Vector3, n: number, col: string, spread = 0.9) { for (let i = 0; i < n; i++) this.glow.add(V(p.x + R(-spread, spread), p.y + R(-0.2, 1), p.z + R(-spread, spread)), V(R(-0.2, 0.2), R(0.5, 1.6), R(-0.2, 0.2)), R(0.5, 1.3), R(0.05, 0.16), col, 3); }
  trail(p: THREE.Vector3, col: string, size = 0.5) { this.glow.add(p, V(R(-0.4, 0.4), R(-0.2, 0.5), R(-0.4, 0.4)), R(0.2, 0.5), size * R(0.4, 1), col, 2.4); }
  ember(c: THREE.Vector3, w: number) { const x = () => c.x + R(-w, w), z = () => c.z + R(-w, w); this.glow.add(V(x(), R(4, 9), z()), V(R(-0.4, 0.2), R(-0.6, -0.3), R(-0.2, 0.2)), R(5, 9), R(0.04, 0.09), '#8d939c', 0.5); this.glow.add(V(x(), R(0, 1), z()), V(R(-0.3, 0.5), R(0.4, 1), R(-0.3, 0.3)), R(3, 6), R(0.05, 0.11), '#ff9a40', 3); }
  update(dt: number) {
    this.glow.update(dt); this.dust.update(dt); this.flash.intensity *= Math.exp(-dt * 9);
    this.ringT = Math.min(1, this.ringT + dt * 2.2); this.ring.scale.setScalar(0.3 + this.ringT * 3.4); (this.ring.material as THREE.MeshBasicMaterial).opacity = (1 - this.ringT) ** 2;
  }
}
