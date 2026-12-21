// Partie à deux téléphones, simulée par deux pages du même navigateur : node tools/duo.mjs [dossier captures] [url]
// Sans url, les pages se parlent sans réseau ; avec l'url du site, par la vraie liaison internet.
// Vérifie que les coups passent d'un côté à l'autre et que les deux parties restent identiques.
import { chromium } from 'playwright-core'; import { preview } from 'vite';
const [,, out, site] = process.argv, port = 4800 + Math.floor(Math.random() * 90), server = site ? null : await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const room = String(Math.floor(Math.random() * 10000)).padStart(4, '0'), log = [], ok = (n, v) => { console.log(v ? 'OK   ' : 'ÉCHEC', n); if (!v) fails++; };
let fails = 0;
// sans réseau, les deux pages partagent un contexte (pour se parler) ; par internet, chacune a le sien, comme deux téléphones
const phone = () => b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }), ctx = await phone();
const open = async name => {
  const p = await (site ? await phone() : ctx).newPage();
  // ARMEES=horde,morts : les armées que choisit l'hôte (l'invité reçoit les siennes)
  if (process.env.ARMEES && name === 'hôte') await p.addInitScript(a => localStorage.setItem('cendrelune-armees', JSON.stringify(a.split(','))), process.env.ARMEES);
  p.on('pageerror', e => log.push(name + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') log.push(name + ' ' + m.text().slice(0, 200)); });
  await p.goto(site ? `${site}?mesure` : `http://localhost:${port}/?mesure&local=${room}`); await p.waitForSelector('#start:not([disabled])', { timeout: 60000 });
  return p;
};
const A = await open('hôte'), B = await open('invité');
const J = (p, f, a) => p.evaluate(f, a);
const game = p => J(p, () => { const g = window.jeu.game; return JSON.stringify({ t: g.turn, s: g.side, o: g.over ?? null, h: g.held, q: g.squads.map(s => [s.x.toFixed(3), s.z.toFixed(3), s.hp.join('.'), s.moved, s.acted, !!s.hold]), u: g.used }); });
/** attend que les deux pages aient fini leurs scènes et vidé ce qu'elles ont reçu ; les scènes passent en accéléré */
const settle = async (ms = 40000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    let calm = true;
    for (const p of [A, B]) {
      const r = await J(p, () => ({ s: window.jeu.state, n: window.jeu.inbox }));
      if (r.s === 'film') { calm = false; await p.evaluate(() => document.querySelector('#skip')?.click()); }
      if (r.n) calm = false;
    }
    if (calm) { await A.waitForTimeout(600); if ((await J(A, () => window.jeu.state)) === 'play' && (await J(B, () => window.jeu.state)) === 'play' && !(await J(A, () => window.jeu.inbox)) && !(await J(B, () => window.jeu.inbox))) return true; }
    await A.waitForTimeout(250);
  }
  return false;
};
const same = async n => ok(n, (await game(A)) === (await game(B)));

// l'accueil : l'un crée, l'autre rejoint avec le code
await A.tap('#duo'); await A.tap('#host'); await A.waitForSelector('#codeBox:not([hidden])');
const code = await A.textContent('#code'); ok('code de partie affiché : ' + code, /^\d{4}$/.test(code));
if (out) await A.screenshot({ path: `${out}/duo1.png` });
await B.tap('#duo'); await B.fill('#joinCode', code); await B.tap('#join');
await B.waitForFunction(() => window.jeu.state === 'play', null, { timeout: 15000 }); await A.waitForFunction(() => window.jeu.state === 'play', null, { timeout: 15000 });
ok('les deux sont à la table', true);
ok('mêmes armées des deux côtés : ' + (await J(A, () => window.jeu.game.armies.join(' contre '))), (await J(A, () => window.jeu.game.armies.join())) === (await J(B, () => window.jeu.game.armies.join())) && (!process.env.ARMEES || (await J(B, () => window.jeu.game.armies.join())) === process.env.ARMEES));
ok('camps : hôte en bas, invité en haut', (await J(A, () => window.jeu.net.side)) === 0 && (await J(B, () => window.jeu.net.side)) === 1);
await settle(); await same('même partie au départ');
const side = await J(A, () => window.jeu.game.side), [me, you] = side ? [B, A] : [A, B];
ok('celui qui attend ne voit pas les boutons', await J(you, () => document.body.classList.contains('wait') && getComputedStyle(document.querySelector('#acts')).visibility === 'hidden'));
ok('celui qui joue les voit', await J(me, () => !document.body.classList.contains('wait')));
// un appui chez celui qui attend ne fait rien
await J(you, () => document.querySelector('#end').click()); await you.waitForTimeout(300); ok('fin du tour refusée à celui qui attend', (await J(you, () => window.jeu.game.side)) === side);

// déplacement
const mover = await J(me, s => window.jeu.game.squads.find(q => q.side === s && q.size > 1).id, side);
const from = await J(me, i => ({ ...window.jeu.game.squads[i] }), mover);
await J(me, ([i, x, z]) => { const j = window.jeu; j.select(i); j.propose(i, x, z); j.moveTo(i); }, [mover, from.x + 3, from.z + (side ? 8 : -8)]);
ok('le déplacement se termine des deux côtés', await settle());
await same('même place après le déplacement');
ok('la figurine a bougé chez l’adversaire', (await J(you, i => window.jeu.game.squads[i].moved, mover)));
if (out) await you.screenshot({ path: `${out}/duo2.png` });

// attaque : on rapproche une cible des deux côtés à l'identique, puis le joueur attaque
const foe = await J(me, s => window.jeu.game.squads.find(q => q.side !== s && q.size > 1).id, side);
const at = await J(me, i => { const s = window.jeu.game.squads[i]; return { x: s.x, z: s.z + (s.side ? 7 : -7) }; }, mover);
for (const p of [A, B]) await J(p, ([i, x, z]) => { window.jeu.set(i, { x, z, spots: undefined }); }, [foe, at.x, at.z]);
await same('cible placée pareil des deux côtés');
const before = await J(me, i => window.jeu.game.squads[i].hp.length, foe);
await J(me, ([i, j]) => { window.jeu.attack(i, j); }, [mover, foe]);
ok('l’attaque se termine des deux côtés', await settle());
await same('mêmes pertes des deux côtés');
console.log('      pertes :', before, '→', await J(you, i => window.jeu.game.squads[i].hp.length, foe));
if (out) await you.screenshot({ path: `${out}/duo3.png` });

// fin du tour : la main passe
await J(me, () => window.jeu.wholeTable()); await me.tap('#end');
ok('la fin du tour passe d’un téléphone à l’autre', await settle());
ok('la main a changé des deux côtés', (await J(A, () => window.jeu.game.side)) === 1 - side && (await J(B, () => window.jeu.game.side)) === 1 - side);
ok('les boutons changent de téléphone', await J(me, () => document.body.classList.contains('wait')) && !(await J(you, () => document.body.classList.contains('wait'))));
await same('même partie après la fin du tour');
// l'autre joue à son tour : tenir ou finir son tour
await you.tap('#end'); ok('retour de la main', await settle()); await same('même partie au tour suivant');
// le grand pouvoir de l'armée qui joue passe d'un téléphone à l'autre
{ const turn = await J(A, () => window.jeu.game.side), [P, Q] = turn === side ? [me, you] : [you, me], id = await J(A, t => window.jeu.game.squads.find(s => s.side === t && ['peste', 'culte', 'chef'].includes(s.kind)).id, turn), kind = await J(A, i => window.jeu.game.squads[i].kind, id);
  if (kind === 'peste') for (const p of [A, B]) await J(p, () => { const j = window.jeu, g = j.game.squads[2]; j.set(2, { hp: [2, 1, 2] }); j.set(4, { x: g.x + 4, z: g.z + 7, spots: undefined }); });
  await J(P, i => { void window.jeu.power(i); }, id);
  ok(`${{ culte: 'Invocation', peste: 'Bénédiction', chef: 'Cri de guerre' }[kind]} joué des deux côtés`, await settle()); await same('même partie après le grand pouvoir');
  ok('pouvoir marqué utilisé chez l’adversaire', await J(Q, s => window.jeu.game.used[s], turn));
}
// un téléphone recharge la page par erreur, puis reprend la partie
for (const [p, n] of [[B, 'invité'], [A, 'hôte']]) {
  p.once('dialog', d => void d.accept());
  await p.reload(); await p.waitForSelector('#start:not([disabled])', { timeout: 60000 });
  ok(`${n} : bouton « ${await p.textContent('#resume')} »`, await p.isVisible('#resume'));
  await p.tap('#resume');
  ok(`${n} : de retour dans la partie`, await settle()); await same(`${n} : même partie après la reprise`);
}
{ const turn = await J(A, () => window.jeu.game.side), P = turn ? B : A; await J(P, () => window.jeu.wholeTable()); await P.tap('#end');
  ok('la liaison marche encore : fin du tour', await settle()); await same('même partie après tout cela'); }
console.log('      tour', await J(A, () => window.jeu.game.turn), '· à', await J(A, () => window.jeu.game.armies[window.jeu.game.side]));
if (out) await me.screenshot({ path: `${out}/duo4.png` });
console.log('erreurs :', log.length ? log.join('\n') : 'aucune');
await b.close(); await server?.close();
process.exit(fails || log.length ? 1 : 0);
