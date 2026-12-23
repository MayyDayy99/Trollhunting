// The files of src/game and src/trollgen share one scope, but each says which of its names the others may use
// (KIAD: read or call, ÍRHATÓ: also assign). build/module-map.js checks it; the build refuses the same problems.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { analyse, checkModules, readFragments, OUTSIDE } from '../build/module-map.js';

const check = (...texts) => checkModules(texts.map((text, i) => ({ name: 'abc'[i], text }))).problems;

test('a file may only use what another one gives', () => {
  assert.deepEqual(check('/* KIAD: f */\nfunction f(){ return g(); }\nfunction g(){ return 1; }\n', 'const x=f(); console.log(x);'), []);
  assert.match(check('function f(){}\n', 'f();')[0], /^b:1 f is private to a/);
  assert.match(check('/* KIAD: n */\nlet n=0;\n', 'console.log(n); n=1;')[0], /^b:1 n belongs to a, which does not list it as ÍRHATÓ/);
  assert.deepEqual(check('/* KIAD: f\n   ÍRHATÓ: n, m */\nlet n=0, m=0; function f(){}\n', 'f(n,m); n++; [m]=[2];'), []);
});

test('the lists hold nothing that is not needed', () => {
  assert.match(check('/* KIAD: f, g */\nfunction f(){} f();\n', 'console.log(1);').join('\n'), /f is listed, but no other file uses it[^]*g is listed, but not declared here/);
  assert.match(check('/* ÍRHATÓ: n */\nlet n=0;\n', 'console.log(n);')[0], /n is listed as ÍRHATÓ \(writable\), but no other file changes it/);
  assert.match(check('function f(){}')[0], /^a:1 f is not used anywhere/);
});

test('typing errors, double names and too early use are found', () => {
  assert.match(check('consle.log(1);')[0], /^a:1 consle is not declared anywhere/);
  assert.match(check('var f=1; f=f+1;', 'function f(){} f();')[0], /^b:1 f is already declared in a/);
  assert.match(check('const y=x+1; console.log(y);', '/* KIAD: x */\nconst x=1;')[0], /^a:1 x is used while loading, but b declares it only later/);
  assert.match(check('(()=>{ console.log(x); })();', '/* KIAD: x */\nconst x=1;')[0], /while loading/, 'a function that runs on the spot');
  assert.deepEqual(check('function f(){ return x+g(); } f; g();', '/* KIAD: x, g */\nconst x=1; function g(){}'), [], 'later calls and hoisted functions are fine');
});

test('only real uses of a name count', () => {
  const uses = src => [...analyse(src).uses.keys()].sort();
  assert.deepEqual(uses('o.a.b; ({c:1, d(){}, [e]:2}); lab: for(;;){ break lab; }'), ['e', 'o']);
  assert.deepEqual(uses('function f({a, b:c=d}, ...r){ let g=a+c+r.length; { const h=g; var i=h; } return i+j; }'), ['d', 'j']);
  assert.deepEqual(uses('for(const [k,v] of m) k(v); try{ a(); }catch(e){ e.x; } (function n(){ n(arguments); })(); class A extends B { m(){ return A; } }'), ['B', 'a', 'm']);
  assert.deepEqual(uses('({a, b:[c]}=q); switch(s){ case 1: let t=1; u(t); }'), ['a', 'c', 'q', 's', 'u']);
});

for (const dir of ['trollgen', 'game']) test(`src/${dir}: every file keeps to what the others give`, () => {
  const { files, problems } = checkModules(readFragments(fileURLToPath(new URL(`../src/${dir}`, import.meta.url))), OUTSIDE[dir]);
  assert.ok(files.length > 10);
  assert.deepEqual(problems, []);
});
