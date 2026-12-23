// Module boundaries for source files that share one scope.
//
// The files of src/game (and of src/trollgen) are joined into one module, see concat-modules.js, so the language itself does not
// stop a file from using the private helpers of another one, or a name that exists nowhere. Every file therefore says near its
// top what the others may use:
//
//   /* KIAD: clamp, rand, tr                    names other files may read or call
//      ÍRHATÓ: lang, booted */                  names other files may also assign to
//
// Everything else is private to the file. The build and tests/modules.test.mjs read the sources and refuse
//   - a private name used by another file, a name assigned to by another file that is not listed as ÍRHATÓ,
//   - a name that is declared nowhere (typing error) or in two files (the later one would silently win),
//   - a name that nothing uses, and a listed name that no other file uses any more,
//   - a const, let or class used while the page is loading before its own file has run (the game would hang on the loading screen).
//
//   node build/module-map.js                    one line per file: size, names given, names taken
//   node build/module-map.js 24-carnage         what this file gives to whom and takes from whom
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';
import { fileURLToPath } from 'node:url';

const isFn = n => /Function/.test(n.type);

// what the browser gives; anything else that is not declared is a mistake
const BROWSER = new Set(('Array ArrayBuffer Audio Blob Boolean DataView Date Error Event Float32Array Float64Array Image Infinity Int16Array Int32Array Int8Array ' +
  'JSON Map Math NaN Number Object Promise RegExp Set String Symbol TextDecoder URL URLSearchParams Uint16Array Uint32Array Uint8Array Uint8ClampedArray WeakMap WeakSet ' +
  'addEventListener atob btoa cancelAnimationFrame clearInterval clearTimeout console crypto devicePixelRatio document fetch getComputedStyle history innerHeight innerWidth isFinite isNaN ' +
  'localStorage location matchMedia navigator parseFloat parseInt performance queueMicrotask requestAnimationFrame removeEventListener screen setInterval setTimeout ' +
  'structuredClone undefined window').split(' '));

