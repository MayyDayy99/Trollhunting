/* ===================== CO-OP: A SZERVER ESEMÉNYEI =====================
   A szerver (mp-server) dönt mindenről, ami a trollokkal és a játékosokkal történik. Amit ebből látni vagy hallani kell, azt tikkenként egy listában küldi
   (monster_fx): a COOP_FX mondja meg, melyikből mi lesz a képernyőn. Sebzést, gyógyulást, pontot innen semmi nem ad.
   Ami egy troll testén múlik (fordulás, fegyver-felhúzás, csapás, nyaláb), azt a coopAct játssza le a két jel között. */
/* KIAD: absorbTell, coopHandleFx, coopAct, coopTumble, coopFly */

// ELNYELÉS-TELL (rossz elem): befelé-omló gyűrű + felfelé szálló motesok + 'ELNYELTE!' — másképp olvas, mint egy sebző becsapódás
function absorbTellAt(x, z, el){ const y=GROUND_Y+1.2, col=(TROLL_EL[el]&&TROLL_EL[el].aura)||0x9becff;
  EFX.ring(x, GROUND_Y+0.05, z, col, 3.2, 0.4, 0.5, 0.85);   // BEFELÉ (r0>r1) -> 'beszívás', nem terjedő sebző-gyűrű
  EFX.flash(x, y, z, col, 0.5, 2.0, 0.28, 0.9); EFX.light(x, y, z, col, 2.4, 0.22);
  for(let i=0;i<10;i++){ const a=rand(0,6.28); RP.spawn(x+Math.cos(a)*0.6, y-0.4, z+Math.sin(a)*0.6, Math.cos(a)*1.2, rand(1.5,3.0), Math.sin(a)*1.2, col, rand(0.35,0.6), 0.02, rand(0.5,0.9), -1.0, 1.4); }
  toast(tr('toast.absorb')); if(AUD.hit) AUD.hit(); }
function absorbTell(m, el){ m.hurtFlash=0; absorbTellAt(m.g.position.x, m.g.position.z, el); }
function reactionFxVisual(kind, x, z){ const y=GROUND_Y+1.2;   // a szerver által eldöntött reakció LÁTVÁNYA (az SP applyReaction receptjeivel azonos stílus)
  if(kind==='overload'){ VFX.column(x,GROUND_Y,z,0.8,13,0x8fb8ff,0.34); VFX.flare(x,y,z,0x9fc4ff,4.2,0.22); EFX.ring(x,GROUND_Y+0.05,z,0x9fd0ff,0.5,9,0.5,0.9); EFX.light(x,y,z,0xbfe6ff,4.5,0.3);
    VFX.spray(x,y,z,22,[0xffffff,0xbfe9ff,0xa98cff],12,{up:-0.3,life:0.4,grav:8,w:0.022,len:0.04}); VFX.decal(x,GROUND_Y,z,2.4,1,0x0a0c14,0.8,6,0x7fb4ff,1.4); shake=Math.max(shake,0.4); toast(tr('toast.overload')); }
  else if(kind==='steam'){ VFX.flare(x,y,z,0xdfeeff,3.0,0.18); VFX.spray(x,y,z,14,[0xffffff,0xcfe6ff],7,{up:0,lift:2,life:0.5,grav:10,w:0.022,len:0.05}); for(let i=0;i<14;i++) SMK.spawn(x+rand(-0.3,0.3),y,z+rand(-0.3,0.3),rand(-1,1),rand(0.5,1.6),rand(-1,1),0xdfeaf2,0.8,2.2,0.9,-0.5,0.8,0.7); toast(tr('toast.steam')); }
  else if(kind==='ignite'){ VFX.ball(x,y,z,0.6,2.6,0.55,VFX.PAL.fire); VFX.ball(x,y,z,0.4,1.5,0.4,VFX.PAL.toxic); VFX.flare(x,y,z,0xff9a3a,4.5,0.2); EFX.ring(x,GROUND_Y+0.05,z,0x9fdc4a,0.4,5.5,0.45,0.85); EFX.light(x,y,z,0xff7a3d,4.5,0.35);
    VFX.spray(x,y,z,26,[0xffd27a,0xff8a3a,0xff5a2a,0x9fdc4a],10,{up:-0.1,lift:2,life:0.7,grav:8,w:0.022,len:0.05}); VFX.decal(x,GROUND_Y,z,2.8,0,0x120805,0.75,9,0xff6a1a,2.6); shake=Math.max(shake,0.4); toast(tr('toast.ignite')); }
  else if(kind==='galvanic'){ VFX.flare(x,y,z,0xb8f25a,1.8,0.16); VFX.spray(x,y,z,10,[0x9fdc4a,0xc8f060],6,{up:-0.2,lift:1,life:0.4,grav:11,w:0.024,len:0.05}); EFX.light(x,y,z,0x9fdc4a,2.2,0.2); toast(tr('toast.galvanic')); }
  else if(kind==='frostrot'){ VFX.flare(x,y,z,0x9fdcff,1.8,0.18); EFX.ring(x,GROUND_Y+0.05,z,0x9fd2ff,0.3,2.6,0.4,0.8); }
  else if(kind==='nova'){ EFX.flash(x,GROUND_Y+2,z,0xbcd4ff,1,ARENA_R*0.8,0.5,0.4); EFX.ring(x,GROUND_Y+0.05,z,0x9fd2ff,1,ARENA_R,0.9,0.95); VFX.column(x,GROUND_Y,z,1.5,26,0xbcd4ff,0.7); VFX.flare(x,GROUND_Y+1.6,z,0xbcd4ff,7,0.3); EFX.light(x,GROUND_Y+3,z,0xffffff,9,0.7); shake=Math.max(shake,0.7); toast(tr('toast.viharPlain')); }
}

