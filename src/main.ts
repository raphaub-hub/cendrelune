import * as THREE from 'three';
import { loadAll, uploadTextures } from './models';
import { World } from './world';
import { Mini } from './mini';
import { DEPLOY } from './units';
import { Rig } from './camera';
import { Post } from './post';
import { Fx } from './fx';
import { Dice } from './dice';
import { attack, TO_HIT, type Stage } from './battle';
import { clock, updateClock, wait } from './clock';
import credits from './credits.json';
import { play, setMuted, sound, startAudio } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const test = new URLSearchParams(location.search).has('test');
const canvas = $<HTMLCanvasElement>('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), rig = new Rig(), post = new Post(renderer);
let world: World, fx: Fx, dice: Dice, minis: Mini[] = [];
let quality = Math.min(devicePixelRatio || 1, 2), hitFlash = 0, shadowTick = 0;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(quality);
  renderer.setSize(w, h, false);
  post.size(Math.round(w * quality), Math.round(h * quality));
  rig.resize(w, h);
  if (fx) for (const p of [fx.glow, fx.dust]) p.mat.uniforms.h.value = h * quality;
}
addEventListener('resize', resize);

// Si le téléphone coupe la 3D (mémoire, mise en veille), on propose de reprendre au lieu de laisser un écran noir.
let lost = false;
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  lost = true;
  for (const q of ['#card', '#top']) $(q).hidden = true;
  $('#intro').classList.remove('gone');
  $('#intro p').textContent = 'L’affichage 3D s’est interrompu.';
  const b = $<HTMLButtonElement>('#start');
  b.disabled = false;
  b.textContent = 'Reprendre';
  b.onclick = () => location.reload();
});

// --- Interface
const hint = (t: string) => { $('#hint').textContent = t; };
const stage: Stage = {
  rig, get dice() { return dice; }, get fx() { return fx; }, get world() { return world; }, get minis() { return minis; },
  banner(t, sub) { const b = $('#banner'); if (!t) { b.classList.remove('on'); return; } b.textContent = t; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); } b.classList.add('on'); },
  pop(p, t) { const v = p.clone().project(rig.cam), b = document.createElement('b'); b.textContent = t; b.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px'; b.style.top = (0.5 - v.y * 0.5) * innerHeight + 'px'; $('#pops').append(b); setTimeout(() => b.remove(), 1200); },
  fade(on) { $('#fade').classList.toggle('on', on); },
  bars(on) { $('#bars').classList.toggle('on', on); },
  flash(k) { hitFlash = k; },
};

// --- Déroulement : table → figurine choisie → cible → attaque → table
type State = 'intro' | 'table' | 'unit' | 'target' | 'film';
let state: State = 'intro', chosen: Mini | null = null;
const foes = (m: Mini) => minis.filter(o => o.alive && o.def.side !== m.def.side);

function toTable() {
  state = 'table';
  sleep();
  rig.wholeTable();
  world.focusShadow(0, 0, 21);
  $('#card').hidden = true;
  $('#back').hidden = true;
  $('#top').hidden = false;
  for (const m of minis) m.ring.visible = false;
  hint('Touche une figurine');
}
function sleep() { if (chosen) { chosen.rest(); chosen = null; } showAll(); }
function showAll() { world.showAll(); for (const m of minis) m.group.visible = m.base.visible = true; }
/** Dégage la vue entre la caméra et la figurine choisie. */
function openView(m: Mini) {
  const eye = new THREE.Vector3(Math.sin(rig.yaw), 0, Math.cos(rig.yaw)).multiplyScalar(rig.dist).add(m.home);
  world.clear(eye, m.home, 0.9);
  const line = new THREE.Line3(eye, m.home), q = new THREE.Vector3();
  for (const o of minis) if (o !== m && line.closestPointToPoint(o.home, true, q).distanceTo(o.home) < 1.5) o.group.visible = o.base.visible = false;
}

