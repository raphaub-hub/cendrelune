// Mesure en temps réel avec un seul navigateur : fluidité, mémoire, perte du contexte 3D. node tools/realtime.mjs [secondes] [onglets]
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const secs = +(process.argv[2] ?? 40), tabs = +(process.argv[3] ?? 1), port = 4900 + Math.floor(Math.random() * 90);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
await Promise.all(Array.from({ length: tabs }, async (_, n) => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const log = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.text().slice(0, 200)); }); p.on('pageerror', e => log.push(e.message));
  await p.goto(`http://localhost:${port}/?mesure`); await p.waitForSelector('#start:not([disabled])', { timeout: 30000 }); await p.click('#start');
  await p.evaluate(() => { window.f = []; let l = performance.now(); const k = t => { window.f.push(t - l); l = t; requestAnimationFrame(k); }; requestAnimationFrame(k); });
  const pairs = [[0, 4], [2, 5], [6, 1], [1, 7]]; const end = Date.now() + secs * 1000; let i = 0;
  while (Date.now() < end) {
    const st = await p.evaluate(() => ({ ...window.mesure(), f: window.f.splice(0) }));
    const s = st.f.sort((a, b) => a - b), med = s[s.length >> 1] ?? 0;
    console.log(`[${n}] ${st.etat.padEnd(6)} ${med ? (1000 / med).toFixed(0) : '-'} img/s (pire ${s.at(-1)?.toFixed(0)} ms) finesse ${st.qualite.toFixed(2)} géo ${st.geometries} tex ${st.textures}${st.perdu ? ' 3D PERDUE' : ''}`);
    if (st.perdu) break;
    if (st.etat === 'table') { if (i % 4 === 0 && i) await p.evaluate(() => window.remettre()); const [a, t] = pairs[i++ % 4]; await p.evaluate(([a, t]) => window.jouer(a, t), [a, t]); }
    await p.waitForTimeout(4000);
  }
  console.log(`[${n}]`, log.length ? [...new Set(log)].join(' | ') : 'aucune erreur'); await b.close();
}));
await server.close(); process.exit(0);
