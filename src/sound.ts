// Tous les sons sont fabriqués par le navigateur : aucun fichier à télécharger.
import { clock } from './clock';
let ctx: AudioContext | null = null, out: GainNode, noiseBuf: AudioBuffer;
export const sound = { muted: false };
export function startAudio() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext();
  out = ctx.createGain(); out.gain.value = sound.muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor(); out.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // vent nocturne
  const w = noise(0, 1e9, 'bandpass', 320, 0.7, 0.05, true);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 160;
  lfo.connect(lg).connect(w.f.frequency); lfo.start();
}
export function setMuted(m: boolean) { sound.muted = m; if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }
function noise(at: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number, loop = false) {
  const c = ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); if (!loop) g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random()); if (!loop) s.stop(t + dur + 0.05);
  return { f, g, t };
}
function tone(at: number, dur: number, f0: number, f1: number, vol: number, type: OscillatorType = 'sine') {
  const c = ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
const r = (a: number, b: number) => a + Math.random() * (b - a);
const bank = {
  tap: () => tone(0, 0.09, 520, 380, 0.12, 'triangle'),
  step: () => { noise(0, 0.09, 'lowpass', r(350, 600), 1, 0.3); tone(0, 0.08, 110, 60, 0.2); },
  die: () => { noise(0, 0.05, 'bandpass', r(1600, 2800), 3, 0.5); tone(0, 0.07, r(380, 560), 200, 0.2, 'triangle'); },
  whoosh: () => { const n = noise(0, 0.35, 'bandpass', 500, 1.4, 0.45); n.f.frequency.exponentialRampToValueAtTime(2600, n.t + 0.2); },
  clang: () => { const b = r(520, 700); [1, 2.76, 5.4, 8.93, 4.07].forEach((m, i) => tone(0, 0.9 / (1 + i * 0.5), b * m, b * m * 0.985, 0.16 / (1 + i * 0.5))); noise(0, 0.07, 'highpass', 3000, 1, 0.5); },
  hit: () => { tone(0, 0.32, 150, 38, 0.95); noise(0, 0.16, 'lowpass', 1100, 1, 0.8); },
  bones: () => { for (let i = 0; i < 9; i++) { const a = i * 0.06 + r(0, 0.05); tone(a, 0.07, r(700, 1500), 500, 0.14, 'triangle'); noise(a, 0.04, 'bandpass', r(1200, 2600), 4, 0.25); } },
  shot: () => { noise(0, 0.1, 'highpass', 1500, 1, 0.6); tone(0, 0.18, 240, 80, 0.5, 'square'); },
  charge: () => { tone(0, 1.1, 110, 660, 0.2, 'sawtooth'); tone(0, 1.1, 165, 990, 0.12); },
  blast: () => { tone(0, 0.8, 190, 28, 1); noise(0, 0.7, 'lowpass', 1500, 1, 0.9); tone(0.02, 0.5, 900, 180, 0.15, 'sawtooth'); },
  drum: () => { tone(0, 0.6, 92, 40, 0.8); noise(0, 0.08, 'lowpass', 500, 1, 0.35); },
  horn: () => { for (const [m, v] of [[1, 0.16], [1.5, 0.09], [2.01, 0.06]]) { tone(0, 0.35, 98 * m, 130 * m, v, 'sawtooth'); tone(0.3, 0.9, 131 * m, 129 * m, v, 'sawtooth'); } },
  win: () => [0, 4, 7, 12].forEach((n, i) => tone(i * 0.13, 1.1, 220 * 2 ** (n / 12), 220 * 2 ** (n / 12), 0.2, 'triangle')),
};
// dans une mêlée, vingt épées frappent à la fois : on limite la cadence de chaque son pour garder un bruit net
const lastAt: Partial<Record<keyof typeof bank, number>> = {};
export function play(name: keyof typeof bank) {
  if (!ctx || sound.muted || clock.turbo || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  if (t - (lastAt[name] ?? -1) < (name === 'step' || name === 'die' ? 0.05 : 0.08)) return;
  lastAt[name] = t;
  bank[name]();
}
