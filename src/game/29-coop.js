/* ===================== CO-OP (OPT-IN: only active with ?room=CODE) =====================
   Single-player is 100% unchanged when there is no ?room — `coop` stays null and every
   hook below is gated. r128, reuses makeMonster/killMonster/addScore/arrows pool/HUD vars.
   `coop` and the coopXxx() helpers are FUNCTION-DECLARATION / var hoisted to the IIFE top,
   so the hook edits in update()/fireArrow()/collision can reference them regardless of the
   fact that this block is textually inserted after frame(). ----------------------------- */
var coop = null;                                  // the connectCoop handle (null offline)
var coopMyId = null;                              // our server-assigned player id
var coopDowned = false;                           // FIX: saját elesés egyszeri kapuzása (szerver-auth)
var coopStarted = false;                          // FIX: volt-e már Start? (Start előtt nincs szerver-szörny; szünetben viszont reconcile fut)
var coopReviveAt = 0;                             // FIX: revive türelmi idő (elavult hp=0 state ne triggereljen gameOver-t)
var coopWelcomed = false;                          // v2: volt-e már welcome? (pid mellett a stabil id-vel detektáljuk az újracsatlakozást)
var coopHost = null;                               // szerver LAN IP-je a meghívó-linkhez (welcome.host)
var coopPeers = new Map();                        // peerId -> { g, buf, has, name } avatar
var coopRemoteById = new Map();                   // server monster netId -> local monster obj (also in monsters[])
var coopWaveNum = 0;                              // last server wave (for HUD)
var coopPeerArrows = [];                          // tiny tracer pool for peer shots
// ===== VÁRÓSZOBA (szinkron start): bárki nyomhat START-ot, mindenki egyszerre indul =====
var coopWaitEl=null, coopWaitListEl=null, coopWaitCountEl=null, coopWaitCodeEl=null, coopWaitWired=false;
var coopWaitRoster=[];        // legutóbbi szerver-roster [{id,name,playing}]
var coopInWaitRoom=false;     // épp a várószoba-overlay látszik?
function coopWireWait(){ if(coopWaitWired) return; coopWaitWired=true;
  coopWaitEl=document.getElementById('coopWait'); coopWaitListEl=document.getElementById('coopWaitList');
  coopWaitCountEl=document.getElementById('coopWaitCount'); coopWaitCodeEl=document.getElementById('coopWaitCode');
  const b=document.getElementById('coopStartBtn');
  if(b) b.addEventListener('click', function(){ if(coop){ coop.send({t:'start',map:coopMap()}); b.disabled=true; b.textContent=tr('coop.starting'); } });   // bárki indíthat; a szerver szinkronizál (NINCS helyi beginPlay)
}
function coopRenderWait(){ if(!coopWaitListEl) return;
  if(coopWaitCodeEl) coopWaitCodeEl.textContent=((coop&&coop.room)||_coopRoom||'----');
  if(coopWaitCountEl) coopWaitCountEl.textContent=String(coopWaitRoster.length||1);
  const frag=document.createDocumentFragment();
  for(const p of coopWaitRoster){ const li=document.createElement('li'); if(p.id===coopMyId) li.className='me';
    const dot=document.createElement('span'); dot.className='pd'; li.appendChild(dot);
    li.appendChild(document.createTextNode(p.id===coopMyId?tr('coop.you'):(p.name||'Archer')));
    if(p.playing){ const t=document.createElement('span'); t.className='tag'; t.textContent=tr('coop.playing'); li.appendChild(t); }
    frag.appendChild(li); }
  coopWaitListEl.replaceChildren(frag);
}
function coopShowWait(){ coopWireWait(); coopInWaitRoom=true; coopRenderWait();
  startScreen.classList.add('hide'); pauseScreen.classList.add('hide'); overScreen.classList.add('hide');
  if(coopWaitEl){ const b=document.getElementById('coopStartBtn'); if(b){ b.disabled=false; b.textContent=tr('coop.start'); } coopWaitEl.classList.remove('hide'); }
  if(document.pointerLockElement) document.exitPointerLock(); }
function coopHideWait(){ coopInWaitRoom=false; if(coopWaitEl) coopWaitEl.classList.add('hide'); }
const _coopParams = new URLSearchParams(location.search);
const _coopRoom   = (_coopParams.get('room')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8) || null;   // ugyanaz a szűrés, mint a szerveren (a kód a lapra is kikerül); null => egyjátékos
{ const b=document.getElementById('langBtn'); if(b) b.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation(); setLang(lang==='hu'?'en':'hu', true, true); }); applyI18n(); }

function coopActive(){ return !!coop; }
/* A pályát csak a kliens ismeri: a START viszi el a szervernek, mi szilárd a trolloknak, és min nem látnak át (alakok: mp-server/nav.js readMap).
   Minden játékosnál ugyanaz épül fel (00-core.js worldSeed), ezért mindegy, ki indít. */
function coopMap(){ const f=v=>Math.round(v*100)/100, M=[];
  for(const s of SOLIDS){ const c=s.kind==='cyl', deck=s.bottom>=OVERHEAD; if(deck?(c||!s.climb):!s.mob) continue;
    if(Math.hypot(c?s.x:(s.minX+s.maxX)/2, c?s.z:(s.minZ+s.maxZ)/2)>60) continue;
    const top=f(s.top>0?s.top:s.atop!=null?s.atop:99), q=c?[f(s.x),f(s.z),f(s.r),top]:[f(s.minX),f(s.maxX),f(s.minZ),f(s.maxZ),top];
    if(deck) q.push(f(s.abot!=null?s.abot:s.bottom)); M.push(q); }
  return M; }

/* ---- buffered entity interpolation (kills the 20Hz chase-latest jitter) ----
   Each networked entity (peer + remote monster) keeps a tiny ring of timestamped
   snapshots. We render it at (now - INTERP_DELAY_MS) by lerping between the two
   bracketing snapshots, so motion is smooth even though authority arrives @20Hz. */
