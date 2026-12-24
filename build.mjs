// Collects the site, the songs on the programme and the parts of Three.js it uses into dist/.
// `wrangler deploy` runs this by itself. By hand: npm run build
import { cp, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIST } from './site/js/songs.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const dist = here('dist'), three = here('node_modules/three');
const LIMIT = 25 * 1024 * 1024;   // Cloudflare's limit for one file

const copy = async (from, to) => { await mkdir(dirname(to), { recursive: true }); await cp(from, to, { recursive: true }); };
await stat(three).catch(() => { throw new Error('Three.js is missing. Run `npm install` first.'); });
await rm(dist, { recursive: true, force: true });
await copy(here('site'), dist);

// Three.js: the library, and only the add-ons the site imports (and whatever those import).
await copy(join(three, 'build/three.module.min.js'), join(dist, 'vendor/three/three.module.min.js'));
await copy(join(three, 'LICENSE'), join(dist, 'vendor/three/LICENSE'));
const imports = (text) => [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
const wanted = new Set();
for (const f of await readdir(here('site/js'))) {
  for (const i of imports(await readFile(join(here('site/js'), f), 'utf8'))) if (i.startsWith('three/addons/')) wanted.add(i.slice(13));
}
for (const f of wanted) {         // the set grows as we walk it
  const from = join(three, 'examples/jsm', f);
  await copy(from, join(dist, 'vendor/three/addons', f));
  for (const i of imports(await readFile(from, 'utf8'))) if (i.startsWith('.')) wanted.add(posix.join(posix.dirname(f), i));
}

let bytes = 0;
for (const name of LIST.map((s) => s.file ?? s)) {
  const from = join(here('music'), name);
  const { size } = await stat(from).catch(() => { throw new Error(`${name} is on the programme but is not in music/`); });
  if (size > LIMIT) throw new Error(`${name} is larger than Cloudflare's 25 MB limit for one file`);
  await copy(from, join(dist, 'music', name));
  bytes += size;
}
console.log(`Built dist: ${LIST.length} songs (${(bytes / 1e6).toFixed(1)} MB), ${wanted.size} Three.js add-ons.`);