/* ---- lövedékek: a szerver szól, hogy a troll céloz (warn), hogy a lövés elhagyta a kezét (shot: hová, mennyi idő alatt), és hogy becsapódott (cast / wbolt / sbomb).
   A kettő között itt ugyanaz a lövedék repül, mint egyjátékosban, sebzés nélkül: akkor és oda ér, ahogy a szerver mondta. ---- */
const COOP_SHOT={   // készlet · nehézség · a kézben mekkora · a cél ennyivel van a talaj fölött · szín · indulás · becsapódás
  cast:{ pool:abolts, g:0, hold:0, up:0.3, c:0x6fe0ff, go(p){ EFX.flash(p.x,p.y,p.z,0x6fe0ff,0.5,1.8,0.25); if(AUD.head) AUD.head(); }, end(p){ EFX.flash(p.x,p.y,p.z,0x6fe0ff,0.5,2.0,0.28); sparks.burst(p.x,p.y,p.z,10,0x6fe0ff,4,0.4); } },   // sámán: arkán lövedék
  wbolt:{ pool:wbolts, g:GRAV, hold:1.2, up:0.4, c:0x9becff, go(p){ sparks.burst(p.x,p.y,p.z,8,0x9becff,4,0.4); VFX.flare(p.x,p.y,p.z,0x8fdcff,1.3,0.16); if(AUD.whoosh) AUD.whoosh(); }, end(p){ EFX.flash(p.x,p.y,p.z,0x9fd0ff,0.5,1.8,0.3); sparks.burst(p.x,p.y,p.z,10,0x9becff,4,0.4); } },   // lidérc: jég
  sbomb:{ pool:ebombs, g:GRAV, hold:0.85, up:0.2, c:0xa8dc4a, go(p){ sparks.burst(p.x,p.y,p.z,8,0x9acb3a,4,0.4); if(AUD.growl) AUD.growl(); }, end(p){ gore.burst(p.x,p.y-0.1,p.z,14,0x6b8f3a,4,0.4); } },   // köpködő
};
const _coopShots=[];
function coopFly(dt){ const now=coopNow(); for(let i=_coopShots.length;i--;){ const s=_coopShots[i], {K,m,o}=s, left=(s.at-now)/1000; let b=s.b;
  if(!b){ shotFrom(m,o); if(m.alive && m._castRecoil>SHOT_OUT && left>0.1){ if(K.hold) holdShot(K.pool,m,o,K.hold); continue; }   // a kar még lendül: a tenyérben marad, a mozdulat végén indul
    b=s.b=takeShot(K.pool,m); b.by=s; s.T=Math.max(0.05,left); b.vel.set((s.x-o.x)/s.T,(s.y-o.y)/s.T+0.5*K.g*s.T,(s.z-o.z)/s.T); b.g.visible=true; K.go(o); }
  if(left<-0.2){ coopLand(i); continue; }   // a becsapódás híre nem jött meg
  const u=s.T-Math.max(0,left), v=b.vel, p=b.g.position; b.hold=2; p.set(o.x+v.x*u,o.y+v.y*u-0.5*K.g*u*u,o.z+v.z*u); b.g.rotation.x+=dt*5; b.g.rotation.y+=dt*4;
  if(fxSteps(b,'_tr',dt,40)) VFX.streak(p.x,p.y,p.z,-v.x*0.12+rand(-0.6,0.6),(K.g*u-v.y)*0.12+rand(-0.6,0.6),-v.z*0.12+rand(-0.6,0.6),K.c,rand(0.22,0.4),1.5,1,0.03,0.10); } }