const COOP_INTERP_DELAY_MS = 110;   // render ~2 ticks in the past (20Hz => 50ms/tick)
const COOP_BUF_MAX = 24;            // ~1.2s of history @20Hz; plenty for trimming
function coopNow(){ return performance.now(); }
/* push a timestamped snapshot onto an entity buffer (monotonic, trimmed) */
function coopPushSnap(buf, x, y, z, yaw, pitch){
  const t = coopNow();
  const last = buf.length ? buf[buf.length-1] : null;
  if(last && t - last.t < 1) return;            // ignore duplicate same-frame stamps
  buf.push({ t, x, y, z, yaw, pitch:pitch||0 });
  // trim by count and by age (keep a little past the render delay)
  while(buf.length > COOP_BUF_MAX) buf.shift();
  const cutoff = t - (COOP_INTERP_DELAY_MS + 400);
  while(buf.length > 2 && buf[0].t < cutoff) buf.shift();
}
/* sample a buffer at renderTime; writes into out {x,y,z,yaw,pitch}. returns false if empty.
   yaw is lerped along the shortest arc. Falls back to newest when the buffer is short
   or the render time is outside the buffered window. */
function coopSampleBuf(buf, renderTime, out){
  const n = buf.length;
  if(n === 0) return false;
  const newest = buf[n-1];
  const oldest = buf[0], end = n===1||renderTime>=newest.t ? newest : (renderTime<=oldest.t ? oldest : null);
  if(end){ out.x=end.x; out.y=end.y; out.z=end.z; out.yaw=end.yaw; out.pitch=end.pitch; return true; }
  // find bracketing pair a (<=renderTime) and b (>renderTime)
  let a = buf[0], b = buf[1];
  for(let i=1;i<n;i++){ if(buf[i].t >= renderTime){ b=buf[i]; a=buf[i-1]; break; } }
  const span = b.t - a.t;
  const f = span > 0 ? (renderTime - a.t)/span : 0;
  out.x = a.x + (b.x-a.x)*f;
  out.y = a.y + (b.y-a.y)*f;
  out.z = a.z + (b.z-a.z)*f;
  let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  out.yaw = a.yaw + dy*f;
  out.pitch = a.pitch + (b.pitch-a.pitch)*f;
  return true;
}
const _coopSample = { x:0, y:0, z:0, yaw:0, pitch:0 };   // scratch, reused each sample

/* ---- csapatpanel állapota ---- */
var coopHudEl = null, coopHudPlayersEl = null;
var coopConnected = false;                        // megszakadt kapcsolatnál a panel fejlécében kiírjuk

/* ---- társ létrehozása (a figura: 29-coop-avatar.js) ---- */
function coopMakePeer(id, name){
  if(coopPeers.has(id)) return coopPeers.get(id);
  const PCOL=[0x36c5ff,0xffd27a,0x9f6aff,0x5fd08a], colHex=PCOL[coopPeers.size % PCOL.length], av=AVATAR.build(colHex);   // minden játékos kap egy megkülönböztető színt (csatlakozási sorrend szerint)
  scene.add(av.g);
  const base=name||'Archer'; let same=1; for(const p of coopPeers.values()) if(p.base===base) same++;
  const peer={ g:av.g, av, base, name:same>1?base+' '+same:base, color:colHex, buf:[], has:false, hp:100, alive:true };
  coopPeers.set(id, peer);
  if(coopHudEl) coopUpdateHudPlayers();
  return peer;
}
function coopRemovePeer(id){
  const p = coopPeers.get(id); if(!p) return;
  scene.remove(p.g);
  AVATAR.dispose(p.av);
  coopPeers.delete(id);
  if(coopHudEl) coopUpdateHudPlayers();
}

/* ---- server monster reconciliation: build a real troll, tag it, share monsters[] ---- */
function coopTrollTypeId(t){ return (typeof t==='string' && TROLL_TYPES[t]) ? t : 'grunt'; }
function coopEnsureMonster(sm){
  if(!coopStarted) return null;        // FIX: Start előtt ne hozz létre szerver-szörnyet; szünetben igen
  const netId = sm.id;
  let m = coopRemoteById.get(netId);
  if(!m){
    const id = coopTrollTypeId(sm.type);
    const sc = (typeof sm.scale==='number' && sm.scale>0) ? sm.scale : ((TROLL_TYPES[id] && TROLL_TYPES[id].scaleMul) || 1.0); // típus-helyes méret (a szerver most már küld scale-t)
    const hp = (typeof sm.hp==='number') ? sm.hp : (typeof sm.maxHp==='number'?sm.maxHp:40);
    m = makeMonster(id, sc, hp, (typeof sm.speed==='number'?sm.speed:2), (sm.el!==undefined?sm.el:null), sm.seed);   // RANDOM ELEM + TROLLGEN-SEED: a szerver sorsolta (monsterView.el/.seed) -> minden kliens UGYANAZT a trollt építi
    m.coopRemote = true;            // <- collision loop reports this; AI/local-death gated by it
    m.netId = netId;
    if(typeof sm.maxHp==='number') m.maxHp = sm.maxHp;
    const p = sm.pos||{x:0,y:GROUND_Y,z:0};
    m.g.position.set(p.x, p.y!=null?p.y:GROUND_Y, p.z);
    m.coopBuf = [];                 // timestamped authority snapshots for interpolation
    monsters.push(m);               // share the SAME array the renderer/collision/radar already use
    m.rangedTimer=0;   // a távoli köpködő / lidérc csak a szerver jelzésére kezd felhúzni
    coopRemoteById.set(netId, m);
    if(LTAC.emptyHanded(m)===false) coop.send({t:'guard',id:netId});   // pajzzsal, két pengével nem dob követ: a külsejét csak a kliens tudja
  }
  // push the authority snapshot into the interpolation buffer + update hp
  const p = sm.pos; if(p){
    const yaw = (m.coopBuf.length ? m.coopBuf[m.coopBuf.length-1].yaw : m.g.rotation.y);
    coopPushSnap(m.coopBuf, p.x, (p.y!=null?p.y:GROUND_Y), p.z, yaw);
  }
  if(typeof sm.hp==='number') m.hp = sm.hp;
  coopApplyStatusVisual(m, sm.st);   // ELEM: szerver-státusz -> vizuális aura/szem-tint/jégburok a távoli trollon
  return m;
}
function coopReconcileMonsters(serverMons){
  if(!coopStarted) return;             // FIX: Start után mindig (szünetben is) reconcile
  const seen = new Set();
  if(Array.isArray(serverMons)) for(const sm of serverMons){ if(sm && sm.id!=null){ coopEnsureMonster(sm); seen.add(sm.id); } }
  // monsters the server dropped without an explicit kill (e.g. wave reset) -> remove quietly
  for(const [netId, m] of coopRemoteById){
    if(!seen.has(netId) && m.alive && m.dying<=0){
      const idx = monsters.indexOf(m);
      if(idx>=0){ scene.remove(m.g); disposeMonster(m); monsters.splice(idx,1); }
      coopRemoteById.delete(netId);
    }
  }
}
/* server confirmed a kill -> play the existing death anim (it auto-removes from monsters[]) */
function coopKillRemote(netId, headshot){
  const m = coopRemoteById.get(netId);
  coopRemoteById.delete(netId);
  if(m && m.alive){ const _s=score; killMonster(m, !!headshot); score=_s; scoreN.textContent=_s; } // FIX: a pontot a szerver adja, ne dupláz
}
/* ELEM co-op: a szerver `st` összefoglalójából VIZUÁLIS státusz a TÁVOLI trollon (aura/szem-tint/jégburok). A hp/DoT/AI a szerveré. */
function coopApplyStatusVisual(m, st){
  const e=(st&&st.e)||null;
  if(e!==m.statusEl){ m.statusEl=e; m.statusStacks=st?(st.s||1):1;
    if(e){ const cfg=STATUS_CFG[e]; if(m._eyeBase==null && m.eyes&&m.eyes[0]) m._eyeBase=m.eyes[0].material.emissive.getHex(); if(m.eyes&&cfg) m.eyes.forEach(x=>x.material.emissive.setHex(cfg.tint)); }
    else if(m._eyeBase!=null && m.eyes) m.eyes.forEach(x=>x.material.emissive.setHex(m._eyeBase)); }
  const frozen=!!(st&&st.f);
  if(frozen){ if(!m.iceShell || !m.iceShell.userData.full){ removeIceShell(m); m.iceShell=buildIceShell(m,true); m.g.add(m.iceShell); } }
  else if(e==='ice'){ if(!m.iceShell) freezeEncase(m); else if(m.iceShell.userData.full){ removeIceShell(m); freezeEncase(m); } }
  else if(m.iceShell) removeIceShell(m);
  m.frozenSolid=frozen?1:0;
}
/* ELEM co-op: vizuál-only reakció-villanás a megadott talajponton */
// ELNYELÉS-TELL (rossz elem): befelé-omló gyűrű + felfelé szálló motesok + 'ELNYELTE!' — másképp olvas, mint egy sebző becsapódás
function absorbTellAt(x, z, el){ const y=GROUND_Y+1.2, col=(TROLL_EL[el]&&TROLL_EL[el].aura)||0x9becff;
  EFX.ring(x, GROUND_Y+0.05, z, col, 3.2, 0.4, 0.5, 0.85);   // BEFELÉ (r0>r1) -> 'beszívás', nem terjedő sebző-gyűrű
  EFX.flash(x, y, z, col, 0.5, 2.0, 0.28, 0.9); EFX.light(x, y, z, col, 2.4, 0.22);
  for(let i=0;i<10;i++){ const a=rand(0,6.28); RP.spawn(x+Math.cos(a)*0.6, y-0.4, z+Math.sin(a)*0.6, Math.cos(a)*1.2, rand(1.5,3.0), Math.sin(a)*1.2, col, rand(0.35,0.6), 0.02, rand(0.5,0.9), -1.0, 1.4); }
  toast(tr('toast.absorb')); if(AUD.hit) AUD.hit(); }
