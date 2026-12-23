/* ===================== PÁLYA-TAKTIKA =====================
   A pálya tárgyainak működése (modellek: 11-tactic-props.js, helyek: 07-level-plan.js).
   SPÓRAGÖMB: lövésre robban, a nyíl eleme dönti el, mit hagy maga után. SZUROK: lassít, tűztől lángra kap. RÖNKCSAPDA: a tartókötél csomóját ellőve
   végigsöpör az ösvényen. RÚNAKŐ: mindig legfeljebb egy él, a fényoszlopba lépve jutalmat ad. VÍZ: lassít, és minden benne állóhoz elvezeti a villámot.
   HULLÁM-IRÁNYOK: a következő hullám 2–5 barlangból jön, ezt a lámpások és a radar előre jelzik. KŐHAJÍTÁS: a magaslaton táborozóra a közelharcosok köveket
   dobnak. CO-OP: ugyanezt a szerver játssza le és sebzi (mp-server/traps.js, trolls.js); innen csak a találat megy el, a látvány az ő jelére indul (sync, fx, coopRock). Az UGRÓGOMBA és a DRÓTKÖTÉL csak a játékos mozgása, az mindenhol megy. */
/* KIAD: TAC_T, LTAC */
I18N.hu.lvl={ page:'<div class="elist"><div class="el" style="--c:#b8f04a"><b>SPÓRAGÖMB</b><span>lődd meg, ha trollok állnak mellette — elemi nyíllal is</span></div><div class="el" style="--c:#ffb050"><b>RÖNKCSAPDA</b><span>lődd el a világító csomót: végigsöpör az ösvényen</span></div><div class="el" style="--c:#c9a2ff"><b>SZUROK</b><span>megfogja a trollokat, tűz-nyíltól lángra kap</span></div><div class="el" style="--c:#7fd0ff"><b>PATAK</b><span>lassít; a vízbe csapó villám mindenkit megráz, aki benne áll</span></div><div class="el" style="--c:#7fffd4"><b>RÚNAKŐ</b><span>ha felébred, állj a fényoszlopába a jutalmáért</span></div><div class="el" style="--c:#ff9a5a"><b>UGRÓGOMBA · DRÓTKÖTÉL</b><span>fel a magasba, illetve le a lombházból</span></div></div><div class="mtip">A <b>vörös lámpások</b> és a radar mutatják, melyik ösvényen jön a következő hullám. Co-opban bárki elsütheti őket, a rúna azé, aki beleáll.</div>',
  trapN:'CSAPDA ×{n}  +{p}', got:{n:'AZ ERŐ RÚNÁJA — GYORSTÜZELÉS!',e:'AZ ÉLET RÚNÁJA — GYÓGYULÁS',s:'A VÉR RÚNÁJA — VÉRSZOMJ',w:'A VIHAR RÚNÁJA — VIHAR-TÖLTÉS'},
  hint:{ pod:'Spóragömb: lődd meg, amikor trollok állnak mellette!', log:'Rönkcsapda: lődd el a tartókötél világító csomóját!', tar:'Szurok: megfogja a trollokat, a tűz-nyíl lángra lobbantja.',
    shrine:'Rúnakő ébredt: állj a fényoszlopba a jutalmáért!', bounce:'Ugrógomba: lépj rá, feldob a magasba.', zip:'Drótkötél: lépj ki a peremen a fogantyúnál, és lecsúszol.', rock:'Kővel dobálnak! Ne táborozz egy helyben a magasban.',
    lanes:'A vörös lámpások mutatják, melyik ösvényen jön a következő hullám.' } };
I18N.en.lvl={ page:'<div class="elist"><div class="el" style="--c:#b8f04a"><b>SPORE POD</b><span>shoot it when trolls are close — elements work too</span></div><div class="el" style="--c:#ffb050"><b>LOG TRAP</b><span>shoot the glowing knot: it sweeps the path</span></div><div class="el" style="--c:#c9a2ff"><b>TAR</b><span>holds trolls back and catches fire from a fire arrow</span></div><div class="el" style="--c:#7fd0ff"><b>STREAM</b><span>slows; lightning in the water shocks everyone standing in it</span></div><div class="el" style="--c:#7fffd4"><b>RUNESTONE</b><span>when it awakens, stand in its pillar of light for the reward</span></div><div class="el" style="--c:#ff9a5a"><b>BOUNCE MUSHROOM · ZIP LINE</b><span>up high, or down from a treehouse</span></div></div><div class="mtip"><b>Red lanterns</b> and the radar show which paths the next wave will take. In co-op anyone can set them off; a rune belongs to whoever stands in its light.</div>',
  trapN:'TRAP ×{n}  +{p}', got:{n:'RUNE OF POWER — RAPID FIRE!',e:'RUNE OF LIFE — HEALED',s:'RUNE OF BLOOD — BLOODLUST',w:'RUNE OF STORMS — STORM CHARGE'},
  hint:{ pod:'Spore pod: shoot it when trolls stand next to it!', log:'Log trap: shoot the glowing knot on the rope!', tar:'Tar: it holds trolls back, and a fire arrow sets it ablaze.',
    shrine:'A runestone has awakened: stand in the light to claim it!', bounce:'Bounce mushroom: step on it to be thrown up high.', zip:'Zip line: step off the edge at the handle to slide down.', rock:'They throw rocks! Do not camp in one spot up high.',
    lanes:'Red lanterns show which paths the next wave will take.' } };

