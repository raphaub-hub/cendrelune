import * as THREE from 'three';
import { loadAll, need, uploadTextures } from './models';
import { World } from './world';
import { Fighter } from './fighter';
import { banner as makeBanner, Crowd, type Figure } from './crowd';
import { ARMIES, ARMY_IDS, FAMILIES, UNITS, type ArmyId, type Kind } from './units';
import { ahead, alive, applyFight, applyMend, armyName, bless, canPower, DEFAULT_ARMIES, POWERS, roar, summon, canHold, leader, covered, def, diceOf, edge, endTurn, fight, gap, hold, holder, isRanged, led, mend, mendable, newGame, odds, place, points, radius, reachOf, settle, SHRINE, targets, TURNS, type Game, type Squad } from './rules';
import { Rig } from './camera';
import { Post } from './post';
import { Fx } from './fx';
import { Dice } from './dice';
import { blessing, healing, march, melee, warcry, mendDice, throwDice, volley, type Result, type Stage } from './combat';
import { Magic } from './magic';
import { clock, updateClock, wait } from './clock';
import credits from './credits.json';
import { crestImg, crestUrl } from './crest';
import { Link, type Msg } from './online';
import { background, loadSounds, play, setMuted, sound, startAudio } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const query = new URLSearchParams(location.search), test = query.has('test');
const canvas = $<HTMLCanvasElement>('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), rig = new Rig(), post = new Post(renderer);
let world: World, fx: Fx, dice: Dice, crowd: Crowd, magic: Magic, game: Game;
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
  for (const q of ['#card', '#top', '#marks', '#end']) $(q).hidden = true;
  $('#intro').classList.remove('gone');
  $('#intro p').textContent = 'L’affichage 3D s’est interrompu.';
  const b = $<HTMLButtonElement>('#start');
  b.disabled = false;
  b.textContent = 'Reprendre';
  b.onclick = () => location.reload();
});

// --- Interface
const hint = (t: string) => { $('#hint').textContent = t; };
const fade = (on: boolean) => $('#fade').classList.toggle('on', on || clock.turbo);
const bars = (on: boolean) => { $('#bars').classList.toggle('on', on); $('#skip').hidden = !on; };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const banner = (t: string, sub?: string, side?: number) => {
  const b = $('#banner');
  if (!t) { b.classList.remove('on'); return; }
  b.replaceChildren(...(side === undefined ? [] : [crestImg(game.armies[side as 0 | 1], 'big')]), el('div', 'title', t), ...(sub ? [el('div', 'sub', sub)] : []));
  b.classList.remove('result');
  b.classList.add('on');
};
let reading = false, next_ = false;
/** Résultat : l'essentiel en grand. Un appui n'importe où continue ; le « ? » explique et arrête le temps. */
async function result(r: Result, seconds: number) {
  const b = $('#banner'), help = el('p', 'help', r.help), ask = el('button', 'ask', '?'), parts: HTMLElement[] = [el('div', 'title', r.title)];
  if (r.sub) parts.push(el('div', 'sub', r.sub));
  if (r.chips?.length) { const c = el('div', 'chips'); c.append(...r.chips.map(x => { const e = el('span', 'chip side' + x.side); e.append(el('b', '', x.text), crestImg(game.armies[x.side])); return e; })); parts.push(c); }
  help.hidden = true;
  ask.setAttribute('aria-label', 'Comment ça marche ?');
  ask.setAttribute('aria-expanded', 'false');
  ask.onclick = () => { reading = !!help.hidden; help.hidden = !reading; ask.textContent = reading ? '✕' : '?'; ask.setAttribute('aria-expanded', String(reading)); if (!reading) next_ = true; };
  b.replaceChildren(...parts, ask, help);
  reading = next_ = false;
  b.classList.add('on', 'result');
  for (let t = 0; t < seconds && !clock.turbo;) { await wait(0.1); if (next_ && t > 0.4) break; next_ = false; if (!reading) t += 0.1; }
  reading = false;
  b.classList.remove('on', 'result');
}
/** Distance en centimètres, comme sur une vraie table. */
const cm = (u: number) => `${Math.round(u * 1.5)} cm`;

// --- Figurines : au repos elles sont dessinées en série ; les escouades choisies ou au combat prennent vie
const pool = new Map<Kind, Fighter[]>();
/** base : encore sur leurs socles (escouade choisie) ; sinon libres sur le terrain */
const awake = new Map<number, { f: Fighter[]; base: boolean }>(), hidden = new Set<number>();
const flags: THREE.Group[] = [];
function rouse(s: Squad, base: boolean) {
  const had = awake.get(s.id);
  if (had && had.base === base) return had.f;
  if (had) sleep(s);
  const l = pool.get(s.kind) ?? [];
  pool.set(s.kind, l);
  const f = s.hp.map((_, i) => {
    let x = l.find(x => !x.group.visible);
    if (!x) { x = new Fighter(s.kind, s.size === 1 ? 0.9 : 0.4); l.push(x); scene.add(x.group); }
    const p = place(s, i);
    x.reset(p.x, p.z, s.face, base ? 0.195 : 0);
    return x;
  });
  awake.set(s.id, { f, base });
  return f;
}
function sleep(s: Squad) { for (const f of awake.get(s.id)?.f ?? []) f.group.visible = false; awake.delete(s.id); }
let nearKey = '';
const isNear = (s: Squad) => rig.cam.position.distanceTo(new THREE.Vector3(s.x, 0, s.z)) < 46;
/** Met à jour tout ce qui ne bouge pas : figurines en série, socles, bannières. */
function refresh() {
  const figures: Figure[] = [], bases: { side: 0 | 1; x: number; z: number }[] = [];
  for (const s of game.squads) {
    const a = awake.get(s.id), out = !alive(s) || hidden.has(s.id), free = !!a && !a.base, flag = flags[s.id];
    flag.visible = !out && !free;
    if (out) continue;
    const near = isNear(s);
    s.hp.forEach((_, i) => {
      const p = place(s, i);
      if (!free) bases.push({ side: s.side, ...p });
      if (!a) figures.push({ kind: s.kind, ...p, face: s.face + Math.sin(i * 2.3 + s.id) * 0.16, pose: i + s.id, near });
    });
    const r = radius(s.hp.length) + 0.2;
    flag.position.set(s.x - Math.sin(s.face) * r, 0, s.z - Math.cos(s.face) * r);
  }
  crowd.set(figures, bases);
  world.dirty = true;
}

const stage: Stage = {
  rig, result, get magic() { return magic; }, get dice() { return dice; }, get fx() { return fx; }, get world() { return world; }, banner, fade,
  flash(k) { hitFlash = k; },
  wake(s) { const f = rouse(s, false); refresh(); return f; },
  bystanders(c, r) { for (const s of game.squads) if (!awake.has(s.id) && Math.hypot(s.x - c.x, s.z - c.z) < r + radius(s.hp.length)) hidden.add(s.id); refresh(); },
};

