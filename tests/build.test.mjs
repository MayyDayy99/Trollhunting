// The two layouts of the production build (build/page-layout.js):
//   dist/      ONE self-contained HTML file, opens from disk too
//   dist-web/  the page with its code, models, pictures and sounds as separate files: GitHub Pages publishes it, the page
//              as index.html, and the co-op server image serves it next to net-client.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import * as acorn from 'acorn';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isFont = u => /^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u);

async function buildInto(t, mode) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trollhunting-build-')); t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));
  await build({ root, mode, configFile: path.join(root, 'vite.config.js'), logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  return outDir;
}

function checkPage(html) {
  assert.doesNotMatch(html, /src\/main\.js|virtual:(game|trollgen)|<!--dev-only-->/);
  assert.match(html, /<style[^>]*>[\s\S]*#hpwrap[\s\S]*<\/style>/, 'game CSS is inlined');
  assert.match(html, /id="loading"/, 'markup is kept');
  // a style sheet from another server must not hold back the first picture
  for (const [tag] of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)) assert.match(tag, /media="print" onload="this\.media='all'"/, tag);
}
const MARKERS = ['coop-net-ready', 'net-client.js', 'TrollGen', 'luminosityHighPass', 'EXT_meshopt_compression'];

test('npm run build emits a single self-contained mohas-roham.html', async t => {
  const outDir = await buildInto(t, 'production');
  assert.deepEqual(fs.readdirSync(outDir), ['mohas-roham.html'], 'only the HTML file is emitted');
  const html = fs.readFileSync(path.join(outDir, 'mohas-roham.html'), 'utf8'); checkPage(html);

  // nothing left to fetch except the Google Fonts stylesheet (and net-client.js at runtime, co-op only)
  const external = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(external.filter(u => !isFont(u) && !u.startsWith('data:')), []);

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, 'one inline module script');
  assert.match(scripts[0][1], /type="module"/);
  assert.ok(scripts[0].index > html.indexOf('id="loading"'), 'the loading screen comes before the 6 MB of code and models');
  acorn.parse(scripts[0][2], { ecmaVersion: 'latest', sourceType: 'module' });
  for (const marker of MARKERS) assert.ok(html.includes(marker), `build contains ${marker}`);
});

test('npm run build:web emits a small page and its files, everything the menu needs is requested at once', async t => {
  const outDir = await buildInto(t, 'web'), assets = fs.readdirSync(path.join(outDir, 'assets'));
  assert.deepEqual(fs.readdirSync(outDir).sort(), ['assets', 'mohas-roham.html']);
  const html = fs.readFileSync(path.join(outDir, 'mohas-roham.html'), 'utf8'); checkPage(html);
  assert.ok(html.length < 110000, `the page is small: ${html.length} characters`);
  for (const f of assets) assert.match(f, /-[\w-]{8}\.(js|glb|webp|mp3)$/, 'a hash of the content in the name: ' + f);

  const links = [...html.matchAll(/<(script|link)\b([^>]*)>/g)].map(m => ({ tag: m[0], url: /(?:src|href)="([^"]+)"/.exec(m[2])?.[1] })).filter(l => l.url && !isFont(l.url) && !l.url.startsWith('data:'));
  const linked = links.map(l => { assert.match(l.url, /^\.\/assets\//, 'relative, so that the page works in any folder: ' + l.url); return path.basename(l.url); });
  assert.deepEqual([...linked].sort(), assets.filter(f => !f.endsWith('.mp3')), 'code, models and pictures: each of them once; the sounds wait for the menu');
  for (const { tag, url } of links) {
    if (url.endsWith('.glb')) assert.match(tag, /rel="preload" as="fetch" crossorigin/);
    if (url.endsWith('.webp')) assert.match(tag, /rel="preload" as="image" crossorigin/);
  }
  // the loading bar knows how much is to come
  const size = JSON.parse(/\}\)\((\{"[^<]+\})\);<\/script>/.exec(html)[1]);
  assert.deepEqual(Object.keys(size).sort(), [...linked].sort());
  for (const f in size) if (!f.endsWith('.js')) assert.equal(size[f], fs.statSync(path.join(outDir, 'assets', f)).size, f);

  const code = assets.filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(outDir, 'assets', f), 'utf8'));
  for (const js of code) { acorn.parse(js, { ecmaVersion: 'latest', sourceType: 'module' }); assert.doesNotMatch(js, /data:(model|audio|image)\/[^`'"]{2000}/, 'no file is inlined'); }
  for (const marker of MARKERS) assert.ok(code.some(js => js.includes(marker)), `build contains ${marker}`);
  assert.equal(code.filter(js => js.includes('luminosityHighPass') || js.includes('EXT_meshopt_compression')).length, 1, 'three.js is a file of its own, it does not change with the game');
});
