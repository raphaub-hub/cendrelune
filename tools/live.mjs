// Joue une attaque au doigt sur le site en ligne : node tools/live.mjs <url> <dossier captures>
import { chromium } from 'playwright-core';
const [,, url, out] = process.argv;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const log = []; let bytes = 0;
p.on('pageerror', e => log.push(e.message)); p.on('console', m => { if (m.type() === 'error') log.push(m.text().slice(0, 200)); });
p.on('response', async r => { if (r.status() >= 400) log.push(r.status() + ' ' + r.url()); bytes += +(r.headers()['content-length'] ?? 0); });
await p.goto(url + '?mesure'); await p.waitForSelector('#start:not([disabled])', { timeout: 40000 });
console.log('chargé,', (bytes / 1e6).toFixed(1), 'Mo');
await p.tap('#start'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '/live1.png' });
// cherche une figurine en touchant là où elles se trouvent à l'écran
let ok = false;
for (const [x, y] of [[168, 500], [170, 510], [160, 490], [93, 535], [265, 522], [220, 575]]) { await p.touchscreen.tap(x, y); await p.waitForTimeout(900); if (await p.isVisible('#card')) { ok = true; break; } if (await p.isVisible('#back')) { await p.tap('#back'); await p.waitForTimeout(1500); } }
console.log('figurine choisie au doigt :', ok, await p.textContent('#card h2'));
await p.tap('.pots button:nth-child(5)'); await p.waitForTimeout(1200); await p.screenshot({ path: out + '/live2.png' });
await p.tap('#attack'); await p.waitForTimeout(2200); await p.screenshot({ path: out + '/live3.png' });
for (const [x, y] of [[210, 325], [140, 337], [185, 273], [270, 338], [110, 290], [280, 275]]) { await p.touchscreen.tap(x, y); await p.waitForTimeout(400); if ((await p.evaluate(() => window.mesure().etat)) === 'film') break; }
console.log('attaque lancée au doigt :', (await p.evaluate(() => window.mesure().etat)) === 'film');
await p.waitForFunction(() => window.mesure().etat === 'table', null, { timeout: 25000 }); await p.waitForTimeout(700);
console.log('retour à la table ; erreurs :', log.length ? log.join(' | ') : 'aucune'); await b.close();
