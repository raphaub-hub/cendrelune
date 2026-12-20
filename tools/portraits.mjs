// Une image rapprochée de figurines choisies, et la page de crédits : node tools/portraits.mjs <sortie.png> <n°,n°...>
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const [,, out, ids] = process.argv, port = 4700 + Math.floor(Math.random() * 90), server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.2, isMobile: true, hasTouch: true }), bad = [], im = [];
p.on('console', m => { if (['error', 'warning'].includes(m.type())) bad.push(m.text().slice(0, 300)); }); p.on('pageerror', e => bad.push(e.message));
await p.goto(`http://localhost:${port}/?test`); await p.waitForFunction(() => window.jeu, null, { timeout: 40000 });
await p.click('#showCredits'); await p.waitForTimeout(200); im.push(await p.screenshot()); await p.click('#credits .main'); await p.click('#start'); await p.waitForTimeout(700);
for (const i of ids.split(',')) { await p.evaluate(i => { window.jeu.select(window.jeu.minis[i]); return window.jeu.step(1.6); }, +i); await p.waitForTimeout(400); im.push(await p.screenshot(process.env.CROP ? { clip: { x: 60, y: 250, width: 270, height: 260 } } : {})); }
const q = await b.newPage({ viewport: { width: 1560, height: 800 } }); await q.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(6,1fr);gap:4px;background:#333">' + im.map(i => `<img style="width:100%" src="data:image/png;base64,${i.toString('base64')}">`).join('')); await q.screenshot({ path: out, fullPage: true });
console.log(bad.length ? [...new Set(bad)].join('\n') : 'aucune erreur'); await b.close(); await server.close(); process.exit(0);