function absorbTell(m, el){ m.hurtFlash=0; absorbTellAt(m.g.position.x, m.g.position.z, el); }
function reactionFxVisual(kind, x, z){ const y=GROUND_Y+1.2;   // co-op: a szerver által eldöntött reakció LÁTVÁNYA (az SP applyReaction receptjeivel azonos stílus)
  if(kind==='overload'){ VFX.column(x,GROUND_Y,z,0.8,13,0x8fb8ff,0.34); VFX.flare(x,y,z,0x9fc4ff,4.2,0.22); EFX.ring(x,GROUND_Y+0.05,z,0x9fd0ff,0.5,9,0.5,0.9); EFX.light(x,y,z,0xbfe6ff,4.5,0.3);
    VFX.spray(x,y,z,22,[0xffffff,0xbfe9ff,0xa98cff],12,{up:-0.3,life:0.4,grav:8,w:0.022,len:0.04}); VFX.decal(x,GROUND_Y,z,2.4,1,0x0a0c14,0.8,6,0x7fb4ff,1.4); shake=Math.max(shake,0.4); toast(tr('toast.overload')); }
  else if(kind==='steam'){ VFX.flare(x,y,z,0xdfeeff,3.0,0.18); VFX.spray(x,y,z,14,[0xffffff,0xcfe6ff],7,{up:0,lift:2,life:0.5,grav:10,w:0.022,len:0.05}); for(let i=0;i<14;i++) SMK.spawn(x+rand(-0.3,0.3),y,z+rand(-0.3,0.3),rand(-1,1),rand(0.5,1.6),rand(-1,1),0xdfeaf2,0.8,2.2,0.9,-0.5,0.8,0.7); toast(tr('toast.steam')); }
  else if(kind==='ignite'){ VFX.ball(x,y,z,0.6,2.6,0.55,VFX.PAL.fire); VFX.ball(x,y,z,0.4,1.5,0.4,VFX.PAL.toxic); VFX.flare(x,y,z,0xff9a3a,4.5,0.2); EFX.ring(x,GROUND_Y+0.05,z,0x9fdc4a,0.4,5.5,0.45,0.85); EFX.light(x,y,z,0xff7a3d,4.5,0.35);
    VFX.spray(x,y,z,26,[0xffd27a,0xff8a3a,0xff5a2a,0x9fdc4a],10,{up:-0.1,lift:2,life:0.7,grav:8,w:0.022,len:0.05}); VFX.decal(x,GROUND_Y,z,2.8,0,0x120805,0.75,9,0xff6a1a,2.6); shake=Math.max(shake,0.4); toast(tr('toast.ignite')); }
  else if(kind==='galvanic'){ VFX.flare(x,y,z,0xb8f25a,1.8,0.16); VFX.spray(x,y,z,10,[0x9fdc4a,0xc8f060],6,{up:-0.2,lift:1,life:0.4,grav:11,w:0.024,len:0.05}); EFX.light(x,y,z,0x9fdc4a,2.2,0.2); toast(tr('toast.galvanic')); }
  else if(kind==='frostrot'){ VFX.flare(x,y,z,0x9fdcff,1.8,0.18); EFX.ring(x,GROUND_Y+0.05,z,0x9fd2ff,0.3,2.6,0.4,0.8); }
  else if(kind==='nova'){ EFX.flash(x,GROUND_Y+2,z,0xbcd4ff,1,ARENA_R*0.8,0.5,0.4); EFX.ring(x,GROUND_Y+0.05,z,0x9fd2ff,1,ARENA_R,0.9,0.95); VFX.column(x,GROUND_Y,z,1.5,26,0xbcd4ff,0.7); VFX.flare(x,GROUND_Y+1.6,z,0xbcd4ff,7,0.3); EFX.light(x,GROUND_Y+3,z,0xffffff,9,0.7); shake=Math.max(shake,0.7); toast(tr('toast.viharPlain')); }
}
/* ELEM co-op: a szerver monster_fx eseményeinek lejátszása (reakció/lánc/zóna/elemi halál) — vizuál-only */
function coopHandleFx(fx){ if(!Array.isArray(fx)) return;
  for(const e of fx){
    const who=e.id!=null?coopRemoteById.get(e.id):null;
    if(who && ['cast','wbolt','sbomb'].includes(e.k)){ who._castRecoil=1; who.casting=who.rangedTimer=0; if(who.gen) e.from=shotFrom(who,new THREE.Vector3()); }   // a szerver csak a troll helyét tudja: a lövés a kristályból / tenyérből / szájból indul
    if(e.k==='reaction'){ if(e.kind==='splash'){ const col=e.el==='fire'?0xff7a3d:e.el==='ice'?0x9fd0ff:0x9fdc4a, r=e.r||3; EFX.ring(e.x,GROUND_Y+0.05,e.z,col,0.4,r,0.4,0.7); EFX.flash(e.x,GROUND_Y+0.6,e.z,col,0.35,r*0.6,0.22); } else if(e.kind==='absorb'){ absorbTellAt(e.x, e.z, e.el); } else reactionFxVisual(e.kind, e.x, e.z); }   // ROSSZ-ELEM elnyelés tell (a szerver dönti el)
    else if(e.k==='chain' && e.from && e.to){ const c=(e.el==='poison')?0x9fdc4a:0xffffff; EFX.bolt(e.from.x,GROUND_Y+1.2,e.from.z, e.to.x,GROUND_Y+1.2,e.to.z, c, 0.16, 0.4); EFX.bolt(e.from.x,GROUND_Y+1.2,e.from.z, e.to.x,GROUND_Y+1.2,e.to.z, 0xb48cff, 0.16, 0.5); if(e.el!=='poison') ZAPBURST.spawn(e.to.x,GROUND_Y+1.2,e.to.z,2.1); }
    else if(e.k==='zone'){ spawnZone(e.kind, e.x, e.z, {}); }
    else if(e.k==='split'){ gore.burst(e.x,GROUND_Y+1.1,e.z,26,0x6f7a72,9,0.55); gore.burst(e.x,GROUND_Y+1.1,e.z,12,0xc98a3a,7,0.6); sparks.burst(e.x,GROUND_Y+1.1,e.z,16,0xffb24d,7,0.5); EFX.ring(e.x,GROUND_Y+0.05,e.z,0xc98a3a,0.5,3.6,0.5,0.85); EFX.flash(e.x,GROUND_Y+1.0,e.z,0xffce5a,0.5,3.0,0.22); shake=Math.max(shake,0.35); }   // OSZTÓDÁS FX (a szilánkokat a monsterView hozza)
    else if(e.k==='cast' && e.from && e.to){ EFX.bolt(e.from.x,e.from.y||GROUND_Y+2,e.from.z, e.to.x,e.to.y||GROUND_Y+1.3,e.to.z, 0x6fe0ff,0.16,0.3); EFX.flash(e.from.x,e.from.y||GROUND_Y+2,e.from.z,0x6fe0ff,0.4,1.6,0.25); }   // SÁMÁN arkán lövedék (a wither/HP a szerveré)
    else if(e.k==='beam' && who){ who._beamT=0.4; who._beamTo=e.target; if(e.target===coopMyId) showDmgDir(who.g.position.x,who.g.position.z); }   // SÁMÁN gyengítő-nyaláb: 4 Hz-en jön, a coopAct rajzolja folyamatosan (a HP/wither a szerver state-ből jön)
    else if(e.k==='swing' && who){ who._swing=e.dur||0.4; }   // közelharc: a troll most emeli ütésre a fegyverét, `dur` múlva csap le
    else if(e.k==='rock' && e.to){ EFX.ring(e.to.x,e.to.y+0.06,e.to.z,0xffb050,2.4,0.4,Math.min(1.4,e.dur||1),0.85); LTAC.coopRock(who,e.to,e.dur||2); }   // kő a fedélzeten táborozónak: a gyűrű mutatja, hová esik
    else if(e.k==='hurt'){ if(e.p===coopMyId){ showDmgDir(e.x,e.z); if(e.kb){ const dx=player.pos.x-e.x, dz=player.pos.z-e.z, d=Math.hypot(dx,dz)||1; knockPlayer(dx/d,dz/d,e.kb); } } }   // honnan jött az ütés (a HP a state-ben)
    else if(e.k==='kill'){ const m=coopRemoteById.get(e.id); if(m){ if(e.el) m.statusEl=e.el; coopKillRemote(e.id, false); } }   // elem-igazított halál a távoli trollon
    else if(e.k==='wbolt' && e.from && e.to){ EFX.bolt(e.from.x,e.from.y,e.from.z, e.to.x,e.to.y,e.to.z, 0x9becff,0.16,0.35); EFX.flash(e.from.x,e.from.y,e.from.z,0x9becff,0.4,1.6,0.25); EFX.flash(e.to.x,e.to.y,e.to.z,0x9fd0ff,0.5,1.8,0.3); }   // LIDÉRC jég-lövedék (HP a szerveré)
    else if(e.k==='wispaura'){ EFX.ring(e.x,GROUND_Y+0.06,e.z,0x9becff,0.25,(e.r||3)*2,0.3,0.4); }   // LIDÉRC erősítő-zóna pulzus
    else if(e.k==='warn'){ const c=e.col||0xff6a3d, d=Math.min(1.2, e.dur||0.8), y=GROUND_Y+(e.y||0); if(who){ if(who.typeId==='shaman') who.casting=d; else who.rangedTimer=d; } EFX.ring(e.x,y+0.06,e.z, c, 2.8, 0.5, d, 0.9); EFX.ring(e.x,y+0.06,e.z, 0xffffff, 1.0, 0.2, d, 0.5); EFX.light(e.x,y+0.4,e.z, c, 2.2, d); }   // TELEGRÁF: becsapódás-jelző (befelé húzódó gyűrű a windup alatt) -> a ranged támadás KIKERÜLHETŐ, ha ellépsz a pontról
    else if(e.k==='sbomb' && e.from && e.to){ EFX.bolt(e.from.x,e.from.y,e.from.z, e.to.x,e.to.y,e.to.z, 0x9acb3a,0.14,0.3); gore.burst(e.to.x,e.to.y-0.1,e.to.z,10,0x6b8f3a,4,0.4); }   // köpködő-bomba
  }
}

