// Bruitages : de vrais enregistrements (CC0), réunis dans un seul petit fichier fabriqué par tools/sons.mjs.
import { clock } from './clock';

type Name = 'degaine' | 'epee' | 'bouclier' | 'touche' | 'souffle' | 'homme' | 'mort' | 'femme' | 'femmeMort' | 'os' | 'pas' | 'de' | 'choix' | 'arbalete' | 'carreau' | 'charge' | 'ames' | 'lance' | 'feu' | 'spectre' | 'soin' | 'releve' | 'cor' | 'victoire' | 'tambour' | 'guerre' | 'clameur' | 'vent';
type Entry = [number, number, number?];
let ctx: AudioContext | null = null, out: GainNode, bed: GainNode;
const bank = new Map<Name, AudioBuffer[]>(), loops = new Map<Name, number>();
export const sound = { muted: false };

let data: Promise<ArrayBuffer | null> | null = null;
/** Télécharge les sons pendant la préparation du jeu ; sans eux, le jeu reste muet mais fonctionne. */
export const loadSounds = () => (data ??= fetch(import.meta.env.BASE_URL + 'sons.bin').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null));

/** Le navigateur n'autorise le son qu'après un premier appui du joueur. */
export function startAudio() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = sound.muted ? 0 : 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
  out.connect(comp).connect(ctx.destination);
  bed = ctx.createGain();
  bed.connect(out);
  void decode(ctx);
}
async function decode(c: AudioContext) {
  const file = await loadSounds();
  if (!file) return;
  const n = new DataView(file).getUint32(0, true), index = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, n))) as Record<Name, Entry[]>;
  await Promise.all(Object.entries(index).map(async ([name, list]) => {
    bank.set(name as Name, await Promise.all(list.map(([at, len]) => c.decodeAudioData(file.slice(4 + n + at, 4 + n + at + len)))));
    if (list[0][2]) loops.set(name as Name, list[0][2]);
  }));
  for (const [n, v] of wanted) background(n, v, 1.5);
}
export function setMuted(m: boolean) { sound.muted = m; if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); }
// en arrière-plan ou écran éteint, le téléphone doit se taire
document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()); });

// dans une mêlée, vingt épées frappent à la fois : on limite la cadence de chaque son pour garder un bruit net
const lastAt = new Map<Name, number>(), lastPick = new Map<Name, number>(), GAP: Partial<Record<Name, number>> = { pas: 0.06, de: 0.045, epee: 0.11, bouclier: 0.11, touche: 0.1, homme: 0.3, femme: 0.3, mort: 0.28, femmeMort: 0.28, os: 0.16, feu: 0.12, spectre: 0.16 };
export function play(name: Name, vol = 1, delay = 0) {
  const l = bank.get(name);
  if (!ctx || !l || sound.muted || clock.turbo || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  if (t - (lastAt.get(name) ?? -9) < (GAP[name] ?? 0.08)) return;
  lastAt.set(name, t);
  // jamais deux fois de suite la même prise
  let i = Math.floor(Math.random() * l.length);
  if (l.length > 1 && i === lastPick.get(name)) i = (i + 1) % l.length;
  lastPick.set(name, i);
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = l[i];
  s.playbackRate.value = l.length > 1 ? 0.93 + Math.random() * 0.14 : 1;
  g.gain.value = vol * (0.85 + Math.random() * 0.15);
  s.connect(g).connect(out);
  s.start(t);
}

const beds = new Map<Name, { s: AudioBufferSourceNode; g: GainNode }>(), wanted = new Map<Name, number>();
/** Fond sonore en boucle : vent, tambours de guerre, clameur. Volume 0 = s'éteint. */
export function background(name: Name, vol: number, fade = 0.8) {
  wanted.set(name, vol);
  const b = bank.get(name)?.[0];
  if (!ctx || !b) return;
  const on = beds.get(name), t = ctx.currentTime;
  if (!vol) { if (on) { on.g.gain.cancelScheduledValues(t); on.g.gain.setTargetAtTime(0, t, fade / 3); on.s.stop(t + fade * 2); beds.delete(name); } return; }
  if (on) { on.g.gain.setTargetAtTime(vol, t, fade / 3); return; }
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; s.loop = true; s.loopStart = 0.07; s.loopEnd = 0.07 + loops.get(name)!; // au-delà du silence ajouté par la compression
  g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(vol, t, fade / 3);
  s.connect(g).connect(bed);
  s.start(t, 0.07);
  beds.set(name, { s, g });
}