// names bound by a pattern: a, {a, b: c, ...d}, [e, f = 1]
function bound(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach(q => bound(q.type === 'RestElement' ? q.argument : q.value, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach(q => bound(q, out));
  else if (p.type === 'AssignmentPattern') bound(p.left, out);
  else if (p.type === 'RestElement') bound(p.argument, out);
  return out;
}

// `var` and, for a function body or a program, also what its blocks hoist
function hoisted(node, out) {
  if (Array.isArray(node)) { node.forEach(n => hoisted(n, out)); return; }
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') node.declarations.forEach(d => bound(d.id, out));
  if (isFn(node) || node.type === 'ClassBody') return;
  for (const k in node) if (k !== 'type' && node[k] && typeof node[k] === 'object') hoisted(node[k], out);
}

function lexical(body, out) {
  for (const n of body) {
    if (n.type === 'VariableDeclaration' && n.kind !== 'var') n.declarations.forEach(d => bound(d.id, out));
    else if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) out.push(n.id.name);
  }
  return out;
}

/**
 * One source text -> { decl, uses, sets, own, gives, open, lines }
 *   decl   Map(name -> { kind, line })   top-level declarations
 *   uses   Map(name -> { line, load })   names that the text does not declare itself; load: used while the file is being loaded,
 *                                        not only later from inside a function
 *   sets   Map(name -> { line })         names (own or foreign) that are assigned to
 *   own    Set(name)                     own top-level names the text itself reads
 *   gives, open   Set(name)              the KIAD and ÍRHATÓ lists
 */
export function analyse(src) {
  const ast = parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowReturnOutsideFunction: true });
  const decl = new Map(), uses = new Map(), sets = new Map(), own = new Set();
  for (const n of ast.body) {
    const add = (name, kind, line) => decl.set(name, { kind, line });
    if (n.type === 'VariableDeclaration') n.declarations.forEach(d => bound(d.id).forEach(x => add(x, n.kind, d.loc.start.line)));
    else if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) add(n.id.name, n.type === 'FunctionDeclaration' ? 'function' : 'class', n.loc.start.line);
  }
  { const v = []; hoisted(ast.body, v); for (const x of v) if (!decl.has(x)) decl.set(x, { kind: 'var', line: 0 }); }

  const scopes = [];
  const known = name => scopes.some(s => s.has(name));
  const use = (id, set, depth) => {
    if (known(id.name)) return;
    if (set && !sets.has(id.name)) sets.set(id.name, { line: id.loc.start.line });
    if (decl.has(id.name)) { if (!set) own.add(id.name); return; }
    const q = uses.get(id.name);
    if (!q) uses.set(id.name, { line: id.loc.start.line, load: depth === 0 });
    else if (depth === 0 && !q.load) { q.load = true; q.line = id.loc.start.line; }
  };
  const target = (p, depth) => {                          // left side of an assignment
    if (p.type === 'Identifier') use(p, true, depth);
    else if (p.type === 'ObjectPattern') p.properties.forEach(q => { if (q.computed) walk(q.key, depth); target(q.type === 'RestElement' ? q.argument : q.value, depth); });
    else if (p.type === 'ArrayPattern') p.elements.forEach(q => q && target(q, depth));
    else if (p.type === 'AssignmentPattern') { target(p.left, depth); walk(p.right, depth); }
    else if (p.type === 'RestElement') target(p.argument, depth);
    else walk(p, depth);
  };
  const defaults = (p, depth) => {                        // expressions inside a declaring pattern
    if (!p) return;
    if (p.type === 'ObjectPattern') p.properties.forEach(q => { if (q.computed) walk(q.key, depth); defaults(q.type === 'RestElement' ? q.argument : q.value, depth); });
    else if (p.type === 'ArrayPattern') p.elements.forEach(q => defaults(q, depth));
    else if (p.type === 'AssignmentPattern') { defaults(p.left, depth); walk(p.right, depth); }
    else if (p.type === 'RestElement') defaults(p.argument, depth);
  };
  const inScope = (names, fn) => { scopes.push(new Set(names)); fn(); scopes.pop(); };
  function walk(n, depth) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(q => walk(q, depth)); return; }
    if (typeof n.type !== 'string') return;
    switch (n.type) {
      case 'Identifier': use(n, false, depth); return;
      case 'MemberExpression': walk(n.object, depth); if (n.computed) walk(n.property, depth); return;
      case 'Property': case 'PropertyDefinition': case 'MethodDefinition': if (n.computed) walk(n.key, depth); walk(n.value, depth); return;
      case 'LabeledStatement': walk(n.body, depth); return;
      case 'BreakStatement': case 'ContinueStatement': return;
      case 'AssignmentExpression': target(n.left, depth); if (n.operator !== '=' && n.left.type === 'Identifier') use(n.left, false, depth); walk(n.right, depth); return;
      case 'UpdateExpression': if (n.argument.type === 'Identifier') { use(n.argument, true, depth); use(n.argument, false, depth); } else walk(n.argument, depth); return;
      case 'VariableDeclaration': n.declarations.forEach(d => { defaults(d.id, depth); walk(d.init, depth); }); return;
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': {
        const head = n.type === 'ForStatement' ? n.init : n.left, names = [];
        if (head && head.type === 'VariableDeclaration' && head.kind !== 'var') head.declarations.forEach(d => bound(d.id, names));
        inScope(names, () => {
          if (n.type === 'ForStatement') { walk(n.init, depth); walk(n.test, depth); walk(n.update, depth); }
          else { if (head.type === 'VariableDeclaration') walk(head, depth); else target(head, depth); walk(n.right, depth); }
          walk(n.body, depth);
        });
        return;
      }
      case 'BlockStatement': case 'StaticBlock': inScope(lexical(n.body, []), () => walk(n.body, depth)); return;
      case 'SwitchStatement': walk(n.discriminant, depth); inScope(n.cases.reduce((o, c) => lexical(c.consequent, o), []), () => n.cases.forEach(c => { walk(c.test, depth); walk(c.consequent, depth); })); return;
      case 'CatchClause': inScope(bound(n.param), () => { defaults(n.param, depth); walk(n.body, depth); }); return;
      case 'ClassDeclaration': case 'ClassExpression': walk(n.superClass, depth); inScope(n.id ? [n.id.name] : [], () => walk(n.body.body, depth)); return;
      default:
    }
    if (isFn(n)) {
      const names = ['arguments']; n.params.forEach(p => bound(p, names));
      if (n.type === 'FunctionExpression' && n.id) names.push(n.id.name);
      if (n.body.type === 'BlockStatement') { hoisted(n.body.body, names); lexical(n.body.body, names); }
      // called on the spot: (function(){ … })() and (() => { … })() run while loading
      const d = n._now ? depth : depth + 1;
      inScope(names, () => { n.params.forEach(p => defaults(p, d)); if (n.body.type === 'BlockStatement') walk(n.body.body, d); else walk(n.body, d); });
      return;
    }
    if (n.type === 'CallExpression' && isFn(n.callee)) n.callee._now = true;
    for (const k in n) if (k !== 'type' && k !== 'loc' && n[k] && typeof n[k] === 'object') walk(n[k], depth);
  }
  walk(ast.body, 0);
  const list = tag => new Set(((src.match(new RegExp(`^(?:/\\*|  ) ?${tag}: ([^*]*?)(?=\\n   \\S+: |\\s*\\*/)`, 'm')) || [])[1] || '').split(/[,\s]+/).filter(Boolean));
  return { decl, uses, sets, own, gives: list('KIAD'), open: list('ÍRHATÓ'), lines: src.split('\n').length };
}