/* ---- a távoli troll mozdulatai: a szerver a helyét és a támadás kezdetét küldi (monster_fx), a fordulás, a fegyver-felhúzás és a csapás itt készül el ---- */
const _coopFoe={x:0,z:0,feet:0};
function coopFoe(x,z){ let best=1e9; const t=(q,feet)=>{ const d=(q.x-x)*(q.x-x)+(q.z-z)*(q.z-z); if(d<best){ best=d; _coopFoe.x=q.x; _coopFoe.z=q.z; _coopFoe.feet=feet; } };   // a szerver is a legközelebbi élő játékost támadja
  if(player.alive) t(player.pos,player.pos.y-1.7); for(const q of coopPeers.values()) if(q.has && q.alive!==false) t(q.g.position,q.g.position.y); return best<1e9?_coopFoe:null; }
const COOP_STRIKE={ brute:['bruteSlam',1.5], scout:['scoutClaw',0.38], shard:['shardJab',0.30], wisp:['wispBite',0.45] }, COOP_GRUNT=['gruntSmash',1.05];   // mozdulat + teljes hossz (26-troll-ai.js)
function coopAct(m,dt,t,dx,dz){
  if(m.frozenSolid>0){ m._swing=m.casting=m.rangedTimer=m._beamT=m.atkPhase=0; m.atkKind=null; m.beaming=false; return; }
  const p=m.g.position, foe=coopFoe(p.x,p.z), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const ux=foe?foe.x-p.x:0, uz=foe?foe.z-p.z:0, d=Math.hypot(ux,uz)||1e-4, busy=m._swing>0||m.atkPhase>0||m._thr>0||m.casting>0||m._beamT>0||m.rangedTimer>0, moves=dx*dx+dz*dz>1e-6;
  // a célpontja felé fordul (menet közben a haladás felé is), a feje mindig a célponton
  const face=foe?Math.atan2(ux,uz):moves?Math.atan2(dx,dz):m.g.rotation.y, lean=foe&&moves&&d>3.4&&!busy?clamp(wrap(Math.atan2(dx,dz)-face),-0.75,0.75)*0.62:0;
  m.g.rotation.y+=wrap(face+lean-m.g.rotation.y)*(1-Math.exp(-dt*12)); m._lookYaw=foe?wrap(face-m.g.rotation.y):0;
  trollAmbient(m,dt,t);
  // közelharc: közeledve emeli a fegyvert, a csapás pontosan akkor ér célba, amikor a szerver sebez
  const [kind,D]=COOP_STRIKE[m.typeId]||COOP_GRUNT, hit=ATK_HITFRAC[kind];
  if(m.atkPhase>0){ m.atkT+=dt; const u=m.atkPhase=Math.min(1,m.atkT/m.atkDur); if(!m.atkHit && u>=hit){ m.atkHit=true; strikeFX(m,kind,ux/d,uz/d,d); if(kind==='bruteSlam' && d<6) shake=Math.max(shake,0.3); } if(u>=1){ m.atkPhase=0; m.atkKind=null; } }
  if(m._swing>0){ m._swing-=dt; if(!m.atkPhase) m._preRaise=Math.min(1,(m._preRaise||0)+dt*7);
    const u=hit-Math.max(0,m._swing)/D; if(u>=ATK_WIND[kind]*(m._preRaise||0)){ m._swing=0; m.atkKind=kind; m.atkDur=D; m.atkT=u*D; m.atkPhase=Math.max(1e-4,u); m.atkHit=false; if(m.gen) motionRig(m).atk=0; } }
  else if(!m.atkPhase) m._preRaise=foe && foe.feet<p.y+2.4 && m.typeId!=='shaman' && m.typeId!=='spitter' ? Math.pow(clamp((4.2-d)/1.9,0,1),0.85) : Math.max(0,(m._preRaise||0)-dt*2.5);
  // varázslat: felhúzott pálca / bot a lövés előtt, folyamatos nyaláb. A lövés jele hálózaton jön: a felhúzás végén legfeljebb 0,25 mp-ig kivárja, hogy a kar ne essen le közben
  const wind=k=>{ if(!(m[k]>0)) return false; m[k]-=dt; if(m[k]>0) m._shotWait=0; else { m._shotWait=(m._shotWait||0)+dt; m[k]=m._shotWait<0.25?1e-4:0; } return m[k]>0; };
  if(wind('casting')){ if(m.staffCrystal) staffGlow(m,1.4+2.2*(1-m.casting/(m.type.castWind||1))); }
  wind('rangedTimer');
  if(m._thr>0) LTAC.windUp(m,dt);   // kődobás (17-level-tactics.js)
  m.beaming=m._beamT>0; if(m.beaming){ m._beamT-=dt; const q=m._beamTo===coopMyId?null:coopPeers.get(m._beamTo), b=q?q.g.position:player.pos;
    m._beam=_beamTo.set(b.x,q?b.y+1.4:b.y-0.3,b.z); }
}
/* ---- per-frame interpolation of peers + remote monsters (called from coopTick) ---- */
let _coopLast=0;
function coopInterp(dt){
  const now = coopNow(), renderTime = now - COOP_INTERP_DELAY_MS;   // render everyone slightly in the past
  const real = _coopLast ? Math.min(0.5,(now-_coopLast)/1000) : dt; _coopLast = now;   // a dt gyenge gépen le van vágva; a szerver ütése viszont valós időben ér célba
  // ---- peers: sample buffered transform, keep local walk-cycle facing ----
  for(const p of coopPeers.values()){
    if(!p.has || p.buf.length===0){ AVATAR.pose(p.av,dt,0,0); continue; }
    const ox=p.g.position.x, oz=p.g.position.z;
    if(coopSampleBuf(p.buf, renderTime, _coopSample)){
      p.g.position.set(_coopSample.x, _coopSample.y, _coopSample.z);
      p.g.rotation.y = _coopSample.yaw;   // yaw already interpolated along shortest arc
      p.av.pitch = _coopSample.pitch;
      p.g.visible = Math.hypot(_coopSample.x-player.pos.x, _coopSample.z-player.pos.z)>0.62 || Math.abs(_coopSample.y-player.pos.y+1.7)>1.9;   // ha épp egymásban álltok, ne a társ köpenyét lásd belülről
    }
    { const c=Math.cos(p.g.rotation.y), s=Math.sin(p.g.rotation.y), k=1/Math.max(dt,1e-3), vx=(p.g.position.x-ox)*k, vz=(p.g.position.z-oz)*k, j=Math.hypot(vx,vz)>30?0:1;   // világ -> saját tér (teleportnál nincs lépés)
      p.av.dead = p.alive===false; AVATAR.pose(p.av, dt, (vx*c-vz*s)*j, (vx*s+vz*c)*j); p.g.position.y += p.av.lift; }   // fekve a háta vastagságával feljebb
  }
  // ---- remote monsters: sample buffered position; what they do there is played locally ----
  const t = performance.now()*0.001;
  for(const m of coopRemoteById.values()){
    if(!(m.alive && m.dying<=0 && m.coopBuf)) continue;
    if(m.gen) motionRig(m);
    const p = m.g.position, px = p.x, pz = p.z;
    if(coopSampleBuf(m.coopBuf, renderTime, _coopSample)) p.set(_coopSample.x, _coopSample.y, _coopSample.z);
    mobStep(m,dt);   // a szerver sík pályát ismer: az emelvényre itt lép fel
    coopAct(m, real, t, p.x-px, p.z-pz);
    // gentle walk cycle so remote trolls aren't frozen statues
    if(m.gen){ animateMonster(m,dt); trollShots(m,real,t); continue; }
    m.walkPhase += dt*Math.max(2, m.speed*2);
    const sw = Math.sin(m.walkPhase)*0.5;
    if(m.legs){ m.legs.L.rotation.x = sw; m.legs.R.rotation.x = -sw; }
  }
}

