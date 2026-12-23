const DEV_HOOKS=location.hash.indexOf('dev')>=0;
function frame(){
  requestAnimationFrame(frame);
  if(DEV_HOOKS && window.__mrHold) return;   // dev: külső, determinisztikus léptetés (update + renderFrame kézzel)
  const t=clock.getElapsedTime(), rawDt=t-prevT; let dt=Math.min(rawDt,0.05); prevT=t;
  if(slowT>0){ slowT-=dt; if(running && !coop) dt*=0.32; }   // TURBÓ: lassított felvétel (utolsó troll / VIHAR)
  if(CARN.hitStop>0){ CARN.hitStop-=rawDt; if(running && !coop) dt*=0.07; }   // találat-megállás a nagy kivégzéseknél (24-carnage.js)
  const c0=performance.now(); if(benchOn) BENCH.before(rawDt);
  update(dt,t);
  if(window.__shotPose){ const p=window.__shotPose; camera.position.set(p[0],p[1],p[2]); camera.lookAt(p[3],p[4],p[5]); }
  renderFrame(); const work=performance.now()-c0; if(benchOn) BENCH.after(work);
  dynResTick(rawDt, work/1000);   // dinamikus felbontás (03-textures-lights-gfx.js): képkocka-idő + a fő szál munkaideje
  if(SET.fps) fpsTick(rawDt);
  if(window.__shotPose){ window.__ri=renderer.info.render; window.__shotReady=true; }
}
/* SHADEREK FORDÍTÁSA EGYSZERRE: a three r128 minden program után megvárja a fordítót (hibanapló, uniform-lista), és csak utána kezdi a következőt.
   Windowson (Direct3D) egy nagyobb shader 20–200 ms, a ~100 program így egymás után sok másodperc. Itt előbb MIND elindul, a böngésző több szálon
   fordít (KHR_parallel_shader_compile), a főszál közben szabad (a töltőcsík halad), és csak a kész programoktól kérdezzük le, ami a háromnak kell.
   start(): elindítja a fordításokat, és visszaadja az érintett anyagokat. Az eredmény egy függvény, amit újra és újra meg kell hívni: feldolgozza, ami elkészült,
   és megmondja, hol tart (0..1). Ha a böngésző ezt nem tudja, null: akkor a start() mindent megvárt. */
