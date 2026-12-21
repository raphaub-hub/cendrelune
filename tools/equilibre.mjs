// Fait jouer des parties automatiques pour vérifier l'équilibre : node tools/equilibre.mjs [parties] [armée du bas] [armée du haut]
// Armées : vivants, morts, horde. Sans précision : vivants contre morts.
// Chaque camp joue « comme un joueur correct » : il cherche la meilleure cible, profite de ses avantages, soigne, tient la place.
import { createServer } from 'vite';
const N = +(process.argv[2] ?? 300), ARM = [process.argv[3] ?? 'vivants', process.argv[4] ?? 'morts'], v = await createServer({ server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' }), r = await v.ssrLoadModule('/src/rules.ts'), u = await v.ssrLoadModule('/src/units.ts');
// obstacles approchés : l'ange, l'abbaye et les cimetières, symétriques
const walls = [{ x: 0, z: 0, r: 1.9 }]; for (const k of [1, -1]) { for (let i = 0; i < 7; i++) { const t = (i / 3 - 1) * 8.6; walls.push({ x: k * (-24 + Math.cos(0.5) * t), z: k * (6 - Math.sin(0.5) * t), r: 1.7 }); } for (const [x, z, q] of [[20, 11, 2.4], [25, 13, 1.2], [15, -14, 0.6], [18.4, -13, 0.6], [21.4, -13.6, 0.6], [24.4, -13.2, 0.6], [18, -17.4, 0.6], [21.2, -17.8, 0.6], [-13.2, 1.4, 1.4], [14, -18.6, 1.5]]) walls.push({ x: k * x, z: k * z, r: q }); }
const stat = {}, win = [0, 0, 0], pts = [0, 0], held = [0, 0], first = [0, 0]; let fights = 0, heals = 0, holds = 0, turns = 0; const powers = [0, 0, 0];
const K = (s, t) => ((stat[r.def(s).name] ??= { a: 0, tué: 0, perdu: 0, meurt: 0 }), stat[r.def(s).name]);
/** gain attendu d'une attaque, en points */
const worth = (g, s, t) => { const o = r.odds(g, s, t), hits = o.n * (7 - o.need) / 6, d = r.def(t), kill = Math.min(t.hp.reduce((a, b) => a + b, 0), hits * Math.min(d.hp, r.def(s).damage)) / d.hp * d.points; if (o.ranged) return kill; const back = Math.ceil(r.diceOf(t) * (t.hold ? 1 : 0.6)), need = Math.min(6, Math.max(2, 4 + r.def(s).armour - d.force - r.edge(t, s))), e = r.def(s); return kill - 0.7 * Math.min(s.hp.reduce((a, b) => a + b, 0), back * (7 - need) / 6 * Math.min(e.hp, d.damage)) / e.hp * e.points; };
for (let n = 0; n < N; n++) {
  const start = n % 2, g = r.newGame(walls, start, ARM); let guard = 0;
  while (g.over === undefined && guard++ < 12) {
    const order = { tir: 0, magie: 1, heros: 2, lourd: 3, troupe: 4 };
    // la Bénédiction, quand au moins deux alliés proches ont perdu des figurines
    const priest = g.squads.find(o => o.side === g.side && r.canPower(g, o) && o.kind === 'peste');
    if (priest && r.blessable(g, priest).filter(o => o.hp.reduce((a, b) => a + b, 0) < o.size * r.def(o).hp).length >= 2) { r.bless(g, priest); powers[0]++; }
    // le Cri de guerre, quand au moins deux alliés proches peuvent charger ce tour
    const chief = g.squads.find(o => o.side === g.side && r.canPower(g, o) && o.kind === 'chef');
    if (chief && r.blessable(g, chief).filter(o => !r.def(o).range && g.squads.some(f => f.side !== g.side && r.alive(f) && r.gap(o, f) <= r.reachOf(o) + r.def(o).move)).length >= 2) { r.roar(g, chief); powers[2]++; }
    for (const s of g.squads.filter(s => s.side === g.side).sort((a, b) => order[r.def(a).family] - order[r.def(b).family] + Math.random() * 2 - 1)) {
      if (!r.alive(s) || g.over !== undefined) continue;
      // l'Invocation, dès le deuxième tour
      if (s.kind === 'culte' && g.turn >= 2 && r.canPower(g, s) && r.summon(g, s)) { powers[1]++; continue; }
      const lack = o => (o.size * r.def(o).hp - o.hp.reduce((a, b) => a + b, 0)) / r.def(o).hp * r.def(o).points, sick = r.mendable(g, s).sort((a, b) => lack(b) - lack(a))[0], foes = g.squads.filter(o => o.side !== s.side && r.alive(o));
      // chaque place possible : rester, viser un ennemi, ou aller vers l'Ange
      const spots = [{ x: s.x, z: s.z, stay: true }, ...foes.map(f => { const l = r.gap(s, f), w = Math.hypot(f.x - s.x, f.z - s.z), keep = r.def(s).range ? r.def(s).range * 0.85 : 3, k = Math.max(0, Math.min(r.def(s).move, l - keep)) / w; return { x: s.x + (f.x - s.x) * k, z: s.z + (f.z - s.z) * k }; }), { x: 0, z: g.side ? -5 : 5 }];
      let best = null;
      for (const q of spots) { const p = q.stay ? { x: s.x, z: s.z } : r.settle(g, s, q.x, q.z, walls); if (!p) continue; const t = { ...s, ...p, moved: !q.stay }, near = foes.reduce((a, f) => Math.min(a, r.gap(t, f)), 99); let val = (Math.hypot(p.x, p.z) < 11 ? 9 : 0) - near * 0.25 + (r.covered(t) ? 3 : 0), aim = null; const reachable = r.targets(g, t); for (const f of foes) if (reachable.includes(f)) { const w = worth(g, t, f); if (w > 0 && (!aim || w > aim.w)) aim = { f, w }; } if (aim) val += aim.w; if (!best || val > best.val) best = { p, aim, val, stay: q.stay }; }
      if (sick && lack(sick) >= 24 && Math.min(lack(sick), 3 * r.def(sick).points / r.def(sick).hp) > (best?.aim?.w ?? 0)) { r.applyMend(g, s, sick, r.mend(s, sick).left); heals++; continue; }
      if (!best) continue;
      if (!best.stay) Object.assign(s, best.p, { moved: true });
      if (!best.aim) { if (r.canHold(s) && foes.some(f => r.gap(s, f) < 26)) { r.hold(s); holds++; } continue; }
      const f = best.aim.f, q = r.fight(g, s, f), k = K(s); k.a++; k.tué += (r.def(f).points) * (f.hp.length - q.left.length); k.perdu += r.def(s).points * (s.hp.length - q.backLeft.length); r.applyFight(g, s, f, q); fights++;
    }
    if (g.over === undefined) r.endTurn(g);
  }
  for (const s of g.squads) if (s.size && !r.alive(s)) K(s).meurt++; if (g.over < 2) first[g.over === start ? 0 : 1]++;
  win[g.over ?? 2]++; for (const k of [0, 1]) { pts[k] += r.points(g, k); held[k] += g.held[k]; } turns += g.turn;
}
const g = r.newGame([], 0, ARM), pc = x => Math.round(x / N * 100) + ' %';
for (const side of [0, 1]) console.log(ARM[side].padEnd(7), 'armée', g.squads.filter(s => s.side === side).reduce((a, s) => a + r.def(s).points * s.size, 0), '· victoires', pc(win[side]), '· points', Math.round(pts[side] / N), 'dont Ange', Math.round(held[side] / N));
console.log('celui qui commence gagne', pc(first[0]), '· par partie :', (fights / N).toFixed(1), 'combats,', (heals / N).toFixed(1), 'soins,', (holds / N).toFixed(1), 'positions tenues,', (turns / N).toFixed(1), 'tours · Bénédiction', pc(powers[0]), '· Invocation', pc(powers[1]), '· Cri de guerre', pc(powers[2]));
for (const [k, s] of Object.entries(stat)) console.log(k.padEnd(24), `${(s.a / N).toFixed(1)} attaques`, `· ${Math.round(s.tué / s.a || 0)} points pris, ${Math.round(s.perdu / s.a || 0)} perdus par attaque`, `· détruit dans ${pc(s.meurt)} des parties`);
// duels : points pris par attaque, de près ou de loin, selon la famille
const L = { f: 'attaquant → cible' }; console.log('\npoints pris en une attaque'.padEnd(25), g.squads.map(s => r.def(s).name.split(' ').pop().slice(0, 8).padStart(9)).join(''));
for (const a of g.squads) console.log(r.def(a).name.padEnd(24), g.squads.map(b => { if (a.side === b.side) return '·'.padStart(9); const A = { ...a, x: 0, z: 0 }, B = { ...b, x: 0, z: r.def(a).range ? 18 : 8 }, G = { ...g, squads: [A, B] }; let t = 0, l = 0; for (let i = 0; i < 300; i++) { const q = r.fight(G, A, B); t += (B.hp.reduce((x, y) => x + y, 0) - q.left.reduce((x, y) => x + y, 0)) / r.def(b).hp * r.def(b).points; l += (A.hp.reduce((x, y) => x + y, 0) - q.backLeft.reduce((x, y) => x + y, 0)) / r.def(a).hp * r.def(a).points; } return `${Math.round(t / 300)}/${Math.round(l / 300)}`.padStart(9); }).join(''));
await v.close(); process.exit(0);
