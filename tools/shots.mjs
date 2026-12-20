// Captures de contrôle : node tools/shots.mjs <dossier> [portrait|paysage] [scène]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
const [,, out, shape = 'portrait', scene = 'table'] = process.argv;
const port = 4300 + Math.floor(Math.random() * 600);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const size = shape === 'portrait' ? { width: 390, height: 844 } : { width: 844, height: 390 };
const p = await b.newPage({ viewport: size, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
const bad = [];
p.on('console', m => { if (['error', 'warning'].includes(m.type())) bad.push(m.text().slice(0, 600)); });
p.on('pageerror', e => bad.push('PAGE ' + e.message));
await p.goto(`http://localhost:${port}/?test`);
await p.waitForFunction(() => window.jeu, null, { timeout: 40000 }).catch(() => bad.push('jeu non démarré'));
let n = 0;
const snap = async name => p.screenshot({ path: `${out}/${shape.slice(0, 2)}_${scene}_${String(n++).padStart(2, '0')}${name ? '_' + name : ''}.png` });
const step = s => p.evaluate(s => window.jeu.step(s), s);
if (!bad.length || await p.evaluate(() => !!window.jeu)) {
  console.log(await p.evaluate(() => { const g = window.jeu.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; }));
  if (scene === 'table') {
    await step(0.5); await snap('intro');
    await p.click('#start'); await p.waitForTimeout(700); await step(3); await snap('table');
    for (const i of [0, 4]) { await p.evaluate(i => window.jeu.select(window.jeu.minis[i]), i); await step(2); await snap('unite'); }
    await p.evaluate(() => window.jeu.chooseTarget()); await step(2); await snap('cible');
  } else {
    const [a, t, ...roll] = scene.split('-').map(Number); // ex. 0-4-5-5-6
    await p.click('#start'); await p.waitForTimeout(700);
    await p.evaluate(([a, t, roll]) => { const j = window.jeu; j.select(j.minis[a]); j.chooseTarget(); void j.fight(j.minis[t], roll); }, [a, t, roll]);
    for (let i = 0; i < 44; i++) { await step(0.25); await p.waitForTimeout(60); await snap(); if (await p.evaluate(() => window.jeu.state) !== 'film') break; }
  }
  console.log(JSON.stringify(await p.evaluate(() => { const r = window.jeu.renderer; r.info.autoReset = false; r.info.reset(); return window.jeu.step(0.03).then(() => ({ calls: r.info.render.calls, tris: r.info.render.triangles })); })));
}
console.log(bad.length ? [...new Set(bad)].join('\n') : 'aucune erreur');
await b.close(); await server.close(); process.exit(0);