function select(m: Mini) {
  if (!m.alive) { hint(`${m.def.name} est hors de combat`); return; }
  sleep();
  for (const o of minis) o.ring.visible = false;
  chosen = m;
  state = 'unit';
  m.awake = true;
  m.play(m.def.idle, { fade: 0 });
  fx.motes(new THREE.Vector3(m.home.x, 0.4, m.home.z), 20, m.def.side ? '#ff4a22' : '#9fb8e0');
  play('tap');
  rig.zoomOn(m.home.x, m.home.z, 8, m.def.side ? -0.45 : Math.PI - 0.45);
  openView(m);
  world.focusShadow(m.home.x, m.home.z, 7);
  $('#card h2').textContent = m.def.name;
  $('#card .lore').textContent = m.def.lore;
  const hp = $('#card .hp');
  hp.textContent = '♥'.repeat(m.hp);
  hp.setAttribute('aria-label', `${m.hp} points de vie sur ${m.def.hp}`);
  const lost = document.createElement('b');
  lost.textContent = '♥'.repeat(m.def.hp - m.hp);
  hp.append(lost);
  $('#card').hidden = false;
  $('#back').hidden = false;
  hint('');
}

function chooseTarget() {
  if (!chosen) return;
  state = 'target';
  play('tap');
  $('#card').hidden = true;
  showAll();
  for (const m of foes(chosen)) m.ring.visible = true;
  rig.wholeTable();
  world.focusShadow(0, 0, 21);
  hint('Choisis une cible');
}

async function fight(t: Mini, forced?: number[]) {
  if (!chosen) return;
  const a = chosen;
  chosen = null;
  state = 'film';
  hint('');
  $('#top').hidden = true;
  for (const m of minis) m.ring.visible = false;
  const roll = forced ?? [0, 1, 2].map(() => 1 + Math.floor(Math.random() * 6));
  await attack(stage, a, t, roll);
  toTable();
  rig.update(10);
  stage.fade(false);
  if (!foes(a).length) {
    play('win');
    stage.banner('Victoire !', a.def.side ? 'Les morts tiennent la table' : 'Les vivants ont tenu. Pour cette nuit.');
    await wait(2.6);
    stage.banner('');
    hint('Touche ↺ pour remettre les figurines en place');
  }
}

function resetAll() {
  if (state === 'film' || state === 'intro') return;
  for (const m of minis) { m.hp = m.def.hp; m.rest(); }
  play('bones');
  toTable();
}