const TAC_T=[];   // ellőhető célpontok: {on,x,y,z,r,hit(nyíl)} — az arrowSweep (14-arrows.js) nézi, a találatot a fő ciklus adja át
const LTAC=(function(){
  const { pod:PD, log:LGD, tar:TD, water:WD, rune:RD, bonus:BONUS, bonusT:BONUS_T }=SHARED.TRAPS;   // a csapdák számai közösek a co-op szerverrel (src/shared/config.js)
  const T=TPROPS, hp=()=>waveBaseHp(Math.max(1,wave)), near=(x,z)=>Math.hypot(player.pos.x-x,player.pos.z-z);
  const live=()=>running && !coop && player.alive;   // itt dől el, mi történik (egyjátékos)
  const net=()=>coopV2(), dead=()=>!!coop && !net();   // net: a szerver dönt, itt csak a kép készül · dead: a régi szerver nem ismeri a csapdákat, ilyenkor nincsenek
  const report=(a,k,i)=>{ if(net()) coop.sendTrap({s:a.cs,k,i}); };   // co-op: a nyíl csapdát ért
  const smooth=k=>{ k=clamp(k,0,1); return k*k*(3-2*k); };
  let wasDead=false;

  /* ---- csapda-sebzés: a páncél, a főellenség és a kivégzés-rendszer szabályai szerint; a rövid időn belüli ölések bónuszt adnak ---- */
  const kills={n:0,t:0}; let killer=null;   // killer: épp melyik csapda sebez ('pod'|'log'|'tar') – a túlélők ebből tanulnak
  function hurt(m,dmg,el,kx){ if(!m.alive||m.dying>0) return false;
    m.hp-=dmg*(m.frozenSolid>0?1.5:1)*(m.boss?0.25:(m.elite?0.6:1)); m.hurtFlash=0.25; if(el && el!=='base' && m.hp>0) applyStatus(m,el,null,el==='ice'?2:1);
    if(m.hp>0) return false;
    m._kx=Object.assign({src:'trap',el:el||'base',dx:0,dy:0.2,dz:1,pow:0.65},kx||{}); killMonster(m,false,'trap'); kills.n++; kills.t=BONUS_T; return true; }
  // skip: akiket a repülő troll nem dönt fel
  function shove(m,dx,dz,sp,dur,flip,skip){ if(!m.alive||m.boss) return; const h=gravWeight(m)>=2; m.knock={vx:dx*sp*(h?0.4:1),vz:dz*sp*(h?0.4:1),t:0,dur:h?0.4:dur,hit:new Set(skip||[m]),y0:m.g.position.y,flip:h?0:flip,arc:h?0.2:Math.min(1.5,sp*0.09)}; m.rooted=Math.max(m.rooted||0,dur); GHAND.knocked.add(m); }

  /* ---- SPÓRAGÖMBÖK ---- */
  const POD_R=PD.r, POD_COL={base:0xb8f04a,poison:0x9fdc4a,fire:0xff8a3a,ice:0x9fdcff,lightning:0xc9b0ff};
  const pods=T.pods.map((q,i)=>{ const o={q,i,grow:1,wait:0,fuse:-1,el:'base',ph:i*1.7,near:0}; o.tg={on:true,x:q.x,y:GROUND_Y+PD.y,z:q.z,r:PD.hitR,hit:a=>coop?report(a,'pod',i):burst(o,a.el)}; TAC_T.push(o.tg); return o; });
  function podReady(o,on){ o.tg.on=on; o.q.solid.atop=GROUND_Y+(on?1.15:0.45); }
  function spent(o){ o.grow=0; o.wait=PD.wait; o.fuse=-1; podReady(o,false); }
  function ripe(o){ o.grow=1; podReady(o,true); EFX.flash(o.q.x,GROUND_Y+0.8,o.q.z,0xb8f04a,0.3,1.6,0.3); }
  function burst(o,el){ if(!live()||o.grow<0.5) return; const {x,z}=o.q, y=GROUND_Y+0.85; spent(o);
    const L=nearestTrolls(x,z,null,POD_R,14), D=hp()*PD.dmg*(el==='fire'?PD.fire:1); killer='pod';
    for(const m of L){ const p=m.g.position, dx=p.x-x, dz=p.z-z, d=Math.hypot(dx,dz)||1, k=1-PD.fall*Math.min(1,d/POD_R);
      if(hurt(m,D*k,el==='base'?'poison':el,{dx:dx/d,dy:0.45,dz:dz/d})) continue;
      if(el==='ice' && !m.boss && !m.elite) freezeFull(m); else shove(m,dx/d,dz/d,PD.shove*k,PD.shoveT,0.4); }
    if(el==='fire') spawnZone('fire',x,z,{max:6,dps:4+wave*0.6}); else if(el==='ice') spawnZone('frost',x,z,{max:7});
    else if(el==='lightning'){ for(const m of nearestTrolls(x,z,null,PD.boltR,PD.bolts)){ const p=m.g.position; VFX.bolt(x,y,z,p.x,p.y+(m.bodyCY||1),p.z,0xcdbcff,0.22,0.35,0.05); hurt(m,hp()*PD.bolt,'lightning'); } if(AUD.zap) AUD.zap(); }
    else { spawnGasCloud(x,y,z); if(el==='poison') spawnZone('gas',x+0.8,z-0.6,{y,max:7}); }
    if(el==='fire') igniteNear(x,z,POD_R*0.8);
    const d=near(x,z); if(d<PD.playerR && player.feet<GROUND_Y+PD.high){ const n=d||1; damagePlayerFrom({x,z},PD.player*(1-0.5*d/PD.playerR)); knockPlayer((player.pos.x-x)/n,(player.pos.z-z)/n,PD.knock); }
    for(const w of pods) if(w!==o && w.grow>0.5 && Math.hypot(w.q.x-x,w.q.z-z)<POD_R+PD.chain){ w.fuse=PD.fuse; w.el=el; }   // láncreakció
    podBlast(x,z,el); }
  function podBlast(x,z,el){ const y=GROUND_Y+0.85, C=POD_COL[el]||POD_COL.base, d=near(x,z);
    VFX.ball(x,y,z,0.5,2.7,0.55,el==='fire'?VFX.PAL.fire:VFX.PAL.toxic); EFX.ring(x,GROUND_Y+0.06,z,C,0.5,POD_R,0.45,0.85); EFX.flash(x,y,z,C,0.6,3.2,0.2); LIT.pulse(x,y+0.4,z,C,4.6,12,0.45); FXD.shock(x,y,z,POD_R*0.9,0.42,1);
    VFX.debris(x,y,z,16,[0x3a1f38,0x5a2f4c,0x8fae2a],7.5,{up:0.1,lift:3,life:1.0,grav:12,w:0.09}); VFX.spray(x,y,z,26,[0xf0ffb0,C,0x7e9a2e],9,{up:0.1,lift:2,life:0.8,grav:7,w:0.022,len:0.05}); POISONCLOUD.spawn(x,GROUND_Y,z,3.2,1.5);
    VFX.decal(x,GROUND_Y,z,2.7,0,0x161d0c,0.75,16,C,2.5); shake=Math.max(shake,clamp(0.55-d*0.022,0.06,0.45)); if(AUD.pod) AUD.pod(clamp(1.1-d/42,0.15,1)); }
  function tickPods(dt,t){ const off=dead(), on=coop?!off:live(); for(const o of pods){ const q=o.q;
      if(o.fuse>0 && (o.fuse-=dt)<=0) burst(o,o.el);
      if(!off && o.grow<1){ if(o.wait>0) o.wait-=dt; else { o.grow=Math.min(coop?0.97:1,o.grow+dt/PD.grow); if(o.grow>=1) ripe(o); } }   // co-opban a szerver szól, amikor megérett
      let n=0; if(on) for(const m of monsters) if(m.alive && Math.hypot(m.g.position.x-q.x,m.g.position.z-q.z)<POD_R) n++;   // minél több troll van a hatókörében, annál hevesebben lüktet
      o.near=lerp(o.near,Math.min(1,n/2),1-Math.exp(-dt*5)); o.ph+=dt*(2.1+7*o.near); const w=Math.sin(o.ph), g=off?0:smooth(o.grow), s=g*(1+(0.035+0.06*o.near)*w), h=0.42+0.26*g;
      T.setI(T.podIM,o.i,q.x,GROUND_Y+h,q.z,q.ry,Math.max(0.0001,s),Math.max(0.0001,g*(1-(0.03+0.05*o.near)*w)));
      const k=g*(0.40+0.18*w+0.55*o.near); T.halo(T.haloAt.pod+o.i,0.55*k,0.85*k,0.16*k); if(g>0.5) LIT.frame(q.x,GROUND_Y+1.0,q.z,0xa8e040,0.55+0.8*o.near,4.2); } }

  /* ---- RÖNKCSAPDÁK: valódi inga; a felhúzott oldal az oltár felé néz, tehát először a barlang felé söpör ---- */
  const LG=LGD.g;   // a lengés "nehézkedése" (gyorsabb a valódinál, hogy súlyos ütés legyen)
  const logs=T.logs.map((q,i)=>{ const o={q,i,st:'armed',th:LOG_UP,th0:LOG_UP,om:0,t:0,hit:new Set(),pl:false,tick:0}; o.tg={on:true,x:q.knot.x,y:q.knot.y,z:q.knot.z,r:LGD.knotR,hit:a=>coop?report(a,'log',i):release(o)}; TAC_T.push(o.tg); return o; });
  function poseLog(o){ const q=o.q, s=LOG_L*Math.sin(o.th), y=LOG_Y-LOG_L*Math.cos(o.th), c=q.shot; q.mesh.rotation.x=-o.th; c.x=q.x+q.ux*s; c.z=q.z+q.uz*s; c.bottom=c.abot=GROUND_Y+y-0.40; c.top=c.atop=GROUND_Y+y+0.40; }
  function release(o){ if(o.st==='armed' && live()) drop(o); }
  function drop(o){ const k=o.q.knot; o.th=LOG_UP; o.st='swing'; o.om=0; o.t=0; o.tg.on=false; o.q.rope.visible=false; o.hit.clear(); o.pl=false;
    VFX.debris(k.x,k.y,k.z,10,[0xb08a5a,0x7a5a34,0xffb050],4,{up:0.2,lift:1.5,life:0.7,grav:11,w:0.05}); VFX.flare(k.x,k.y,k.z,0xffb050,2.2,0.22); if(AUD.logDrop) AUD.logDrop(clamp(1.1-near(o.q.x,o.q.z)/45,0.15,1)); }
  // a rönk két szögállása közt végigsöpört sáv: minden trollt lengésenként egyszer üt meg
  function sweepLog(o,a,b){ const q=o.q, s0=LOG_L*Math.sin(a), s1=LOG_L*Math.sin(b), y=GROUND_Y+LOG_Y-LOG_L*Math.cos((a+b)*0.5), v=Math.abs(o.om)*LOG_L; if(v<LGD.vMin) return; killer='log'; const dir=s1>=s0?1:-1, lo=Math.min(s0,s1), hi=Math.max(s0,s1);
    for(const m of monsters){ if(!m.alive||m.dying>0||o.hit.has(m)) continue; const p=m.g.position, dx=p.x-q.x, dz=p.z-q.z, ln=dx*q.ux+dz*q.uz, lat=dz*q.ux-dx*q.uz, r=m.bodyR||0.6;
      if(Math.abs(lat)>LGD.half+r*0.6 || ln<lo-0.5-r*0.7 || ln>hi+0.5+r*0.7 || y-0.55>p.y+(m.headCY||2)+(m.headR||0.3)) continue; o.hit.add(m);
      const px=p.x, py=p.y+(m.bodyCY||1), pz=p.z, K=clamp(v/8.5,0.7,1.15); BLOOD.jet(px,py,pz,q.ux*dir,0.35,q.uz*dir,16,6.5,0.6); shake=Math.max(shake,clamp(0.5-near(px,pz)*0.02,0.08,0.4)); LIT.pulse(px,py,pz,0xffd0a0,1.6,5,0.16); if(AUD.squelch) AUD.squelch(0.9);
      if(coop) m.hurtFlash=0.25; else if(!hurt(m,hp()*LGD.dmg*K,null,{dx:q.ux*dir,dy:0.35,dz:q.uz*dir,pow:1.1,log:true})) shove(m,q.ux*dir,q.uz*dir,v*1.5,0.6,0.7,monsters); else hitStop(0.035);
      VFX.spray(px,py,pz,12,[0xffe0b0,0xc98a4a],7,{up:0,lift:1,life:0.4,grav:9,w:0.022,len:0.05}); }
    if(!coop && !o.pl && player.alive){ const dx=player.pos.x-q.x, dz=player.pos.z-q.z, ln=dx*q.ux+dz*q.uz, lat=dz*q.ux-dx*q.uz; if(Math.abs(lat)<LGD.playerHalf && ln>lo-0.85 && ln<hi+0.85 && y-0.5<player.feet+1.75 && y+0.5>player.feet){ o.pl=true; damagePlayerFrom({x:q.x-q.ux*dir*4,z:q.z-q.uz*dir*4},LGD.player+wave*LGD.playerWave); knockPlayer(q.ux*dir,q.uz*dir,LGD.knock); shake=Math.max(shake,0.5); } } }
  function tickLogs(dt,t){ const go=running||net(), off=dead(); for(const o of logs){ const q=o.q;   // co-opban a szünet alatt is telik az idő
      if(o.st==='swing' && go){ o.t+=dt; const n=Math.max(1,Math.ceil(dt/0.012)), h=dt/n;
        for(let k=0;k<n;k++){ const a=o.th, w=o.om; o.om+=(-(LG/LOG_L)*Math.sin(o.th)-LGD.damp*o.om)*h; o.th+=o.om*h; if(w*o.om<0){ o.hit.clear(); o.pl=false; }
          sweepLog(o,a,o.th); if(a*o.th<0){ const v=Math.abs(o.om)*LOG_L; if(AUD.logSwing) AUD.logSwing(clamp(v/9,0,1)*clamp(1.1-near(q.x,q.z)/40,0,1)); for(let i=0;i<8;i++) VFX.streak(q.x+q.uz*rand(-1.6,1.6),GROUND_Y+LOG_Y-LOG_L+rand(-0.4,0.4),q.z-q.ux*rand(-1.6,1.6),q.ux*Math.sign(o.om)*v*1.3,0,q.uz*Math.sign(o.om)*v*1.3,0xe8d8b8,0.16,0,1,0.02,0.6); } }
        if(o.t>6.5 || (o.t>2.5 && Math.abs(o.om)<0.7 && Math.abs(o.th)<0.4)){ o.st='raise'; o.t=0; o.th0=o.th; } poseLog(o); }
      else if(o.st==='raise' && go){ o.t+=dt; const k=Math.min(1,o.t/LGD.raise); o.th=lerp(o.th0,LOG_UP,smooth(k)); o.tick-=dt; if(o.tick<=0){ o.tick=0.2; if(AUD.ratchet && near(q.x,q.z)<22) AUD.ratchet(clamp(1-near(q.x,q.z)/24,0,1)); } if(k>=1){ o.st='cool'; o.t=LGD.cool; } poseLog(o); }
      else if(o.st==='cool' && running && !coop && (o.t-=dt)<=0) arm(o);
      const on=o.st==='armed' && !off, k=q.knot, w=0.5+0.5*Math.sin(t*3.2+o.i*2); T.setI(T.knotIM,o.i,k.x,on?k.y+0.02*Math.sin(t*2.1+o.i):-9,k.z,t*0.6+o.i,on?1.15+0.10*w:0.0001); T.halo(T.haloAt.log+o.i,on?1.0*(0.65+0.35*w):0,on?0.55*(0.65+0.35*w):0,on?0.14:0); if(on) LIT.frame(k.x,k.y,k.z,0xffa040,0.8+0.3*w,4.5); } }
  function arm(o){ o.st='armed'; o.th=LOG_UP; o.om=0; o.t=0; o.hit.clear(); o.tg.on=true; o.q.rope.visible=true; poseLog(o); }

  /* ---- SZUROKGÖDRÖK ---- */
  const TAR_K={dark:new THREE.Color(0x020202),dry:new THREE.Color(0x1c140e),hot:new THREE.Color(0xff4a10)};
  const tars=T.tars.map((q,i)=>{ const mt=q.mesh.material=q.mesh.material.clone(); return {q,i,mt,st:'wet',t:0,tick:0,dry:0,fl:[{},{},{},{},{},{},{}],bub:Array.from({length:8},(_,k)=>({t:rand(-2,0),d:1,x:0,z:0,s:0,k:i*8+k}))}; });
  const inTar=(o,x,z,pad)=>Math.hypot(x-o.q.x,z-o.q.z)<o.q.r*0.94+(pad||0);
  function ignite(o){ if(o.st!=='wet'||!live()) return false; flare(o); return true; }
  function flare(o){ const {x,z,r}=o.q; o.st='burn'; o.t=TD.burn; o.tick=0; VFX.ball(x,GROUND_Y+0.4,z,0.8,r*1.1,0.7,VFX.PAL.fire); EFX.ring(x,GROUND_Y+0.06,z,0xff8a3a,0.6,r*1.6,0.6,0.9); LIT.pulse(x,1.5,z,0xff8a3a,5,16,0.7); FXD.shock(x,0.8,z,r*1.2,0.5,0.8); shake=Math.max(shake,clamp(0.4-near(x,z)*0.014,0.05,0.35));
    VFX.decal(x,GROUND_Y,z,r*1.35,0,0x0c0705,0.7,20,0xff6a1a,7); if(AUD.spell) AUD.spell('fire',2); }
  function igniteNear(x,z,r){ let any=false; for(const o of tars) if(Math.hypot(x-o.q.x,z-o.q.z)<o.q.r+(r||0)) any=ignite(o)||any; return any; }
  function tickTars(dt,t){ for(const o of tars){ const {x,z,r}=o.q, run=running||net()?dt:0;
      if(o.st==='burn'){ o.t-=run; const k=Math.min(1,(TD.burn-o.t)*2.2)*Math.min(1,o.t*0.8), f=0.85+0.10*Math.sin(t*13+o.i)+0.05*Math.sin(t*29);
        for(let i=0;i<7;i++){ const a=i*1.047+0.3*Math.sin(t*0.7+i), R=i<6?r*0.62:0; VFX.hold(o.fl[i],x+Math.cos(a)*R,GROUND_Y+0.02,z+Math.sin(a)*R,1.12,(1.7+0.45*Math.sin(t*5.1+i*1.9))*k+0.05,VFX.PAL.fire,0.9); }
        LIT.frame(x,GROUND_Y+1.4,z,0xff7a2a,3.6*k*f,14); FXD.heat(x,GROUND_Y+2.2,z,r*1.05,0.75*k);
        const n=fxSteps(o,'_fx',run,30); for(let s=0;s<n;s++){ const a=rand(0,6.283), R=r*Math.sqrt(Math.random())*0.9; if(Math.random()<0.75) RP.spawn(x+Math.cos(a)*R,GROUND_Y+rand(0.2,1.3),z+Math.sin(a)*R,rand(-0.4,0.4),rand(1.6,3.8),rand(-0.4,0.4),pick([0xff8a3a,0xffc24d,0xff5a2a]),rand(0.12,0.26),0.02,rand(0.7,1.3),-1,0.8);
          if(Math.random()<0.16) SMK.spawn(x+Math.cos(a)*R*0.6,GROUND_Y+2.0,z+Math.sin(a)*R*0.6,rand(-0.3,0.3),rand(1.2,2.0),rand(-0.3,0.3),0x0e0b09,0.8,2.8,rand(1.4,2.2),-0.6,0.6,0.42); }
        o.tick-=run; if(o.tick<=0 && live()){ o.tick=TD.tick; killer='tar'; for(const m of monsters) if(m.alive && !(m.dying>0) && m.g.position.y<GROUND_Y+1.4 && inTar(o,m.g.position.x,m.g.position.z,0.3)) hurt(m,hp()*TD.dmg,'fire',{dy:0.6,pow:0.5});
          if(player.feet<GROUND_Y+0.8 && inTar(o,player.pos.x,player.pos.z,0)) damagePlayerFrom({x,z},TD.player); for(const f of flammables) if(!f.onFire && Math.hypot(f.x-x,f.z-z)<r+0.9) igniteTree(f); }
        if(o.t<=0){ o.st='dry'; o.t=TD.dry; } }
      else if(o.st==='dry'){ o.t-=run; if(o.t<=0) o.st='wet'; }
      else if(live() && (o.tick-=dt)<=0){ o.tick=0.25; for(const q of zones) if(q.kind==='fire' && Math.hypot(q.x-x,q.z-z)<r+q.r*0.7){ ignite(o); break; }   // tűz-zóna vagy égő troll is lángra lobbantja
        if(o.st==='wet') for(const m of monsters) if(m.alive && (m.statusEl==='fire'||(m.mind&&m.mind.rage)) && inTar(o,m.g.position.x,m.g.position.z,-0.2)){ ignite(o); break; } }
      o.dry=lerp(o.dry,o.st==='dry'?1:0,1-Math.exp(-dt*(o.st==='dry'?1.6:0.8))); const b=o.st==='burn'?0.35+0.12*Math.sin(t*9):0; o.mt.color.copy(TAR_K.dark).lerp(TAR_K.dry,o.dry); o.mt.roughness=0.24+0.7*o.dry; o.mt.emissive.copy(TAR_K.hot).multiplyScalar(b+0.25*Math.max(0,o.dry-0.55)*(o.st==='dry'?Math.max(0,o.t-6)/5:0));
      for(const u of o.bub){ u.t+=dt*(o.st==='burn'?2.4:1); if(u.t<0||o.st==='dry'){ T.setI(T.bubIM,u.k,0,-9,0,0,0.0001); if(o.st==='dry') u.t=rand(-2,0); continue; } if(u.s===0){ const a=rand(0,6.283), R=r*0.8*Math.sqrt(Math.random()); u.x=x+Math.cos(a)*R; u.z=z+Math.sin(a)*R; u.s=rand(0.10,0.27); u.d=rand(0.8,1.7); }
        const k=u.t/u.d; if(k>=1){ if(near(u.x,u.z)<16){ VFX.spray(u.x,GROUND_Y+0.1+u.s*0.6,u.z,3,[0x1a1416,0x050407],1.6,{up:0.9,life:0.35,grav:9,w:0.03,len:0.02}); } u.t=rand(-1.6,-0.1); u.s=0; continue; }
        const g=smooth(Math.min(1,k*1.25)); T.setI(T.bubIM,u.k,u.x,GROUND_Y+0.035,u.z,0,u.s*g,u.s*g*(0.72+0.25*k)); } } }

  /* ---- VÍZ: a benne állók lassabbak, átáznak, és egy vízbe lőtt villám mindet megrázza ---- */
  function waterHit(el,x,z,dmg,skip){ killer=null; let to=null;
    if(el==='lightning'){ const L=nearestTrolls(x,z,skip,WD.boltR,12).filter(m=>LEVEL.water(m.g.position.x,m.g.position.z)); to=L.map(m=>[m.g.position.x,m.g.position.z,m.g.position.y+(m.bodyCY||1)]);
      for(const m of L){ hurt(m,dmg*WD.bolt,'lightning',{dy:0.3}); m.rooted=Math.max(m.rooted||0,WD.root); } }
    else if(el==='ice'){ spawnZone('frost',x,z,{max:WD.frost}); for(const m of nearestTrolls(x,z,null,WD.frostR,6)) if(LEVEL.water(m.g.position.x,m.g.position.z)) applyStatus(m,'ice',null,2); }
    else if(el==='fire') spawnZone('steam',x,z,{max:1.6});
    waterFx(el,x,z,to); }
  // to: akikhez a víz elvezette a villámot [x,z,magasság]
  function waterFx(el,x,z,to){
    if(el==='lightning'){ LIT.pulse(x,0.6,z,0xb9a4ff,4.2,13,0.32); EFX.ring(x,GROUND_Y+0.08,z,0xb48cff,0.4,7.5,0.4,0.9); if(AUD.zap) AUD.zap();
      for(let i=0;i<9;i++){ const a=rand(0,6.283), d=rand(1.5,7), qx=x+Math.cos(a)*d, qz=z+Math.sin(a)*d; if(!LEVEL.water(qx,qz)) continue; VFX.bolt(x,GROUND_Y+0.12,z,qx,GROUND_Y+0.12,qz,0xcdbcff,rand(0.12,0.26),0.4,0.03,true); WATER.ripple(qx,qz,0.8); }
      for(const q of to||[]) VFX.bolt(x,GROUND_Y+0.15,z,q[0],q[2]||GROUND_Y+1.1,q[1],0xffffff,0.2,0.35,0.045); }
    else if(el==='ice') for(let i=0;i<5;i++){ const a=i*1.257+rand(0,0.6); VFX.crystal(x+Math.cos(a)*rand(0.5,1.7),GROUND_Y-0.04,z+Math.sin(a)*rand(0.5,1.7),0.45,rand(0.5,0.9),6,Math.sin(a)*0.5,-Math.cos(a)*0.5,true); }
    else if(el==='fire') for(let i=0;i<8;i++) SMK.spawn(x+rand(-0.6,0.6),GROUND_Y+0.2,z+rand(-0.6,0.6),rand(-0.5,0.5),rand(1,2.2),rand(-0.5,0.5),0xdfeaf2,0.5,1.8,rand(0.8,1.4),-0.4,0.8,0.4);
    WATER.ripple(x,z,1.4); }
  // villámmal eltalált troll a vízben: a víz a többihez is elvezeti (25-main-loop.js)
  function conduct(m,dmg){ const p=m.g.position; if(live() && p.y<GROUND_Y+0.6 && LEVEL.water(p.x,p.z)) waterHit('lightning',p.x,p.z,dmg*WD.conduct,m); }
  // elemi nyíl a földben (25-main-loop.js): a vízbe lőtt villám / jég / tűz
  function groundHit(a,x,z){ if(live() && a.el!=='base' && LEVEL.water(x,z)) waterHit(a.el,x,z,a.dmg); }
  // bármilyen elemi becsapódás környezete (elementalSplashAt, 17-freeze-reactions.js): a közeli spóragömb is robban, a tűz a szurkot is lángra kapja
  function splash(el,x,z,r){ if(!live()||!el||el==='base') return; for(const o of pods) if(o.grow>0.5 && o.fuse<=0 && Math.hypot(o.q.x-x,o.q.z-z)<Math.min(2.4,r*0.7)+0.4){ o.fuse=0.06; o.el=el; } if(el==='fire') igniteNear(x,z,0.3); }

  /* ---- RÚNAKÖVEK ---- */
  const shr={act:null,last:null,wait:RD.first,k:0,hold:0};
  function wake(){ const L=T.shrines.filter(q=>q!==shr.last && near(q.x,q.z)>RD.far); light(pick(L.length?L:T.shrines)); }
  function light(q){ shr.act=q; shr.hold=0; T.seal.position.set(q.x,GROUND_Y+q.y+0.03,q.z); T.beam.position.set(q.x,GROUND_Y+q.y,q.z); T.seal.material.color.setHex(q.col); T.beam.material.color.setHex(q.col); if(AUD.shrine) AUD.shrine(0); hint('shrine'); }
  function claim(q){
    if(q.k==='n') overT=Math.max(overT,RD.storm); else if(q.k==='e') setHp(player.hp+RD.heal); else if(q.k==='s') startFrenzy(); else gainUlt(RD.ult);
    addScore(RD.score); taken(q,true); }
  // mine: én léptem a fényébe (co-opban lehet, hogy a társ)
  function taken(q,mine){ const y=GROUND_Y+q.y; if(mine){ callout(tr('lvl.got')[q.k],true); buzz(30); FXD.punch(0.45); STATS.runes=(STATS.runes||0)+1; } EFX.ring(q.x,y+0.06,q.z,q.col,0.4,5,0.6,1); VFX.column(q.x,y,q.z,1.6,14,q.col,0.5); LIT.pulse(q.x,y+1.4,q.z,q.col,5,14,0.6); VFX.spray(q.x,y+0.6,q.z,30,[0xffffff,q.col],7,{up:0.7,lift:3,life:0.9,grav:4,w:0.02,len:0.05}); if(AUD.shrine) AUD.shrine(1); if(AUD.heal && q.k==='e') AUD.heal();
    shr.last=q; shr.act=null; shr.wait=rand(RD.wait[0],RD.wait[1]); }
  function tickShrines(dt,t){ const q=shr.act;
    if(live()){ if(!q){ shr.wait-=dt; if(shr.wait<=0) wake(); }
      else if(player.feet<GROUND_Y+q.y+RD.high && near(q.x,q.z)<RD.r){ shr.hold+=dt; if(shr.hold>RD.hold) claim(q); } else shr.hold=0; }
    const off=dead(); shr.k=lerp(shr.k,shr.act&&!off?1:0,1-Math.exp(-dt*(shr.act?2.2:5))); const k=shr.k; T.seal.visible=T.beam.visible=true; T.seal.material.opacity=k*(0.72+0.18*Math.sin(t*2.4)); T.beam.material.opacity=k*(0.30+0.05*Math.sin(t*1.7)); T.seal.rotation.y=t*0.35; T.beam.rotation.y=-t*0.2; if(k<0.01 && !shr.act){ T.seal.position.y=-9; T.beam.position.y=-90; }
    for(const s of T.shrines){ const on=s===shr.act&&!off; s.mat.opacity=lerp(s.mat.opacity,on?0.95+0.05*Math.sin(t*5):0.16,1-Math.exp(-dt*3)); if(!on) continue; const y=GROUND_Y+s.y; LIT.frame(s.x,y+1.3,s.z,s.col,2.1*k,10); LIT.frame(s.sx,y+1.6,s.sz,s.col,0.8*k,4);
      const n=fxSteps(shr,'_fx',dt,26); for(let i=0;i<n;i++) if(Math.random()<0.6){ const a=rand(0,6.283), R=rand(0.3,1.9); RP.spawn(s.x+Math.cos(a)*R,y+0.05,s.z+Math.sin(a)*R,0,rand(0.9,2.4),0,Math.random()<0.4?0xffffff:s.col,rand(0.07,0.16),0.02,rand(0.9,1.7),-0.2,0.3,0.9); } } }

  /* ---- UGRÓGOMBÁK ---- */
  const bounces=T.bounces.map((q,i)=>({q,i,cd:0,a:0,v:0}));
  function tickBounces(dt,t){ for(const o of bounces){ const q=o.q; o.cd-=dt; o.v+=(-o.a*210-o.v*9)*Math.min(dt,0.03); o.a=clamp(o.a+o.v*Math.min(dt,0.03),-0.55,0.55);   // rugózó kalap
      if(running && player.alive && o.cd<=0 && player.vy<=0.01 && player.feet>GROUND_Y+0.26 && player.feet<GROUND_Y+0.72 && near(q.x,q.z)<0.95){ player.vy=q.v; player.feet=Math.max(player.feet,GROUND_Y+0.46); player.onGround=false; o.cd=0.5; o.a=-0.5; o.v=0; landDip=0.14; FXD.punch(0.25);
        EFX.ring(q.x,GROUND_Y+0.5,q.z,0xffb050,0.4,2.6,0.4,0.9); LIT.pulse(q.x,1,q.z,0xffa040,3,8,0.3); VFX.spray(q.x,GROUND_Y+0.5,q.z,18,[0xfff0c0,0xffb050,0xff7a2a],6,{up:0.8,lift:2,life:0.7,grav:7,w:0.02,len:0.05}); if(AUD.boing) AUD.boing(q.v>11); }
      const w=1+o.a*0.7+0.018*Math.sin(t*2+o.i*2); T.setI(T.bounceIM,o.i,q.x,GROUND_Y,q.z,q.ry,1/Math.sqrt(Math.max(0.4,w)),w); const k=0.42+0.14*Math.sin(t*2+o.i*2); T.halo(T.haloAt.bounce+o.i,0.9*k,0.46*k,0.12*k); LIT.frame(q.x,GROUND_Y+0.8,q.z,0xff9a40,0.45,3.6); } }

  /* ---- DRÓTKÖTÉL: a perem felé lépve megfogod a fogantyút; ugrással bárhol elengedheted, közben lőhetsz ---- */
  const zips=T.zips.map((q,i)=>({q,i,s:0,back:0})), ride={z:null,s:0,v:0,t:0,tick:0,ox:0,oy:0,oz:0};
  function dropZip(jump){ const o=ride.z, q=o.q; ride.z=null; o.back=0.7; player.vy=jump?3.4:0; player.onGround=false; player.jumpReady=false; if(!jump) knockPlayer(q.ux,q.uz,Math.min(2.2,ride.v*0.17)); }
  // a játékos függőleges mozgása UTÁN fut (25-main-loop.js): csúszás közben a kötél viszi
  function afterMove(dt){ const p=player;
    if(!ride.z){ for(const o of zips){ const q=o.q; if(o.s>0.02 || Math.abs(p.feet-q.ay)>0.9 || near(q.ax,q.az)>1.3 || moveInX*q.ux+moveInZ*q.uz<0.35) continue; ride.z=o; ride.ox=p.pos.x-q.ax; ride.oz=p.pos.z-q.az; ride.oy=p.feet-(q.Y(0)-2.45); ride.s=0.004; ride.v=3; ride.t=0; ride.tick=0; hint('zip'); if(AUD.zipOn) AUD.zipOn(); break; } if(!ride.z) return; }
    const o=ride.z, q=o.q, jump=!!(keys[' ']||mobileJump||padJump); ride.t+=dt; ride.v=Math.min(13.5,ride.v+9.5*dt); ride.s+=ride.v*dt/q.L; o.s=Math.min(1,ride.s); KNOCK.t=0; dashT=0;
    const y=q.Y(o.s), e=Math.exp(-ride.t*7); p.pos.x=q.ax+q.dx*o.s+ride.ox*e; p.pos.z=q.az+q.dz*o.s+ride.oz*e; p.feet=Math.max(GROUND_Y+0.02,y-2.45+ride.oy*e); p.vy=0; p.onGround=false; fovTarget=FOV_BASE+Math.min(10,ride.v*0.7);
    ride.tick-=dt; if(ride.tick<=0){ ride.tick=0.09; if(AUD.zipRun) AUD.zipRun(ride.v/13.5); sparks.burst(p.pos.x,y,p.pos.z,2,0xffd27a,2.5,0.2); }
    if(ride.s>=0.985) dropZip(false); else if(jump && ride.t>0.45) dropZip(true); }
  function tickZips(dt,t){ for(const o of zips){ const q=o.q; if(ride.z!==o && o.s>0){ if(o.back>0) o.back-=dt; else o.s=Math.max(0,o.s-dt*0.42); } const y=q.Y(o.s); T.setI(T.barIM,o.i,q.ax+q.dx*o.s,GROUND_Y+y,q.az+q.dz*o.s,q.ry,1,1,ride.z===o?-0.10:0.03*Math.sin(t*1.3+o.i)); const k=o.s<0.02?0.42+0.12*Math.sin(t*2.6):0; T.halo(T.haloAt.zip+o.i,0.9*k,0.55*k,0.18*k); } }

  /* ---- KŐHAJÍTÁS: aki tartósan a magasban áll, azt a közelharcosok is elérik. A dobó 7–14 m-re húzódik, ahonnan rálát, felvesz egy követ, és elhajítja ---- */
  const ROCK_G=13, THR_T=1.5, THR_OUT=0.68, rocks=[], rockG=makeRockGeo(77.7,1,6), THROWERS={grunt:1,brute:1.35,scout:0.7}; let deckT=0, rockCd=0;
  for(let i=0;i<8;i++){ const g=new THREE.Mesh(rockG,envRock); g.castShadow=true; g.frustumCulled=false; g.position.set(0,-9,0); g.visible=false; scene.add(g); rocks.push({g,vel:new THREE.Vector3(),w:new THREE.Vector3(),life:0,on:false,held:null,dmg:0}); }
  const seesPlayer=m=>{ const p=m.g.position; return !sightBlocked(p.x,p.y+2.2*(m.scale||1),p.z,player.pos.x,player.pos.y-0.1,player.pos.z); };
  // a bal kéznek szabadnak kell lennie: pajzsos, kétpengés és sziklát cipelő troll nem dob; a kölykök és a seregnyi egyharmada lent őrzi a feljárót
  const canThrow=m=>!!THROWERS[m.typeId] && !m.boss && !m.runt && !!m.gen && ['shield','daggers','boulder'].indexOf(m.genome.weapon)<0 && Math.abs(Math.sin((m.seed||0)*7.7))>0.18;
  // b.aim (csak co-opban): a szerver által kimondott becsapódás helye és ideje
  const emptyHanded=m=>THROWERS[m.typeId]?canThrow(m):null;   // null: ez a fajta sosem dob
  function hurl(m,b){ const s=b.g.position, q=b.aim, D=Math.hypot(player.pos.x-s.x,player.pos.z-s.z), T0=q?clamp((q.end-performance.now())/1000,0.3,3):clamp(D/12.5,0.5,1.35), k=0.55, tx=q?q.x:player.pos.x+playerMotion.x*T0*k, tz=q?q.z:player.pos.z+playerMotion.z*T0*k, ty=q?q.y+0.3:player.pos.y-0.45;
    b.vel.set((tx-s.x)/T0,(ty-s.y)/T0+0.5*ROCK_G*T0,(tz-s.z)/T0); b.w.set(rand(-9,9),rand(-5,5),rand(-9,9)); b.life=0; b.held=null; b.on=true; if(AUD.whoosh) AUD.whoosh(); }
  function endRock(b,hit){ const p=b.g.position; b.on=false; b.held=null; b.aim=null; b.g.visible=false; if(!hit) return; VFX.debris(p.x,p.y,p.z,9,[0x6e7480,0x8a8f99,0x4e535c],5,{up:0.2,lift:1.5,life:0.7,grav:12,w:0.06}); DUSTPOOF.spawn(p.x,Math.max(GROUND_Y,p.y-0.2),p.z,1.3); if(AUD.rock) AUD.rock(clamp(1.1-near(p.x,p.z)/26,0.1,1)); }
  function tickRocks(dt){ if(!running) return; const up=live() && player.onGround && player.feet>GROUND_Y+2.6; deckT=up?deckT+dt:Math.max(0,deckT-dt*2.5); rockCd-=dt;
    for(const b of rocks){ if(b.held){ const m=b.held; if(!m.alive || !(m._thr>0) || m._rock!==b || (b.aim && m.frozenSolid>0)){ if(m._rock===b) m._rock=null; endRock(b,b.g.visible && !m.alive); } continue; } if(!b.on) continue;
      b.g.rotation.x+=b.w.x*dt; b.g.rotation.y+=b.w.y*dt; b.g.rotation.z+=b.w.z*dt; const k=flyShot(b,dt,ROCK_G,0.52,0.3,1.65); if(k==='player'){ if(!b.aim) damagePlayerFrom(b.g,b.dmg); shake=Math.max(shake,0.22); endRock(b,true); } else if(k||b.life>4) endRock(b,!!k); } }
  // a dobó mozdulat órája; a kő a KÉSZ póz után kerül a bal marokba, és onnan indul (carry – 18-troll-projectiles.js trollShots), különben lemaradna a kézről
  function carry(m){ const b=m._rock, u=1-Math.max(0,m._thr)/THR_T; if(!b || !m.fists) return; if(u>0.24) b.g.visible=true; m.fists.L.getWorldPosition(b.g.position); b.g.position.y-=0.10*m.scale;
    if(u>=THR_OUT){ m._rock=null; if(b.aim||live()) hurl(m,b); else endRock(b,false); } }
  function windUp(m,dt){ m._thr-=dt; if(m._thr<=0){ m._thr=0; if(m._rock){ endRock(m._rock,false); m._rock=null; } } }
  function grab(m,b){ m._thr=THR_T; m._rock=b; b.held=m; b.g.scale.setScalar(0.20*Math.min(1.45,0.75+0.45*m.scale)); b.g.visible=false; if(AUD.growl) AUD.growl(); }
  // CO-OP: a dobást a szerver dönti el és sebzi (mp-server/trolls.js), itt ugyanaz a mozdulat és kő látszik
  function coopRock(m,at,dur){ if(near(at.x,at.z)<4) hint('rock'); const b=m && m.alive && m.dying<=0 && m.fists && !(m._thr>0) && rocks.find(q=>!q.on && !q.held); if(!b) return; grab(m,b); b.aim={x:at.x,y:at.y,z:at.z,end:performance.now()+dur*1000}; }
  // a trollAI hívja a típus-ág előtt; igaz = most ezzel foglalkozik (a szokásos támadás kimarad)
  function siege(m,dt,d){ const p=m.g.position;
    if(m._thr>0){ windUp(m,dt); return true; }
    if(deckT<3.5 || m.atkPhase>0 || d>14.5) return false; if(m._sg==null) m._sg=canThrow(m); if(!m._sg) return false;
    m._thrCd=(m._thrCd==null?rand(0.2,1.8):m._thrCd)-dt; m._thrS=(m._thrS||0)-dt; if(m._thrS<=0){ m._thrS=0.3; m._see=seesPlayer(m); }
    const ux=(player.pos.x-p.x)/d, uz=(player.pos.z-p.z)/d, side=Math.sin((m.seed||0)*19)>0?1:-1; let vx=0, vz=0, sp=0;
    if(d<7){ vx=-ux-uz*side*0.35; vz=-uz+ux*side*0.35; sp=0.9; } else if(!m._see){ vx=-uz*side+(d>12?ux*0.4:-ux*0.25); vz=ux*side+(d>12?uz*0.4:-uz*0.25); sp=0.8; }   // hátrál, illetve oldalaz, amíg rá nem lát
    if(sp){ const l=Math.hypot(vx,vz)||1, k=m.speed*sp*(m.slowMul||1)*(m.terrMul||1)*dt/l, r=pushMob(p.x+vx*k,p.z+vz*k,(m.bodyR||0.5)*0.9); p.x=r.x; p.z=r.z; m._preRaise=Math.max(0,(m._preRaise||0)-dt*3); return true; }
    if(m._thrCd<=0 && rockCd<=0){ const b=rocks.find(q=>!q.on && !q.held); if(b){ grab(m,b); b.dmg=(6+wave*0.35)*THROWERS[m.typeId]; m._thrCd=rand(3.2,5); rockCd=Math.max(0.8,1.6-wave*0.04); hint('rock'); } }
    m._preRaise=Math.max(0,(m._preRaise||0)-dt*3); return true; }
  // a dobás testtartása (26-troll-ai.js animateMonster): lehajol a kőért – hátralendít – elhajít; a jobb kéz közben a fegyverét tartja
  function throwPose(m,rig){ const u=1-m._thr/THR_T, k=(a,b)=>smooth((u-a)/(b-a)), dn=k(0,0.24)*(1-k(0.32,0.52)), up=k(0.32,0.54)*(1-k(0.63,0.70)), out=k(0.63,0.70)*(1-k(0.80,1)), A=TrollGen.anim;
    m.pelvis.position.y-=0.30*dn+0.05*out; for(const s of ['L','R']){ m.legs[s].rotation.x-=0.62*dn; m.knees[s].rotation.x+=1.05*dn; } m.legs.L.rotation.x-=0.30*up; m.legs.R.rotation.x+=0.28*up; m.legs.L.rotation.x+=0.25*out;
    m.torso.rotation.x+=0.78*dn-0.24*up+0.40*out; m.torso.rotation.y+=-0.62*up+0.60*out+0.15*dn; m.torso.rotation.z+=0.16*up; m.head.rotation.x-=0.55*dn+0.20*up+0.35*out; m.head.rotation.y+=0.45*up-0.40*out; if(m.jaw) m.jaw.rotation.x=Math.max(m.jaw.rotation.x,0.35*up+0.5*out);
    A.blendPose(rig,'scoop',dn,'L'); A.blendPose(rig,'cock',up,'L'); A.blendPose(rig,'fling',out,'L'); }

  /* ---- HULLÁM-IRÁNYOK: előre kisorsolt barlangok (egy fő irány + mellékirányok) ---- */
  let cur=null, next=null, lastMain=-1;
  function plan(n){ if(next && next.n===n) return next; const K=n<=2?2:(n<=5?3:(n<=9?4:5)), L=CAVES.map((_,i)=>i); for(let i=L.length-1;i>0;i--){ const j=(Math.random()*(i+1))|0, q=L[i]; L[i]=L[j]; L[j]=q; } if(L[0]===lastMain) L.push(L.shift());
    return next={n,main:L[0],lanes:L.slice(0,K)}; }
  const laneOf=P=>Math.random()<0.45?P.main:pick(P.lanes);
  // a startWave hívja: a hullám trolljainak barlang-szögei
  function begin(n,count){ cur=plan(n); next=null; lastMain=cur.main; const A=[]; for(let i=0;i<count;i++) A.push(CAVES[laneOf(cur)].ang);
    for(const o of pods) if(o.grow<1) o.wait=Math.min(o.wait,1.5); for(const o of logs) if(o.st==='cool') o.t=Math.min(o.t,1.5); return A; }   // hullámkezdetre a csapdák is újra élesek
  const packCave=()=>CAVES[laneOf(cur||plan(wave+1))];
  const angles=n=>cur?Array.from({length:n},()=>CAVES[laneOf(cur)].ang):[];   // co-op: a még hátralévő trollok iránya a radarra
  // co-op: a szerver sorsol; c: a mostani, nx: a következő hullám iránya (undefined: marad, ami volt)
  function setPlan(c,nx){ const f=P=>P && P.lanes && CAVES[P.main]?{n:P.n,main:P.main,lanes:P.lanes.filter(i=>CAVES[i])}:null; if(c!==undefined) cur=f(c); next=f(nx); }
  // a lámpások és a radar kérdezi: 0..1, mennyire "él" az ösvény (most jön rajta valaki, vagy a következő hullám arról jön)
  function hot(li){ if(dead()) return 0; const P=(toSpawn>0||CARN.packQ.length)?cur:next; if(!P || P.lanes.indexOf(li)<0) return 0; return li===P.main?1:0.7; }
  function enter(m,cave){ m.lane=CAVES.indexOf(cave); m.wp=(m.typeId==='scout'||m.typeId==='wisp') && Math.random()<0.25?-1:1; m._lo=(Math.random()-0.5)*2.2; }   // a fürgék negyede ösvényen kívül kerül
  // messziről az ösvényt követik (így viszi őket az út a csapdák alá); ha az ösvény már nem visz közelebb a játékoshoz, egyenesen mennek. null = nincs útpont
  const _wp={x:0,z:0};
  function wayPoint(m,d){ if(!(m.wp>0) || m.lane==null || m.lane<0) return null; const L=LEVEL.lanePts[m.lane], p=m.g.position; if(!L){ m.wp=-1; return null; }
    while(m.wp<L.length && Math.hypot(L[m.wp][0]-p.x,L[m.wp][1]-p.z)<2.4) m.wp++;
    if(m.wp>=L.length-1){ m.wp=-1; return null; } const q=L[m.wp], b=L[m.wp+1], dx=b[0]-q[0], dz=b[1]-q[1], l=Math.hypot(dx,dz)||1; if(near(q[0],q[1])>d+2.5){ m.wp=-1; return null; }
    _wp.x=q[0]-dz/l*m._lo; _wp.z=q[1]+dx/l*m._lo; return _wp; }

  /* ---- terep-szorzók: szurok, víz (a trollAI moveToward és a játékos sebessége szorozza) ---- */
  let slow=1;
  function tickTerrain(dt){ slow=1; if(dead()) return;
    if(!coop) for(const m of monsters){ if(!m.alive) continue; m.terrMul=1; if(m.typeId==='wisp') continue; const p=m.g.position; if(p.y>GROUND_Y+0.7) continue;
      if(LEVEL.water(p.x,p.z)){ m.wet=Math.max(m.wet||0,WD.wet); m.terrMul=WD.slow; } for(const o of tars) if(o.st!=='dry' && inTar(o,p.x,p.z,0)) m.terrMul=TD.slow; }
    if(player.feet<GROUND_Y+0.3){ for(const o of tars) if(o.st!=='dry' && inTar(o,player.pos.x,player.pos.z,-0.1)) slow=TD.playerSlow; if(slow===1 && LEVEL.water(player.pos.x,player.pos.z)) slow=WD.playerSlow; } }

  /* ---- első találkozáskor egy-egy tipp (böngészőnként egyszer, ritkítva) ---- */
  const seen=loadJSON('mr_lvlhints')||{}; let hintCd=7; const HQ=[];
  function hint(k){ if(seen[k] || HQ.indexOf(k)>=0 || dead()) return; HQ.push(k); }
  function tickHints(dt){ if(!running || !player.alive || dead()) return; hintCd-=dt; if(hintCd>0) return;
    if(!HQ.length){ hintCd=0.5; const L=[['pod',pods,9],['log',logs,13],['tar',tars,9],['bounce',bounces,8]]; for(const [k,A,R] of L){ if(seen[k]) continue; if(A.some(o=>near(o.q.x,o.q.z)<R)){ HQ.push(k); break; } } if(!HQ.length && !seen.zip && player.feet>7 && zips.some(o=>near(o.q.ax,o.q.az)<7)) HQ.push('zip'); if(!HQ.length && !seen.lanes && (coop?toSpawn<=0:intermission>0) && next) HQ.push('lanes'); }
    if(HQ.length){ const k=HQ.shift(); seen[k]=1; saveJSON('mr_lvlhints',seen); toast(tr('lvl.hint')[k],4200); hintCd=13; } }

  function update(dt,t){ if(live() && !next && wave>0 && toSpawn<=0 && !CARN.packQ.length) plan(wave+1);   // kifogyott az utánpótlás: már látszik, honnan jön a következő hullám
    { const off=dead(); if(off!==wasDead){ wasDead=off; for(const o of pods) podReady(o,!off && o.grow>=1); for(const o of logs){ if(o.st!=='armed') arm(o); o.tg.on=!off; } shr.act=null; } }
    tickTerrain(dt); tickPods(dt,t); tickLogs(dt,t); tickTars(dt,t); tickShrines(dt,t); tickBounces(dt,t); tickZips(dt,t); tickRocks(dt); tickHints(dt);
    if(kills.n && (kills.t-=dt)<=0){ if(kills.n>1 && live()){ const p=Math.round(kills.n*BONUS*RUNM.scoreMul); addScore(p); callout(tr('lvl.trapN',{n:kills.n,p}),true); } kills.n=0; } }
  function reset(){ if(!net()){ for(const o of pods){ o.grow=1; o.wait=0; o.fuse=-1; podReady(o,!dead()); } for(const o of logs) arm(o); for(const o of tars){ o.st='wet'; o.t=0; o.dry=0; } shr.act=null; shr.last=null; shr.wait=RD.first; shr.k=0; cur=next=null; lastMain=-1; }   // co-opban a pálya állása a szerveré: aki újrakezdi, a folyó játékba lép vissza
    for(const b of rocks) endRock(b,false); for(const o of zips){ o.s=0; o.back=0; }
    ride.z=null; deckT=0; rockCd=0; kills.n=0; hintCd=7; HQ.length=0; }

  /* ---- CO-OP: a csapdák állása és eseményei a szervertől (mp-server/traps.js snapshot). A sebzés, a zónák és a láncvillámok külön jelként jönnek (29-coop-fx.js) ---- */
  const LOG_ST=['armed','swing','raise','cool'], TAR_ST=['wet','burn','dry'];
  function sync(q){ if(!q || !net()) return; wasDead=false;
    q.pods.forEach(([grow,wait],i)=>{ const o=pods[i]; if(o){ o.grow=grow; o.wait=wait; o.fuse=-1; podReady(o,grow>=1); } });
    q.logs.forEach(([st,th,om,t],i)=>{ const o=logs[i]; if(o){ o.st=LOG_ST[st]||'armed'; o.th=o.th0=th; o.om=om; o.t=t; o.hit.clear(); o.tg.on=o.q.rope.visible=!st; poseLog(o); } });
    q.tars.forEach(([st,t],i)=>{ const o=tars[i]; if(o){ o.st=TAR_ST[st]||'wet'; o.t=t; } });
    if(T.shrines[q.rune]) light(T.shrines[q.rune]); else shr.act=null; }
  // akit a szerver szerint egy csapda ölt meg (k: melyik), azt merre vesse
  function blow(k,x,z){ const L=k==='log'?logs:k==='pod'?pods:null, kx={src:'trap',el:'base',dx:0,dy:0.2,dz:1,pow:0.65}; if(!L) return kx; let o=L[0]; for(const s of L) if(Math.hypot(s.q.x-x,s.q.z-z)<Math.hypot(o.q.x-x,o.q.z-z)) o=s;
    if(k==='log'){ const s=o.om<0?-1:1; return Object.assign(kx,{dx:o.q.ux*s,dy:0.35,dz:o.q.uz*s,pow:1.1,log:true}); } const dx=x-o.q.x, dz=z-o.q.z, l=Math.hypot(dx,dz)||1; return Object.assign(kx,{dx:dx/l,dy:0.4,dz:dz/l,pow:0.9}); }
  function fx(e){ if(!net()) return; switch(e.k){
      case 'pod': { const o=pods[e.i]; if(!o) return; if(e.up) ripe(o); else { spent(o); podBlast(o.q.x,o.q.z,e.el||'base'); } break; }
      case 'log': { const o=logs[e.i]; if(!o) return; if(e.up) arm(o); else drop(o); break; }
      case 'tar': { const o=tars[e.i]; if(!o) return; if(e.s==='burn') flare(o); else { o.st=e.s; o.t=e.s==='dry'?TD.dry:0; } break; }
      case 'rune': { const q=T.shrines[e.i]; if(!q) return; if(e.up) light(q); else taken(q,e.p===coopMyId); break; }
      case 'water': waterFx(e.el,e.x,e.z,e.to); break;
      case 'trapn': callout(tr('lvl.trapN',{n:e.n,p:e.p}),true); break; } }
  // radar (22-radar.js): csak ami most használható; a rúnakő messziről is látszik a peremen
  function icons(draw){ if(dead()) return; for(const o of pods) if(o.grow>=1) draw(o.q.x,o.q.z,'pod',0xb8f04a); for(const o of logs) if(o.st==='armed') draw(o.q.x,o.q.z,'log',0xffb050); for(const o of tars) if(o.st!=='dry') draw(o.q.x,o.q.z,'tar',o.st==='burn'?0xff7a2a:0x8a7a9a); if(shr.act) draw(shr.act.x,shr.act.z,'rune',shr.act.col); }
  for(const o of logs) poseLog(o);
  return { get killer(){ return killer; }, update, reset, sync, fx, blow, angles, setPlan, afterMove, groundHit, conduct, splash, igniteNear, waterHit, siege, coopRock, windUp, carry, emptyHanded, throwPose, begin, plan, packCave, hot, enter, wayPoint, icons, hint, riding:()=>!!ride.z, get slow(){ return slow; }, get next(){ return next; }, get cur(){ return cur; }, get deckT(){ return deckT; }, set deckT(v){ deckT=v; }, pods, logs, tars, shr, bounces, zips, rocks, burst, release, ignite, wake, claim, seen };
})();
