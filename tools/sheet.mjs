// Planche-contact : node tools/sheet.mjs <dossier> <préfixe> <sortie> [pas] [colonnes]
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core';
const [,, dir, pre, out, every = 1, cols = 5] = process.argv;
const f = fs.readdirSync(dir).filter(x => x.startsWith(pre) && x.endsWith('.png')).sort().filter((_, i) => i % every === 0);
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1500, height: 900 } });
await p.setContent(`<body style="margin:0;background:#333;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;font:12px sans-serif;color:#fff">` + f.map(x => `<div><img style="width:100%;display:block" src="data:image/png;base64,${fs.readFileSync(path.join(dir, x)).toString('base64')}">${x}</div>`).join(''));
await p.screenshot({ path: out, fullPage: true }); await b.close();