// --- Toucher : un doigt tourne, deux doigts zooment et déplacent, un appui choisit
const fingers = new Map<number, { x: number; y: number }>();
let travel = 0;
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function tap(x: number, y: number) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), rig.cam);
  const h = ray.intersectObjects(minis.map(m => m.hit), false)[0], m = h?.object.userData.mini as Mini | undefined;
  if (state === 'target' && chosen) { if (m && m.alive && m.def.side !== chosen.def.side) void fight(m); else hint('Touche une figurine cerclée de rouge'); return; }
  if (state !== 'table' && state !== 'unit') return;
  if (m) { if (m !== chosen) select(m); return; }
  const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
  if (p && Math.abs(p.x) < 10 && Math.abs(p.z) < 15) {
    toTable();
    rig.zoomOn(p.x, p.z, 13, rig.yaw);
    rig.pitch = 0.5;
    world.focusShadow(p.x, p.z, 11);
    $('#back').hidden = false;
    hint('');
    play('tap');
  }
}
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 1) travel = 0; else travel = 99; });
canvas.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  travel += Math.hypot(dx, dy);
  if (state !== 'film' && state !== 'intro' && travel > 8) {
    if (fingers.size === 1) rig.orbit(dx, dy);
    else {
      const o = [...fingers].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(f.x - o.x, f.y - o.y), after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      rig.pinch(after / Math.max(1, before));
      rig.pan(dx / 2, dy / 2);
    }
  }
  f.x = e.clientX; f.y = e.clientY;
});
const lift = (e: PointerEvent) => { const single = fingers.size === 1; if (fingers.delete(e.pointerId) && single && travel <= 8 && e.type === 'pointerup') tap(e.clientX, e.clientY); };
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (state !== 'film' && state !== 'intro') rig.pinch(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
$('#attack').onclick = chooseTarget;
$('#back').onclick = () => { play('tap'); toTable(); };
$('#reset').onclick = resetAll;
$('#mute').onclick = () => { setMuted(!sound.muted); $('#mute').classList.toggle('off', sound.muted); };

// --- Crédits : les licences des modèles demandent de nommer leurs auteurs
$('#credits ul').append(...credits.map(c => {
  const li = document.createElement('li'), a = document.createElement('a');
  a.textContent = c.titre; a.href = c.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  li.append(a, ` — ${c.auteur} (${c.licence})`);
  return li;
}));
$('#showCredits').onclick = () => $<HTMLDialogElement>('#credits').showModal();

// --- Boucle
let emberT = 0;
function advance(real: number) {
  const dt = updateClock(real);
  for (const m of minis) m.update(dt);
  fx.update(dt);
  world.update(clock.time, rig.cam);
  if ((emberT += dt) > 0.16) { emberT = 0; fx.ember(); }
  if (state === 'intro') rig.yaw = Math.sin(clock.time * 0.12) * 0.5;
  rig.update(real);
  hitFlash *= Math.exp(-real * 11);
  const pulse = 1 + Math.sin(clock.time * 5) * 0.06;
  for (const m of minis) if (m.ring.visible) m.ring.scale.setScalar(pulse);
}
function draw() {
  // sur la table rien ne bouge : inutile de recalculer les ombres à chaque image
  renderer.shadowMap.needsUpdate = state === 'film' || world.dirty || (!!chosen && shadowTick++ % 2 === 0);
  world.dirty = false;
  if (lost) return;
  post.render(scene, rig.cam, rig.focusDistance, rig.range, clock.time, hitFlash);
}
/** Baisse la finesse de l'image si le téléphone peine, pour rester fluide. */
let slow = 0, seen = 0;
function adapt(ms: number) {
  if (++seen < 40 || ms > 200) return;
  slow += ms > 27 ? 1 : -0.6;
  slow = Math.max(0, slow);
  if (slow > 45 && quality > 0.8) { quality = Math.max(0.8, quality * 0.82); slow = 0; seen = 0; resize(); }
}
let last = 0;
function loop(now: number) {
  if (lost) return;
  requestAnimationFrame(loop);
  const ms = now - last;
  last = now;
  adapt(ms);
  advance(Math.min(0.05, ms / 1000));
  draw();
}

// --- Démarrage
async function boot() {
  const start = $<HTMLButtonElement>('#start');
  resize();
  await loadAll(k => { start.textContent = `Préparation… ${Math.round(k * 85)} %`; });
  world = new World(scene, renderer);
  fx = new Fx(scene);
  dice = new Dice(scene);
  minis = DEPLOY.map(([k, x, z], i) => { const m = new Mini(k, x, z, i); scene.add(m.base, m.group); return m; });
  resize();
  await uploadTextures(renderer, scene, k => { start.textContent = `Préparation… ${Math.round(85 + k * 15)} %`; });
  // un premier rendu complet, caché par l'accueil, prépare les matières et les formes
  dice.warm();
  rig.wholeTable();
  rig.update(10);
  await renderer.compileAsync(scene, rig.cam);
  draw();
  dice.clear();
  rig.zoomOn(0, 5, rig.portrait ? 19 : 15, 0);
  rig.pitch = 0.32;
  rig.update(10);
  start.textContent = 'S’asseoir à la table';
  start.disabled = false;
  start.onclick = () => { startAudio(); play('drum'); $('#intro').classList.add('gone'); rig.yaw = 0; toTable(); };
  if (new URLSearchParams(location.search).has('mesure')) Object.assign(window, { mesure: () => ({ qualite: quality, etat: state, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, perdu: lost }), jouer: (a: number, t: number) => { select(minis[a]); chooseTarget(); void fight(minis[t]); }, remettre: resetAll });
  if (test) {
    const step = async (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) { advance(1 / 30); for (let i = 0; i < 6; i++) await Promise.resolve(); } draw(); };
    Object.assign(window, { jeu: { step, select, chooseTarget, fight, toTable, rig, scene, renderer, clock, TO_HIT, get minis() { return minis; }, get state() { return state; } } });
    draw();
  } else requestAnimationFrame(t => { last = t; loop(t); });
}
boot().catch(e => { console.error(e); const s = $('#start'); s.textContent = 'Le jeu n’a pas pu démarrer'; });
