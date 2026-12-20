// Horloge du jeu : toutes les mises en scène avancent avec elle (ralentis et tests image par image compris).
type Task = { t: number; dur: number; fn?: (k: number) => void; done: () => void };
/** turbo : le joueur a choisi de passer la scène */
export const clock = { time: 0, scale: 1, turbo: false };
let tasks: Task[] = [];
export function updateClock(dt: number) {
  const d = dt * clock.scale;
  clock.time += d;
  for (const k of [...tasks]) {
    k.t += d;
    k.fn?.(Math.min(1, k.t / k.dur));
    if (k.t >= k.dur) { tasks = tasks.filter(x => x !== k); k.done(); }
  }
  return d;
}
export const tween = (dur: number, fn?: (k: number) => void) =>
  new Promise<void>(done => tasks.push({ t: 0, dur: Math.max(dur, 1e-4), fn, done }));
export const wait = (dur: number) => tween(dur);
export const until = (time: number) => wait(Math.max(0, time - clock.time));
export const ease = (k: number) => k * k * (3 - 2 * k);
export const easeOut = (k: number) => 1 - (1 - k) ** 3;
