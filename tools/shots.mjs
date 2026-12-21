// Captures de contrôle, réunies en une planche : node tools/shots.mjs <sortie.png> <portrait|paysage> <scène>
// scènes : table | marche | invocation | benediction | cri | combat:<attaquant>-<cible>[:dés[:riposte]]  (ex. combat:1-6:6656412345:5512)
// ARMEES=vivants,horde choisit les armées (camp du bas, camp du haut).
import { chromium } from 'playwright-core';
import { preview } from 'vite';
const [,, out, shape = 'portrait', scene = 'table'] = process.argv, every = +(process.env.PAS ?? 0.5), cols = +(process.env.COLS ?? 7), full = process.env.SEUL?.split(',').map(Number);
const port = 4300 + Math.floor(Math.random() * 600), server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const size = shape === 'portrait' ? { width: 390, height: 844 } : { width: 844, height: 390 };
const p = await b.newPage({ viewport: size, deviceScaleFactor: +(process.env.DPR ?? 1), isMobile: true, hasTouch: true }), bad = [], im = [];
p.on('console', m => { if (m.type() === 'log') console.log('  ', m.text()); if (['error', 'warning'].includes(m.type())) bad.push(m.text().slice(0, 700)); });
p.on('pageerror', e => bad.push('PAGE ' + e.message + (e.stack ?? '').slice(0, 300)));
if (process.env.ARMEES) await p.addInitScript(a => localStorage.setItem('cendrelune-armees', JSON.stringify(a.split(','))), process.env.ARMEES);
const t0 = Date.now();
await p.goto(`http://localhost:${port}/?test`);
await p.waitForFunction(() => window.jeu, null, { timeout: 45000 }).catch(() => bad.push('jeu non démarré'));
const snap = async n => im.push([n, await p.screenshot({ type: 'jpeg', quality: 88 })]), step = s => p.evaluate(s => window.jeu.step(s), s);
if (await p.evaluate(() => !!window.jeu)) {
  console.log('prêt en', ((Date.now() - t0) / 1000).toFixed(1), 's');
  if (scene === 'table' || scene === 'accueil') { await step(0.3); await snap('accueil'); }
  await p.click('#start'); await p.waitForTimeout(650); await step(0.8);
  if (scene === 'table') {
    await snap('annonce'); await step(2); await snap('table');
    for (const i of [1, 0, 3, 2]) { await p.evaluate(i => window.jeu.select(i), i); await step(2); await p.waitForTimeout(300); await snap('escouade ' + i); }
    await p.evaluate(() => { const j = window.jeu; j.set(6, { x: 2, z: 13 }); j.set(9, { x: 12, z: 14 }); j.select(1); }); await step(1.5); await snap('cible'); await p.click('#why', { timeout: 3000 }).catch(e => bad.push(e.message)); await step(0.2); await snap('fiche ouverte'); await p.evaluate(() => window.jeu.hold(2)); await step(0.4); await snap('tenir'); await step(1); await p.evaluate(() => window.jeu.wholeTable()); await step(1.5); await snap('table, ligne tenue');
    await p.evaluate(() => { const j = window.jeu; j.next(); }); await step(2.6); await snap('tour des morts');
  } else if (scene === 'accueil') { await step(2); await snap('table');
  } else if (scene === 'marche') {
    await p.evaluate(() => { const j = window.jeu; j.select(1); }); await step(1.5); await snap('0');
    await p.evaluate(() => { window.jeu.propose(1, -8, 12); }); await step(0.6); await snap('proposé');
    await p.evaluate(() => { void window.jeu.moveTo(1); }); for (let i = 0; i < 9; i++) { await step(0.35); await snap('m' + i); }
  } else if (scene === 'invocation' || scene === 'benediction' || scene === 'cri') {
    const id = await p.evaluate(k => window.jeu.game.squads.find(s => s.kind === k).id, { invocation: 'culte', benediction: 'peste', cri: 'chef' }[scene]);
    if (scene === 'cri') await p.evaluate(id => { const j = window.jeu, c = j.game.squads[id], z = c.side ? -1 : 1; j.set(id, { x: 0, z: 14 * z }); for (const o of j.game.squads) if (o.side === c.side && o.id !== id && !o.size === false && ['guerrier', 'brute'].includes(o.kind)) j.set(o.id, { x: o.kind === 'brute' ? 9 : -9, z: 15 * z }); }, id);
    await p.evaluate(id => { const j = window.jeu; if (j.game.side !== j.game.squads[id].side) j.next(); if (id === 4) { j.set(1, { hp: Array(6).fill(1) }); j.set(2, { hp: [2, 1, 2] }); j.set(4, { x: -2, z: 36 }); } j.select(id); }, id); await step(2); await snap('choix');
    await p.evaluate(id => { void window.jeu.power(id); }, id);
    for (let i = 0; i < 60; i++) { await step(every); await p.waitForTimeout(30); if (i * every >= +(process.env.DE ?? 0)) await snap((i * every).toFixed(1)); if (await p.evaluate(() => window.jeu.state) !== 'film') break; }
  } else if (scene === 'soin') {
    await p.evaluate(() => { const j = window.jeu; j.set(4, { x: 0, z: 22 }); j.set(0, { x: 20, z: 20 }); j.set(1, { x: -2, z: 8, hp: Array(6).fill(1) }); j.select(4); }); await step(1.6); await snap('choix');
    await p.evaluate(() => { void window.jeu.care(4, 1, [6, 5, 4, 2, 4, 1]); });
    for (let i = 0; i < 60; i++) { await step(every); await p.waitForTimeout(30); if (i * every >= +(process.env.DE ?? 0)) await snap((i * every).toFixed(1)); if (await p.evaluate(() => window.jeu.state) !== 'film') break; }
  } else {
    const [, who, dice, back] = scene.split(':'), [a, t] = who.split('-').map(Number), L = s => s?.split('').map(Number);
    await p.evaluate(([a, t, dice, back, gap]) => { const j = window.jeu, g = j.game.squads; j.set(a, { x: 0, z: g[a].side ? -gap : gap }); j.set(t, { x: 1, z: g[t].side ? -gap : gap }); for (const s of g) if (s.id !== a && s.id !== t && Math.hypot(s.x, s.z) < 20) j.set(s.id, { x: s.x + 25 * Math.sign(s.x || 1) }); void j.attack(a, t, { dice, back }); }, [a, t, L(dice), L(back), +(process.env.ECART ?? 9)]);
    for (let i = 0; i < 70; i++) { await step(every); await p.waitForTimeout(30); if (i * every >= +(process.env.DE ?? 0)) await snap((i * every).toFixed(1)); if (await p.evaluate(() => window.jeu.state) !== 'film' || i * every > +(process.env.A ?? 60)) break; }
  }
  console.log(JSON.stringify(await p.evaluate(() => { const r = window.jeu.renderer; r.info.autoReset = false; r.info.reset(); return window.jeu.step(0.03).then(() => ({ appels: r.info.render.calls, triangles: r.info.render.triangles })); })));
}
console.log(bad.length ? [...new Set(bad)].slice(0, 6).join('\n') : 'aucune erreur');
const keep = full ? im.filter((_, i) => full.includes(i)) : im, q = await b.newPage({ viewport: { width: 1560, height: 600 } });
await q.setContent(`<body style="margin:0;background:#333;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;font:12px sans-serif;color:#fff">` + keep.map(([n, i]) => `<div><img style="width:100%;display:block" src="data:image/jpeg;base64,${i.toString('base64')}">${n}</div>`).join(''));
await q.screenshot({ path: out, fullPage: true });
await b.close(); await server.close(); process.exit(0);