function compileTogether(start){
  const gl=renderer.getContext(), par=gl.getExtension('KHR_parallel_shader_compile'), dbg=renderer.debug, check=dbg.checkShaderErrors, before=new Set(renderer.info.programs);
  if(!par){ start(); return null; }
  let mats, n=0, moved=0; const ask=gl.getProgramParameter;
  dbg.checkShaderErrors=false; gl.getProgramParameter=(p,what)=>what===gl.ACTIVE_UNIFORMS?0:ask.call(gl,p,what);   // a three most ne várjon semmire: üres uniform-listát kap, a végén pótoljuk
  try{ mats=start(); } finally{ delete gl.getProgramParameter; dbg.checkShaderErrors=check; }
  const fresh=renderer.info.programs.filter(p=>!before.has(p));
  return ()=>{ const t0=performance.now(); moved=moved||t0;
    if(gl.isContextLost()) return 1;
    // ha 10 másodpercig semmi nem készül el (vagy a böngésző nem szól róla), nem kérdezzük tovább: a következő lekérdezés megvárja, mint régen
    while(n<fresh.length && (t0-moved>10000 || gl.getProgramParameter(fresh[n].program,par.COMPLETION_STATUS_KHR))){ const p=fresh[n++], List=p.getUniforms().constructor; if(t0-moved<=10000) moved=t0;
      if(!gl.getProgramParameter(p.program,gl.LINK_STATUS)) console.error('THREE.WebGLProgram: shader error: '+p.name, gl.getProgramInfoLog(p.program), ...(gl.getAttachedShaders(p.program)||[]).map(s=>gl.getShaderInfoLog(s)));
      const u=new List(gl,p.program); p.getUniforms=()=>u; if(performance.now()-t0>30) break; }
    if(n<fresh.length) return n/fresh.length;
    for(const m of mats){ const q=renderer.properties.get(m), u=q.currentProgram && q.currentProgram.getUniforms(); if(u) q.uniformsList=u.constructor.seqWithValue(u.seq,q.uniforms); }
    return 1; };
}
// ELŐMELEGÍTÉS: induláskor egyszer felépítünk + kirenderelünk minden troll-típust és FX-et (az arénán kívül, a töltőképernyő mögött),
// hogy a shaderek leforduljanak és a bufferek feltöltődjenek MOST — így menet közben nincs akadás.
const WARM_HOLD=[];   // a próbabábuk NEM szabadulnak fel: az anyagaik tartják életben a lefordított shader-programokat (különben az első valódi trollnál újrafordulnának)
function warmup(done){
  const wx=120, wz=120, wy=GROUND_Y+1.5;   // messze az arénán kívül
  const loadbar=document.getElementById('loadbar'), loadingEl=document.getElementById('loading'), bar0=(loadbar&&parseFloat(loadbar.style.width))||0;   // a webes változatban a csík első fele a letöltésé (build/page-layout.js)
  const dummies=[];
  // FŐPRÓBA-kamera: a bemelegítő renderek alatt a kamera TÉNYLEG a próbabábukra + effektekre néz, így a bloom-pass és a fő-pass
  // shader-variánsai egyaránt lefordulnak (a renderer.compile csak a fő-pass variánst adja; mérve: a bloom-variáns különben játék közben fordult).
  const rehearse=()=>{ camera.position.set(wx+9,GROUND_Y+4.5,wz+17); camera.lookAt(wx+9,GROUND_Y+1.2,wz); camera.updateMatrixWorld(true); };
  // VALÓDI, fázisokra bontott előtöltés — a csík MINDEN lépése tényleges munkát jelez, lépések közt kirajzolódik:
  // 7× troll-építés -> FX-előmelegítés -> shader-fordítás (a legnehezebb lépés) -> főpróba-renderek.
  initPoints();
  evenInstanceColors(scene);
  try{ RCULL.init(); }catch(e){ logErr('rajzolás-szűrés',e); }   // csúcs-összevonás, álló árnyékok (12-render-cull.js)
  const steps=[], warmEls=['fire','ice','poison','lightning',null,'fire','ice'];
  ['grunt','scout','brute','shaman','spitter','wisp','shard'].forEach((ty,idx)=>
    steps.push(()=>{ try{ const m=makeMonster(ty,1.0,100,2.5,warmEls[idx]); m.g.position.set(wx+dummies.length*3, GROUND_Y, wz); dummies.push(m); }catch(e){ logErr('bemelegítés: '+ty,e); } }));
  steps.push(()=>{ try{
    EFX.flash(wx,wy,wz,0xffffff,0.6,2.5,0.3); EFX.ring(wx,GROUND_Y+0.05,wz,0xffffff,0.4,2.5,0.4,0.6); EFX.bolt(wx,wy,wz,wx+2,wy,wz,0xffffff,0.12,0.3); EFX.light(wx,wy,wz,3,0.3);
    for(const el of ['fire','ice','poison','lightning']) elementalImpact({x:wx,y:wy,z:wz}, el, true);
    FIREBURST.spawn(wx,wy,wz,3); POISONPOOL.spawn(wx,wy,wz,3); DUSTPOOF.spawn(wx,GROUND_Y,wz,3); ZAPBURST.spawn(wx,wy,wz,3); POISONCLOUD.spawn(wx,GROUND_Y,wz,3); POISONSKULL.spawn(wx,wy,wz,1);   // Blender flipbookok (egy közös shader + a négy atlasz feltöltése)
    for(let i=0;i<10;i++){ RP.spawn(wx,wy,wz,rand(-2,2),rand(0,3),rand(-2,2),0xffffff,0.6,0.04,0.3,0,1); SMK.spawn(wx,wy,wz,rand(-1,1),rand(1,2),rand(-1,1),0xffffff,0.6,1,0.6,0,0.6,0.5); }
    gore.burst(wx,wy,wz,10,0x5f9168,5,0.3); sparks.burst(wx,wy,wz,10,0xffd27a,5,0.3);
    for(const k of ['gas','fire','frost','steam','puddle']) spawnZone(k,wx,wz,{});
    drawBeam(wx,wy,wz,wx+3,wy,wz,0);
    abolts[0].g.position.set(wx,wy,wz); abolts[0].g.visible=true; ebombs[0].g.position.set(wx,wy+1,wz); ebombs[0].g.visible=true;
    if(wbolts[0]){ wbolts[0].g.position.set(wx+1,wy+1,wz); wbolts[0].g.visible=true; }   // lidérc jég-lövedék
    // ELEMI NYÍL előmelegítés (ez okozta az első elemi lövés laggját): mind a 4 elem-fej + nyom + a nockolt elem-fej leforduljon MOST
    for(let i=0;i<4;i++){ const a=arrows[i]; if(!a) break; a.el=['fire','ice','poison','lightning'][i]; applyArrowVisual(a); a.g.position.set(wx-3+i,wy,wz); a.prev.copy(a.g.position); a.g.visible=true; emitArrowTrail(a,1/60); }
    { const cur=currentElement; for(const el of ['fire','ice','poison','lightning']){ currentElement=el; nockArrow.visible=true; updateNockElement(); animateNock(0); } currentElement=cur; nockArrow.visible=false; updateNockElement(); }
    if(dummies[0]) freezeEncase(dummies[0]);   // jég-burok anyagai melegedjenek be
    if(dummies[1]) freezeFull(dummies[1]); else if(dummies[0]) freezeFull(dummies[0]);   // teljes-fagy tömb (héj+perem+mag+kristály) is -> mind az 5 ICE_MATS lefordul
    if(dummies[2] && dummies[2].gen && window.TrollGen) TrollGen.stickArrow(dummies[2].gen, new THREE.Vector3(wx+6,wy,wz), new THREE.Vector3(0,0,-1), 'fire');
    // ÚJ 3D ÍJAK, ELEMI VARÁZSLATOK és FŐELLENSÉG-MODELLEK előmelegítése -> 0 első-használati shader-akadás
    if(typeof BOW_SKINS!=='undefined'){ for(const k in BOW_SKINS.groups) for(const g of BOW_SKINS.groups[k]) g.visible=true; BOW_SKINS.sigil.g.visible=true; }
    if(bossHazards[0] && bossHazards[1]){
      bossHazards[0].prop.geometry=_boulderGeo; bossHazards[0].prop.material=_boulderMat; bossHazards[0].prop.position.set(wx,wy,wz); bossHazards[0].prop.visible=true;
      bossHazards[1].prop.geometry=_thornGeo; bossHazards[1].prop.material=_thornMat; bossHazards[1].prop.position.set(wx+2,wy,wz); bossHazards[1].prop.visible=true;
    }
    ICEWALL.warm(wx+4,wz); MARKS.warm(wx,wy+2,wz); GHOST.warm(wx+2,wy,wz); GRAVHAND.warm(); BOWHANDS.warm();   // jégfal-tüskék (példányosított) + elemi jelek
    BLOOD.warm(wx+5,GROUND_Y,wz); GIBS.warm(wx+6,GROUND_Y,wz);   // vér + cafatok
    VFX.warm();   // a teljes VFX-készlet (szalagok, gyűrűk, matricák, láng, tűzgolyó, kristály, örvény, oszlop, jelzők) látható -> a bemelegítő renderek lefordítják a shadereit
  }catch(e){ logErr('bemelegítés: effektek',e); } });
  // FONTOS: a próbabábuk az arénán KÍVÜL vannak -> renderer.render() FRUSTUM-CULLINGOLNÁ őket, így a shaderük NEM fordulna le (ezt mérve igazoltam: render után 24, compile után 28 program).
  // a renderer.compile() a pozíciótól FÜGGETLENÜL lefordít minden, a scene-ben lévő anyagot -> nincs első-feltűnéskori akadás.
  // LÉNYEGES: a composer-út (közepes/magas grafika) LINEÁRIS render-célba rajzol, ami MÁS shader-variáns, mint a képernyőre fordított —
  // ezért a ténylegesen használt kimenethez fordítunk (mérve: enélkül minden troll-/effekt-anyag az első feltűnésekor fordult újra, ~40 ms akadással).
  // MINDEN rejtett objektum is látszik a bemelegítés idejére (pl. a kamerára szerelt közelharc-ív, rejtett poolok, ritka kellékek):
  // a renderer.compile és a render csak a LÁTHATÓ fát járja be, így ami rejtve vár az első használatára, az különben játék közben
  // fordulna le (mérve: a közelharc-ív shadere az első csapásnál ~200 ms akadást okozott). A takarítás pontosan ezeket rejti el újra.
  // KIVÉTEL a fények: a látható fények SZÁMA minden anyag shader-kulcsának része. Ami rejtve van (vagy rejtett szülőben ül), az a bemelegítés alatt is
  // kikapcsolva marad — különben minden anyag 'több fényes' változata fordulna le, és játék közben mind újra (mérve: 4 helyett 2 pontfény).
  const warmShown=[], warmDark=[];
  steps.push(()=>{ try{ scene.traverse(o=>{ if(o.isLight && o.visible) for(let p=o.parent;p;p=p.parent) if(!p.visible){ warmDark.push(o); break; } }); warmDark.forEach(o=>o.visible=false);
    scene.traverse(o=>{ if(o!==scene && !o.isLight && !o.visible){ o.visible=true; warmShown.push(o); } }); }catch(e){ logErr('bemelegítés: rejtett tárgyak',e); } });
  steps.push(()=>{ try{ return compileTogether(()=>{ const mats=new Set(); scene.traverse(o=>{ for(const m of [].concat(o.material||[])) mats.add(m); });
    if(bloomOn) renderer.setRenderTarget(HDR.target); renderer.compile(scene, camera); renderer.setRenderTarget(null);
    if(bloomOn) for(const m of HDR.compile()) mats.add(m); return mats; }); }catch(e){ logErr('bemelegítés: shaderek',e); renderer.setRenderTarget(null); } });
  const COMPILE=steps.length-1, share=i=>i===COMPILE?6:1;   // a fordítás a leghosszabb lépés: a csíkból is több jut neki
  // BLOOM előmelegítés: a bloom-pass shaderei (UnrealBloom mip-blur, mix, gamma) csak composer-renderkor fordulnak le
  // (a renderer.compile csak a scene-anyagokat érinti) -> egyszer lefuttatjuk a teljes bloom-utat, hogy ne legyen első-frame akadás.
    for(let k=0;k<5;k++) steps.push(()=>{ try{ rehearse(); renderFrame(); }catch(e){ logErr('bemelegítés: főpróba',e); } });
  let i=0, busy=null, past=0; const whole=steps.reduce((sum,_,k)=>sum+share(k),0);
  (function step(){
    if(!busy) busy=steps[i]()||(()=>1);   // egy lépés függvényt is visszaadhat: a munka a háttérben folyik, a függvény mondja meg, hol tart
    const t0=performance.now(), k=busy(); if(loadbar) loadbar.style.width=Math.round(bar0+(100-bar0)*(past+k*share(i))/whole)+'%';
    if(k<1){ setTimeout(step, performance.now()-t0>4?0:15); return; }   // amíg van mit feldolgozni, szünet nélkül; ha csak várni kell, ritkábban
    past+=share(i); busy=null; i++;
    if(i<steps.length){ setTimeout(step, 0); return; }   // setTimeout (nem rAF): a csík lépések közt kirajzolódik, és fojtott rAF mellett sem ragad be a töltőképernyő
    // takarítás: a csak a bemelegítéshez felfedett objektumok újra rejtve; a próbabábuk lekerülnek a színről (de élnek tovább: WARM_HOLD), a zónák + poolok nyugalomba
    try{
    for(const o of warmShown) o.visible=false;
    for(const o of warmDark) o.visible=true;
    for(const m of dummies){ if(m.iceShell) removeIceShell(m); scene.remove(m.g); trollLodDrop(m,true); WARM_HOLD.push(m); }
    clearZones();
    beamTube.visible=false; resetAbolts(); resetBombs(); if(wbolts[0]) wbolts[0].g.visible=false;
    for(let i2=0;i2<4;i2++){ const a=arrows[i2]; if(!a) break; a.el='base'; a.flames=null; applyArrowVisual(a); a.g.visible=false; a.active=false; }   // a felmelegítő nyilak nullára
    if(typeof BOW_SKINS!=='undefined'){ dressBow(equippedBow); BOW_SKINS.sigil.g.visible=false; }
    ICEWALL.reset(); MARKS.hide(); GHOST.reset(); GRAVHAND.reset(); RUNEHAND.reset(); BOWHANDS.reset();
    clearBossHazards(); BLOOD.reset(); GIBS.reset(); VFX.reset(); FIREBURST.reset(); POISONPOOL.reset(); DUSTPOOF.reset(); ZAPBURST.reset(); POISONCLOUD.reset(); POISONSKULL.reset();
    RCULL.start();
    }catch(e){ logErr('bemelegítés: takarítás',e); }
    booted=true; if(loadingEl) loadingEl.classList.add('hide');
    done(); AUD.prefetch(); coopConnect();
  })();
}
Promise.all([PROPS_READY, FIREBURST.ready, POISONPOOL.ready, DUSTPOOF.ready, ZAPBURST.ready, POISONCLOUD.ready, POISONSKULL.ready, ICEWALL.ready, GRAVHAND.ready, RUNEHAND.ready, BOWHANDS.ready, SMOKE_ATLAS.ready]).then(() => warmup(frame));   // a generált tereptárgyak (07), a Blender flipbook- és füst-atlaszok (15) is készen legyenek, mire a shaderek lefordulnak

