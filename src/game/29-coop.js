/* ===================== CO-OP (OPT-IN: only active with ?room=CODE) =====================
   Single-player is 100% unchanged when there is no ?room — `coop` stays null and every
   hook below is gated. r128, reuses makeMonster/killMonster/addScore/arrows pool/HUD vars.
   `coop` and the coopXxx() helpers are FUNCTION-DECLARATION / var hoisted to the IIFE top,
   so the hook edits in update()/fireArrow()/collision can reference them regardless of the
   fact that this block is textually inserted after frame(). ----------------------------- */
/* KIAD: coop, coopMyId, coopPeers, coopRemoteById, coopWaveNum, coopV2, coopWaitRoster, coopInWaitRoom, coopRenderWait, coopWaitBtn, coopShowWait, coopHideWait, _coopRoom,
     coopActive, coopMap, COOP_INTERP_DELAY_MS, coopNow, coopPushSnap, coopSampleBuf, coopHudEl, coopConnected, coopMakePeer, coopRemovePeer, coopKillRemote, coopInterp,
     coopConnect, coopTick, coopOnShot, coopOnLocalHit, coopShouldSuppressLocalSpawner, coopIsRemote, coopOnReset, coopSetStatus, coopUpdateHudPlayers
   ÍRHATÓ: coopOver, coopStarted, coopUltAt, coopWaitCountEl, coopHudKey */
var coop = null;                                  // the connectCoop handle (null offline)
var coopMyId = null;                              // our server-assigned player id
var coopDowned = false;                           // FIX: saját elesés egyszeri kapuzása (szerver-auth)
var coopOver = false;                             // az egész csapat elesett: az eredménylap látszik, innen a várószobába vezet az út
var coopStarted = false;                          // FIX: volt-e már Start? (Start előtt nincs szerver-szörny; szünetben viszont reconcile fut)
var coopReviveAt = 0;                             // FIX: revive türelmi idő (elavult hp=0 state ne triggereljen gameOver-t)
var coopWelcomed = false;                          // v2: volt-e már welcome? (pid mellett a stabil id-vel detektáljuk az újracsatlakozást)
var coopFull = false;                              // a szoba tele van: a net-client magától újra próbálkozik, addig a várószoba kiírja
var coopHost = null;                               // szerver LAN IP-je a meghívó-linkhez (welcome.host)
var coopPeers = new Map();                        // peerId -> { g, buf, has, name } avatar
var coopRemoteById = new Map();                   // server monster netId -> local monster obj (also in monsters[])
var coopWaveNum = 0;                              // last server wave (for HUD)
var coopPeerArrows = [];                          // tiny tracer pool for peer shots
var coopShotN = 0;                                // a nyilaim sorszáma: a találat erre hivatkozik, a szerver csak az elküldött nyilat ismeri el
var coopUltAt = -1e9;                             // mikor sütöttem el a vihart (a régebbi állapot ne töltse vissza a csíkot)
function coopV2(){ return !!(coop && coop.proto>=2); }   // a szerver számol mindent: sebzés, gyógyulás, vihar-csík, csapdák, farkasok (a régi szerver nem)
// ===== VÁRÓSZOBA (szinkron start): bárki nyomhat START-ot, mindenki egyszerre indul =====
var coopWaitEl=null, coopWaitListEl=null, coopWaitCountEl=null, coopWaitCodeEl=null, coopWaitWired=false;
var coopWaitRoster=[];        // legutóbbi szerver-roster [{id,name,playing,pet}]
var coopInWaitRoom=false;     // épp a várószoba-overlay látszik?
function coopWireWait(){ if(coopWaitWired) return; coopWaitWired=true;
  coopWaitEl=document.getElementById('coopWait'); coopWaitListEl=document.getElementById('coopWaitList');
  coopWaitCountEl=document.getElementById('coopWaitCount'); coopWaitCodeEl=document.getElementById('coopWaitCode');
  const b=document.getElementById('coopStartBtn');
  if(b) b.addEventListener('click', function(){ if(coop){ coop.send({t:'start',map:coopMap()}); coopWaitBtn('starting'); } });   // bárki indíthat; a szerver szinkronizál (NINCS helyi beginPlay)
}
function coopWaitBtn(k){ const b=document.getElementById('coopStartBtn'); if(!b) return; k=k||(coopFull?'full':coopConnected?'start':coopWelcomed?'reconnecting':'connecting'); b.disabled=k!=='start'; b.textContent=tr('coop.'+k); }   // a START csak élő kapcsolattal nyomható; amúgy kiírja, mire várunk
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
  coopWaitBtn(); if(coopWaitEl) coopWaitEl.classList.remove('hide');
  if(document.pointerLockElement) document.exitPointerLock(); }
