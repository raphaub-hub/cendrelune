// Fabrique public/sons.bin : découpe, nettoie et compresse les bruitages libres (tous CC0, OpenGameArt).
// node tools/sons.mjs <dossier des sources> <dossier contenant @breezystack/lamejs>
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [,, root, lame] = process.argv, RATE = 32000;
const { Mp3Encoder } = await import(pathToFileURL(path.join(lame, 'node_modules/@breezystack/lamejs/dist/lamejs.js')).href).then(m => m.Mp3Encoder ? m : m.default);
const files = fs.readdirSync(root, { recursive: true }).map(String).map(f => f.replace(/\\/g, '/')).filter(f => !f.includes('__MACOSX'));
const find = s => s[0] === '~' ? s : files.find(f => f.endsWith(s)) ?? files.find(f => f.includes(s)) ?? (() => { throw new Error('son introuvable : ' + s); })();
const n = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i)), G = 'grunts.wav';
const PAS = files.filter(f => /Walking_on_snow_covered_gravel_and.*\.flac$/.test(f)).filter((_, i) => [0, 1, 4, 6, 7].includes(i));
// nom : variantes ; une variante = couches superposées [fichier, début, durée, volume, réglages]
const R = {
  // lames : un « cling » franc, souvent doublé d'un deuxième choc qui glisse
  epee: [[['sword_clash.10.ogg'], ['sword-clash-02.wav', 0, 0, 0.7, { at: 0.17 }]], [['sword_clash.1.ogg'], ['sword-clash-03.wav', 0, 0, 0.5, { at: 0.05 }]], [['sword_clash.9.ogg'], ['sword-clash-01.wav', 0, 0, 0.6, { at: 0.2 }]], [['sword-clash-02.wav'], ['sword_clash.7.ogg', 0, 0, 0.8, { at: 0.15 }]], [['sword-clash-04.wav'], ['sword.5.ogg', 0, 0, 0.6, { at: 0.04 }]], [['sword_clash.7.ogg'], ['sword-clash-05.wav', 0, 0, 0.6, { at: 0.1 }]], [['sword_clash.10.ogg', 0, 0, 1, { rate: 1.12 }]], [['sword_clash.1.ogg', 0, 0, 1, { rate: 1.1 }], ['sword_clash.9.ogg', 0, 0, 0.7, { at: 0.22 }]]],
  bouclier: [[0.62, '02', '04'], [9.84, '03', '02'], [9.16, '07', '05'], [8.58, '08', '01'], [3.6, '03', '04']].map(([a, w, m]) => [['Axe Blade on Haft', a, 0.35], [`wood_hit_${w}.ogg`, 0, 0, 0.9], [`metal_hit_${m}.ogg`, 0, 0.3, 0.35], ['punch_medium_001', 0, 0.3, 0.6]]),
  degaine: [[['Seax Draw Fast', 0.46, 0.5], ['Seax Draw Fast', 2.24, 0.45, 0.7, { at: 0.12 }], ['Seax Draw Fast', 3.64, 0.45, 0.6, { at: 0.2 }]]],
  touche: n(0, 4, i => [[`punch_heavy_00${i}`], [['armor-light.wav', 'chainmail2.wav', 'chainmail1.wav', 'armor-light.wav', 'chainmail2.wav'][i], 0, 0.4, 0.4], [`blade_0${(i % 3) + 1}.ogg`, 0, 0.3, 0.35]]),
  souffle: [['battle/swing.wav'], ['battle/swing2.wav'], ['battle/swing3.wav'], ['swish-3.wav'], ['swish-7.wav'], ['swish-9.wav']].map(x => [x]),
  homme: [[['ogg/hit1.ogg', 0, 0, 1, { rate: 0.94 }]], [['ogg/hit2.ogg']], [['ogg/hit3.ogg']], [['ogg/hit5.ogg']], [[G, 31.5, 1, 1, { rate: 0.95 }]], [['1yell16.wav', 0, 0.9, 1, { rate: 0.85 }]]],
  mort: [[[G, 47.38, 1.35, 1, { rate: 0.95 }]], [[G, 17.42, 1, 1, { rate: 0.88 }]], [['yelling sounds/yell11.wav', 0, 1.7, 1, { rate: 0.92, out: 0.4 }]], [['3yell6.wav', 0, 1.7, 1, { rate: 0.85, out: 0.4 }]], [['2yell5.wav', 0, 1.6, 1, { rate: 0.85, out: 0.4 }]], [[G, 35.96, 1.25, 1, { rate: 0.85 }]]],
  rale: [[[G, 10.26, 1.7, 1, { rate: 0.85, out: 0.3 }]], [[G, 10.5, 1.3, 1, { rate: 0.72, out: 0.4 }]], [[G, 14.44, 1.5, 1, { rate: 0.68, out: 0.4 }]]],
  chute: [[['punch_heavy_002'], ['armor-light.wav', 0, 0.6, 0.6, { at: 0.03 }]], [['punch_heavy_003'], ['chainmail1.wav', 0, 0.6, 0.6, { at: 0.04 }]]],
  os: n(0, 2, v => n(0, 7, k => [`rattle/${(k * 3 + v) % 10}.ogg`, 0, 0.15, 1 - k * 0.07, { at: k * 0.055 + ((k * 7 + v * 3) % 5) * 0.012 }])),
  pas: PAS.map(f => [[f, 0, 0.44]]),
  de: [['wood_hit_01.ogg'], ['wood_hit_06.ogg'], ['wood_hit_02.ogg'], ['wood-small.wav']].map(x => [x]),
  choix: [[['cloth-heavy.wav'], ['metal-small3.wav', 0, 0.3, 0.35]]],
  arbalete: [[['Bow.wav'], ['wood_slam_01.ogg', 0, 0.2, 0.5]], [['Bow.wav', 0, 0, 1, { rate: 1.1 }], ['wood_hammer_01.ogg', 0, 0.2, 0.4]]],
  // le trait qui file : un vrai souffle de flèche ralenti, et un sifflement qui descend en passant
  file: [[2900, 900, 0.5], [3400, 1000, 0.42], [2500, 800, 0.58]].map(([a, b, d], i) => [[`~${a},${b},${d}`], [['swish_3.wav', 'swish_2.wav', 'swish_3.wav'][i], 0, 0, 0.9, { rate: [0.6, 0.4, 0.5][i], at: 0.08 }]]),
  carreau: [[['wood_hit_03.ogg'], ['punch_medium_000', 0, 0.3, 0.7]], [['wood_hit_02.ogg'], ['punch_medium_003', 0, 0.3, 0.7]]],
  charge: [[['Wind Spell Impact 4', 0.35, 2.4], ['spell_fire_03.ogg', 0, 1.6, 0.35, { at: 0.5 }]]],
  ames: [[['shade6.wav', 0, 0, 1, { rate: 0.8 }], ['Wind Spell Impact 2', 0.25, 2.2, 0.6], ['shade8.wav', 0, 0, 0.8, { at: 0.55, rate: 0.85 }], ['shade6.wav', 0, 0, 0.6, { at: 1.2, rate: 0.65 }]]],
  lance: [[['Fire Spell Impact 3', 0, 1.5]]],
  feu: [['Fire Spell Impact 4', 0.05, 1.4], ['Fire Spell Impact 1', 0.35, 1.6], ['Fire Spell Impact 5', 0.2, 1.4]].map(x => [x, ['low_frequency_explosion_001', 0, 0.9, 0.5]]),
  spectre: [[['Plant Spell Impact 3', 0.15, 1.5], ['shade6.wav', 0, 1.1, 0.9]], [['Earth Spell Impact 2', 0.3, 1], ['shade9.wav', 0, 1, 0.6]], [['Plant Spell Impact 5', 0.2, 1.4], ['shade12.wav', 0, 1, 0.6]]],
  soin: [[['Healing Spell Impact 6', 0.15, 2.4], ['Healing Spell Impact 1_', 0.2, 1.8, 0.5, { at: 0.35 }]]],
  releve: [['Healing Spell Impact 3', 0.5, 1.5], ['Healing Spell Impact 5', 0.1, 1.6], ['Healing Spell Impact 15', 0.05, 1]].map(x => [x]),
  cor: [[['war_horns.wav', 0.5, 2.6, 1, { out: 0.7 }]]],
  victoire: [[['war_horns.wav', 35.2, 5, 1, { out: 1.6 }]]],
  tambour: [[['horde_war_drums', 0.04, 1.15, 1, { out: 0.3 }]]],
  // fonds sonores en boucle
  guerre: [[['horde_war_drums', 0, 14.768, 1, { loop: 1 }]]], clameur: [[['~220,220,12', 0, 0, 0.25, { loop: 1 }], ...n(0, 33, i => [['sword_clash.10.ogg', 'ogg/hit1.ogg', 'sword-clash-02.wav', '1yell16.wav', 'sword_clash.1.ogg', 'wood_hit_04.ogg', 'ogg/hit5.ogg', 'sword_clash.9.ogg', 'sword-clash-04.wav', 'ogg/hit3.ogg', 'sword_clash.7.ogg'][(i * 4) % 11], 0, 0.8, [0.5, 0.28, 0.4][i % 3] * (0.7 + (i * 7 % 5) * 0.12), { at: i * 0.33 + (i * 5 % 4) * 0.06, rate: 0.85 + (i * 3 % 5) * 0.05 }])]], vent: [[['wind%20woosh', 0, 5.9, 1, { loop: 1, mix: 0.8 }]]],
};
const VOL = { degaine: 0.5, epee: 0.9, bouclier: 0.85, touche: 1, souffle: 0.5, homme: 0.5, mort: 0.62, rale: 0.6, chute: 0.6, file: 0.65, os: 0.6, pas: 0.16, de: 0.45, choix: 0.35, arbalete: 0.8, carreau: 0.8, charge: 0.8, ames: 0.8, lance: 0.7, feu: 1, spectre: 0.95, soin: 0.8, releve: 0.6, cor: 0.75, victoire: 0.85, tambour: 0.9, guerre: 0.6, clameur: 0.4, vent: 0.3 };
const recipes = Object.entries(R).map(([name, v]) => [name, VOL[name], v.map(l => l.map(([f, from = 0, dur, gain = 1, o = {}]) => [find(f), from, dur, gain, o]))]);