/* HUD from server authority (score + wave) */
function coopApplyHud(s){
  if(typeof s.score==='number'){ score = s.score; scoreN.textContent = score; }
  if(typeof s.wave==='number' && s.wave!==coopWaveNum){ coopWaveNum = s.wave; wave = s.wave; setWaveHud(s.wave); }
}

/* a társak nyilai: ugyanaz a háló, sebesség és ív, mint a saját nyílé; fába, kőbe, földbe beleállnak, a trollban megállnak (a sebzést a szerver számolja, ez csak látvány) */
const PEER_TIP=new THREE.ConeGeometry(0.052,0.16,4);
function coopShowPeerArrow(a){
  if(!a || !a.from || !a.dir) return;
  let q = coopPeerArrows.find(x=>!x.active) || (coopPeerArrows.length>=24 ? coopPeerArrows.reduce((o,x)=>x.life>o.life?x:o) : null);
  if(!q){ const g=new THREE.Group(), tip=mesh(PEER_TIP,metalMat,0,0,-0.46,1,1,0.30); tip.rotation.x=-Math.PI/2; g.add(new THREE.Mesh(ARROW_GEO,arrowBodyMat)); g.add(tip); g.traverse(o=>{ if(o.isMesh) o.castShadow=true; }); scene.add(g);
    q={ g, vel:new THREE.Vector3(), prev:new THREE.Vector3(), hitSet:new Set(), active:false, stuck:false, life:0, el:'base' }; coopPeerArrows.push(q); }
  const el = (a.el && EL[a.el]) ? a.el : 'base', pw = clamp(a.power||0,0,1);
  q.g.position.set(a.from.x, a.from.y, a.from.z); q.vel.set(a.dir.x, a.dir.y, a.dir.z).normalize().multiplyScalar(22+pw*30);
  q.active=true; q.stuck=false; q.life=0; q.el=el; q.g.visible=true; orientArrow(q);
  sparks.burst(a.from.x,a.from.y,a.from.z,4, el!=='base'?EL[el].glow:0xffd27a, 4, 0.25);
  AUD.peerShot(Math.hypot(a.from.x-player.pos.x, a.from.z-player.pos.z));
  const _pr = (a.id!=null) ? coopPeers.get(a.id) : null; if(_pr) _pr.av.shot = 0;   // a lövő társon indul a kihúz -> elenged -> új nyíl mozdulat
}
function coopUpdatePeerArrows(dt){
  for(const q of coopPeerArrows){ if(!q.active) continue; q.life+=dt; const p=q.g.position;
    if(q.stuck ? q.life>4 : q.life>6){ q.active=false; q.g.visible=false; continue; } if(q.stuck) continue;
    q.prev.copy(p); p.addScaledVector(q.vel,dt); p.y-=0.5*GRAV*dt*dt; q.vel.y-=GRAV*dt;
    const H=arrowSweep(q); if(H.kind) p.lerpVectors(q.prev,p,H.t); orientArrow(q);
    if(q.el!=='base') RP.spawn(p.x,p.y,p.z, rand(-0.3,0.3),rand(-0.3,0.3),rand(-0.3,0.3), EL[q.el].trail, 0.3,0.02,0.25, 0,1.5);   // ELEM: társ-nyíl elemi nyoma
    if(H.kind==='solid' || H.kind==='ground'){ arrowThud(p.x,Math.max(p.y,GROUND_Y+0.1),p.z,q.vel.x,q.vel.z); plantArrow(q, H.kind==='solid'?0.13:0.17); }
    else if(H.kind){ if(H.m){ if(H.m.gen && window.TrollGen && (H.m.gen.stuckArrows||[]).length<8) TrollGen.stickArrow(H.m.gen, p, q.vel, q.el); if(q.el==='base') elementalImpact(p,'base',H.head); }   // elemi nyíl becsapódását a szerver találat-üzenete hozza
      q.active=false; q.g.visible=false; }
  }
}