// az egész csapat elesett (vagy a szerver újraindult): az eredmény a képernyőn marad, amíg valaki el nem indítja az újat
function coopWiped(){ coopStarted=false; coopDowned=false; coopOver=true; if(overScreen.classList.contains('hide')) gameOver(); else overText(); }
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
    if(coopV2()) WITS.stand(m, sm);   // az esze a szerveren jár; itt annyi kell belőle, amennyi látszik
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
  if(coopV2()){ WITS.stand(m, sm); if(sm.k && !(m._fly>0)) m._fly=1e-4; }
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
// mine: én öltem meg (statisztika, sorozat, a farkasom tapasztalata) · src, kx: mint a killMonster-ben, a halál fajtájához
function coopKillRemote(netId, headshot, mine, src, kx){
  const m = coopRemoteById.get(netId);
  coopRemoteById.delete(netId);
  if(m && m.alive){ const _s=score; m._mine=!!mine; m._kx=kx||null; killMonster(m, !!headshot, src); score=_s; scoreN.textContent=_s; }   // a pontot a szerver adja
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
    coopAct(m, real, t, p.x-px, p.z-pz); coopTumble(m, real);
    // gentle walk cycle so remote trolls aren't frozen statues
    if(m.gen){ animateMonster(m,dt); trollShots(m,real,t); continue; }
    m.walkPhase += dt*Math.max(2, m.speed*2);
    const sw = Math.sin(m.walkPhase)*0.5;
    if(m.legs){ m.legs.L.rotation.x = sw; m.legs.R.rotation.x = -sw; }
  }
  coopFly(real);
}

/* HUD from server authority (score + wave) */
function coopApplyHud(s){
  if(typeof s.score==='number'){ score = s.score; scoreN.textContent = score; }
  if(typeof s.wave==='number' && s.wave!==coopWaveNum && !coopOver){ coopWaveNum = s.wave; wave = s.wave; setWaveHud(s.wave); }
}

/* a társak nyilai: ugyanaz a háló, sebesség és ív, mint a saját nyílé; fába, kőbe, földbe beleállnak, a trollban megállnak (a sebzést a szerver számolja, ez csak látvány) */
const PEER_TIP=new THREE.ConeGeometry(0.052,0.16,4);
function coopShowPeerArrow(a){
  if(!a || !a.from || !a.dir) return;
  let q = coopPeerArrows.find(x=>!x.active) || (coopPeerArrows.length>=24 ? coopPeerArrows.reduce((o,x)=>x.life>o.life?x:o) : null);
  if(!q){ const g=new THREE.Group(), tip=mesh(PEER_TIP,metalMat,0,0,-0.46,1,1,0.30); tip.rotation.x=-Math.PI/2; g.add(new THREE.Mesh(ARROW_GEO,arrowBodyMat)); g.add(tip); g.traverse(o=>{ if(o.isMesh) o.castShadow=true; }); scene.add(g);
    q={ g, vel:new THREE.Vector3(), prev:new THREE.Vector3(), hitSet:new Set(), active:false, stuck:false, life:0, el:'base' }; coopPeerArrows.push(q); }
  const el = (a.el && EL[a.el]) ? a.el : 'base', pw = clamp(a.power||0,0,1), v = (22+pw*30)*(a.perfect?1.12:1);
  q.g.position.set(a.from.x, a.from.y, a.from.z); q.vel.set(a.dir.x, a.dir.y, a.dir.z).normalize().multiplyScalar(v);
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
  coop.sendInput({ pos:{x:player.pos.x,y:player.pos.y,z:player.pos.z}, yaw:player.yaw, pitch:player.pitch, k:drawing&&charge>0?Math.min(1,charge/RUNM.drawCap):0, el:currentElement });   // k: mennyire van kihúzva az íj (a társak látják, a trollok fedezékbe állnak előle)
  if(intermission>0) intermission=Math.max(0.01, intermission-dt);   // a következő hullámot a szerver indítja
}

