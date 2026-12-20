// Fabrique public/sons.bin : découpe, nettoie et compresse les bruitages libres (tous CC0, OpenGameArt).
// node tools/sons.mjs <dossier des sources> <dossier contenant @breezystack/lamejs>
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [,, root, lame] = process.argv, RATE = 32000;
const { Mp3Encoder } = await import(pathToFileURL(path.join(lame, 'node_modules/@breezystack/lamejs/dist/lamejs.js')).href).then(m => m.Mp3Encoder ? m : m.default);
const files = fs.readdirSync(root, { recursive: true }).map(String).map(f => f.replace(/\\/g, '/')).filter(f => !f.includes('__MACOSX'));
const find = s => files.find(f => f.endsWith(s)) ?? files.find(f => f.includes(s)) ?? (() => { throw new Error('son introuvable : ' + s); })();
const n = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i)), G = 'grunts.wav', W = 'femme/';
// nom : variantes ; une variante = couches superposées [fichier, début, durée, volume, réglages]
const R = {
  epee: [['Sword Blade on Blade', 1.36, 3], ['Sword Blade on Blade', 6.02, 8], ['Sword Blade on Blade', 1.86, 5], ['Sword Blade on Blade', 0.14, 4], ['Hilt on Blade', 1.78, 2], ['Hilt on Blade', 0.44, 6], ['Hilt on Blade', 5.5, 8], ['Hilt on Blade', 8.12, 3]].map(([f, a, c]) => [[f, a, 0.4], [`sword_clash.${c}.ogg`, 0, 0, 0.55]]),
  bouclier: [[0.62, '02', '04'], [9.84, '03', '02'], [9.16, '07', '05'], [8.58, '08', '01'], [3.6, '03', '04']].map(([a, w, m]) => [['Axe Blade on Haft', a, 0.35], [`wood_hit_${w}.ogg`, 0, 0, 0.9], [`metal_hit_${m}.ogg`, 0, 0.3, 0.35], ['punch_medium_001', 0, 0.3, 0.6]]),
  degaine: [[['Seax Draw Fast', 0.46, 0.5], ['Seax Draw Fast', 2.24, 0.45, 0.7, { at: 0.12 }], ['Seax Draw Fast', 3.64, 0.45, 0.6, { at: 0.2 }]]],
  touche: n(0, 4, i => [[`punch_heavy_00${i}`], [['armor-light.wav', 'chainmail2.wav', 'chainmail1.wav', 'armor-light.wav', 'chainmail2.wav'][i], 0, 0.4, 0.4], [`blade_0${(i % 3) + 1}.ogg`, 0, 0.3, 0.35]]),
  souffle: [['battle/swing.wav'], ['battle/swing2.wav'], ['battle/swing3.wav'], ['swish-3.wav'], ['swish-7.wav'], ['swish-9.wav']].map(x => [x]),
  homme: [[6.94, 0.45], [8.36, 0.75], [29.84, 0.5], [31.5, 1], [40.4, 0.65], [27.58, 0.9]].map(([a, d]) => [[G, a, d]]),
  mort: [[0.5, 1.3], [35.96, 1.25], [47.38, 1.35], [23.86, 1.7]].map(([a, d]) => [[G, a, d]]),
  femme: [[0.48, 0.65], [2.08, 0.62], [3.7, 0.42]].map(([a, d]) => [[W, a, d]]),
  femmeMort: [[4.96, 1.1], [11.68, 0.85], [7.34, 0.7]].map(([a, d]) => [[W, a, d]]),
  os: n(0, 2, v => n(0, 7, k => [`rattle/${(k * 3 + v) % 10}.ogg`, 0, 0.15, 1 - k * 0.07, { at: k * 0.055 + ((k * 7 + v * 3) % 5) * 0.012 }])),
  pas: n(1, 3, i => [[`ogg/Fantozzi-StoneL${i}.ogg`]]).concat(n(1, 3, i => [[`ogg/Fantozzi-StoneR${i}.ogg`]])),
  de: [['wood_hit_01.ogg'], ['wood_hit_06.ogg'], ['wood_hit_02.ogg'], ['wood-small.wav']].map(x => [x]),
  choix: [[['cloth-heavy.wav'], ['metal-small3.wav', 0, 0.3, 0.35]]],
  arbalete: [[['wood_slam_01.ogg', 0, 0.35], ['battle/swing.wav', 0, 0.25, 0.8, { at: 0.03 }]], [['wood_hammer_01.ogg', 0, 0.35], ['battle/swing3.wav', 0, 0.25, 0.8, { at: 0.03 }]]],
  carreau: [[['wood_hit_03.ogg'], ['punch_medium_000', 0, 0.3, 0.7]], [['wood_hit_02.ogg'], ['punch_medium_003', 0, 0.3, 0.7]]],
  charge: [[['Wind Spell Impact 4', 0.35, 2.4], ['spell_fire_03.ogg', 0, 1.6, 0.35, { at: 0.5 }]]],
  ames: [[['Wind Spell Impact 2', 0.25, 2.2], ['shade14.wav', 0, 1.2, 0.5, { at: 0.3 }], ['shade7.wav', 0, 1.2, 0.4, { at: 0.9 }]]],
  lance: [[['Fire Spell Impact 3', 0, 1.5]]],
  feu: [['Fire Spell Impact 4', 0.05, 1.4], ['Fire Spell Impact 1', 0.35, 1.6], ['Fire Spell Impact 5', 0.2, 1.4]].map(x => [x, ['low_frequency_explosion_001', 0, 0.9, 0.5]]),
  spectre: [[['Plant Spell Impact 3', 0.15, 1.5], ['shade3.wav', 0, 1, 0.6]], [['Earth Spell Impact 2', 0.3, 1], ['shade9.wav', 0, 1, 0.6]], [['Plant Spell Impact 5', 0.2, 1.4], ['shade12.wav', 0, 1, 0.6]]],
  soin: [[['Healing Spell Impact 6', 0.15, 2.4], ['Healing Spell Impact 1_', 0.2, 1.8, 0.5, { at: 0.35 }]]],
  releve: [['Healing Spell Impact 3', 0.5, 1.5], ['Healing Spell Impact 5', 0.1, 1.6], ['Healing Spell Impact 15', 0.05, 1]].map(x => [x]),
  cor: [[['war_horns.wav', 0.5, 2.6, 1, { out: 0.7 }]]],
  victoire: [[['war_horns.wav', 35.2, 5, 1, { out: 1.6 }]]],
  tambour: [[['horde_war_drums', 0.04, 1.15, 1, { out: 0.3 }]]],
  // fonds sonores en boucle
  guerre: [[['horde_war_drums', 0, 14.768, 1, { loop: 1 }]]], clameur: [[['crowd_shouting', 2, 12, 1, { loop: 1, mix: 1 }]]], vent: [[['wind%20woosh', 0, 5.9, 1, { loop: 1, mix: 0.8 }]]],
};
const VOL = { degaine: 0.5, epee: 0.9, bouclier: 0.85, touche: 1, souffle: 0.5, homme: 0.6, mort: 0.7, femme: 0.6, femmeMort: 0.7, os: 0.6, pas: 0.4, de: 0.45, choix: 0.35, arbalete: 0.8, carreau: 0.8, charge: 0.8, ames: 0.8, lance: 0.7, feu: 1, spectre: 0.95, soin: 0.8, releve: 0.6, cor: 0.75, victoire: 0.85, tambour: 0.9, guerre: 0.6, clameur: 0.45, vent: 0.3 };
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
      const src = await load(f); let a = Math.round(from * RATE), z = dur ? Math.min(src.length, a + Math.round(dur * RATE)) : src.length;
      if (!o.loop) { const pk = rms(src.slice(a, z)); while (a < z && Math.abs(src[a]) < pk * 0.04) a++; a = Math.max(0, a - 60); }
      let d = src.slice(a, z);
      if (!o.loop) { while (d.length > 400 && rms(d.slice(-640)) < rms(d) * 0.01) d = d.slice(0, -640); const e = Math.min(d.length / 2, (o.out ?? 0.03) * RATE) | 0; for (let i = 0; i < e; i++) d[d.length - 1 - i] *= i / e; }
      else { // raccord de boucle : la fin se fond dans le début
        const m = Math.round((o.mix ?? 0) * RATE); if (m) { const l = d.length - m, q = d.slice(0, l); for (let i = 0; i < m; i++) { const k = i / m; q[i] = d[i] * Math.sqrt(k) + d[l + i] * Math.sqrt(1 - k); } d = q; }
      }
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
