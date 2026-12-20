// Matières photographiées de Poly Haven (CC0) : node tools/sol.mjs
import sharp from 'sharp'; import fs from 'node:fs';
const L = { boue: 'brown_mud_leaves_01', paves: 'mossy_cobblestone', cendre: 'burned_ground_01', table: 'dark_wooden_planks' };
fs.mkdirSync('public/sol', { recursive: true });
await Promise.all(Object.entries(L).map(async ([k, id]) => {
  const j = await (await fetch('https://api.polyhaven.com/files/' + id)).json(), get = async m => Buffer.from(await (await fetch(j[m]['1k'].jpg.url)).arrayBuffer());
  const d = await get('Diffuse'); await sharp(d).webp({ quality: 74 }).toFile(`public/sol/${k}.webp`);
  await sharp(await get('nor_gl')).webp({ quality: 78 }).toFile(`public/sol/${k}_n.webp`);
  console.log(k, fs.statSync(`public/sol/${k}.webp`).size >> 10, fs.statSync(`public/sol/${k}_n.webp`).size >> 10, 'Ko', JSON.stringify((await sharp(d).stats()).channels.map(c => Math.round(c.mean))));
}));