/* --- hook helpers called from the gated edits in fireArrow / collision --- */
function coopOnShot(a, start, fwd, charge){ if(!coop) return; a.cs=++coopShotN;
  coop.sendShot({ s:a.cs, from:{x:start.x,y:start.y,z:start.z}, dir:{x:fwd.x,y:fwd.y,z:fwd.z}, power:charge, charge, perfect:perfectShot, el:currentElement }); }
// a: a nyíl · zone: 'h' fej, 'b' test, 'l' láb. A szerver a nyíl sorszámából tudja az erejét; a dmg csak egy régi szervernek kell
function coopOnLocalHit(hit, a, zone, dmg){ if(!(coop && hit && hit.coopRemote && hit.netId!=null)) return; const v=a.vel, l=v.length()||1;
  hit._lastHit={src:'arrow',el:a.el,dx:v.x/l,dy:v.y/l,dz:v.z/l,pow:a.charge,perfect:a.perfect,leg:zone==='l'};   // ha ebbe halt bele, merre dőljön
  coop.sendHit({ s:a.cs, monsterId:hit.netId, zone, dmg, el:a.el, charge:a.charge }); }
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
  copyText(coopInviteUrl(), ()=>{ btn.textContent=tr('coop.copied'); setTimeout(()=>{ btn.textContent=tr('coop.copy'); },1400); });
}
function coopSetStatus(connected){
  coopConnected = !!connected; if(coopInWaitRoom) coopWaitBtn();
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
  n=stGet('mr_name'); if(!n){ n=N[Math.floor(Math.random()*N.length)]; stSet('mr_name',n); }
  return (n||N[0]).slice(0,24);
}
/* a pálya állása a szervertől: csapdák, rúnakő, a mostani és a következő hullám iránya */
function coopField(q){ if(!coopV2()) return; LTAC.sync(q.traps); LTAC.setPlan(q.plan||null, q.next||null); }
/* a saját adataim, amiket a szerver vezet: vihar-csík, túltöltés, vérszomj */
function coopOwn(p){ if(!coopV2()) return; if(coopNow()-coopUltAt>400) ult=p.u||0; if(p.st>overT+0.3) overT=p.st;
  if(p.fr>0.5 && !(CARN.frenzy>0)) startFrenzy(); if(CARN.frenzy>0){ if(p.fr) CARN.frenzy=p.fr; else endFrenzy(); } }
/* Két változat találkozott? A lap és a szerver együtt frissül, de egy nyitva felejtett lap vagy egy újra nem indított szerver lemaradhat. */
const COOP_BUILD=(document.getElementById('build')||{}).textContent||'';   // a lap változata (mohas-roham.html); a szerver a sajátját küldi el
function coopNote(info){ const el=document.getElementById('coopNote'), v=info.proto|0, own=COOP_BUILD, kind=v<SHARED.PROTO?'old':v>SHARED.PROTO||(info.build && own && info.build!==own)?'newer':''; if(!el) return;
  el.classList.toggle('hide',!kind); if(!kind) return; el.textContent=''; const p=document.createElement('p'); p.textContent=tr('coop.'+kind); el.appendChild(p); if(coopStarted || info.phase==='playing') toast(tr('coop.'+kind),6000);
  if(kind==='newer'){ const b=document.createElement('button'); b.className='gfxbtn'; b.textContent=tr('coop.reload'); b.addEventListener('click',()=>location.reload()); el.appendChild(b); } }
/* --- connect (only if ?room present) ---
   Csak a betöltött játék lép be (a bemelegítés vége és a hálózati modul megérkezése is ide hív): aki már a töltőképernyő alatt a szobában lenne,
   azt a START vagy a folyó játék rögtön a harcba tenné, és a trollok megölnék, mire bármit látna. */