function coopLand(i){ const b=_coopShots.splice(i,1)[0].b; if(b){ b.hold=0; b.by=null; b.g.visible=false; } }
// a szerver szerint becsapódott: a lövedék eltűnik, a gyűrű mutatja, meddig ért. Ha nem láttuk elindulni (régi szerver, most csatlakoztunk), egy csík mutatja, honnan jött
function coopHit(e,m,K){ const p=e.to, i=_coopShots.findIndex(s=>s.x===p.x && s.z===p.z);
  if(i>=0) coopLand(i); else { if(m){ m._castRecoil=1; m.casting=m.rangedTimer=0; if(m.gen) e.from=shotFrom(m,_coopHand); } const a=e.from; EFX.bolt(a.x,a.y,a.z,p.x,p.y,p.z,K.c,0.16,0.3); EFX.flash(a.x,a.y,a.z,K.c,0.4,1.6,0.25); }
  if(e.r) EFX.ring(p.x,p.y-K.up+0.06,p.z,K.c,0.5,e.r,0.32,0.6); K.end(p); }

/* e: az esemény (mezők: mp-server/server.js fejléce) · m: a troll, akiről szól (e.id), ha itt is él · all: az ugyanabban a tikkben jött többi */
const _coopHand=new THREE.Vector3();
const COOP_FX={
  reaction(e){
    if(e.kind==='splash'){ const col=e.el==='fire'?0xff7a3d:e.el==='ice'?0x9fd0ff:0x9fdc4a, r=e.r||3; EFX.ring(e.x,GROUND_Y+0.05,e.z,col,0.4,r,0.4,0.7); EFX.flash(e.x,GROUND_Y+0.6,e.z,col,0.35,r*0.6,0.22); }
    else if(e.kind==='absorb') absorbTellAt(e.x,e.z,e.el); else reactionFxVisual(e.kind,e.x,e.z); },
  chain(e){ const a=e.from, b=e.to, y=GROUND_Y+1.2; EFX.bolt(a.x,y,a.z,b.x,y,b.z,e.el==='poison'?0x9fdc4a:0xffffff,0.16,0.4); EFX.bolt(a.x,y,a.z,b.x,y,b.z,0xb48cff,0.16,0.5); if(e.el!=='poison') ZAPBURST.spawn(b.x,y,b.z,2.1); },
  zone(e){ spawnZone(e.kind,e.x,e.z,{max:e.max}); },
  split(e){ const y=GROUND_Y+1.1; gore.burst(e.x,y,e.z,26,0x6f7a72,9,0.55); gore.burst(e.x,y,e.z,12,0xc98a3a,7,0.6); sparks.burst(e.x,y,e.z,16,0xffb24d,7,0.5); EFX.ring(e.x,GROUND_Y+0.05,e.z,0xc98a3a,0.5,3.6,0.5,0.85); EFX.flash(e.x,GROUND_Y+1.0,e.z,0xffce5a,0.5,3.0,0.22); shake=Math.max(shake,0.35); },   // a szilánkokat a következő állapot hozza
  // a troll most emeli ütésre a fegyverét, `dur` múlva csap le
  swing(e,m){ if(m) m._swing=e.dur||0.4; },
  // becsapódás-jelző: befelé húzódó gyűrű a felhúzás alatt, aki ellép róla, azt nem éri a lövés
  warn(e,m){ const c=e.col||0xff6a3d, d=Math.min(1.5,e.dur||0.8), y=GROUND_Y+(e.y||0), w=Math.max(0.1,d-(e.fly||0)); if(m){ if(m.typeId==='shaman'){ m.casting=m.type.castWind||1; m._castV=m.casting/w; } else m.rangedTimer=w; } EFX.ring(e.x,y+0.06,e.z,c,2.8,0.5,d,0.9); EFX.ring(e.x,y+0.06,e.z,0xffffff,1.0,0.2,d,0.5); EFX.light(e.x,y+0.4,e.z,c,2.2,d); },
  shot(e,m){ const K=COOP_SHOT[e.f]; if(!m||!K) return; m._castRecoil=1; m.casting=m.rangedTimer=0; _coopShots.push({K,m,x:e.to.x,y:e.to.y,z:e.to.z,at:coopNow()+(e.dur||0.4)*1000,o:new THREE.Vector3(),b:null,T:0}); },
  cast(e,m){ coopHit(e,m,COOP_SHOT.cast); },
  wbolt(e,m){ coopHit(e,m,COOP_SHOT.wbolt); },
  sbomb(e,m){ coopHit(e,m,COOP_SHOT.sbomb); },
  beam(e,m){ if(!m) return; m._beamT=0.4; m._beamTo=e.target; if(e.target===coopMyId) showDmgDir(m.g.position.x,m.g.position.z); },   // a sámán gyengítő nyalábja: 4 Hz-en jön, a coopAct rajzolja folyamatosan
  mend(e,m){ const glow=(o,n,v,t)=>{ const p=o.g.position; sparks.burst(p.x,p.y+(o.bodyCY||1.2),p.z,n,0x36c5ff,v,t); }; if(m){ glow(m,20,7,0.4); m.auraPulse=1; } for(const id of e.to||[]){ const o=coopRemoteById.get(id); if(o && o.alive){ o.hurtFlash=0.12; glow(o,8,4,0.5); } } },   // a sámán gyógyít
  rock(e,m){ EFX.ring(e.to.x,e.to.y+0.06,e.to.z,0xffb050,2.4,0.4,Math.min(1.4,e.dur||1),0.85); LTAC.coopRock(m,e.to,e.dur||2); },   // kő a fedélzeten táborozónak: a gyűrű mutatja, hová esik
  hurt(e){ if(e.p!==coopMyId) return; showDmgDir(e.x,e.z); if(e.kb){ const dx=player.pos.x-e.x, dz=player.pos.z-e.z, d=Math.hypot(dx,dz)||1; knockPlayer(dx/d,dz/d,e.kb); } },   // honnan jött az ütés (az életerő az állapotban)
  // halál, amiről nem egy nyíl találata szólt már előbb: elem, csapda, farkas, vihar
  kill(e,m,all){ if(!m) return; if(e.el) m.statusEl=e.el; const p=m.g.position; let src, kx=null;
    if(e.trap){ src='trap'; kx=LTAC.blow(e.trap,p.x,p.z); }
    else if(e.bite!=null){ const w=WOLF.at(e.bite), dx=w?p.x-w.x:0, dz=w?p.z-w.z:1, l=Math.hypot(dx,dz)||1; src='bite'; kx={src:'bite',el:e.el||'base',dx:dx/l,dy:0.2,dz:dz/l,pow:0.7}; }
    else if(all.some(o=>o.k==='reaction' && o.kind==='nova')) src='storm';
    coopKillRemote(e.id,false,e.by===coopMyId,src,kx); },
  orb(e){ const o=hpOrbs[e.i]; if(o) takeHpOrb(o,e.p===coopMyId?ORB_HEAL:0,ORB_RESPAWN); },
  cleared(e){ toast(tr('toast.waveDone',{n:e.n})); intermission=3; },
  // egy troll cselez, fedezékbe áll, bevadul…
  wit(e,m){ if(e.e!=='blink'){ WITS.show(e.e,m,e); return; } if(!m) return; WITS.show('blink',m,{tx:e.x,tz:e.z,remote:true});
    m.coopBuf.length=0; coopPushSnap(m.coopBuf,e.x,GROUND_Y,e.z,m.g.rotation.y); m.g.position.set(e.x,GROUND_Y,e.z); m.gy=null; if(m._motion){ m._motion.x=e.x; m._motion.z=e.z; } },
  pet(e){ WOLF.fx(e); },
  pod(e){ LTAC.fx(e); }, log(e){ LTAC.fx(e); }, tar(e){ LTAC.fx(e); }, rune(e){ LTAC.fx(e); }, water(e){ LTAC.fx(e); }, trapn(e){ LTAC.fx(e); },
};
function coopHandleFx(L){ if(!Array.isArray(L) || !coopStarted) return;
  for(const e of L){ const f=COOP_FX[e.k]; if(f) f(e, e.id!=null?coopRemoteById.get(e.id):undefined, L); } }   // egy újabb szerver ismeretlen jele nem baj

