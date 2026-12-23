// How the version for web servers (npm run build:web) gets on the screen: the loading screen at once, every file asked for
// once, the sounds only after the menu, and what happens when a download fails. E2E_WEB_DIR overrides the folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serveDir } from './run-scenario.mjs';

const dir = process.env.E2E_WEB_DIR || 'dist-web';
const channel = process.env.E2E_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome');

async function open(t, gate) {
  assert.ok(fs.existsSync(path.join(dir, 'mohas-roham.html')), `${dir}/mohas-roham.html missing (npm run build:web)`);
  const { server, port } = await serveDir(dir, gate); t.after(() => server.close());
  const browser = await chromium.launch({ channel, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 0.5 }), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text()) || /preload|GL_INVALID/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/mohas-roham.html#dev`, { waitUntil: 'commit' });
  return { page, errors, bar: () => page.evaluate(() => parseFloat(document.getElementById('loadbar').style.width) || 0) };
}

test('the loading screen is there before the code, the files come once, the sounds after the menu, broken downloads are repeated', { timeout: 6 * 60 * 1000 }, async t => {
  let letCodeGo; const code = new Promise(r => { letCodeGo = r; }), asked = {}, broken = [/^old_well/, /^zap_burst/];
  const { page, errors, bar } = await open(t, async (file, res) => {
    asked[file] = (asked[file] || 0) + 1;
    if (broken.some(b => b.test(file)) && asked[file] === 1) { res.writeHead(503); res.end(); return true; }
    if (file.endsWith('.js')) await code;
  });
  await page.waitForFunction(() => parseFloat(document.getElementById('loadbar')?.style.width) > 20, null, { timeout: 20000 });
  assert.ok(await page.isVisible('#loading .ltitle'), 'the loading screen'); assert.ok(await bar() < 50, 'the bar shows what has arrived while the code is still on its way');
  letCodeGo();
  await page.waitForFunction(() => window.__MR && document.getElementById('loading').classList.contains('hide'), null, { timeout: 240000, polling: 100 });
  const menuAt = await page.evaluate(() => performance.now());
  await page.waitForFunction(n => performance.getEntriesByType('resource').filter(e => e.name.endsWith('.mp3')).length === n, fs.readdirSync(path.join(dir, 'assets')).filter(f => f.endsWith('.mp3')).length, { timeout: 30000 });
  const first = await page.evaluate(() => Math.min(...performance.getEntriesByType('resource').filter(e => e.name.endsWith('.mp3')).map(e => e.startTime)));
  assert.ok(first > 0 && first < menuAt + 5000); assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('start')).display !== 'none'), true, 'the menu');
  assert.deepEqual(Object.entries(asked).filter(([f, n]) => n !== (broken.some(b => b.test(f)) ? 2 : 1)), [], 'files asked for more than once');
  assert.deepEqual(await page.evaluate(() => { const names = new Set(); window.__MR.scene.traverse(o => { if (o.userData.genProp) names.add(o.userData.genProp); }); return ['oldWell', 'altarDais', 'troll' + 'Idol'].filter(n => !names.has(n)); }), [], 'the models are in the world');
  assert.equal(await page.evaluate(() => window.__loopErr || null), null); assert.deepEqual(errors, []);
});

test('if the code cannot be downloaded, the loading screen says so', { timeout: 60000 }, async t => {
  const { page } = await open(t, (file, res) => { if (!/^mohas-roham-.*\.js$/.test(file)) return false; res.writeHead(503); res.end(); return true; });
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('fail'), null, { timeout: 20000 });
  assert.match(await page.textContent('#loading .lsub'), /nem sikerült letölteni.*reload the page/s);
});
