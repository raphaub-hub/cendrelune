// Repeint les textures comme un peintre de figurines : couleur de base par zone, creux ombrés, arêtes éclaircies.
// Une zone = { si:(teinte 0-360, saturation, valeur, métal, hauteur 0-1 sur le corps, écart au centre 0-1) => vrai/faux, c:'#couleur', m:métal 0-1, r:rugosité 0-1, k:contraste, feu:force de lueur, brut:garde la couleur d'origine }
import sharp from 'sharp';
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
const hex = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const hsv = (r, g, b) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); let h = 0; if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, M ? d / M : 0, M]; };
const raw = async (t, n, blur) => { let s = sharp(Buffer.from(t.getImage())).removeAlpha().toColourspace('srgb').resize(n, n, { fit: 'fill' }); if (blur) s = s.blur(blur); return (await s.raw().toBuffer({ resolveWithObject: true })).data; };

/** Pour chaque point de la texture : à quelle hauteur et à quelle distance de l'axe du corps il se trouve. */
export function carte(prims, n = 256) {
  const H = new Float32Array(n * n).fill(-1), X = new Float32Array(n * n), w = v => v - Math.floor(v); let top = 0; for (const p of prims) for (let i = 1; i < p.P.length; i += 3) top = Math.max(top, p.P[i]);
  for (const p of prims) for (let i = 0; i < p.idx.length; i += 3) {
    const t = [0, 1, 2].map(k => { const j = p.idx[i + k]; return [p.uv[j * 2], p.uv[j * 2 + 1], p.P[j * 3 + 1] / top, Math.abs(p.P[j * 3]) / top]; }), ox = Math.floor(Math.min(t[0][0], t[1][0], t[2][0])), oy = Math.floor(Math.min(t[0][1], t[1][1], t[2][1]));
    const q = t.map(a => [(a[0] - ox) * n, (a[1] - oy) * n, a[2], a[3]]), x0 = Math.floor(Math.min(...q.map(a => a[0]))) - 1, x1 = Math.ceil(Math.max(...q.map(a => a[0]))) + 1, y0 = Math.floor(Math.min(...q.map(a => a[1]))) - 1, y1 = Math.ceil(Math.max(...q.map(a => a[1]))) + 1;
    const [a, b, c] = q, D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(D) < 1e-9 || x1 - x0 > n * 1.5) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / D, v = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / D, z = 1 - u - v, e = -0.25; if (u < e || v < e || z < e) continue; const k = ((y % n + n) % n) * n + (x % n + n) % n; H[k] = Math.max(0, u * a[2] + v * b[2] + z * c[2]); X[k] = u * a[3] + v * b[3] + z * c[3]; }
  }
  void w; return { H, X, n };
}