/* called once per frame from the loop (see hookEdit) */
function coopTick(dt){
  if(!coop) return;
  coopInterp(dt);
  coopUpdatePeerArrows(dt);
  // throttled inside net-client (~20Hz)
  coop.sendInput({ pos:{x:player.pos.x,y:player.pos.y,z:player.pos.z}, yaw:player.yaw, pitch:player.pitch }); // FIX: hp/alive-t a szerver vezeti (közelharc) -> nincs tug-of-war
}

/* --- hook helpers called from the gated edits in fireArrow / collision --- */
function coopOnShot(start, fwd, charge){ if(coop) coop.sendShot({ from:{x:start.x,y:start.y,z:start.z}, dir:{x:fwd.x,y:fwd.y,z:fwd.z}, power:charge, el:currentElement, charge:charge }); }   // ELEM: az elemet+töltést is átküldjük
function coopOnLocalHit(hit, head, dmg, el, charge, mul){ if(coop && hit && hit.coopRemote && hit.netId!=null) coop.sendHit({ monsterId:hit.netId, headshot:head, dmg:dmg, el:el, charge:charge, mul:mul }); }   // mul: elemi-hatás szorzó (nyíl=1, ütés=0.25)
/* true when the LOCAL spawner / local kill / local AI must be suppressed for this monster */
function coopShouldSuppressLocalSpawner(){ return !!coop; }
function coopIsRemote(m){ return !!(coop && m && m.coopRemote); }

