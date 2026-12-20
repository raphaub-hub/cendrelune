// Joue un vrai morceau de partie au doigt, en temps réel, et mesure la fluidité : node tools/partie.mjs <dossier captures> [url]
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const [,, out, site] = process.argv, port = 4900 + Math.floor(Math.random() * 90), server = site ? null : await preview({ preview: { port, strictPort: true }, logLevel: 'error' }), url = site ?? `http://localhost:${port}/`;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const log = []; let bytes = 0, shot = 0;
p.on('pageerror', e => log.push(e.message)); p.on('console', m => { if (m.type() === 'error') log.push(m.text().slice(0, 200)); });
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
await mark(1); await p.waitForTimeout(1700); ok('escouade choisie par sa pastille', await p.isVisible('#card')); await photo(); await fps('escouade choisie');
const a = await squad(1); await ground(a.x - 3, a.z - 7); await p.waitForTimeout(400); ok('marche lancée au doigt', (await state()) === 'film'); await calm();
const c = await squad(1); ok(`déplacement (${a.x.toFixed(0)},${a.z.toFixed(0)}) → (${c.x.toFixed(0)},${c.z.toFixed(0)})`, c.moved && c.z < a.z); await fps('marche');
await p.evaluate(([x, z]) => { const j = window.jeu; j.set(6, { x, z }); j.select(1); }, [c.x, c.z - 11]); await p.waitForTimeout(1700); await photo();
const e = await squad(6); await ground(e.x, e.z, 1.1); await p.waitForTimeout(500); ok('attaque lancée en touchant l’ennemi', (await state()) === 'film'); await calm(); await fps('mêlée de 22');
await p.waitForTimeout(800); await photo(); ok('une seule attaque par tour', (await squad(1)).acted);
await p.tap('#end'); await p.waitForTimeout(2200); ok('la main passe aux morts', (await p.evaluate(() => window.jeu.game.side)) === 1); await photo();
await mark(6); await p.waitForTimeout(1500); const t1 = Date.now(), v = await squad(1), w = await squad(6);
if (v.hp.length && w.hp.length) { await p.evaluate(() => { window.jeu.attack(6, 1); }); await p.waitForTimeout(1000); await p.tap('#skip'); await calm(); ok(`scène passée en ${((Date.now() - t1 - 1000) / 1000).toFixed(1)} s`, Date.now() - t1 < 5000); await photo(); }
await p.evaluate(() => { for (let i = 0; i < 9; i++) window.jeu.next(); }); await p.waitForTimeout(1500); ok('la partie se termine au tour 5', (await p.evaluate(() => window.jeu.game.over)) !== undefined); await photo();
await p.tap('#end'); await p.waitForTimeout(800); ok('nouvelle partie', (await p.evaluate(() => window.jeu.game.turn)) === 1); await fps('fin');
console.log('erreurs :', log.length ? [...new Set(log)].join(' | ') : 'aucune'); await b.close(); await server?.close(); process.exit(0);