export async function peindre(mat, n, zones, o = {}, map = null) {
  const A = await raw(mat.getBaseColorTexture(), n), B = await raw(mat.getBaseColorTexture(), n, n / 400), O = mat.getMetallicRoughnessTexture() ? await raw(mat.getMetallicRoughnessTexture(), n) : null, OB = O ? await raw(mat.getMetallicRoughnessTexture(), n, n / 400) : null, N = mat.getNormalTexture() ? await raw(mat.getNormalTexture(), n, n / 700) : null;
  const alpha = (await sharp(Buffer.from(mat.getBaseColorTexture().getImage())).ensureAlpha().resize(n, n, { fit: 'fill' }).extractChannel(3).raw().toBuffer()), P = n * n, Z = new Uint8Array(P).fill(255), som = zones.map(() => [0, 0]);
  for (let i = 0; i < P; i++) {
    const [h, s, v] = hsv(B[i * 3] / 255, B[i * 3 + 1] / 255, B[i * 3 + 2] / 255), m = OB ? OB[i * 3 + 2] / 255 : 0;
    const q = map ? Math.floor(Math.floor(i / n) * map.n / n) * map.n + Math.floor((i % n) * map.n / n) : 0, y = map && map.H[q] >= 0 ? map.H[q] : 0.6;
    const k = zones.findIndex(z => !z.si || z.si(h, s, v, m, y, map ? map.X[q] : 0)); if (k < 0) continue; Z[i] = k; if (v > 0.03) { som[k][0] += v; som[k][1]++; }
  }
  const col = zones.map(z => z.c ? hex(z.c) : null), moy = som.map(([a, b]) => b ? a / b : 0.3), out = Buffer.alloc(P * 4), orm = Buffer.alloc(P * 3), emi = Buffer.alloc(P * 3), d = Math.max(1, Math.round(n / 340)); let lit = false;
  const at = (x, y, c) => N[(((y + n) % n) * n + (x + n) % n) * 3 + c] / 127.5 - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, z = zones[Z[i]], a = [A[i * 3] / 255, A[i * 3 + 1] / 255, A[i * 3 + 2] / 255];
    const cv = N ? (at(x + d, y, 0) - at(x - d, y, 0)) - (at(x, y + d, 1) - at(x, y - d, 1)) : 0; // bosse > 0, creux < 0
    let c = a.map(lin), M = O ? O[i * 3 + 2] / 255 : 0, R = O ? O[i * 3 + 1] / 255 : 0.8;
    if (z) {
      const v = Math.max(...a), f = Math.min(1.9, Math.max(0.22, (v / moy[Z[i]]) ** (z.k ?? 1.15)));
      if (!z.brut) c = col[Z[i]].map(q => q * f); else c = c.map(q => q * (z.gain ?? 1));
      if (z.m !== undefined) M = z.m; if (z.r !== undefined) R = z.r * 0.6 + R * 0.4;
      if (z.feu) { lit = true; const e = z.lueur ? hex(z.lueur) : col[Z[i]], q = z.feu * Math.min(1.4, v / moy[Z[i]]) ** 1.5; for (let t = 0; t < 3; t++) emi[i * 3 + t] = Math.min(255, srgb(Math.min(1, e[t] * q)) * 255); }
    }
    const E = (o.arete ?? 0.5) * Math.min(1, Math.max(0, cv - 0.06) * 1.6), S = (o.creux ?? 0.85) * Math.min(1, Math.max(0, -cv - 0.05) * 1.5), L = Math.max(...c);
    c = c.map(q => (q + (q * 0.9 + L * 0.35 + 0.06) * E) * (1 - S));
    if (map) { // usure : boue et poussière qui montent des pieds, teinte plus sombre vers le bas
      const q = Math.floor(y * map.n / n) * map.n + Math.floor(x * map.n / n), h = map.H[q]; if (h >= 0) { const g = (Math.sin(x * 0.11) * Math.cos(y * 0.13) + Math.sin(x * 0.037 + y * 0.051)) * 0.02, b = Math.max(0, Math.min(1, (0.2 + g - h) / 0.2)) * 0.62, w = 0.66 + 0.34 * Math.min(1, h / 0.62); c = c.map((q, t) => (q * (1 - b) + [0.075, 0.05, 0.03][t] * b) * w); R = R * (1 - b) + 0.95 * b; M *= 1 - b; }
    }
    for (let t = 0; t < 3; t++) out[i * 4 + t] = Math.min(255, Math.max(0, srgb(Math.min(1, c[t])) * 255)); out[i * 4 + 3] = alpha[i];
    orm[i * 3] = O ? O[i * 3] : 255; orm[i * 3 + 1] = Math.min(255, R * 255); orm[i * 3 + 2] = M * 255;
  }
  const hasAlpha = alpha.some(q => q < 250), img = sharp(out, { raw: { width: n, height: n, channels: 4 } });
  return { couleur: new Uint8Array(await (hasAlpha ? img : img.removeAlpha()).webp({ quality: 84 }).toBuffer()), orm: new Uint8Array(await sharp(orm, { raw: { width: n, height: n, channels: 3 } }).resize(n >> 1).webp({ quality: 80 }).toBuffer()), feu: lit ? new Uint8Array(await sharp(emi, { raw: { width: n, height: n, channels: 3 } }).resize(256).webp({ quality: 80 }).toBuffer()) : null };
}
