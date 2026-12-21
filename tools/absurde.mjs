// Cherche les absurdités : des parties au hasard, et après chaque action on vérifie que la table reste possible.
// node tools/absurde.mjs [parties] — figurines dans un mur ou l'une dans l'autre, hors de la table, vies impossibles,
// déplacement trop long, attaquant qui n'est pas au contact après une mêlée, partie qui ne finit pas…
import { createServer } from 'vite';
const N = +(process.argv[2] ?? 150), v = await createServer({ server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' }), r = await v.ssrLoadModule('/src/rules.ts'), u = await v.ssrLoadModule('/src/units.ts');
// mêmes obstacles approchés que tools/equilibre.mjs
const walls = [{ x: 0, z: 0, r: 1.9 }]; for (const k of [1, -1]) { for (let i = 0; i < 7; i++) { const t = (i / 3 - 1) * 8.6; walls.push({ x: k * (-24 + Math.cos(0.5) * t), z: k * (6 - Math.sin(0.5) * t), r: 1.7 }); } for (const [x, z, q] of [[20, 11, 2.4], [25, 13, 1.2], [15, -14, 0.6], [18.4, -13, 0.6], [21.4, -13.6, 0.6], [24.4, -13.2, 0.6], [18, -17.4, 0.6], [21.2, -17.8, 0.6], [-13.2, 1.4, 1.4], [14, -18.6, 1.5]]) walls.push({ x: k * x, z: k * z, r: q }); }
const seen = new Map(), note = (what, where) => { const n = seen.get(what) ?? { n: 0, where }; n.n++; seen.set(what, n); };
const E = 0.02, figs = s => s.hp.map((_, i) => r.place(s, i));
function check(g, where) {
  const live = g.squads.filter(r.alive);
  for (const s of g.squads) {
    const d = r.def(s);
    if (s.hp.length > s.size) note('plus de figurines que la taille de l’escouade', where);
    if (s.hp.some(h => !Number.isInteger(h) || h < 1 || h > d.hp)) note('points de vie impossibles', where);
    if (r.alive(s) && s.spots && s.spots.length !== s.hp.length) note('places de figurines périmées (nombre différent)', where);
  }
  for (const s of live) {
    const p = figs(s);
    for (const q of p) {
      if (Math.abs(q.x) > r.BOARD.w / 2 || Math.abs(q.z) > r.BOARD.d / 2) note('figurine hors de la table', where);
      if (walls.some(w => Math.hypot(q.x - w.x, q.z - w.z) < w.r + 0.55 - E)) note('figurine dans le décor', where);
    }
    p.forEach((q, i) => p.forEach((o, j) => { if (j > i && Math.hypot(q.x - o.x, q.z - o.z) < 1.95 - E) note('deux figurines d’une escouade l’une dans l’autre', where); }));
    for (const o of live) if (o.id > s.id) for (const q of p) for (const w of figs(o)) if (Math.hypot(q.x - w.x, q.z - w.z) < 2.6 - E) note('figurines de deux escouades l’une dans l’autre', where);
    for (const t of r.targets(g, s)) if (r.gap(s, t) > r.reachOf(s) + E) note('cible hors de portée proposée', where);
  }
}
const rnd = (a, b) => a + Math.random() * (b - a);
let actions = 0, games = 0, longest = 0;
for (let n = 0; n < N; n++) {
  // deux armées différentes au hasard, pour essayer tous les affrontements
  const ids = [...u.ARMY_IDS].sort(() => Math.random() - 0.5), g = r.newGame(walls, n % 2, [ids[0], ids[1]]); check(g, 'début de partie'); let turns = 0;
  if (g.squads.some(s => u.UNITS[s.kind].army !== g.armies[s.side])) note('une escouade dans la mauvaise armée', 'début de partie');
  while (g.over === undefined) {
    if (++turns > 2 * r.TURNS + 1) { note('la partie ne finit pas', 'fin'); break; }
    if (g.rage?.length && g.squads.some(o => g.rage.includes(o.id) && o.side !== g.side)) note('la rage dure au tour adverse', 'Cri de guerre');
    for (const s of g.squads.filter(s => s.side === g.side)) {
      if (!r.alive(s) || g.over !== undefined) continue;
      // un déplacement au hasard dans le cercle, comme au doigt
      if (Math.random() < 0.8) {
        const a = rnd(0, 6.283), l = rnd(1, r.def(s).move + r.ahead(s.hp.length)), k = Math.max(0, l - r.ahead(s.hp.length)) / l, x = s.x + Math.sin(a) * l * k, z = s.z + Math.cos(a) * l * k;
        const to = r.settle(g, s, x, z, walls);
        if (to && Math.hypot(to.x - s.x, to.z - s.z) >= 0.6) {
          if (Math.hypot(to.x - s.x, to.z - s.z) > r.def(s).move + 0.06) note('déplacement plus long que permis', 'déplacement');
          Object.assign(s, to, { moved: true }); actions++; check(g, 'après un déplacement');
        }
      }
      if (r.canPower(g, s) && Math.random() < 0.3) {
        if (s.kind === 'culte') { const q = r.summon(g, s); if (q && (q.hp.length !== r.SUMMONED || q.size !== r.SUMMONED)) note('compagnie invoquée incomplète', 'Invocation'); }
        else if (s.kind === 'chef') { const near = r.roar(g, s); if (near.some(o => o.side !== s.side)) note('le Cri de guerre enrage un ennemi', 'Cri de guerre'); }
        else r.bless(g, s);
        if (r.canPower(g, s)) note('grand pouvoir utilisable deux fois', 'pouvoir');
        actions++; check(g, 'après un grand pouvoir'); continue;
      }
      const foes = r.targets(g, s), sick = r.mendable(g, s), pick = Math.random();
      if (sick.length && pick < 0.5) { const t = sick[0]; r.applyMend(g, s, t, r.mend(s, t).left); actions++; check(g, 'après un soin'); }
      else if (foes.length && pick < 0.85) {
        const t = foes[Math.floor(Math.random() * foes.length)], q = r.fight(g, s, t), was = { x: s.x, z: s.z }, l = Math.hypot(t.x - s.x, t.z - s.z);
        r.applyFight(g, s, t, q); actions++; check(g, q.f.ranged ? 'après un tir' : 'après une mêlée');
        if (!q.f.ranged && r.alive(s) && r.alive(t) && r.gap(s, t) > 2 + E) note('après une mêlée, l’attaquant n’est plus au contact', 'mêlée');
        if (!q.f.ranged && Math.hypot(s.x - was.x, s.z - was.z) > l + 1) note('l’attaquant saute plus loin que sa cible', 'mêlée');
        if (q.f.ranged && (s.x !== was.x || s.z !== was.z)) note('le tireur bouge en tirant', 'tir');
      } else if (r.canHold(s) && pick < 0.95) { r.hold(s); actions++; }
    }
    if (g.over === undefined) { const before = g.held.slice(); r.endTurn(g); if (g.held.some((h, i) => h < before[i])) note('points de l’Ange perdus', 'fin du tour'); check(g, 'début de tour'); }
  }
  games++; longest = Math.max(longest, g.turn);
  if (g.over === undefined) note('partie sans vainqueur', 'fin');
}
console.log(`${games} parties, ${actions} actions, tour le plus tardif ${longest}`);
if (!seen.size) console.log('aucune absurdité trouvée');
for (const [k, { n, where }] of [...seen].sort((a, b) => b[1].n - a[1].n)) console.log(`${String(n).padStart(6)} × ${k}  (par exemple ${where})`);
await v.close(); process.exit(seen.size ? 1 : 0);