const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
await p.route('http://sons.test/**', r => { const u = decodeURIComponent(new URL(r.request().url()).pathname.slice(1)); return u ? r.fulfill({ body: fs.readFileSync(path.join(root, u)) }) : r.fulfill({ body: '<html></html>', contentType: 'text/html' }); });
await p.goto('http://sons.test/');
const made = await p.evaluate(async ([recipes, RATE]) => {
  const dec = new OfflineAudioContext(1, RATE, RATE), cache = {}, out = [];
  const load = async f => (cache[f] ??= (async () => { const a = await dec.decodeAudioData(await (await fetch('/' + encodeURIComponent(f))).arrayBuffer()), d = new Float32Array(a.length); for (let c = 0; c < a.numberOfChannels; c++) a.getChannelData(c).forEach((v, i) => { d[i] += v / a.numberOfChannels; }); return d; })());
  const rms = d => { let m = 0; const w = RATE / 50 | 0; for (let i = 0; i < d.length; i += w) { let s = 0; for (let k = 0; k < w; k++) s += (d[i + k] ?? 0) ** 2; m = Math.max(m, Math.sqrt(s / w)); } return m || 1; };
  for (const [name, vol, variants] of recipes) for (const layers of variants) {
    const parts = [];
    for (const [f, from, dur, gain, o] of layers) {
      let src;
      if (f[0] === '~') { // bruit filtré dont la hauteur glisse : ~départ,arrivée,durée
        const [x, y, t] = f.slice(1).split(',').map(Number), n = t * RATE | 0, q = new Float32Array(n); let l = 0, b = 0;
        for (let i = 0; i < n; i++) { const k = i / n, w = 2 * Math.sin(Math.PI * (x + (y - x) * (k * k * (3 - 2 * k))) / RATE), h = (Math.random() * 2 - 1) - l - 0.16 * b; b += w * h; l += w * b; q[i] = b * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 1.6 * (k < 0.87 ? 1 : 0); }
        src = q;
      } else src = await load(f);
      let a = Math.round(from * RATE), z = dur ? Math.min(src.length, a + Math.round(dur * RATE)) : src.length;
      if (!o.loop) { const pk = rms(src.slice(a, z)); while (a < z && Math.abs(src[a]) < pk * 0.04) a++; a = Math.max(0, a - 60); }
      let d = src.slice(a, z);
      if (!o.loop) { while (d.length > 400 && rms(d.slice(-640)) < rms(d) * 0.01) d = d.slice(0, -640); const e = Math.min(d.length / 2, (o.out ?? 0.03) * RATE) | 0; for (let i = 0; i < e; i++) d[d.length - 1 - i] *= i / e; }
      else { // raccord de boucle : la fin se fond dans le début
        const m = Math.round((o.mix ?? 0) * RATE); if (m) { const l = d.length - m, q = d.slice(0, l); for (let i = 0; i < m; i++) { const k = i / m; q[i] = d[i] * Math.sqrt(k) + d[l + i] * Math.sqrt(1 - k); } d = q; }
      }
      if (o.rate) { const q = new Float32Array(d.length / o.rate | 0); for (let i = 0; i < q.length; i++) { const x = i * o.rate, j = x | 0; q[i] = (d[j] ?? 0) * (1 - x + j) + (d[j + 1] ?? 0) * (x - j); } d = q; }
      const g = gain / rms(d); parts.push([Math.round((o.at ?? 0) * RATE), d.map(v => v * g), !!o.loop]);
    }
    const len = Math.max(...parts.map(([a, d]) => a + d.length)), loop = parts[0][2], tail = loop ? 3200 : 0, mix = new Float32Array(len + tail);
    for (const [a, d] of parts) d.forEach((v, i) => { mix[a + i] += v; });
    let pk = 0; const g = vol * 0.32 / rms(mix); mix.forEach((v, i) => { const x = v * g; mix[i] = Math.tanh(x * 1.05); pk = Math.max(pk, Math.abs(mix[i])); }); // léger écrêtage doux
    for (let i = 0; i < tail; i++) mix[len + i] = mix[i];
    const pcm = new Int16Array(mix.length); mix.forEach((v, i) => { pcm[i] = v * 32000; });
    let s = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
    out.push([name, len / RATE, loop, btoa(s), pk]);
  }
  return out;
}, [recipes, RATE]);
await b.close();
const index = {}, chunks = []; let at = 0;
for (const [name, dur, loop, data, pk] of made) {
  const u = Buffer.from(data, 'base64'), pcm = new Int16Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)), e = new Mp3Encoder(1, RATE, loop ? 64 : 80), bits = [];
  for (let i = 0; i < pcm.length; i += 1152) { const c = e.encodeBuffer(pcm.subarray(i, i + 1152)); if (c.length) bits.push(Buffer.from(c)); }
  bits.push(Buffer.from(e.flush()));
  const mp3 = Buffer.concat(bits); (index[name] ??= []).push(loop ? [at, mp3.length, +dur.toFixed(4)] : [at, mp3.length]); chunks.push(mp3); at += mp3.length;
  console.log(name.padEnd(10), dur.toFixed(2) + ' s', (mp3.length / 1024).toFixed(0) + ' Ko', 'crête ' + pk.toFixed(2));
}
const head = Buffer.from(JSON.stringify(index)), size = Buffer.alloc(4); size.writeUInt32LE(head.length);
fs.writeFileSync('public/sons.bin', Buffer.concat([size, head, ...chunks])); console.log('public/sons.bin', ((at + head.length) / 1024).toFixed(0), 'Ko');