function coopConnect(){
  const connectCoop = window.__coopConnect;
  if(!_coopRoom || coop || !booted || connectCoop===undefined) return;
  if(!connectCoop){ console.warn('[coop] connectCoop unavailable; staying single-player'); return; }
  startScreen.classList.add('hide');   // FEJLESZTÉS: co-opban a várószoba veszi át a #start helyét (a welcome-ig se villanjon a sima Start)
  coop = connectCoop({
    room: _coopRoom==='NEW' ? undefined : _coopRoom,
    name: coopMyName(), touch: MOBILE_INPUT, pet: ()=>WOLF.card(),
    onWelcome: (info)=>{ const reconnected = coopWelcomed, fresh = reconnected && info.id!==coopMyId; coopWelcomed=true; coopFull=false; coopMyId=info.id; coopHost=info.host||coopHost; if(coopStarted && info.phase==='lobby') coopWiped(); coopResync(info); if(typeof info.wave==='number') coopWaveNum=info.wave; coopSetStatus(true); toast((reconnected?tr('coop.reconnect'):'CO-OP: ')+info.room);
      if(Array.isArray(info.players)) coopWaitRoster=info.players.map(p=>({id:p.id,name:p.name,playing:!!p.playing}));
      coopNote(info);
      if(!coopStarted && !running){ if(info.phase==='playing'){ coopHideWait(); beginPlay(); } else { coopShowWait(); } }   // FÁZIS-KAPU: 'lobby'->várószoba; 'playing'->late-join EGYBŐL beginPlay (különben üres aréna/láthatatlan troll)
      if(info.phase==='playing') coopField(info);
      if(fresh && coopStarted && !coopDowned && info.phase==='playing'){ coopReviveAt=coopNow(); coop.send({t:'respawn'}); }   // túl sokáig voltam távol, a helyem elveszett: új játékosként állok vissza a harcba
    }, // v2: pid -> stabil id, ezért coopWelcomed-del detektálunk
    onState: (s)=>{
      coopApplyHud(s);
      if(Array.isArray(s.players)) for(const pv of s.players){
        if(pv.id===coopMyId){ // FIX: a saját HP-t a szerver vezeti (közelharc-sebzés) -> HUD + elesés
          if(typeof pv.hp==='number' && coopNow()-coopReviveAt>1500){ const before=player.hp; setHp(pv.hp);
            if(pv.hp<before) playerHurtFX(before-pv.hp); // co-op: a szerver-vezérelt sérülés is látványos
            if(pv.hp<=0 && !coopDowned){ coopDowned=true; player.alive=false; gameOver(); } }
          if(typeof pv.witherT==='number') player.witherT=pv.witherT;   // SÁMÁN-HEX: a szerver vezeti a gyengítést co-opban (a sebzés/újratöltés-szorzó így hiteles)
          coopOwn(pv); continue; }
        const peer = coopMakePeer(pv.id, pv.name);
        if(pv.pos){
          const yaw = (typeof pv.yaw==='number') ? pv.yaw + Math.PI : (peer.buf.length?peer.buf[peer.buf.length-1].yaw:0); // server yaw -> face roughly correct
          coopPushSnap(peer.buf, pv.pos.x, (pv.pos.y!=null?pv.pos.y:1.7)-1.7, pv.pos.z, yaw, +pv.pitch||0);   // FIX: az avatar origója a LÁBÁNÁL van -> a kamera-magasságot (1.7) kell levonni, hogy a földön álljon (nem lebeg)
          peer.has=true;
        }
        if(typeof pv.hp==='number') peer.hp=pv.hp; peer.alive=pv.alive!==false; peer.av.k=pv.k||0; peer.el=peer.av.el=EL[pv.el]?pv.el:'base';
      }
      if(typeof s.left==='number' && coopStarted){ toSpawn=s.left; if(spawnAngles.length<toSpawn) spawnAngles=LTAC.angles(toSpawn); else spawnAngles.length=toSpawn; }   // ennyien jönnek még, és merről (radar)
      coopReconcileMonsters(s.monsters); WOLF.net(s.pets);
      if(coopHudEl) coopUpdateHudPlayers();
    },
    onPeerJoined: (p)=>{ if(p && p.id!==coopMyId){ coopMakePeer(p.id, p.name); coopUpdateHudPlayers(); } },
    onPeerLeft:   (id)=>{ coopRemovePeer(id); coopUpdateHudPlayers(); },
    onArrow:      (a)=>{ coopShowPeerArrow(a); },
    onHit:        (h)=>{ if(typeof h.score==='number'){ score=h.score; scoreN.textContent=score; }
                         const mine=h.id===coopMyId, m=h.monsterId!=null?coopRemoteById.get(h.monsterId):null;
                         if(!mine && h.melee && coopPeers.has(h.id)) coopPeers.get(h.id).av.mel=0;   // a társ az íjával vágott
                         if(!mine && !h.absorbed && !h.blocked && h.el && h.el!=='base' && h.reactPos) elementalImpact({x:h.reactPos.x,y:GROUND_Y+1.2,z:h.reactPos.z}, h.el, h.headshot);   // társ találatának elemi becsapódása (elnyelésnél az 'absorb' jel, pajzsnál a 'clang' beszél helyette)
                         if(!h.killed || !m) return; if(h.el && h.el!=='base') m.statusEl=h.el; if(mine) hitMarker('kill');
                         let kx=mine&&!h.melee?m._lastHit:null; if(!kx){ const q=mine?player.pos:(coopPeers.get(h.id)||{g:{position:player.pos}}).g.position, dx=m.g.position.x-q.x, dz=m.g.position.z-q.z, l=Math.hypot(dx,dz)||1; kx={src:h.melee?'melee':'arrow',el:h.el||'base',dx:dx/l,dy:0,dz:dz/l,pow:h.melee?0.5:0.8}; }
                         coopKillRemote(h.monsterId, h.headshot, mine, null, kx); },
    onMonsterFx:  coopHandleFx,   // 29-coop-fx.js
    onSpawnWave:  (w)=>{ if(typeof w.wave!=='number') return; coopWaveNum=w.wave; if(w.lanes) LTAC.setPlan({n:w.wave,main:w.main,lanes:w.lanes},null); if(coopStarted) startWave(w.wave); },
    onPlan:       (p)=>{ LTAC.setPlan(undefined,p); },   // innen jön a következő hullám: a lámpások és a radar előre mutatják
    onPlayerDown: (id)=>{ if(id===coopMyId && !coopDowned){ coopDowned=true; player.alive=false; gameOver(); } }, // FIX: szerver-vezérelt elesés
    onRoomState: (rs)=>{ if(Array.isArray(rs.players)) coopWaitRoster=rs.players.map(p=>({id:p.id,name:p.name,playing:!!p.playing,pet:p.pet||null}));
      if(coopInWaitRoom) coopRenderWait(); if(rs.phase==='lobby' && coopStarted) coopWiped(); },   // futam vége (mind meghalt)
    onRoomStart: (q)=>{ coopHideWait(); coopOver=false; coopWaveNum=q.wave||1; beginPlay(); coopField(q); },   // SZINKRON 'go': minden várakozó egyszerre kezd (beginPlay guard-olt -> egyszer fut)
    onError:      (e)=>{ console.warn('[coop]', e); if(e && e.code==='room_full'){ coopFull=true; if(coopStarted) coopWiped(); else coopShowWait(); } },
    onOpen:       ()=>{ /* socket up; "connected" is confirmed on welcome (re-join in flight) */ },
    onClose:      ()=>{ coopSetStatus(false); /* net-client auto-reconnects; welcome re-greens the dot */ },
  });
  // csapatpanel + meghívó-gombok (egyszer)
  coopBuildHud(); coopUpdateHudPlayers(); coopSetStatus(false);
  // In co-op the server owns spawns/waves; clear any local spawn intent so nothing local fires.
  toSpawn = 0; spawnAngles = [];
  setTimeout(()=>{ if(!coopWelcomed) coopShowWait(); }, 1000);   // nem felel a szerver: a várószoba írja ki, hogy még kapcsolódunk
}
window.addEventListener('coop-net-ready', coopConnect, { once:true });
/* ===================== /CO-OP ===================== */

