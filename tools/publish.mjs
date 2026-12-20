// Met dist/ en ligne sur la branche gh-pages : npm run build && node tools/publish.mjs
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cendrelune-')), git = (...a) => execFileSync('git', a, { cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const here = (...a) => execFileSync('git', a).toString().trim();
fs.cpSync('dist', tmp, { recursive: true }); fs.writeFileSync(path.join(tmp, '.nojekyll'), '');
git('init', '-q', '-b', 'gh-pages'); git('config', 'core.autocrlf', 'false'); git('config', 'user.name', here('config', 'user.name')); git('config', 'user.email', here('config', 'user.email'));
git('add', '-A'); git('commit', '-q', '-m', 'Site construit depuis ' + here('rev-parse', '--short', 'HEAD'));
git('push', '-q', '-f', here('remote', 'get-url', 'origin'), 'gh-pages'); // branche de publication uniquement
fs.rmSync(tmp, { recursive: true, force: true }); console.log('publié');