/** [{ name, text }] in loading order -> { files, problems }. `extra`: names that come from outside (imports, globals set by other modules). */
export function checkModules(sources, extra = []) {
  const problems = [], owner = new Map(), outside = new Set([...BROWSER, ...extra]);
  const files = sources.map(({ name, text }, i) => {
    let f;
    try { f = { name, ...analyse(text) }; } catch (e) { e.message = `${name}: ${e.message}`; throw e; }
    for (const [n, d] of f.decl) {
      if (owner.has(n)) problems.push(`${name}:${d.line} ${n} is already declared in ${sources[owner.get(n)].name}`); else owner.set(n, i);
    }
    return f;
  });
  const taken = new Map();                                // name -> files that use it
  files.forEach((f, i) => {
    for (const [n, u] of f.uses) {
      const o = owner.get(n);
      if (o === undefined) { if (!outside.has(n)) problems.push(`${f.name}:${u.line} ${n} is not declared anywhere`); continue; }
      if (!taken.has(n)) taken.set(n, new Set());
      taken.get(n).add(f.name);
      const from = files[o], kind = from.decl.get(n).kind;
      if (!from.gives.has(n) && !from.open.has(n)) problems.push(`${f.name}:${u.line} ${n} is private to ${from.name} (to share it, add it to the KIAD list there)`);
      if (u.load && o > i && kind !== 'function') problems.push(`${f.name}:${u.line} ${n} is used while loading, but ${from.name} declares it only later`);
    }
    for (const [n, u] of f.sets) {
      const o = owner.get(n);
      if (o === undefined ? outside.has(n) : o === i) continue;
      if (o === undefined) problems.push(`${f.name}:${u.line} ${n} is assigned to, but not declared anywhere`);
      else if (!files[o].open.has(n)) problems.push(`${f.name}:${u.line} ${n} belongs to ${files[o].name}, which does not list it as ÍRHATÓ (writable)`);
    }
  });
  const written = new Set(files.flatMap((f, i) => [...f.sets.keys()].filter(n => owner.has(n) && owner.get(n) !== i)));
  for (const f of files) {
    for (const n of [...f.gives, ...f.open]) {
      if (!f.decl.has(n)) problems.push(`${f.name}: ${n} is listed, but not declared here`);
      else if (!taken.has(n) && !written.has(n)) problems.push(`${f.name}: ${n} is listed, but no other file uses it`);
      else if (f.open.has(n) && !written.has(n)) problems.push(`${f.name}: ${n} is listed as ÍRHATÓ (writable), but no other file changes it`);
    }
    for (const [n, d] of f.decl) if (!taken.has(n) && !f.own.has(n)) problems.push(`${f.name}:${d.line} ${n} is not used anywhere`);
  }
  return { files, problems, owner, taken };
}

/** The files of a folder in loading order: [{ name, text }]. */
export function readFragments(dir) {
  return fs.readdirSync(dir).filter(f => /^\d\d-.+\.js$/.test(f)).sort().map(name => ({ name, file: path.join(dir, name), text: fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n') }));
}

// names that reach the sources from outside: imports in the header of the joined module and globals set by src/main.js
export const OUTSIDE = { game: ['THREE', 'TrollGen', 'SHARED'], trollgen: ['THREE', 'global'] };

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = fileURLToPath(new URL('../src/', import.meta.url)), want = process.argv[2];
  for (const dir of ['trollgen', 'game']) {
    const { files, problems, owner, taken } = checkModules(readFragments(root + dir), OUTSIDE[dir]);
    const from = f => { const m = new Map(); for (const n of f.uses.keys()) if (owner.has(n)) { const o = files[owner.get(n)].name; m.set(o, [...(m.get(o) || []), n]); } return m; };
    if (!want) for (const f of files) console.log(`${dir}/${f.name}`.padEnd(38), `${f.lines} lines`.padStart(10), `gives ${f.gives.size + f.open.size}`.padStart(10), `private ${f.decl.size - f.gives.size - f.open.size}`.padStart(12), `takes ${[...from(f).values()].flat().length} from ${from(f).size} files`.padStart(26));
    for (const f of files.filter(q => want && q.name.startsWith(want))) {
      console.log(`${dir}/${f.name}\n gives`);
      for (const n of [...f.gives, ...f.open]) console.log(`   ${n}${f.open.has(n) ? ' (writable)' : ''}  ->  ${[...(taken.get(n) || [])].join(', ')}`);
      console.log(' takes'); for (const [o, list] of from(f)) console.log(`   ${o}: ${list.join(', ')}`);
    }
    for (const p of problems) { console.error(`${dir}/${p}`); process.exitCode = 1; }
  }
}
