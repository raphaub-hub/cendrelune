// Joue un vrai morceau de partie au doigt, en temps réel, et mesure la fluidité : node tools/partie.mjs <dossier captures> [url]
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const [,, out, site] = process.argv, port = 4900 + Math.floor(Math.random() * 90), server = site ? null : await preview({ preview: { port, strictPort: true }, logLevel: 'error' }), url = site ?? `http://localhost:${port}/`;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.addInitScript(() => { window.sons = 0; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.sons++; return s.apply(this, a); }; });
const cdp = await p.context().newCDPSession(p), touches = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const drag = async (from, d) => { await touches('touchStart', from); for (let i = 1; i <= 10; i++) { await touches('touchMove', from.map(([x, y], n) => [x + d[n][0] * i / 10, y + d[n][1] * i / 10])); await p.waitForTimeout(16); } await touches('touchEnd', []); await p.waitForTimeout(500); };
const view = () => p.evaluate(() => { const r = window.jeu.rig; return { yaw: r.yaw, x: r.focus.x, z: r.focus.z, dist: r.dist }; });
const log = []; let bytes = 0, shot = 0;
p.on('pageerror', e => log.push(e.message)); p.on('console', m => { if (m.type() === 'error') log.push(m.text().slice(0, 200)); });
const last = []; p.on('console', m => { last.push(m.type() + ' ' + m.text().slice(0, 160)); if (last.length > 25) last.shift(); }); p.on('crash', () => console.log('PLANTAGE, derniers messages :\n' + last.join('\n')));
p.on('response', r => { if (r.status() >= 400) log.push(r.status() + ' ' + r.url()); bytes += +(r.headers()['content-length'] ?? 0); });
const t0 = Date.now(), ok = (n, v) => console.log(v ? 'OK   ' : 'ÉCHEC', n);
await p.goto(url + '?mesure'); await p.waitForSelector('#start:not([disabled])', { timeout: 45000 });
console.log('chargé en', ((Date.now() - t0) / 1000).toFixed(1), 's,', (bytes / 1e6).toFixed(1), 'Mo');
await p.evaluate(() => { window.f = []; let l = performance.now(); const k = t => { window.f.push(t - l); l = t; requestAnimationFrame(k); }; requestAnimationFrame(k); });
const fps = async n => { const r = await p.evaluate(() => ({ f: window.f.splice(0), m: window.jeu.mesure() })), s = r.f.sort((a, b) => a - b); console.log(`      ${n} : ${(1000 / s[s.length >> 1]).toFixed(0)} img/s, pire image ${s.at(-1).toFixed(0)} ms, finesse ${r.m.qualite.toFixed(2)}, géométries ${r.m.geometries}, textures ${r.m.textures}${r.m.perdu ? ' — 3D PERDUE' : ''}`); };
const photo = () => p.screenshot({ path: `${out}/partie${++shot}.png` }), state = () => p.evaluate(() => window.jeu.state), squad = i => p.evaluate(i => ({ ...window.jeu.game.squads[i] }), i);
const ground = async (x, z, y = 0) => { const q = await p.evaluate(([x, y, z]) => { const j = window.jeu, v = j.rig.cam.position.clone().set(x, y, z).project(j.rig.cam); return [(v.x / 2 + 0.5) * innerWidth, (0.5 - v.y / 2) * innerHeight]; }, [x, y, z]); await p.touchscreen.tap(...q); };
const mark = i => p.locator('.mark').nth(i).tap({ force: true }), calm = () => p.waitForFunction(() => window.jeu.state === 'play', null, { timeout: 40000 });
await p.tap('#start'); await p.waitForTimeout(2600); await photo(); await fps('table entière');
let v0 = await view(); await drag([[200, 420]], [[120, 0]]); let v1 = await view(); ok('un doigt fait tourner', Math.abs(v1.yaw - v0.yaw) > 0.3 && v1.x === v0.x && v1.dist === v0.dist);
await drag([[150, 420], [250, 420]], [[0, 100], [0, 100]]); v0 = await view(); ok('deux doigts déplacent', Math.hypot(v0.x - v1.x, v0.z - v1.z) > 5 && Math.abs(v0.yaw - v1.yaw) < 1e-6 && Math.abs(v0.dist / v1.dist - 1) < 0.12);
await drag([[180, 420], [220, 420]], [[-60, 0], [60, 0]]); v1 = await view(); ok('écarter les doigts zoome', v1.dist < v0.dist * 0.6); await p.tap('#back'); await p.waitForTimeout(1200);
await mark(1); await p.waitForTimeout(1700); ok('escouade choisie par sa pastille', await p.isVisible('#card')); await photo(); await fps('escouade choisie');
const a = await squad(1); await ground(a.x - 3, a.z - 7); await p.waitForTimeout(500); ok('premier appui : place future montrée, rien ne bouge', (await state()) === 'play' && !!(await p.evaluate(() => window.jeu.plan))); await photo(); await ground(a.x - 7, a.z - 6); await p.waitForTimeout(400); ok('toucher ailleurs propose une autre place, sans valider', (await state()) === 'play' && !!(await p.evaluate(() => window.jeu.plan)));
const l = await p.evaluate(() => window.jeu.lead()); await ground(l.x, l.z); await p.waitForTimeout(400); ok('le rond clair du pion de tête valide', (await state()) === 'film'); await calm();
const c = await squad(1); ok(`déplacement (${a.x.toFixed(0)},${a.z.toFixed(0)}) → (${c.x.toFixed(0)},${c.z.toFixed(0)})`, c.moved && c.z < a.z); await fps('marche');
await p.evaluate(([x, z]) => { const j = window.jeu; j.set(6, { x, z }); j.select(1); }, [c.x, c.z - 11]); await p.waitForTimeout(1700); await photo();
const e = await squad(6); await ground(e.x, e.z, 1.1); await p.waitForTimeout(500); ok('premier appui sur l’ennemi : sa fiche, sans attaquer', (await state()) === 'play' && await p.isVisible('#card.foe') && await p.isVisible('#strike')); await photo();
await ground(e.x, e.z, 1.1); await p.waitForTimeout(500); ok('deuxième appui : attaque lancée', (await state()) === 'film'); await p.waitForSelector('#banner.result .ask', { timeout: 9000 }); await p.waitForTimeout(400); await p.tap('.ask'); await p.waitForTimeout(5000); ok('le « ? » explique et arrête le temps', await p.isVisible('.help')); await photo(); await p.tap('.ask'); await p.waitForTimeout(900); ok('refermer le « ? » continue', !(await p.isVisible('.help')));
await calm(); await fps('mêlée de 22');
await p.waitForTimeout(800); await photo(); ok('une seule attaque par tour', (await squad(1)).acted);
{ const z = await squad(1); await ground(z.x + 14, z.z + 14); await p.waitForTimeout(400); ok('toucher le décor lâche l’unité', (await p.evaluate(() => window.jeu.chosen)) === null && !(await p.isVisible('#card'))); await p.evaluate(() => window.jeu.select(1)); await p.waitForTimeout(1200); }
const hurt = await squad(1); if (hurt.hp.length < 10) { await p.evaluate(([x, z]) => { const j = window.jeu; j.set(4, { x: x + 3, z: z + 14 }); j.select(4); }, [hurt.x, hurt.z]); await p.waitForTimeout(1700); await mark(1); await p.waitForTimeout(400); ok('soin : premier appui désigne', (await state()) === 'play'); console.log('      soin proposé :', await p.textContent('#hint')); await mark(1); await p.waitForTimeout(400); ok('soin : deuxième appui soigne', (await state()) === 'film'); await calm(); console.log('      annonce :', await p.textContent('#hint')); await fps('soin'); ok('soldats relevés ou ratés : ' + hurt.hp.length + ' → ' + (await squad(1)).hp.length, (await squad(1)).hp.length >= hurt.hp.length); }
ok('sons joués : ' + (await p.evaluate(() => window.sons)), (await p.evaluate(() => window.sons)) > 60);
await p.evaluate(() => { const j = window.jeu; j.set(0, { x: 4, z: 2 }); for (const s of j.game.squads) if (s.side && Math.hypot(s.x, s.z) < 20) j.set(s.id, { x: 25, z: -10 }); j.select(2); }); await p.waitForTimeout(1500);
await p.tap('#why'); await p.waitForTimeout(300); ok('le « ? » de la fiche explique le talent', /Tenir/.test(await p.textContent('#card .about')) && await p.isVisible('#card .about')); await photo(); await p.tap('#why');
await p.tap('#hold'); await p.waitForTimeout(500); ok('tenir la position au doigt', !!(await squad(2)).hold && (await squad(2)).acted && !(await p.isVisible('#hold')));
await p.tap('#end'); await p.waitForTimeout(700); ok('place de l’Ange : ' + (await p.textContent('#hint')), (await p.evaluate(() => window.jeu.game.held[0])) === 25); await p.waitForTimeout(1500); ok('la ligne tient encore pendant le tour adverse', !!(await squad(2)).hold); ok('la main passe aux morts', (await p.evaluate(() => window.jeu.game.side)) === 1); await photo();
await p.evaluate(() => { const j = window.jeu; for (const i of [1, 6]) if (j.game.squads[i].hp.length < 4) j.set(i, { hp: [1, 1, 1, 1] }); j.wholeTable(); }); await p.waitForTimeout(900); // les deux camps ont pu être anéantis
await mark(6); await p.waitForTimeout(1500); const t1 = Date.now(), v = await squad(1), w = await squad(6);
if (v.hp.length && w.hp.length) { await p.evaluate(() => { window.jeu.attack(6, 1); }); await p.waitForTimeout(1000); await p.tap('#skip'); await calm(); ok(`scène passée en ${((Date.now() - t1 - 1000) / 1000).toFixed(1)} s`, Date.now() - t1 < 5000); await photo(); }
{ // la page se ferme par erreur : retour arrière bloqué, confirmation avant de quitter, puis reprise
  const same = () => p.evaluate(() => JSON.stringify(window.jeu.game.squads.map(s => [s.x.toFixed(2), s.z.toFixed(2), s.hp.join(), !!s.acted])) + window.jeu.game.turn + window.jeu.game.side);
  await p.evaluate(() => window.jeu.next()); await p.waitForTimeout(2500); await calm();
  await p.goBack().catch(() => {}); await p.waitForTimeout(500); ok('le geste retour ne quitte pas la partie : ' + await p.textContent('#hint'), (await state()) === 'play' && /gardée/.test(await p.textContent('#hint')));
  const before = await same(); let asked = false; p.once('dialog', d => { asked = d.type() === 'beforeunload'; void d.accept(); });
  await p.reload(); await p.waitForSelector('#start:not([disabled])', { timeout: 45000 }); ok('le navigateur demande avant de quitter', asked);
  ok('bouton « ' + await p.textContent('#resume') + ' »', await p.isVisible('#resume'));
  await p.tap('#resume'); await p.waitForTimeout(2600); ok('partie reprise à l’identique', (await state()) === 'play' && (await same()) === before);
  await p.evaluate(() => { window.f = []; let l = performance.now(); const k = t => { window.f.push(t - l); l = t; requestAnimationFrame(k); }; requestAnimationFrame(k); });
}
await p.evaluate(() => { for (let i = 0; i < 12 && window.jeu.game.over === undefined; i++) window.jeu.next(); }); await p.waitForTimeout(1500); ok('la partie se termine au tour 5', (await p.evaluate(() => window.jeu.game.over)) !== undefined); await photo();
await p.tap('#end'); await p.waitForTimeout(800); ok('nouvelle partie', (await p.evaluate(() => window.jeu.game.turn)) === 1); await fps('fin');
console.log('erreurs :', log.length ? [...new Set(log)].join(' | ') : 'aucune'); await b.close(); await server?.close(); process.exit(0);
