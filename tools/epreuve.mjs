// Joue des dizaines de combats au hasard, en accéléré, pour vérifier qu'aucune scène ne se bloque : node tools/epreuve.mjs [secondes]
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const limit = +(process.argv[2] ?? 60) * 1000, port = 4200 + Math.floor(Math.random() * 90), server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 200, height: 420 } }), bad = [];
p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error') bad.push(m.text().slice(0, 300)); });
if (process.env.ARMEES) await p.addInitScript(a => localStorage.setItem('cendrelune-armees', JSON.stringify(a.split(','))), process.env.ARMEES);
await p.goto(`http://localhost:${port}/?test`); await p.waitForFunction(() => window.jeu, null, { timeout: 45000 }); await p.click('#start'); await p.waitForTimeout(400);
const t0 = Date.now(), seen = {}, time = {}; let n = 0, stuck = 0;
while (Date.now() - t0 < limit && !stuck) {
  const r = await p.evaluate(async n => {
    const j = window.jeu; j.begin(); await j.step(0.1);
    const g = j.game, R = k => Math.floor(Math.random() * k), on = g.squads.filter(s => s.size), a = on[n % on.length], foes = on.filter(s => s.side !== a.side), t = foes[(Math.floor(n / on.length) + n) % foes.length]; g.side = a.side;
    for (const s of [a, t]) { const u = s.size === 1 ? 1 + R(s.hp[0]) : 0; s.hp = s.size === 1 ? [u] : Array(1 + R(s.size)).fill(0).map(() => 1 + R(s.hp[0])); }
    const heal = ['peste', 'culte', 'chaman'].includes(a.kind), ally = on.find(s => s.side === a.side && s.id !== a.id && s.size > 4);
    j.set(a.id, { x: 0, z: 12 }); j.set(t.id, { x: 2, z: heal || Math.random() < 0.5 ? -4 : 5 }); t.hold = Math.random() < 0.3;
    const name = heal && n % 3 === 0 ? a.kind + ' soigne' : `${a.kind} ${a.hp.length} → ${t.kind} ${t.hp.length}`;
    if (heal && n % 3 === 0) { ally.hp = [1, 1]; j.set(ally.id, { x: 3, z: 20 }); void j.care(a.id, ally.id); } else void j.attack(a.id, t.id);
    let s = 0; while (j.state === 'film' && s < 45) { await j.step(0.5); s += 0.5; }
    const flying = j.state === 'film'; await j.step(2); return { name, s, kind: a.kind, flying };
  }, n++);
  (time[r.kind] ??= []).push(r.s); if (r.flying) { stuck++; console.log('BLOQUÉ', r.name); }
}
console.log(`${n} combats`, stuck ? 'ÉCHEC' : 'OK', '· durée moyenne avec les dés :', Object.entries(time).map(([k, l]) => `${k} ${(l.reduce((a, c) => a + c, 0) / l.length).toFixed(0)} s (max ${Math.max(...l)})`).join(', ')); console.log('erreurs :', bad.length ? [...new Set(bad)].join(' | ') : 'aucune');
await b.close(); await server.close(); process.exit(stuck || bad.length ? 1 : 0);