// --- Repères au sol : cercle de déplacement et cercles des cibles
const circleMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, t: { value: 0 }, r: { value: 10 }, fill: { value: 0.1 } },
  vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 p; uniform vec3 c; uniform float t,r,fill; void main(){ float d=length(p)*r, w=max(.12,fwidth(d)*1.3); if(d>r) discard;
    float a=atan(p.y,p.x), dash=step(.32,fract(a*r/6.2832*1.1+t*.12)); float ring=smoothstep(r-w*2.6,r-w*1.6,d)*dash; float glow=pow(d/r,5.)*fill*2.2+fill*.45; gl_FragColor=vec4(c*(ring*2.4+glow),1.); }`,
});
const disc = () => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), circleMat()); m.renderOrder = 1; m.visible = false; scene.add(m); return m; };
const setDisc = (m: THREE.Mesh, x: number, z: number, r: number, c: string, fill: number) => { const u = (m.material as THREE.ShaderMaterial).uniforms; m.position.set(x, 0.06, z); m.scale.setScalar(r); u.r.value = r; u.c.value.set(c); u.fill.value = fill; m.visible = true; };
let reach: THREE.Mesh, shrine: THREE.Mesh, aims: THREE.Mesh[] = [], ghosts: THREE.Mesh[] = [];

// --- Pastilles au-dessus des escouades : lisibles même quand toute la table est à l'écran
const marks = new Map<number, HTMLButtonElement>();
function makeMarks() {
  $('#marks').replaceChildren();
  for (const s of game.squads) {
    const b = document.createElement('button'), i = document.createElement('i'), n = document.createElement('b'), e = document.createElement('u');
    i.textContent = def(s).sign + '\uFE0E';
    b.className = 'mark side' + s.side;
    b.append(e, i, n);
    b.onclick = () => touch(s);
    marks.set(s.id, b);
    $('#marks').append(b);
  }
}
const proj = new THREE.Vector3();
function moveMarks() {
  if (state !== 'play') return;
  const shown: { b: HTMLElement; x: number; y: number }[] = [];
  for (const s of game.squads) {
    const b = marks.get(s.id)!;
    proj.set(s.x, s.size === 1 ? 4.6 : 4, s.z).project(rig.cam);
    const on = alive(s) && proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1 && (s !== chosen || (rig.dist > 24 && !plan));
    b.style.visibility = on ? '' : 'hidden';
    if (on) shown.push({ b, x: (proj.x * 0.5 + 0.5) * innerWidth, y: (0.5 - proj.y * 0.5) * innerHeight });
  }
  // deux escouades au contact : leurs pastilles s'écartent au lieu de se recouvrir
  for (let n = 0; n < 6; n++) shown.forEach((p, i) => shown.slice(i + 1).forEach(q => {
    const dx = q.x - p.x, over = 44 - Math.abs(dx);
    if (over <= 0 || Math.abs(q.y - p.y) > 44) return;
    const k = (dx < 0 ? -0.5 : 0.5) * over;
    p.x -= k; q.x += k;
  }));
  for (const { b, x, y } of shown) b.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
function syncMarks() {
  const can = chosen ? targets(game, at(chosen)) : [], care = chosen ? mendable(game, chosen) : [];
  for (const s of game.squads) {
    const b = marks.get(s.id)!, mine = s.side === game.side;
    b.hidden = !alive(s);
    b.lastElementChild!.textContent = s.size === 1 ? '♥' + (s.hp[0] ?? 0) : String(s.hp.length);
    b.classList.toggle('chosen', s === chosen);
    b.classList.toggle('target', can.includes(s));
    // ▲ bonne cible, ▼ mauvaise cible pour l'unité choisie
    b.dataset.edge = b.firstElementChild!.textContent = can.includes(s) ? ['▼', '', '▲'][edge(chosen!, s) + 1] : '';
    b.classList.toggle('hold', !!s.hold);
    b.classList.toggle('care', care.includes(s));
    b.classList.toggle('done', mine && s.acted);
    b.setAttribute('aria-label', `${def(s).name}, ${s.size === 1 ? `${s.hp[0] ?? 0} points de vie` : `${s.hp.length} figurines`}${s.hold ? ', tient la position' : ''}${can.includes(s) ? `, à portée${['. Mauvaise cible', '', '. Bonne cible'][edge(chosen!, s) + 1]}` : care.includes(s) ? ', peut être soigné' : ''}`);
  }
}

// --- Déroulement d'un tour : choisir une escouade, la déplacer, attaquer, passer la main
type State = 'intro' | 'play' | 'film';
let state: State = 'intro', chosen: Squad | null = null;
/** déplacement proposé, en attente du deuxième appui ; tap = point touché */
let plan: { x: number; z: number; face: number; spots: [number, number][]; tap: { x: number; z: number } } | null = null;
/** ennemi regardé pendant qu'une unité est choisie : un deuxième appui l'attaque */
let eyed: Squad | null = null;
/** liaison avec l'autre téléphone, en partie à distance */
let net: Link | null = null;
/** à distance : ce n'est pas notre tour, ou la liaison est coupée */
const waiting = () => !!net && (!net.ok || (game.over === undefined && game.side !== net.side));
const homeYaw = () => ((net ? net.side : game.side) ? Math.PI : 0);
/** allié désigné pour un soin, en attente du deuxième appui */
let patient: Squad | null = null;
/** L'escouade telle qu'elle sera si le déplacement proposé est validé. */
const at = (s: Squad): Squad => (plan && s === chosen ? { ...s, x: plan.x, z: plan.z, face: plan.face, spots: plan.spots } : s);
function showCard(s: Squad, foe = false) {
  const u = def(s), stats: [string, string][] = [['Dés', String(diceOf(s))], ['Force', String(u.force)], ['Armure', String(u.armour)], [u.range ? (u.magic ? 'Magie' : 'Tir') : 'Charge', cm(reachOf(s))]];
  $('#card h2').textContent = u.name;
  $('#card .count').textContent = s.size === 1 ? `♥ ${s.hp[0]}` : `${s.hp.length} / ${s.size}`;
  const f = FAMILIES[u.family], foeOf = Object.values(FAMILIES).find(x => FAMILIES[x.beats] === f)!;
  $('#card .role').replaceChildren(el('span', '', `${f.name} · ${u.role}`), el('span', 'beats', `▲ ${FAMILIES[f.beats].name}`), el('span', 'fears', `▼ ${foeOf.name}`));
  const pw = POWERS[s.kind];
  $('#card .about').textContent = `${pw ? `${pw.name} : ${pw.text}${game.used[s.side] ? ' (déjà utilisé)' : ''} ` : ''}${f.skill} : ${f.text} ▲ Fort contre ${FAMILIES[f.beats].many}. ▼ Craint ${foeOf.many}.${u.family === 'heros' || u.family === 'lourd' ? '' : ' Près d’une ruine ou d’une tombe, l’unité est à couvert des tirs et des sorts.'}`;
  about(false);
  $('#hold').hidden = foe || !canHold(s);
  $('#strike').hidden = true;
  $('#power').hidden = foe || !canPower(game, s);
  $('#power').textContent = pw?.verb ?? '';
  $('#card dl').replaceChildren(...stats.map(([k, v]) => { const d = document.createElement('div'); d.append(el('dt', '', k), el('dd', '', v)); return d; }));
  $('#card').classList.toggle('foe', foe);
  $('#card').hidden = false;
}
function about(on: boolean) { $('#card .about').hidden = !on; $('#why').textContent = on ? '✕' : '?'; $('#why').setAttribute('aria-expanded', String(on)); }
/** Ce que la place de l'unité lui apporte, en quelques mots. */
const perks = (s: Squad) => `${covered(s) ? ' · à couvert' : ''}${led(game, s) ? ' · menée par un héros' : ''}`;
/** Une unité n'a plus rien d'utile à faire ce tour. */
const spent = (s: Squad) => !alive(s) || s.acted || (s.moved && !targets(game, s).length && !mendable(game, s).length && !canHold(s) && !canPower(game, s));
const allSpent = () => game.squads.filter(s => s.side === game.side).every(spent);
/** Message du bas ; s'il ne reste rien à jouer, on le dit. */
function rest(text = '') {
  const done = !waiting() && state === 'play' && game.over === undefined && allSpent();
  $('#end').classList.toggle('ready', done);
  hint(done ? `${text ? text + ' · ' : ''}Tout le monde a joué : fin du tour` : text);
}
function advise(s: Squad) {
  if (s.hold) return hint('Position tenue jusqu’à ton prochain tour');
  if (s.acted) return rest('Cette unité a fini son tour');
  const t = targets(game, s).length, c = mendable(game, s).length;
  if (canPower(game, s) && !t && !c) return hint(`${POWERS[s.kind]!.verb} : son grand pouvoir, une fois par partie`);
  if (c) return hint(t ? 'Touche un allié en vert pour le soigner, ou un ennemi en rouge' : 'Touche un allié en vert pour le soigner');
  if (t) return hint(s.moved ? canHold(s) ? 'Touche un ennemi en rouge, ou tiens la position' : 'Touche un ennemi en rouge pour l’attaquer' : 'Touche le sol pour avancer, ou un ennemi en rouge');
  if (s.moved) return canHold(s) ? hint('Personne à portée : tu peux tenir la position') : rest('Personne à portée');
  hint('Touche le sol dans le cercle');
}
function markGround() {
  for (const a of [...aims, ...ghosts]) a.visible = false;
  reach.visible = false;
  const h = holder(game);
  if (state === 'play' && game.over === undefined) setDisc(shrine, 0, 0, SHRINE.r, h === null ? '#cdbd98' : tint(h), h === null ? 0.05 : 0.2); else shrine.visible = false;
  if (!chosen || state !== 'play') return;
  const c = chosen;
  if (!c.moved && !c.acted) setDisc(reach, c.x, c.z, def(c).move + ahead(c.hp.length) + 0.6, tint(c.side), 0.11);
  let n = 0;
  const ring = (t: Squad, col: string) => { aims[n] ??= disc(); setDisc(aims[n++], t.x, t.z, radius(t.hp.length) + 0.7, col, 0.3); };
  for (const t of targets(game, at(c))) ring(t, t === eyed ? '#ffd9a0' : '#ff3a1c');
  if (!plan) for (const t of mendable(game, c)) ring(t, t === patient ? '#eaffd0' : '#35ff7a');
  // la place future : le pion de tête en grand, les autres en discret
  if (plan) { const f = at(c), l = leader(c.hp.length); c.hp.forEach((_, i) => { const p = place(f, i); setDisc(ghosts[i], p.x, p.z, i === l ? 1.75 : 0.95, i === l ? '#ffe9b0' : tint(c.side), i === l ? 0.28 : 0.5); }); }
}
function select(s: Squad, move = true) {
  release();
  chosen = s;
  rouse(s, true);
  play('choix');
  if (move) {
    const yaw = rig.zoomed ? rig.yaw : rig.home, wide = def(s).move + 5;
    rig.zoomOn(s.x, s.z, rig.portrait ? wide * 2.3 : wide * 1.75, yaw);
    rig.pitch = 0.82;
  }
  world.focusShadow(s.x, s.z, 24);
  showCard(s);
  advise(s);
  $('#back').hidden = false;
  refresh(); markGround(); syncMarks();
}
function release() {
  plan = patient = eyed = null;
  if (chosen) sleep(chosen);
  chosen = null;
  $('#card').hidden = $('#strike').hidden = $('#power').hidden = true;
  if (reach) markGround();
}
/** Un appui sur le décor : on lâche l'unité choisie, la caméra reste où elle est. */
function drop() {
  play('choix');
  release();
  $('#strike').hidden = $('#hold').hidden = true;
  refresh(); syncMarks();
  rest('Choisis une unité');
}
function wholeTable() {
  release();
  rig.wholeTable();
  world.focusShadow(0, 0, 62);
  $('#back').hidden = true;
  markGround(); refresh(); syncMarks();
  // le tout premier tour, on rappelle les gestes ; au deuxième joueur, la place de l'Ange
  const opening = game.turn === 1 && game.side === game.first;
  if (game.over !== undefined || $('#intro').matches(':not(.gone)')) hint('');
  else if (waiting()) hint(net!.ok ? 'L’adversaire joue…' : 'Connexion perdue… on réessaie');
  else if (opening) hint('Un doigt : tourner · deux doigts : déplacer');
  else rest(game.turn === 1 ? `Finis ton tour sur la place de l’Ange : +${SHRINE.points} points` : 'Choisis une unité');
}
/** Une escouade a été touchée, sur la table ou par sa pastille. */
function touch(s: Squad) {
  if (state !== 'play' || game.over !== undefined) return;
  if (waiting()) { play('choix'); showCard(s, s.side !== net!.side); $('#hold').hidden = $('#strike').hidden = $('#power').hidden = true; return; }
  if (chosen && s !== chosen && !plan && mendable(game, chosen).includes(s)) {
    if (patient === s) { void care(chosen, s); return; }
    patient = s;
    play('choix');
    // ce que le soin peut rendre au mieux : chaque dé de 4 ou plus rend 1 ♥ à un blessé, ou relève une figurine tombée
    const n = def(chosen).heal!, full = def(s).hp, wounds = s.hp.reduce((k, v) => k + full - v, 0), fallen = s.size - s.hp.length;
    const raise = Math.min(fallen, Math.max(0, n - wounds)), mend = Math.min(n, wounds);
    const best = s.size === 1 ? `jusqu’à ${mend} ♥` : [raise ? `jusqu’à ${raise} ${raise > 1 ? 'figurines relevées' : 'figurine relevée'}` : '', mend ? `${raise ? '' : 'jusqu’à '}${mend} ♥ soignés` : ''].filter(Boolean).join(' et ');
    hint(`${best} (${n} dés, 4 ou plus) · touche encore pour soigner`);
    markGround();
    return;
  }
  if (s.side === game.side) { if (s !== chosen) select(s); return; }
  if (chosen) { // on regarde l'ennemi ; s'il est à portée, un deuxième appui l'attaque
    const can = targets(game, chosen).includes(s);
    if (can && eyed === s) { void attack(chosen, s); return; }
    play('choix');
    eyed = s;
    showCard(s, true);
    $('#strike').hidden = !can; $('#hold').hidden = $('#power').hidden = true;
    const o = can ? odds(game, chosen, s) : null;
    hint(o ? `Touche encore pour attaquer · ${o.n} dés, ${o.need} ou plus${['  ▼', '', '  ▲'][edge(chosen, s) + 1]}` : plan && targets(game, at(chosen)).includes(s) ? 'Valide d’abord le déplacement' : chosen.acted ? 'Ton unité a déjà attaqué' : `Trop loin : ${cm(Math.max(0, gap(chosen, s)))} pour une portée de ${cm(reachOf(chosen))}`);
    markGround();
    return;
  }
  play('choix');
  rig.zoomOn(s.x, s.z, 24, rig.home);
  rig.pitch = 0.6;
  world.focusShadow(s.x, s.z, 20);
  showCard(s, true);
  $('#back').hidden = false;
  hint('');
}

/** Premier appui : montre où iront les figurines. Le point touché est la place du pion de tête. */
function propose(s: Squad, x: number, z: number) {
  const l = Math.hypot(x - s.x, z - s.z) || 1, k = Math.max(0, l - ahead(s.hp.length)) / l, to = settle(game, s, s.x + (x - s.x) * k, s.z + (z - s.z) * k, world.walls);
  play('choix');
  patient = null;
  if (!to || Math.hypot(to.x - s.x, to.z - s.z) < 0.6) { plan = null; hint(to ? 'Vise un peu plus loin' : 'Pas assez de place ici'); markGround(); syncMarks(); return; }
  plan = { ...to, tap: { x, z } };
  const n = targets(game, at(s)).length;
  hint(`Touche le rond clair pour valider${n ? ` · ${n} ${n > 1 ? 'ennemis' : 'ennemi'} à portée` : ''}${perks(at(s))}`);
  markGround(); syncMarks();
}
const confirms = (s: Squad, x: number, z: number) => {
  if (!plan) return false;
  // seul le rond clair du pion de tête valide : toucher ailleurs propose une autre place
  const p = place(at(s), leader(s.hp.length));
  return Math.hypot(p.x - x, p.z - z) < Math.max(1.9, rig.dist * 0.04);
};
/** Deuxième appui : l'escouade se met en marche. */
async function moveTo(s: Squad) {
  if (!plan) return;
  const to = { x: plan.x, z: plan.z, face: plan.face, spots: plan.spots };
  plan = null;
  const mine = tell(s, { t: 'move', id: s.id, ...to });
  state = 'film';
  hint('');
  $('#card').hidden = $('#end').hidden = $('#marks').hidden = true;
  markGround();
  const f = rouse(s, false), face = to.face;
  refresh();
  // on garde les rangs : la figurine la plus à gauche reste à gauche
  Object.assign(s, to, { moved: true });
  const spots = s.hp.map((_, i) => place(s, i)), right = new THREE.Vector3(Math.cos(face), 0, -Math.sin(face)), fwd = new THREE.Vector3(Math.sin(face), 0, Math.cos(face));
  const key = (p: { x: number; z: number }) => Math.round((p.x * fwd.x + p.z * fwd.z) / 2.3) * 1000 + p.x * right.x + p.z * right.z;
  const men = f.slice().sort((a, b) => key(a.pos) - key(b.pos)), ends = spots.slice().sort((a, b) => key(a) - key(b));
  rig.focus.set(to.x, 1, to.z);
  rig.speed = 1.6;
  world.focusShadow(to.x, to.z, 26);
  await march(stage, men, ends, face, world.walls);
  state = 'play';
  clock.turbo = false; fade(false);
  select(s, false);
  if (spent(s)) rest(perks(s).slice(3));
  rig.speed = 3;
  $('#end').hidden = $('#marks').hidden = false;
  done(mine);
}

async function attack(a: Squad, t: Squad, forced?: { dice?: number[]; back?: number[] }) {
  const r = fight(game, a, t, Math.random, forced), view = { x: rig.focus.x, z: rig.focus.z, dist: rig.dist, yaw: rig.yaw, pitch: rig.pitch };
  const mine = tell(a, { t: 'attack', a: a.id, b: t.id, dice: r.f.dice, back: r.f.back });
  state = 'film';
  hint('');
  release();
  for (const q of ['#top', '#card', '#end', '#marks']) $(q).hidden = true;
  bars(true);
  await throwDice(stage, a, t, r.f);
  const name = def(t).name, was = t.hp.length;
  await (r.f.ranged ? volley : melee)(stage, a, t, r.f);
  fade(true);
  await wait(0.26);
  // la partie enregistre le résultat, et les survivants reforment les rangs
  applyFight(game, a, t, r);
  endFilm([a, t], alive(a) ? a.x : view.x, alive(a) ? a.z : view.z, view);
  const n = was - t.hp.length;
  rest(n ? `${name} : ${t.size === 1 ? 'hors de combat' : `${n} ${n > 1 ? 'pertes' : 'perte'}`}` : `${name} tient bon`);
  done(mine, true);
  if (game.over !== undefined) await finish();
}
/** Soin : les dés, puis la lumière. Même enchaînement qu'une attaque, entre alliés. */
async function care(a: Squad, t: Squad, forced?: number[]) {
  const { m, left } = mend(a, t, Math.random, forced), view = { dist: rig.dist, yaw: rig.yaw, pitch: rig.pitch };
  const mine = tell(a, { t: 'care', a: a.id, b: t.id, dice: m.dice });
  state = 'film';
  hint('');
  release();
  for (const q of ['#top', '#card', '#end', '#marks']) $(q).hidden = true;
  bars(true);
  await mendDice(stage, a, m);
  applyMend(game, a, t, left);
  await healing(stage, a, t, m);
  fade(true);
  await wait(0.26);
  endFilm([a, t], a.x, a.z, view);
  rest(m.raised ? `${m.raised} ${m.raised > 1 ? 'compagnons relevés' : 'compagnon relevé'}` : m.given ? `${m.given} ♥ rendus` : 'Le soin a échoué');
  done(mine, true);
}
/** Les lourds plantent leurs boucliers : c'est leur action du tour. */
function stand(s: Squad) {
  if (state !== 'play' || !canHold(s)) return;
  plan = null;
  const mine = tell(s, { t: 'hold', id: s.id });
  hold(s);
  play('bouclier'); play('bouclier', 0.8, 0.18); play('chute', 0.7, 0.3);
  const c = new THREE.Vector3(s.x, 0, s.z);
  void magic.wave(c, radius(s.hp.length) + 3, tint(s.side), 0.9);
  for (const f of awake.get(s.id)?.f ?? []) { f.play(def(s).defend === 'shield' ? 'Idle_Shield_Loop' : 'Sword_Block', { once: true, fade: 0.12 }); fx.puff(f.pos, 2); }
  showCard(s); markGround(); syncMarks(); advise(s);
  if (allSpent()) rest('Position tenue');
  done(mine);
}
/** Le grand pouvoir de l'armée : l'Invocation des Morts, la Bénédiction des Vivants. */
async function power(s: Squad, forced?: number[][]) {
  if (state !== 'play' || !canPower(game, s)) return;
  const view = { dist: rig.dist, yaw: rig.yaw, pitch: rig.pitch };
  if (s.kind === 'culte') {
    const r = summon(game, s);
    if (!r) { hint('Pas assez de place devant lui pour les faire surgir'); return; }
    const mine = tell(s, { t: 'power', id: s.id });
    state = 'film'; hint(''); release();
    for (const q of ['#top', '#card', '#end', '#marks']) $(q).hidden = true;
    bars(true);
    fade(true); await wait(0.25);
    await healing(stage, s, r, { dice: [], need: 4, hits: r.hp.length, raised: r.hp.length, given: r.hp.length }, true);
    fade(true); await wait(0.26);
    endFilm([s, r], r.x, r.z, view);
    rest(`${def(r).name} surgissent de terre`);
    done(mine, true);
  } else if (s.kind === 'chef') {
    const near = roar(game, s), mine = tell(s, { t: 'power', id: s.id });
    state = 'film'; hint(''); release();
    for (const q of ['#top', '#card', '#end', '#marks']) $(q).hidden = true;
    bars(true);
    fade(true); await wait(0.25);
    await warcry(stage, s, near);
    fade(true); await wait(0.26);
    endFilm([s], s.x, s.z, view);
    rest(near.length ? 'Les alliés enragés frappent plus fort ce tour : à l’attaque !' : 'Le Cri de guerre est lancé');
    done(mine, true);
  } else {
    const out = bless(game, s, Math.random, forced), mine = tell(s, { t: 'power', id: s.id, dice: out.map(o => o.m.dice) });
    state = 'film'; hint(''); release();
    for (const q of ['#top', '#card', '#end', '#marks']) $(q).hidden = true;
    bars(true);
    fade(true); await wait(0.25);
    refresh();
    await blessing(stage, s, out);
    fade(true); await wait(0.26);
    endFilm([s], s.x, s.z, view);
    const n = out.reduce((k, o) => k + o.m.raised, 0);
    rest(n ? `${n} ${n > 1 ? 'figurines relevées' : 'figurine relevée'} par la Bénédiction` : 'La Bénédiction est donnée');
    done(mine, true);
  }
}
/** Retour à la table après une scène. */
function endFilm(who: Squad[], x: number, z: number, view: { dist: number; yaw: number; pitch: number }) {
  for (const s of who) sleep(s);
  hidden.clear();
  magic.clear();
  background('guerre', 0); background('clameur', 0);
  clock.scale = 1;
  clock.turbo = false;
  bars(false); banner('');
  world.showAll();
  state = 'play';
  rig.zoomOn(x, z, view.dist, view.yaw);
  if (rig.portrait) rig.dist = view.dist;
  rig.pitch = view.pitch;
  rig.update(10);
  world.focusShadow(rig.focus.x, rig.focus.z, 26);
  for (const q of ['#top', '#end', '#marks', '#back']) $(q).hidden = false;
  refresh(); markGround(); syncMarks(); syncTurn();
  fade(false);
}
function syncTurn() {
  $('#turn').textContent = `Tour ${Math.min(game.turn, TURNS)} / ${TURNS}`;
  $('#score').replaceChildren(crestImg(game.armies[0], 'mini'), ` ${points(game, 0)} – ${points(game, 1)} `, crestImg(game.armies[1], 'mini'));
  const st = document.body.style, mine = ARMIES[game.armies[game.side]];
  st.setProperty('--army', mine.color); st.setProperty('--armyDeep', mine.deep); st.setProperty('--edge', mine.mark[2]);
  game.armies.forEach((a, i) => ARMIES[a].mark.forEach((c, k) => st.setProperty(`--m${i}${'abe'[k]}`, c)));
  $('#end').textContent = game.over === undefined ? 'Fin du tour' : 'Nouvelle partie';
  document.body.dataset.side = String(game.side);
  document.body.classList.toggle('wait', waiting());
}
async function announce() {
  play('tambour');
  banner(armyName(game, game.side), net ? `${game.side === net.side ? 'à toi de jouer' : 'l’adversaire joue'} · tour ${game.turn} sur ${TURNS}` : `tour ${game.turn} sur ${TURNS}`, game.side);
  await wait(1.5);
  banner('');
}
async function finish() {
  const w = game.over!;
  wholeTable();
  play('victoire');
  syncTurn();
  banner(w === 2 ? 'Égalité' : ARMIES[game.armies[w]].win, `${points(game, 0)} points contre ${points(game, 1)}`, w === 2 ? undefined : w);
  await wait(4);
  banner('');
}
function next(local = true) {
  if (state !== 'play') return;
  if (local && waiting()) return;
  play('choix');
  if (game.over !== undefined) {
    // à distance, c'est celui qui a créé la partie qui la remet en place
    if (net?.side === 1) { if (local) { net.send({ t: 'new' }); hint('Nouvelle partie demandée…'); } return; }
    begin(undefined, game.armies);
    if (net) net.send({ t: 'sync', fresh: true, game: snapshot() });
    return;
  }
  if (local && net) net.send({ t: 'end' });
  release();
  const was = game.side, scored = endTurn(game);
  syncTurn();
  if (game.over !== undefined) { void finish(); return; }
  rig.home = homeYaw();
  wholeTable();
  if (scored) { hint(`${armyName(game, was)} ${/^Les /.test(armyName(game, was)) ? 'tiennent' : 'tient'} la place de l’Ange : +${SHRINE.points}`); play('cor', 0.7); }
  save();
  void announce();
}
/** l'armée qui commence ; elle change à chaque partie, car commencer est un avantage */
let starter: 0 | 1 = 0;
/** les armées choisies sur l'accueil, gardées d'une visite à l'autre */
let pick: [ArmyId, ArmyId] = (() => { try { const v = JSON.parse(localStorage.getItem('cendrelune-armees') ?? 'null'); return Array.isArray(v) && v.every(a => ARMY_IDS.includes(a)) && v[0] !== v[1] ? v as [ArmyId, ArmyId] : [...DEFAULT_ARMIES]; } catch { return [...DEFAULT_ARMIES]; } })();
const tint = (side: 0 | 1) => ARMIES[game.armies[side]].color;
function begin(first?: 0 | 1, armies = pick) {
  for (const s of game?.squads ?? []) sleep(s);
  game = newGame(world.walls, first ?? starter, armies);
  crowd.colors([tint(0), tint(1)]);
  if (first === undefined) starter = (1 - starter) as 0 | 1;
  for (const f of flags) scene.remove(f);
  flags.length = 0;
  for (const s of game.squads) { const f = makeBanner(s.kind); f.rotation.y = s.id * 0.2 - 0.5; flags.push(f); scene.add(f); }
  marks.clear();
  makeMarks();
  rig.home = homeYaw();
  state = 'play';
  wholeTable();
  syncTurn();
}

// --- Partie à deux téléphones
/** Envoie l'action à l'autre téléphone si c'est la nôtre ; vrai si elle vient de ce téléphone. */
function tell(s: Squad, m: Msg) {
  const mine = !net || s.side === net.side;
  if (net && mine) net.send(m);
  return mine;
}
/** Après une action jouée ici, l'autre téléphone reçoit l'état exact, pour que rien ne diverge. */
function done(mine: boolean, keep = false) {
  save();
  if (net && mine) net.send({ t: 'sync', fresh: false, game: snapshot() });
  if (net && !mine) { release(); if (!keep) hint('L’adversaire joue…'); markGround(); syncMarks(); }
}
const snapshot = () => ({ turn: game.turn, side: game.side, first: game.first, held: game.held, used: game.used, armies: game.armies, rage: game.rage ?? null, over: game.over ?? null, squads: game.squads.map(s => ({ x: s.x, z: s.z, face: s.face, hp: s.hp, size: s.size, moved: s.moved, acted: s.acted, hold: !!s.hold, spots: s.spots ?? null })) });
type Snap = ReturnType<typeof snapshot>;
async function adopt(p: Snap, fresh: boolean) {
  await equip(p.armies ?? DEFAULT_ARMIES);
  const intro = state === 'intro';
  if (fresh) { begin(p.first, p.armies ?? DEFAULT_ARMIES); if (intro) state = 'intro'; }
  release();
  Object.assign(game, { turn: p.turn, side: p.side, first: p.first, held: p.held, used: p.used ?? [false, false], rage: p.rage ?? undefined, over: p.over ?? undefined });
  p.squads.forEach((q, i) => Object.assign(game.squads[i], { ...q, spots: q.spots ?? undefined }));
  for (const s of game.squads) sleep(s);
  rig.home = homeYaw();
  syncTurn(); refresh(); markGround(); syncMarks();
  if (fresh && !intro) { wholeTable(); void announce(); }
  save();
}
const inbox: Msg[] = [];
let pumping = false;
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Joue, dans l'ordre, ce qui arrive de l'autre téléphone ; une scène à la fois. */
async function pump() {
  if (pumping) return;
  pumping = true;
  while (inbox.length) {
    while (state !== 'play') await pause(80);
    const m = inbox.shift()!, q = game.squads;
    try {
      if (m.t === 'move') { plan = { x: m.x, z: m.z, face: m.face, spots: m.spots ?? [], tap: { x: m.x, z: m.z } }; await moveTo(q[m.id]); }
      else if (m.t === 'attack') await attack(q[m.a], q[m.b], { dice: m.dice, back: m.back });
      else if (m.t === 'care') await care(q[m.a], q[m.b], m.dice);
      else if (m.t === 'power') await power(q[m.id], m.dice);
      else if (m.t === 'hold') { stand(q[m.id]); release(); hint('L’adversaire tient la position'); }
      else if (m.t === 'end') next(false);
      else if (m.t === 'new') { if (net?.side === 0 && game.over !== undefined) next(false); }
      else if (m.t === 'sync') await adopt(m.game as Snap, m.fresh);
      else if (m.t === 'full') net = null;
    } catch (e) { console.error(e); }
  }
  pumping = false;
}
/** Branche la liaison : ce qui arrive est joué, et l'état de la liaison s'affiche. */
function connect(l: Link) {
  net = l;
  l.onMsg = m => { inbox.push(m); void pump(); };
  l.onStatus = ok => {
    syncTurn();
    if (state === 'play' && !chosen) hint(ok ? (waiting() ? 'L’adversaire joue…' : 'Reconnecté : à toi de jouer') : 'Connexion perdue… on réessaie');
    // l'hôte renvoie la partie entière à chaque (re)connexion
    if (ok && l.side === 0) void (async () => { while (state === 'film') await pause(100); l.send({ t: 'sync', fresh: !started, game: snapshot() }); started = true; })();
  };
}
/** l'hôte a déjà envoyé la partie une première fois */
let started = false, arriving = false;

// --- Toucher : un doigt fait tourner la table, deux doigts la déplacent et zooment, un appui choisit
const fingers = new Map<number, { x: number; y: number }>();
let travel = 0;
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitPoint = new THREE.Vector3();
function onGround(x: number, y: number, h: number) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), rig.cam);
  plane.constant = -h;
  return ray.ray.intersectPlane(plane, hitPoint);
}
function tap(x: number, y: number) {
  if (state === 'film') { next_ = true; return; }
  if (state !== 'play') return;
  // une figurine, visée à hauteur de poitrine ; plus on est loin, plus on est tolérant
  const p = onGround(x, y, 1.1), tol = Math.max(1.4, rig.dist * 0.022);
  let best: Squad | null = null, d = tol;
  if (p) for (const s of game.squads) s.hp.forEach((_, i) => { const q = place(s, i), k = Math.hypot(q.x - p.x, q.z - p.z); if (k < d) { d = k; best = s; } });
  const g = onGround(x, y, 0);
  if (waiting()) { if (best) touch(best); else if (!$('#card').hidden) { play('choix'); $('#card').hidden = true; } return; }
  if (chosen && plan && g && confirms(chosen, g.x, g.z)) { void moveTo(chosen); return; }
  if (best && best !== chosen) { touch(best); return; }
  if (best === chosen && chosen && !plan) { drop(); return; }
  if (!g) return;
  if (!chosen) { if (!$('#card').hidden) { play('choix'); $('#card').hidden = true; } return; }
  if (eyed) { eyed = null; showCard(chosen); advise(chosen); markGround(); syncMarks(); return; } // on revient à son unité
  const far = Math.hypot(g.x - chosen.x, g.z - chosen.z);
  if (chosen.acted || chosen.moved || far > def(chosen).move + ahead(chosen.hp.length) + 1.6) { drop(); return; }
  propose(chosen, g.x, g.z);
}
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); travel = fingers.size === 1 ? 0 : 99; });
canvas.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  travel += Math.hypot(dx, dy);
  if (state === 'play' && travel > 8) {
    if (fingers.size === 1) { if (e.buttons & 2 || e.shiftKey) rig.pan(dx, dy); else rig.orbit(dx, dy); }
    else {
      const o = [...fingers].find(([id]) => id !== e.pointerId)![1];
      rig.pinch(Math.hypot(e.clientX - o.x, e.clientY - o.y) / Math.max(1, Math.hypot(f.x - o.x, f.y - o.y)));
      rig.pan(dx / 2, dy / 2); // chaque doigt compte pour moitié : la table suit leur milieu
    }
    $('#back').hidden = false;
  }
  f.x = e.clientX; f.y = e.clientY;
});
const lift = (e: PointerEvent) => { const single = fingers.size === 1; if (fingers.delete(e.pointerId) && single && travel <= 8 && e.type === 'pointerup') tap(e.clientX, e.clientY); };
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); if (state === 'play') rig.pinch(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
$('#back').onclick = () => { if (state !== 'play') return; play('choix'); wholeTable(); };
$('#end').onclick = () => next(true);
$('#hold').onclick = () => { if (chosen) stand(chosen); };
$('#power').onclick = () => { if (chosen) void power(chosen); };
$('#strike').onclick = () => { if (chosen && eyed && state === 'play') void attack(chosen, eyed); };
$('#why').onclick = () => { play('choix'); about(!!$('#card .about').hidden); };
$('#skip').onclick = () => { clock.turbo = true; fade(true); };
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
const movers = () => [...awake.values()].flatMap(a => a.f);
function tick(real: number) {
  const dt = updateClock(real);
  for (const f of movers()) f.update(dt);
  fx.update(dt); magic.update(dt);
  return dt;
}
function advance(real: number) {
  let dt = tick(real);
  // scène passée : le temps file, écran noir
  for (let i = 0; i < 40 && clock.turbo && state === 'film'; i++) { clock.scale = 1; dt += tick(0.05); }
  if ((emberT += dt) > 0.12) { emberT = 0; fx.ember(rig.looking, Math.min(36, rig.focusDistance)); }
  if (state === 'intro') rig.yaw = Math.PI - 0.3 + Math.sin(clock.time * 0.15) * 0.3;
  rig.update(real);
  if (state === 'film') world.guard(rig.cam);
  world.update(clock.time, rig.cam, rig.looking);
  hitFlash *= Math.exp(-real * 11);
  for (const m of [reach, shrine, ...aims, ...ghosts]) (m.material as THREE.ShaderMaterial).uniforms.t.value = clock.time;
  for (const f of flags) f.children[0].rotation.y = Math.sin(clock.time * 1.3 + f.position.x) * 0.16;
  const k = game.squads.map(s => (isNear(s) ? 1 : 0)).join('');
  if (k !== nearKey) { nearKey = k; refresh(); }
  moveMarks();
}
function draw() {
  // sur la table rien ne bouge : inutile de recalculer les ombres à chaque image
  renderer.shadowMap.needsUpdate = state === 'film' || world.dirty || (awake.size > 0 && shadowTick++ % 2 === 0);
  world.dirty = false;
  if (lost) return;
  post.render(scene, rig.cam, rig.focusDistance, rig.range, clock.time, hitFlash);
}
/** Baisse la finesse de l'image si le téléphone peine, pour rester fluide. */
// Plancher assez haut pour que l'image reste nette, et la finesse remonte quand le téléphone respire à nouveau
// (avant, elle pouvait descendre à 0,8 et y rester jusqu'à la fin : tout devenait flou).
const best = quality, floor = Math.min(best, 1.25);
let slow = 0, seen = 0, fast = 0;
function adapt(ms: number) {
  if (++seen < 40 || ms > 200) return;
  slow = Math.max(0, slow + (ms > 27 ? 1 : -0.6));
  fast = ms < 19 ? fast + 1 : 0;
  if (slow > 45 && quality > floor) { quality = Math.max(floor, quality * 0.85); slow = fast = seen = 0; resize(); }
  else if (fast > 300 && quality < best) { quality = Math.min(best, quality / 0.85); slow = fast = seen = 0; resize(); }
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
const breathe = () => new Promise(f => setTimeout(f));
const kindsOf = (a: ArmyId[]) => (Object.keys(UNITS) as Kind[]).filter(k => a.includes(UNITS[k].army)), dressed = new Set<Kind>();
/** Les figurines de ces armées : chargées puis préparées en statues, une fois pour toutes. */
async function equip(a: ArmyId[], progress: (k: number) => void = () => {}, upload = true) {
  const kinds = kindsOf(a).filter(k => !dressed.has(k));
  if (!kinds.length) return;
  await need(kinds);
  for (const [i, k] of kinds.entries()) { crowd.prepare(k); dressed.add(k); progress((i + 1) / kinds.length); await breathe(); }
  if (upload) await uploadTextures(renderer, scene, () => {});
}
// --- Sauvegarde : la partie est gardée sur le téléphone après chaque action, pour la reprendre si la page se ferme
const SAVE = 'cendrelune-partie', store = () => (query.has('local') ? sessionStorage : localStorage); // ?local : deux onglets = deux téléphones
interface Saved { at: number; mode: 'local' | 'host' | 'guest'; code?: string; secret?: string; starter: 0 | 1; game: Snap }
function save() {
  if (state === 'intro' || !game) return;
  try { store().setItem(SAVE, JSON.stringify({ at: Date.now(), mode: net ? (net.side ? 'guest' : 'host') : 'local', code: net?.code, secret: net?.secret, starter, game: snapshot() } satisfies Saved)); } catch { /* stockage plein ou interdit : tant pis */ }
}
function saved(): Saved | null {
  try { const v = JSON.parse(store().getItem(SAVE) ?? 'null') as Saved | null; return v?.game && v.game.over === null && Date.now() - v.at < 3 * 864e5 ? v : null; } catch { return null; }
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
// fermer ou recharger la page par erreur : le navigateur demande confirmation
addEventListener('beforeunload', e => { if (state !== 'intro' && game?.over === undefined) { save(); e.preventDefault(); e.returnValue = ''; } });
// le geste « retour » ne quitte pas la partie
const trap = () => history.pushState({ table: true }, '');
addEventListener('popstate', () => { if (state === 'intro') return; trap(); hint('La partie est gardée. Pour quitter, ferme l’onglet.'); });
/** On quitte l'accueil pour la table. */
let seated = false;
function sit() {
  if (seated) return;
  seated = true;
  trap();
  startAudio(); background('vent', 0.5, 3);
  $('#intro').classList.add('gone');
  for (const q of ['#top', '#end', '#marks']) $(q).hidden = false;
  state = 'play';
  rig.home = homeYaw();
  wholeTable(); syncTurn();
  void announce();
  save();
}
/** Accueil : les deux armées. Un appui sur un blason passe à l'armée suivante (jamais la même des deux côtés). */
function chooser() {
  const show = () => document.querySelectorAll<HTMLButtonElement>('#armies .army').forEach((b, i) => { b.querySelector('img')!.src = crestUrl(pick[i]); b.querySelector('span')!.textContent = ARMIES[pick[i]].name; });
  document.querySelectorAll<HTMLButtonElement>('#armies .army').forEach((b, i) => b.onclick = () => {
    let k = ARMY_IDS.indexOf(pick[i]);
    do k = (k + 1) % ARMY_IDS.length; while (ARMY_IDS[k] === pick[1 - i]);
    pick[i] = ARMY_IDS[k];
    play('choix'); show();
    try { localStorage.setItem('cendrelune-armees', JSON.stringify(pick)); } catch { /* tant pis */ }
    if (state === 'intro' && !net) {
      const st = $<HTMLButtonElement>('#start'), was = st.textContent, chosen = [...pick] as [ArmyId, ArmyId];
      st.disabled = true; st.textContent = 'Préparation…';
      void equip(chosen).then(() => {
        st.disabled = false; st.textContent = was;
        if (state === 'intro' && !net && pick.join() === chosen.join()) { begin(game.first, chosen); state = 'intro'; refresh(); wholeTable(); }
      });
    }
  });
  show();
}
/** Accueil, partie à distance : créer (on reçoit un code) ou rejoindre (on tape le code). */
function lobby() {
  const say = (t: string) => { $('#duoSay').textContent = t; };
  const local = query.get('local');
  $('#duo').onclick = () => { play('choix'); $('#lobby').hidden = false; $('#duo').hidden = $('#start').hidden = true; startAudio(); };
  $('#host').onclick = async () => {
    $<HTMLButtonElement>('#host').disabled = true; say('Création de la partie…');
    try {
      const l = local ? Link.local(0, local) : await Link.host();
      $('#code').textContent = l.code; $('#codeBox').hidden = false; $('#joinBox').hidden = true;
      say(`Donne ce code à ton adversaire. Tu joues ${ARMIES[pick[0]].name}, lui ${ARMIES[pick[1]].name}.`);
      connect(l);
      const was = l.onStatus;
      l.onStatus = ok => { if (ok && state === 'intro') { begin(); sit(); } was(ok); };
      if (l.ok) l.onStatus(true);
    } catch { say('Impossible de créer la partie : vérifie la connexion internet'); $<HTMLButtonElement>('#host').disabled = false; }
  };
  const join = async (code: string, secret?: string) => {
    $<HTMLButtonElement>('#join').disabled = true; say('Connexion…');
    try {
      const l = local ? Link.local(1, local) : await Link.join(code, secret);
      connect(l);
      say('Connecté ! La partie arrive…');
      const was = l.onMsg;
      l.onMsg = m => {
        if (m.t === 'full') { net = null; say('Cette partie a déjà deux joueurs'); $<HTMLButtonElement>('#join').disabled = false; return; }
        if (m.t === 'sync' && state === 'intro' && !arriving) { arriving = true; void adopt(m.game as Snap, true).then(() => { arriving = false; sit(); }); return; }
        was(m);
      };
    } catch (e) { say(e instanceof Error && e.message.length < 60 ? e.message : 'Connexion impossible : vérifie le code'); $<HTMLButtonElement>('#join').disabled = false; }
  };
  $('#join').onclick = () => {
    const code = $<HTMLInputElement>('#joinCode').value.replace(/\D/g, '');
    if (code.length !== 4) { say('Le code a 4 chiffres'); return; }
    void join(code);
  };
  // reprendre la partie gardée sur ce téléphone
  const v = saved();
  if (!v) return;
  const r = $<HTMLButtonElement>('#resume');
  r.hidden = false;
  r.textContent = `Reprendre la partie · tour ${Math.min(v.game.turn, TURNS)}`;
  r.onclick = async () => {
    play('choix'); startAudio(); starter = v.starter;
    if (v.mode === 'local') { await adopt(v.game, true); sit(); return; }
    $('#lobby').hidden = false; $('#joinBox').hidden = true; $('#duo').hidden = $('#start').hidden = r.hidden = true;
    if (v.mode === 'guest') { say(`Retour dans la partie ${v.code}…`); await join(v.code!, v.secret); return; }
    say(`Reprise de la partie ${v.code}… l’adversaire la retrouvera tout seul`);
    try {
      const l = local ? Link.local(0, local) : await Link.host({ code: v.code!, guest: v.secret });
      $('#code').textContent = l.code; $('#codeBox').hidden = false;
      connect(l); started = true;
      await adopt(v.game, true); sit();
    } catch { say('Impossible de reprendre : vérifie la connexion internet'); }
  };
}
async function boot() {
  const start = $<HTMLButtonElement>('#start'), say = (k: number) => { start.textContent = `Préparation… ${Math.round(k * 100)} %`; };
  resize();
  const T0 = performance.now(), lap = (n: string) => { if (test) console.log(n, Math.round(performance.now() - T0)); };
  void loadSounds();
  await loadAll(kindsOf(pick), k => say(k * 0.7)); lap('fichiers');
  world = new World(scene, renderer);
  lap('monde');
  fx = new Fx(scene);
  dice = new Dice(scene);
  crowd = new Crowd(scene);
  reach = disc();
  shrine = disc();
  ghosts = Array.from({ length: 12 }, disc);
  magic = new Magic(scene);
  await equip(pick, k => say(0.7 + 0.15 * k), false);
  lap('statues');
  begin();
  state = 'intro';
  resize();
  await uploadTextures(renderer, scene, k => say(0.85 + k * 0.1));
  lap('images');
  // un premier rendu complet, caché par l'accueil, prépare les matières et les formes
  dice.warm();
  magic.warm();
  for (const s of game.squads) rouse(s, true);
  setDisc(reach, 0, 0, 5, '#ffffff', 0.1);
  rig.update(10);
  lap('figurines');
  renderer.setRenderTarget(post.main); // les matières dépendent de l'image où l'on dessine : sans cela tout serait préparé deux fois
  await renderer.compileAsync(scene, rig.cam);
  renderer.setRenderTarget(null);
  lap('matieres');
  draw(); lap('rendu');
  dice.clear();
  magic.clear();
  reach.visible = false;
  for (const s of game.squads) sleep(s);
  refresh();
  // accueil : le héros de face, son armée derrière lui
  const hero = game.squads[0];
  rig.zoomOn(hero.x, hero.z, rig.portrait ? 10.5 : 8.5, Math.PI);
  rig.focus.y = rig.portrait ? 0.2 : 0.9;
  rig.pitch = 0.1;
  rig.yaw = Math.PI - 0.3;
  rig.update(10);
  world.focusShadow(hero.x, hero.z + 4, 20);
  refresh();
  start.textContent = 'Jouer sur ce téléphone';
  lobby(); chooser();
  start.disabled = false;
  start.onclick = sit;
  $('#duo').hidden = false;
  start.parentElement!.classList.add('ready');
  const hooks = {
    select: (i: number) => select(game.squads[i]), propose: (i: number, x: number, z: number) => propose(game.squads[i], x, z), moveTo: (i: number) => moveTo(game.squads[i]), care: (i: number, j: number, forced?: number[]) => care(game.squads[i], game.squads[j], forced), get plan() { return plan; }, attack: (i: number, j: number, forced?: { dice?: number[]; back?: number[] }) => attack(game.squads[i], game.squads[j], forced),
    set: (i: number, p: Partial<Squad>) => { Object.assign(game.squads[i], p); refresh(); }, wholeTable, begin, next, rouse: (i: number) => rouse(game.squads[i], false), rig, scene, renderer, clock, odds, isRanged, strike: () => $('#strike').click(), drop, get net() { return net ? { side: net.side, ok: net.ok, code: net.code } : null; }, get inbox() { return inbox.length + (pumping ? 1 : 0); }, lead: () => (chosen && plan ? place(at(chosen), leader(chosen.hp.length)) : null), get chosen() { return chosen?.id ?? null; }, power: (i: number) => power(game.squads[i]), hold: (i: number) => { select(game.squads[i]); stand(game.squads[i]); }, get game() { return game; }, get state() { return state; },
    mesure: () => ({ qualite: quality, etat: state, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, perdu: lost }),
  };
  if (test) {
    const step = async (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) { advance(1 / 30); for (let i = 0; i < 6; i++) await Promise.resolve(); } draw(); };
    Object.assign(window, { jeu: Object.assign(Object.create(null, Object.getOwnPropertyDescriptors(hooks)), { step }) });
    draw();
  } else {
    if (query.has('mesure')) Object.assign(window, { jeu: hooks });
    requestAnimationFrame(t => { last = t; loop(t); });
  }
}
boot().catch(e => { console.error(e); $('#start').textContent = 'Le jeu n’a pas pu démarrer'; });