/* ---- a távoli troll mozdulatai: a szerver a helyét és a támadás kezdetét küldi, a fordulás, a fegyver-felhúzás és a csapás itt készül el ---- */
const _coopFoe={x:0,z:0,feet:0};
// akit ez a troll kerget: játékos vagy farkas ('w' + a gazdája azonosítója)
function coopFoe(m){ const at=(q,feet)=>{ _coopFoe.x=q.x; _coopFoe.z=q.z; _coopFoe.feet=feet; return _coopFoe; }, me=()=>player.alive?at(player.pos,player.pos.y-1.7):null;
  if(coopV2()){ const id=m.mind?m.mind.foeId:null; if(id==null) return null; if(id===coopMyId) return me(); const q=coopPeers.get(id); if(q) return q.has?at(q.g.position,q.g.position.y):null; const w=WOLF.at(String(id).slice(1)); return w?at(w,w.y):null; }
  const p=m.g.position, d=q=>(q.x-p.x)*(q.x-p.x)+(q.z-p.z)*(q.z-p.z); let best=player.alive?d(player.pos):1e9, who=null;   // régi szerver: a legközelebbi élő játékost támadja
  for(const q of coopPeers.values()) if(q.has && q.alive!==false && d(q.g.position)<best){ best=d(q.g.position); who=q; }
  return who?at(who.g.position,who.g.position.y):me(); }
