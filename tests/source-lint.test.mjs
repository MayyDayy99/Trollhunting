// Checks on the source text itself.
// 1. No statement hidden behind a // comment. The game's lines hold several statements, so a comment put in the middle of
//    a line switches off everything after it without any error (this has happened: the flash of a troll that was hit).
// 2. No error that disappears without a trace: `catch(e){}` and `.catch(()=>{})` hid broken effects for months. The game has
//    logErr (counted, shown with the FPS counter, fails the browser test) and `ignore` for a "no" that is a normal answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';

const parsing = src => ({ ecmaVersion: 'latest', sourceType: /^\s*(import|export)\b/m.test(src) ? 'module' : 'script', allowReturnOutsideFunction: true, allowHashBang: true, locations: true });
const root = fileURLToPath(new URL('..', import.meta.url));
const list = dir => readdirSync(root + dir).filter(f => /\.(js|mjs|cjs)$/.test(f)).map(f => dir + '/' + f);
const files = ['src', 'src/game', 'src/trollgen', 'src/shared', 'mp-server', 'mp-server/public'].flatMap(list);

// "x = 1;", "m.t += dt;" or "spawn(a, b);" inside the comment
const CODE = [/[\w\]).]\s*(?:=|\+=|-=|\*=)\s*[^=\s>][^;]*;/, /\b[\w.]+\([^)]*\);/];

export function swallowed(src, name = 'text') {
  const out = [], lines = src.split('\n');
  parse(src, {
    ...parsing(src),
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

export function silent(src, name = 'text') {
  const out = [], comments = [], empty = f => f && /Function/.test(f.type) && f.body.type === 'BlockStatement' && !f.body.body.length;
  const said = n => comments.some(([a, b]) => a > n.start && b < n.end);                     // an empty block may say why it is empty
  const walk = n => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n.type !== 'string') return;
    const bad = n.type === 'CatchClause' ? !n.body.body.length && !said(n.body)
      : n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && (n.callee.property.name === 'catch' ? empty(n.arguments[0]) : n.callee.property.name === 'then' && empty(n.arguments[1]));
    if (bad) out.push(`${name}:${n.loc.start.line} ${src.slice(n.start, n.start + 80).split('\n')[0]}`);
    for (const k in n) if (k !== 'loc') walk(n[k]);
  };
  walk(parse(src, { ...parsing(src), onComment: (block, text, a, b) => comments.push([a, b]) }));
  return out;
}

test('the check finds an error that disappears', () => {
  assert.equal(silent('try{ a(); }catch(_e){}').length, 1);
  assert.equal(silent('try{ a(); }catch{}').length, 1);
  assert.equal(silent('p.catch(()=>{}); p.then(a,()=>{});').length, 2);
  assert.equal(silent("try{ a(); }catch(e){ logErr('a',e); } p.catch(ignore); p.then(()=>{}); try{ b(); }catch{ /* already closed */ }").length, 0);
});

test('no error disappears without a trace', () => {
  const bad = files.flatMap(f => silent(readFileSync(root + f, 'utf8'), f));
  assert.deepEqual(bad, []);
});