/* --- reset hook: a resetGame() hívja új játék / újrakezdés előtt (szellem-bug + revive) --- */
function coopOnReset(){
  if(!coop) return;
  coopRemoteById.clear();              // a meshek már törölve a resetGame ciklusban; csak a könyvelés ürül
  coopDowned = false;
  coopReviveAt = coopNow();            // FIX: türelmi idő egy elavult hp=0 state ellen
  // a szerver-autoritatív liveness miatt külön 'respawn' üzenettel élesztünk újra
  coop.send({ t:'respawn' });
}

/* ---- csapatpanel játék közben: a társak neve, színe és élete (stílus: hud.css, #coopHud). A szobakód és a meghívó a várószobában és a szünet-menüben van. ---- */
function coopBuildHud(){
  if(coopHudEl) return;
  const el = document.createElement('div'); el.id='coopHud';
  el.innerHTML = '<div class="ch"></div><ul></ul>';
  document.body.appendChild(el); document.body.classList.add('coop');
  coopHudEl = el; coopHudPlayersEl = el.querySelector('ul');
  document.querySelectorAll('.coopInvite').forEach(b=>{ b.classList.remove('hide'); b.addEventListener('click', ()=>coopCopyInvite(b)); });
}
function coopInviteUrl(){
  const code = (coop && coop.room) || _coopRoom || '';
  const u = new URL('./mohas-roham.html', location.href);
  if(coopHost) u.hostname=coopHost; // localhost -> LAN IP (a port marad)
  if(code) u.searchParams.set('room', code);
  u.searchParams.set('lang', lang);
  return u.toString();
}
function coopCopyInvite(btn){
  const url = coopInviteUrl();
  const done = ()=>{ btn.textContent=tr('coop.copied'); setTimeout(()=>{ btn.textContent=tr('coop.copy'); },1400); };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(done).catch(()=>coopCopyFallback(url, done));
  } else coopCopyFallback(url, done);
}
function coopCopyFallback(url, done){
  try{ const ta=document.createElement('textarea'); ta.value=url; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done(); }
  catch{ toast(url, 6000); }
}
function coopSetStatus(connected){
  coopConnected = !!connected;
  if(coopHudEl){ coopHudEl.classList.toggle('off', !coopConnected); coopHudEl.firstChild.textContent = coopConnected ? '' : tr('coop.reconnecting'); }
}
var coopHudKey = '';                              // a kirajzolt névsor: a sorokat csak változáskor építjük újra, az élet-csík külön frissül
function coopUpdateHudPlayers(){
  if(!coopHudPlayersEl) return;
  const key = [...coopPeers].map(([id,p])=>id+p.name).join('|');
  if(key!==coopHudKey || !coopHudPlayersEl.childNodes.length){ coopHudKey = key; const frag = document.createDocumentFragment();
    for(const p of coopPeers.values()){ const li=document.createElement('li'), dot=document.createElement('span'), nm=document.createElement('span'), bar=document.createElement('span'); p.fill=document.createElement('i'); p.row=li; p.hpShown=-1;
      dot.className='pd'; dot.style.background='#'+p.color.toString(16).padStart(6,'0'); nm.className='nm'; nm.textContent=p.name; bar.className='ph'; bar.appendChild(p.fill); li.append(dot,nm,bar); frag.appendChild(li); }
    if(!coopPeers.size){ const li=document.createElement('li'); li.className='none'; li.textContent=tr('coop.alone'); frag.appendChild(li); }
    coopHudPlayersEl.replaceChildren(frag); document.body.style.setProperty('--coopn', Math.max(1,coopPeers.size)); }
  for(const p of coopPeers.values()){ const hp = p.alive===false?0:(p.hp==null?100:p.hp); if(hp===p.hpShown) continue; p.hpShown=hp;
    p.fill.style.transform='scaleX('+clamp(hp/100,0,1)+')'; p.row.classList.toggle('low', hp>0&&hp<35); p.row.classList.toggle('down', hp<=0); }
}
/* ---- reconnect resync: rebuild peer/monster bookkeeping from a fresh welcome ----
   Clears any avatar/monster the new snapshot doesn't mention so reconnects can't
   leave stale duplicates, then recreates from the welcome's player list. */
function coopResync(info){
  const livePeerIds = new Set();
  if(Array.isArray(info.players)) for(const p of info.players){ if(p.id!==coopMyId) livePeerIds.add(p.id); }
  // drop peers no longer present (and any avatar that would otherwise duplicate)
  for(const id of [...coopPeers.keys()]){ if(!livePeerIds.has(id)) coopRemovePeer(id); }
  // drop all remote monsters; the next state frame re-creates the current ones
  for(const [netId, m] of coopRemoteById){
    const idx = monsters.indexOf(m);
    if(idx>=0){ scene.remove(m.g); disposeMonster(m); monsters.splice(idx,1); }
  }
  coopRemoteById.clear();
  // (re)create avatars for everyone still here (coopMakePeer is idempotent)
  if(Array.isArray(info.players)) for(const p of info.players){ if(p.id!==coopMyId) coopMakePeer(p.id, p.name); }
  coopUpdateHudPlayers();
}

