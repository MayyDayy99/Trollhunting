// The browser side of the co-op against the server side: both speak the same protocol, and nothing the server sends is left without a picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PROTO as SHARED_PROTO, TRAPS } from '../src/shared/config.js';
import { connectCoop, PROTO } from '../mp-server/public/net-client.js';

const root = new URL('..', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8');
const server = readdirSync(new URL('mp-server/', root)).filter(f => f.endsWith('.js')).map(f => read(`mp-server/${f}`)).join('\n');

/** A client on a socket that only writes down what goes out. `welcome` is what the server answers to the join. */
function client(welcome, opts = {}) {
  const sent = [], on = {}; let sockets = 0;
  globalThis.WebSocket = class { static OPEN = 1; constructor() { this.readyState = 1; sockets++; } addEventListener(k, f) { on[k] = f; } send(s) { sent.push(JSON.parse(s)); } close() {} };
  const net = connectCoop({ url: 'ws://test', room: 'ABCD', name: 'Hiúz', ...opts });
  on.open(); on.message({ data: JSON.stringify({ t: 'welcome', id: 'me', room: 'ABCD', token: 'secret', ...welcome }) });
  return { net, sent, last: () => sent[sent.length - 1], say: m => on.message({ data: JSON.stringify(m) }), drop: () => on.close(), get sockets() { return sockets; } };
}

test('client, server and shared rules name the same protocol', () => {
  assert.equal(PROTO, SHARED_PROTO);
  assert.match(read('mp-server/sim.js'), /t: 'welcome', proto: PROTO/);
});

test('the join says who comes: protocol, thumb or mouse, and the wolf as it is at that moment', () => {
  let lv = 3; const c = client({ proto: PROTO }, { touch: true, pet: () => ({ on: true, coat: 'moss', name: 'Moha', lv }) });
  assert.deepEqual(c.sent[0], { t: 'join', room: 'ABCD', name: 'Hiúz', proto: PROTO, touch: true, pet: { on: true, coat: 'moss', name: 'Moha', lv: 3 } });
  c.net.close(); lv = 4;
});

test('a hit names the arrow and the place, not the damage', () => {
  const c = client({ proto: PROTO });
  c.net.sendShot({ s: 7, from: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: -1 }, charge: 0.8, power: 0.8, perfect: true, el: 'fire' }); assert.equal(c.last().s, 7); assert.equal(c.last().perfect, 1);
  c.net.sendHit({ s: 7, monsterId: 'm1', zone: 'h', dmg: 9999, el: 'fire', charge: 1 }); assert.deepEqual(c.last(), { t: 'hit', s: 7, monsterId: 'm1', zone: 'h' });
  c.net.sendMelee({ monsterId: 'm1', head: false, el: 'ice', dmg: 9999 }); assert.deepEqual(c.last(), { t: 'melee', monsterId: 'm1', el: 'ice' });
  c.net.sendTrap({ s: 8, k: 'pod', i: 2 }); assert.deepEqual(c.last(), { t: 'trap', s: 8, k: 'pod', i: 2 });
  const n = c.sent.length; c.net.sendHeal(30); assert.equal(c.sent.length, n, 'the server finds the orbs by itself');
});

test('a server from before protocol 2 is still understood', () => {
  const c = client({}); assert.equal(c.net.proto, 0);
  c.net.sendHit({ s: 1, monsterId: 'm1', zone: 'h', dmg: 40, el: 'ice', charge: 0.5 }); assert.deepEqual(c.last(), { t: 'hit', monsterId: 'm1', headshot: true, dmg: 40, el: 'ice', charge: 0.5 });
  c.net.sendHeal(30); assert.deepEqual(c.last(), { t: 'heal', amt: 30 });
  const n = c.sent.length; c.net.sendTrap({ s: 1, k: 'log', i: 0 }); c.net.sendPet({ do: 'call' }); assert.equal(c.sent.length, n, 'it does not know these');
});

test('messages reach their hooks; an unknown one of a newer server does no harm', () => {
  const got = [], c = client({ proto: PROTO + 1 }, { onPlan: m => got.push(['plan', m.main]), onMonsterFx: L => got.push(['fx', L.length]), onPeerLeft: id => got.push(['left', id]) });
  c.say({ t: 'plan', n: 2, main: 4, lanes: [4] }); c.say({ t: 'monster_fx', fx: [{ k: 'x' }, { k: 'y' }] }); c.say({ t: 'peer_left', id: 'b' }); c.say({ t: 'something_new' });
  assert.deepEqual(got, [['plan', 4], ['fx', 2], ['left', 'b']]);
});

test('every effect of the server has its picture in the game', () => {
  const src = read('src/game/29-coop-fx.js'), at = src.indexOf('const COOP_FX={'), table = src.slice(at, src.indexOf('\n};', at));
  const kinds = new Set([...server.matchAll(/(?:fx\([\w.]+, |ev = )\{ k: '(\w+)'/g)].map(m => m[1])); for (const k of ['cast', 'wbolt', 'sbomb']) kinds.add(k);   // these three come from a table (CAST in trolls.js)
  assert.ok(kinds.size > 20, 'the list was found');
  for (const k of kinds) assert.match(table, new RegExp(`(^|[ ,{])${k}\\(e`, 'm'), `'${k}' has no handler in COOP_FX`);
  // traps: the four that lie on the map, and what the level module does with them
  const lv = read('src/game/17-level-tactics.js'); for (const k of ['pod', 'log', 'tar', 'rune', 'water', 'trapn']) assert.match(lv, new RegExp(`case '${k}':`), `LTAC.fx knows '${k}'`);
  assert.ok(TRAPS.pod && TRAPS.log && TRAPS.tar && TRAPS.rune);
});

test('what a troll or a wolf does is shown in co-op, too', () => {
  const wits = read('src/game/26-troll-wits.js'), brain = read('src/shared/brain.js'), wolf = read('src/game/26-wolf.js'), pet = read('src/shared/pet.js');
  const shown = (src, k) => new RegExp(`case '${k}'|k==='${k}'`).test(src);
  for (const [, k] of brain.matchAll(/\bemit\('(\w+)'/g)) assert.ok(shown(wits, k), `troll: ${k}`);
  for (const [, k] of pet.matchAll(/\bemit\('(\w+)'/g)) assert.ok(shown(wolf, k), `wolf: ${k}`);
});
