// Fait jouer des parties automatiques pour vérifier l'équilibre des armées : node tools/equilibre.mjs [parties]
import { createServer } from 'vite';
const N = +(process.argv[2] ?? 300), v = await createServer({ server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' }), r = await v.ssrLoadModule('/src/rules.ts'), win = [0, 0, 0], pts = [0, 0], stat = {}; let acts = 0, fights = 0, turns = 0, heals = 0, given = 0;
for (let n = 0; n < N; n++) {
  const g = r.newGame([]); g.side = n % 2; const first = g.side; let guard = 0;
  while (g.over === undefined && guard++ < 12) {
    for (const s of g.squads.filter(s => s.side === g.side).sort(() => Math.random() - 0.5)) {
      if (!r.alive(s) || g.over !== undefined) continue;
      const foes = g.squads.filter(o => o.side !== s.side && r.alive(o)).sort((a, b) => r.gap(s, a) - r.gap(s, b)); if (!foes.length) break;
      const sick = r.mendable(g, s).sort((a, b) => (b.size - b.hp.length) * r.def(b).points - (a.size - a.hp.length) * r.def(a).points)[0];
      if (sick && (sick.size - sick.hp.length) * r.def(sick).points + sick.hp.length >= 24) { const h = r.mend(s, sick); sick.hp = h.left; s.moved = s.acted = true; heals++; given += h.m.raised; continue; }
      let t = r.targets(g, s);
      if (!t.length) { const f = foes[0], p = r.settle(g, s, f.x, f.z, []); if (p) { Object.assign(s, p, { moved: true }); acts++; } t = r.targets(g, s); }
      if (t.length) { const f = t[Math.floor(Math.random() * t.length)], q = r.fight(s, f, Math.random), k = (stat[r.def(s).name] ??= [0, 0, 0]); k[0]++; k[1] += (f.hp.length - q.left.length); k[2] += s.hp.length - q.backLeft.length; f.hp = q.left; s.hp = q.backLeft; s.moved = s.acted = true; fights++; r.checkOver(g); }
    }
    if (g.over === undefined) r.endTurn(g);
  }
  win[g.over ?? 2]++; pts[0] += r.points(g, 0); pts[1] += r.points(g, 1); turns += g.turn;
}
const g = r.newGame([]); for (const side of [0, 1]) console.log(['vivants', 'morts'][side], 'armée', g.squads.filter(s => s.side === side).reduce((a, s) => a + r.def(s).points * s.size, 0), 'points · victoires', Math.round(win[side] / N * 100) + ' %', '· points marqués', Math.round(pts[side] / N));
console.log('par partie :', (acts / N).toFixed(1), 'marches,', (fights / N).toFixed(1), 'combats,', (heals / N).toFixed(1), 'soins (', (given / N).toFixed(1), 'relevés ),', (turns / N).toFixed(1), 'tours'); console.log(Object.entries(stat).map(([k, [a, b, c]]) => `${k} : ${(a / N).toFixed(1)} attaques, ${(b / a).toFixed(1)} tués, ${(c / a).toFixed(1)} perdus`).join('\n'));
await v.close(); process.exit(0);