/* hívónév: gépenként egyszer sorsolt, megmarad — így a csapattársak megkülönböztethetők (eddig mindenki "Archer" volt) */
function coopMyName(){
  const N=['Sólyom','Hiúz','Farkas','Bagoly','Medve','Róka','Karvaly','Borz','Szarvas','Holló','Vidra','Nyest']; let n=null;
  try{ n=localStorage.getItem('mr_name'); if(!n){ n=N[Math.floor(Math.random()*N.length)]; localStorage.setItem('mr_name',n); } }catch(_e){}
  return (n||N[0]).slice(0,24);
}
/* --- connect (only if ?room present) --- */
function coopConnect(){
  if(!_coopRoom || coop) return;
  const connectCoop = window.__coopConnect;
  if(!connectCoop){ console.warn('[coop] connectCoop unavailable; staying single-player'); return; }
  startScreen.classList.add('hide');   // FEJLESZTÉS: co-opban a várószoba veszi át a #start helyét (a welcome-ig se villanjon a sima Start)
  coop = connectCoop({
    room: _coopRoom==='NEW' ? undefined : _coopRoom,
    name: coopMyName(),
    onWelcome: (info)=>{ const reconnected = coopWelcomed; coopWelcomed=true; coopMyId=info.id; coopHost=info.host||coopHost; coopResync(info); if(typeof info.wave==='number') coopWaveNum=info.wave; coopSetStatus(true); toast((reconnected?tr('coop.reconnect'):'CO-OP: ')+info.room);
      if(Array.isArray(info.players)) coopWaitRoster=info.players.map(p=>({id:p.id,name:p.name,playing:!!p.playing}));
      if(!coopStarted && !running){ if(info.phase==='playing'){ coopHideWait(); beginPlay(); } else { coopShowWait(); } }   // FÁZIS-KAPU: 'lobby'->várószoba; 'playing'->late-join EGYBŐL beginPlay (különben üres aréna/láthatatlan troll)
    }, // v2: pid -> stabil id, ezért coopWelcomed-del detektálunk
    onState: (s)=>{
      coopApplyHud(s);
      if(Array.isArray(s.players)) for(const pv of s.players){
        if(pv.id===coopMyId){ // FIX: a saját HP-t a szerver vezeti (közelharc-sebzés) -> HUD + elesés
          if(typeof pv.hp==='number' && coopNow()-coopReviveAt>1500){ const before=player.hp; setHp(pv.hp);
            if(pv.hp<before) playerHurtFX(before-pv.hp); // co-op: a szerver-vezérelt sérülés is látványos
            if(pv.hp<=0 && !coopDowned){ coopDowned=true; player.alive=false; gameOver(); } }
          if(typeof pv.witherT==='number') player.witherT=pv.witherT;   // SÁMÁN-HEX: a szerver vezeti a gyengítést co-opban (a sebzés/újratöltés-szorzó így hiteles)
          continue; }
        const peer = coopMakePeer(pv.id, pv.name);
        if(pv.pos){
          const yaw = (typeof pv.yaw==='number') ? pv.yaw + Math.PI : (peer.buf.length?peer.buf[peer.buf.length-1].yaw:0); // server yaw -> face roughly correct
          coopPushSnap(peer.buf, pv.pos.x, (pv.pos.y!=null?pv.pos.y:1.7)-1.7, pv.pos.z, yaw, +pv.pitch||0);   // FIX: az avatar origója a LÁBÁNÁL van -> a kamera-magasságot (1.7) kell levonni, hogy a földön álljon (nem lebeg)
          peer.has=true;
        }
        if(typeof pv.hp==='number') peer.hp=pv.hp; peer.alive=pv.alive!==false;
      }
      coopReconcileMonsters(s.monsters);
      if(coopHudEl) coopUpdateHudPlayers();
    },
    onPeerJoined: (p)=>{ if(p && p.id!==coopMyId){ coopMakePeer(p.id, p.name); coopUpdateHudPlayers(); } },
    onPeerLeft:   (id)=>{ coopRemovePeer(id); coopUpdateHudPlayers(); },
    onArrow:      (a)=>{ coopShowPeerArrow(a); },
    onHit:        (h)=>{ if(typeof h.score==='number'){ score=h.score; scoreN.textContent=score; }
                         if(h.id!==coopMyId && !h.absorbed && h.el && h.el!=='base' && h.reactPos) elementalImpact({x:h.reactPos.x,y:GROUND_Y+1.2,z:h.reactPos.z}, h.el, h.headshot);   // társ találatának elemi becsapódása (absorbnál KIHAGYVA -> az 'absorb' elFx hozza a tellt)
                         if(h.killed && h.monsterId!=null){ const rm=coopRemoteById.get(h.monsterId); if(rm && h.el && h.el!=='base') rm.statusEl=h.el; coopKillRemote(h.monsterId, h.headshot); } },
    onMonsterFx:  (fx)=>{ coopHandleFx(fx); },   // ELEM: szerver reakció/lánc/zóna/elemi-halál FX
    onSpawnWave:  (w)=>{ if(typeof w.wave==='number'){ coopWaveNum=w.wave; wave=w.wave; setWaveHud(w.wave); AUD.wave(); toast(tr('toast.wave',{n:w.wave})); } },
    onPlayerDown: (id)=>{ if(id===coopMyId && !coopDowned){ coopDowned=true; player.alive=false; gameOver(); } }, // FIX: szerver-vezérelt elesés
    onRoomState: (rs)=>{ if(Array.isArray(rs.players)) coopWaitRoster=rs.players.map(p=>({id:p.id,name:p.name,playing:!!p.playing}));
      if(coopInWaitRoom) coopRenderWait();
      if(rs.phase==='lobby' && !running){ coopStarted=false; coopDowned=false; coopShowWait(); } },   // futam vége (mind meghalt) -> vissza a várószobába, újra-STARTolható
    onRoomStart: ()=>{ coopHideWait(); beginPlay(); },   // SZINKRON 'go': minden várakozó egyszerre kezd (beginPlay guard-olt -> egyszer fut)
    onOpen:       ()=>{ /* socket up; "connected" is confirmed on welcome (re-join in flight) */ },
    onClose:      ()=>{ coopSetStatus(false); /* net-client auto-reconnects; welcome re-greens the dot */ },
  });
  // csapatpanel + meghívó-gombok (egyszer)
  coopBuildHud(); coopUpdateHudPlayers(); coopSetStatus(false);
  // In co-op the server owns spawns/waves; clear any local spawn intent so nothing local fires.
  toSpawn = 0; spawnAngles = [];
}
// connect now if the module already resolved, else once it signals ready (module scripts defer)
if(window.__coopConnect !== undefined) coopConnect();
window.addEventListener('coop-net-ready', coopConnect, { once:true });
/* ===================== /CO-OP ===================== */

