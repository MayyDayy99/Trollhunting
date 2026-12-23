// Checks on the source text itself.
// 1. No statement hidden behind a // comment. The game's lines hold several statements, so a comment put in the middle of
//    a line switches off everything after it without any error (this has happened: the flash of a troll that was hit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';

const root = fileURLToPath(new URL('..', import.meta.url));
const list = dir => readdirSync(root + dir).filter(f => /\.(js|mjs|cjs)$/.test(f)).map(f => dir + '/' + f);
const files = [...list('src/game'), ...list('src/trollgen'), ...list('src/shared'), ...list('mp-server')];

// "x = 1;", "m.t += dt;" or "spawn(a, b);" inside the comment
const CODE = [/[\w\]).]\s*(?:=|\+=|-=|\*=)\s*[^=\s>][^;]*;/, /\b[\w.]+\([^)]*\);/];

export function swallowed(src, name = 'text') {
  const out = [], lines = src.split('\n');
  parse(src, {
    ecmaVersion: 'latest', sourceType: /^\s*(import|export)\b/m.test(src) ? 'module' : 'script', allowReturnOutsideFunction: true, allowHashBang: true, locations: true,
    onComment(block, text, a, b, start) {
      if (block || !lines[start.line - 1].slice(0, start.column).trim()) return;   // a line of its own may quote code
      if (CODE.some(r => r.test(text))) out.push(`${name}:${start.line} //${text.slice(0, 160)}`);
    },
  });
  return out;
}

test('the check finds a statement behind a comment', () => {
  assert.equal(swallowed('hit.dmg*=2;   // a shield takes some hit.hurtFlash=0.3;').length, 1);
  assert.equal(swallowed('a=1; // light at the hit EFX.light(x, y, z, 3);').length, 1);
  assert.equal(swallowed("a=1;   // seconds; at 60 fps (i.e. 16 ms) it is short\n// b=2;\nconst u='http://x.y/z=1;';").length, 0);
});

test('no statement is hidden behind a comment', () => {
  const bad = files.flatMap(f => swallowed(readFileSync(root + f, 'utf8'), f));
  assert.deepEqual(bad, []);
});