const COOP_STRIKE={ brute:['bruteSlam',1.5], scout:['scoutClaw',0.38], shard:['shardJab',0.30], wisp:['wispBite',0.45] }, COOP_GRUNT=['gruntSmash',1.05];   // mozdulat + teljes hossz (26-troll-ai.js)
function coopAct(m,dt,t,dx,dz){
  if(m.frozenSolid>0){ m._swing=m.casting=m.rangedTimer=m._beamT=m.atkPhase=0; m.atkKind=null; m.beaming=false; return; }
  const p=m.g.position, foe=coopFoe(m), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)), q=m.mind;
  const ux=foe?foe.x-p.x:0, uz=foe?foe.z-p.z:0, d=Math.hypot(ux,uz)||1e-4, busy=m._swing>0||m.atkPhase>0||m._thr>0||m.casting>0||m._beamT>0||m.rangedTimer>0, moves=dx*dx+dz*dz>1e-6;
  // a célpontja felé fordul (menet közben a haladás felé is), a feje mindig a célponton; aki elfut, a futás irányába néz (mint a 26-troll-ai.js-ben)
  const flee=moves && !busy && !!q && (q.panicT>0||q.mode==='panic'||q.mode==='heal'||q.mode==='cover'||(q.mode==='back'&&m.el==='poison'));
  const face=foe?Math.atan2(ux,uz):moves?Math.atan2(dx,dz):m.g.rotation.y, lean=foe&&moves&&d>3.4&&!busy?clamp(wrap(Math.atan2(dx,dz)-face),-0.75,0.75)*0.62:0, aim=flee?Math.atan2(dx,dz):face+lean;
  if(!(m._fly>0)) m.g.rotation.y+=wrap(aim-m.g.rotation.y)*(1-Math.exp(-dt*12)); m._lookYaw=foe?wrap(face-m.g.rotation.y):0;
  trollAmbient(m,dt,t);
  // közelharc: közeledve emeli a fegyvert, a csapás pontosan akkor ér célba, amikor a szerver sebez
  const [kind,D]=COOP_STRIKE[m.typeId]||COOP_GRUNT, hit=ATK_HITFRAC[kind];
  if(m.atkPhase>0){ m.atkT+=dt; const u=m.atkPhase=Math.min(1,m.atkT/m.atkDur); if(!m.atkHit && u>=hit){ m.atkHit=true; strikeFX(m,kind,ux/d,uz/d,d); if(kind==='bruteSlam' && Math.hypot(player.pos.x-p.x,player.pos.z-p.z)<6) shake=Math.max(shake,0.3); } if(u>=1){ m.atkPhase=0; m.atkKind=null; } }
  if(m._swing>0){ m._swing-=dt; if(!m.atkPhase) m._preRaise=Math.min(1,(m._preRaise||0)+dt*7);
    const u=hit-Math.max(0,m._swing)/D; if(u>=ATK_WIND[kind]*(m._preRaise||0)){ m._swing=0; m.atkKind=kind; m.atkDur=D; m.atkT=u*D; m.atkPhase=Math.max(1e-4,u); m.atkHit=false; if(m.gen) motionRig(m).atk=0; } }
  else if(!m.atkPhase) m._preRaise=foe && !flee && foe.feet<p.y+2.4 && m.typeId!=='shaman' && m.typeId!=='spitter' ? Math.pow(clamp((4.2-d)/1.9,0,1),0.85) : Math.max(0,(m._preRaise||0)-dt*2.5);
  // varázslat: felhúzott pálca / bot a lövés előtt, folyamatos nyaláb. A lövés jele hálózaton jön: a felhúzás végén legfeljebb 0,25 mp-ig kivárja, hogy a kar ne essen le közben
  const wind=(k,v=1)=>{ if(!(m[k]>0)) return false; m[k]-=dt*v; if(m[k]>0) m._shotWait=0; else { m._shotWait=(m._shotWait||0)+dt; m[k]=m._shotWait<0.25?1e-4:0; } return m[k]>0; };
  if(wind('casting',m._castV)){ if(m.staffCrystal) staffGlow(m,1.4+2.2*(1-m.casting/(m.type.castWind||1))); }
  wind('rangedTimer');
  if(m._thr>0) LTAC.windUp(m,dt);   // kődobás (17-level-tactics.js)
  m.beaming=m._beamT>0; if(m.beaming){ m._beamT-=dt; const o=m._beamTo===coopMyId?null:coopPeers.get(m._beamTo), b=o?o.g.position:player.pos;
    m._beam=_beamTo.set(b.x,o?b.y+1.4:b.y-0.3,b.z); }
}
// akit a rönk vagy a robbanás elsodort (a helye a szerveré): ív, bukfenc, a végén por és lapulás
const COOP_FLY=0.55;
function coopTumble(m,dt){ if(!(m._fly>0)) return; m._fly+=dt; const u=Math.min(1,m._fly/COOP_FLY), h=gravWeight(m)>=2?0.25:1, p=m.g.position; p.y+=Math.sin(u*Math.PI)*h; m.g.rotation.x=h<1?0:-Math.sin(u*Math.PI)*0.9;
  if(u>=1){ m._fly=0; m.g.rotation.x=0; DUSTPOOF.spawn(p.x,GROUND_Y,p.z,2.0); m.squash={t:0}; GHAND.squash.add(m); } }
