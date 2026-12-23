/* ===================== TELJESÍTMÉNYMÉRÉS (Beállítások): a saját gépen mért, összevethető számok egy gombnyomásra =====================
   Mindig ugyanaz a ~20 másodperc: horda közelről → elemek, VIHAR, kivégzések → körbenézés. A játék közben a szokott úton fut (gondolkodó
   trollok, árnyékok, effektek, dinamikus felbontás), csak a játékos nem irányít és nem sérül. A mérés nem hagy nyomot: a rekord, a farkas
   tapasztalata, a kivégzés-album, a tippek és a beállítások maradnak, ahogy voltak (benchOn, 00-core.js: közben semmi nem mentődik). */
/* KIAD: BENCH */
I18N.hu.bench={ btn:'Teljesítménymérés · 20 mp', title:'Teljesítménymérés', stop:'MÉGSE', again:'ÚJRA', copy:'EREDMÉNY MÁSOLÁSA', copied:'KIMÁSOLVA ✓', close:'VISSZA A MENÜBE', apply:'{t} FOKOZAT BEÁLLÍTÁSA',
  ph:{settle:'Felkészülés',horde:'Horda közelről',fx:'Elemek és VIHAR',map:'Körbenézés'}, th:['FPS','leglassabb 1%','leghosszabb kép','processzor','videokártya','felbontás'],
  head:{good:'SIMÁN FUT',soft:'SIMÁN FUT',jerk:'BE-BEAKAD',gpu:'A VIDEOKÁRTYA KEVÉS',gpuMin:'A VIDEOKÁRTYA KEVÉS',cpu:'A PROCESSZOR KEVÉS'},
  say:{ good:'A legnehezebb részben is {fps} FPS, teljes felbontáson.', up:'Van még tartalék: a {t} fokozat is menne.',
    soft:'A legnehezebb részben is {fps} FPS. Ehhez a gép a képet {res}%-os felbontásban rajzolja, és felnagyítja.', sharp:'A {t} fokozat élesebb képet adna.',
    jerk:'Átlagban {fps} FPS, de volt {worst} ms-os kép is. Zárd be a többi lapot és programot, a laptopot tedd töltőre, és mérd újra.',
    gpu:'A legnehezebb részben {fps} FPS, pedig a kép már csak {res}%-os felbontású. A {t} fokozattal simább lesz.',
    gpuMin:'A legnehezebb részben {fps} FPS, pedig ez a legkönnyebb fokozat. Kisebb ablakban gyorsabb lesz.',
    cpu:'A legnehezebb részben {fps} FPS, és egy képből {cpu} ms a processzor munkája: ezen a grafikai fokozat alig segít. Zárd be a többi lapot és programot, a laptopot tedd töltőre.' },
  lost:'A mérés megszakadt: a játék ablakának végig elöl kell lennie.', tier:'{t} fokozat', draws:'{n} rajzolás', tris:'{n} M háromszög', errs:'Hibák', none:'nincs' };
I18N.en.bench={ btn:'Performance test · 20 s', title:'Performance test', stop:'CANCEL', again:'RUN AGAIN', copy:'COPY RESULT', copied:'COPIED ✓', close:'BACK TO MENU', apply:'SWITCH TO {t}',
  ph:{settle:'Getting ready',horde:'Horde up close',fx:'Elements and STORM',map:'Looking around'}, th:['FPS','slowest 1%','longest frame','processor','graphics card','resolution'],
  head:{good:'RUNS SMOOTHLY',soft:'RUNS SMOOTHLY',jerk:'IT STUTTERS',gpu:'GRAPHICS CARD TOO SLOW',gpuMin:'GRAPHICS CARD TOO SLOW',cpu:'PROCESSOR TOO SLOW'},
  say:{ good:'{fps} FPS even in the hardest part, at full resolution.', up:'There is room for more: the {t} setting would work too.',
    soft:'{fps} FPS even in the hardest part. To get there, the picture is drawn at {res}% resolution and scaled up.', sharp:'The {t} setting would give a sharper picture.',
    jerk:'{fps} FPS on average, but one frame took {worst} ms. Close other tabs and programs, plug the laptop in and test again.',
    gpu:'{fps} FPS in the hardest part, although the picture is already down to {res}% resolution. The {t} setting will be smoother.',
    gpuMin:'{fps} FPS in the hardest part, although this is the lightest setting. A smaller window will be faster.',
    cpu:'{fps} FPS in the hardest part, and the processor needs {cpu} ms for a frame: the graphics setting will hardly help. Close other tabs and programs, and plug the laptop in.' },
  lost:'The test was interrupted: keep the game window in front.', tier:'{t} setting', draws:'{n} draw calls', tris:'{n} M triangles', errs:'Errors', none:'none' };

/* ---- kiértékelés: tiszta függvények (tests/perf-test.test.cjs) ---- */
// képidők (mp) → átlagos FPS, a leglassabb 1% átlaga (FPS), a leghosszabb kép (ms)
function benchStats(dts){ const n=dts.length; if(!n) return {fps:0,low:0,worst:0}; const s=[...dts].sort((a,b)=>b-a), k=Math.max(1,Math.ceil(n*0.01)), sum=a=>a.reduce((x,y)=>x+y,0);
  return { fps:n/sum(s), low:k/sum(s.slice(0,k)), worst:s[0]*1000 }; }
// a kijelző üteme a leggyorsabb képekből; null, ha a gép egyszer sem érte el
function benchHz(dts){ if(dts.length<20) return null; const s=[...dts].sort((a,b)=>a-b), f=1/s[Math.floor(s.length*0.1)]; return [50,60,72,75,90,100,120,144,165,180,240].find(h=>Math.abs(f/h-1)<0.04)||null; }
// r: a legnehezebb szakasz számai (fps, low, worst, cpu, gpu ms-ban vagy null, res 0..1), a fokozat és a cél-FPS → mi a helyzet, és melyik fokozat volna jobb
function benchVerdict(r){ const T=['low','medium','high'], i=T.indexOf(r.tier), down=T[i-1]||null, up=T[i+1]||null, ms=1000/Math.max(0.1,r.fps);
  if(r.fps<r.goal*0.9) return r.cpu>ms*0.7?{k:'cpu',to:null}:down?{k:'gpu',to:down}:{k:'gpuMin',to:null};
  if(r.low<r.goal*0.45 || r.worst>120) return {k:'jerk',to:null};
  if(r.res<0.9) return {k:'soft',to:i===2&&r.res<0.75?down:null};                                                  // a KÖZEPES→ALACSONY váltás a fényeket is elveszi: egy kis élességért nem éri meg
  return {k:'good',to:up&&r.gpu!=null&&r.gpu*2.2<800/r.goal&&r.cpu<600/r.goal?up:null}; }                           // a következő fokozat nagyjából kétszer annyi a videokártyának
// "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x28A1) Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 4050 Laptop GPU"
function gpuShort(s){ const m=/^ANGLE \(([^,]*), (.+)\)$/.exec(s); return (m?m[2].replace(/, [^,]*$/,''):s).replace(/^ANGLE Metal Renderer: /,'').replace(/ \(0x[0-9a-f]+\)| Direct3D\d.*$/gi,'').trim(); }
/* ---- kiértékelés vége ---- */

const BENCH=(function(){
  const PLAN=[['settle',10],['horde',5],['fx',6],['map',4]], KINDS=['fire','ice','poison','lightning'];
  // ugyanaz a horda minden mérésnél: faj, x, z, elem (a játékos előtt, a nehéz fajok elöl); annyi troll, amennyit a fokozat egyszerre a pályára enged
  const CAST=[['brute',1.3,-4.6,'lightning'],['grunt',-1.5,-3.9,null],['spitter',3.6,-6.2,'poison'],['grunt',-3.4,-5.4,'fire'],['scout',0.1,-6.4,'ice'],['shaman',-5.2,-8.4,'poison'],['wisp',2.4,-8.2,'ice'],
    ['brute',-2.1,-7.6,'fire'],['grunt',5.2,-4.8,'ice'],['scout',-5.9,-4.2,null],['grunt',1.4,-9.8,'lightning'],['spitter',-3.6,-10.6,'poison'],['scout',6.4,-7.8,'lightning'],['grunt',-0.6,-11.6,null],
    ['brute',4.6,-10.8,null],['wisp',-6.8,-7.2,'lightning'],['grunt',7.6,-10.2,'fire'],['scout',-7.9,-10.4,'ice'],['spitter',0.9,-13.2,'poison'],['grunt',-4.9,-13.4,'fire']];
  const $=id=>document.getElementById(id), card=$('bench'), bar=$('benchbar'), INPUT=['keydown','keyup','mousedown','mouseup','mousemove','click','wheel','touchstart','touchmove','touchend','pointerdown','pointerup','contextmenu'];
  let R=null, last=null, keep=null, ext=null, query=null;
  const waiting=[];   // a videokártya mérései néhány képpel később lesznek készen

  /* a bemenet a mérés alatt nem a játéké: csak az Esc és a MÉGSE él */
  function block(e){ if(bar.contains(e.target)) return; if(e.type==='keydown' && e.key==='Escape'){ e.stopImmediatePropagation(); stop(); return; }
    if(e.ctrlKey||e.metaKey||e.altKey) return; e.stopImmediatePropagation(); if(e.cancelable && e.type!=='pointerdown') e.preventDefault(); }
  const lost=()=>{ if(benchOn && (document.hidden || !document.hasFocus())) stop('lost'); };

  function start(speed){ if(benchOn || running || coopActive()) return; card.classList.add('hide'); startScreen.classList.add('hide'); bar.classList.remove('hide');
    AUD.unlock(); resetGame(); if(AUD.setVol) AUD.setVol(0);
    const pet=WOLF.pet, seen=LTAC.seen; keep={ album:CARN.album, seen:{...seen}, wisp:window.__wispSeen, scale:dynScale, wave, el:currentElement };   // amit a mérés átírna: utána visszakapja
    CARN.album=Object.fromEntries(EXEC_IDS.map(k=>[k,1])); for(const k in I18N.hu.lvl.hint) seen[k]=1; window.__wispSeen=1; pet.earn=()=>{};
    benchOn=true; running=true; wave=10; setWaveHud(wave); toSpawn=1; spawnTimer=1e9; CARN.packT=1e9; document.body.classList.add('ingame','bench');   // a hullám-vezérlő vár: sem új hullám, sem bolt
    for(const t of INPUT) addEventListener(t,block,{capture:true,passive:false}); addEventListener('blur',lost,true); document.addEventListener('visibilitychange',lost,true);
    const gl=renderer.getContext(); ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'); query=null; renderer.info.autoReset=false;
    R={ i:-1, speed:speed||1, cast:CAST.slice(0,hordeCap()), all:[], ph:[], k:0 }; next(); }
  function next(){ if(++R.i>=PLAN.length){ finish(); return; } const [k,t]=PLAN[R.i]; R.cur={ k, t:t*R.speed, at:0, raw:[], cpu:[], gpu:[], res:0, calls:0, tris:0, n:0 }; R.ph.push(R.cur); R.hit=0; R.storm=0; R.still=0;
    if(k==='fx') spawnTimer=0; if(k==='fx') toSpawn=99; if(k==='map'){ toSpawn=1; spawnTimer=1e9; }
    bar.querySelector('span').textContent=tr('bench.title')+' · '+tr('bench.ph.'+k); }

  /* képkockánként kétszer: a világ léptetése előtt és a kép kirajzolása után (27-frame-warmup.js) */
  function before(raw){ const c=R.cur, q=Math.min(raw,0.25); if(c.at>0){ c.raw.push(raw); R.all.push(raw); } c.at+=q;
    player.alive=true; player.hp=player.maxHp; player.invulnT=0.35; player.pos.x=player.pos.z=0; dashT=0;
    const p=c.at/c.t;
    if(c.k==='settle'){ const s=R.cast.shift(); if(s){ const m=makeMonster(s[0],1,1e6,2.4,s[3],1000+R.cast.length*77); m.g.position.set(s[1],GROUND_Y,s[2]); monsters.push(m); aliveCount++; }
      player.yaw=player.pitch=0; if(R.res!==dynScale){ R.res=dynScale; R.still=0; } R.still+=q; if(!R.cast.length && R.still>3.2*R.speed) c.at=c.t; }
    else if(c.k==='horde'){ player.yaw=Math.sin(p*Math.PI*2)*0.7; player.pitch=-0.06; }
    else if(c.k==='fx'){ player.yaw=Math.sin(p*Math.PI*2)*0.35; player.pitch=-0.04; if((R.storm-=q)<=0){ R.storm=c.t/2; setElement(KINDS[(R.k+1)%4]); ult=100; fireVihar(); } if((R.hit-=q)<=0){ R.hit=0.4*R.speed; strike(); } }
    else { player.yaw=p*Math.PI*2; player.pitch=0.02; }
    renderer.info.reset(); if(ext && waiting.length<8){ const gl=renderer.getContext(); query=gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT,query); } }
  function strike(){ const L=monsters.filter(m=>m.alive && !(m.dying>0)).sort((a,b)=>Math.hypot(a.g.position.x,a.g.position.z)-Math.hypot(b.g.position.x,b.g.position.z)), m=L[0], el=KINDS[R.k++%4]; if(!m) return;
    setElement(el); fireArrow(1); applyStatus(m,el,0); elementalImpact(m.g.position,el,true); killMonster(m,R.k%2===0); }
  function after(work){ if(!R) return; const gl=renderer.getContext(), c=R.cur, I=renderer.info.render;
    if(query){ gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push([query,c]); query=null; } poll(gl);
    c.n++; c.cpu.push(work); c.res+=dynScale; c.calls+=I.calls; c.tris+=I.triangles; bar.querySelector('i i').style.width=(100*(R.i+Math.min(1,c.at/c.t))/PLAN.length).toFixed(1)+'%';
    if(c.at>=c.t) next(); }
  function poll(gl){ while(waiting.length && gl.getQueryParameter(waiting[0][0],gl.QUERY_RESULT_AVAILABLE)){ const [q,c]=waiting.shift(); if(!gl.getParameter(ext.GPU_DISJOINT_EXT)) c.gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6); gl.deleteQuery(q); } }

  /* vége: minden vissza, ahogy volt */
  function leave(){ const gl=renderer.getContext(); if(query){ gl.endQuery(ext.TIME_ELAPSED_EXT); gl.deleteQuery(query); query=null; } for(const w of waiting) gl.deleteQuery(w[0]); waiting.length=0; renderer.info.autoReset=true;
    for(const t of INPUT) removeEventListener(t,block,true); removeEventListener('blur',lost,true); document.removeEventListener('visibilitychange',lost,true);
    running=false; clearKeys(); resetGame(); ult=0; wave=keep.wave; setElement(keep.el); setDynScale(keep.scale); const seen=LTAC.seen; for(const k in seen) if(!keep.seen[k]) delete seen[k];
    CARN.album=keep.album; window.__wispSeen=keep.wisp; delete WOLF.pet.earn; R=null; benchOn=false; document.body.classList.remove('ingame','bench'); toastEl.classList.remove('show'); bar.classList.add('hide'); applySettings(false); }
  function stop(why){ if(!benchOn) return; leave(); startScreen.classList.remove('hide'); if(why) toast(tr('bench.'+why),5000); }
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  function finish(){ const all=R.all, ph=R.ph.filter(c=>c.k!=='settle').map(c=>({ k:c.k, ...benchStats(c.raw), cpu:avg(c.cpu)||0, gpu:avg(c.gpu), res:c.res/Math.max(1,c.n), calls:Math.round(c.calls/Math.max(1,c.n)), tris:c.tris/Math.max(1,c.n) }));
    const hz=benchHz(all), load=p=>p.gpu==null?p.cpu:p.gpu, hard=ph.reduce((a,b)=>b.fps<a.fps*0.97 || (b.fps<a.fps*1.03 && load(b)>load(a))?b:a);   // a legnehezebb szakasz; ha mind egyformán gyors, a legtöbb munkát adó
    last={ ph, hz, tier:gfxTier, w:innerWidth, h:innerHeight, dpr:devicePixelRatio||1, pr:gfxBasePr, sum:{ ...hard, low:Math.min(...ph.map(p=>p.low)), worst:Math.max(...ph.map(p=>p.worst)), res:Math.min(...ph.map(p=>p.res)), tier:gfxTier, goal:Math.min(60,hz||60) } };
    last.v=benchVerdict(last.sum); leave(); show(); }

  /* ---- az eredmény lapja ---- */
  const num=(x,d)=>x.toFixed(d).replace('.',lang==='hu'?',':'.'), tier=t=>tr('menu.'+t), cells=p=>[Math.round(p.fps),Math.round(p.low),Math.round(p.worst)+' ms',num(p.cpu,1)+' ms',p.gpu==null?'–':num(p.gpu,1)+' ms',Math.round(p.res*100)+'%'];
  function words(){ const {sum:s,v}=last, X={fps:Math.round(s.fps),res:Math.round(s.res*100),worst:Math.round(s.worst),cpu:num(s.cpu,0),t:v.to?tier(v.to):''};
    return tr('bench.say.'+v.k,X)+(v.to&&v.k==='good'?' '+tr('bench.say.up',X):v.to&&v.k==='soft'?' '+tr('bench.say.sharp',X):'')+(GPU_INTEGRATED&&/^(soft|gpu)/.test(v.k)?' '+tr('toast.gpuHint'):''); }
  function facts(){ const L=last; return [tr('bench.tier',{t:tier(L.tier)}), Math.round(L.w*L.dpr)+'×'+Math.round(L.h*L.dpr)+(L.hz?' · '+L.hz+' Hz':'')]; }
  function report(){ const L=last, th=tr('bench.th'); return [tr('title')+' · '+tr('bench.title')+' · '+(($('build')||{}).textContent||''), tr('bench.head.'+L.v.k)+' — '+words(), ...facts(), GPU_NAME, 'DPR '+num(L.dpr,2)+' · '+num(L.pr,2)+' · CPU ×'+(navigator.hardwareConcurrency||'?'), navigator.userAgent,
      ...L.ph.map(p=>tr('bench.ph.'+p.k)+': '+cells(p).map((c,i)=>i?th[i]+': '+c+(i===1?' FPS':''):c+' FPS').join(' · ')+' · '+tr('bench.draws',{n:p.calls})+' · '+tr('bench.tris',{n:num(p.tris/1e6,2)})),
      tr('bench.errs')+': '+(ERRS.size?[...ERRS].map(([w,e])=>w+' ×'+e.n+' ('+e.msg+')').join('; '):tr('bench.none'))].join('\n'); }
  function fill(){ if(!last) return; const L=last, el=(t,c,x)=>{ const e=document.createElement(t); if(c) e.className=c; if(x!=null) e.textContent=x; return e; }; $('benchHead').textContent=tr('bench.head.'+L.v.k); $('benchHead').className=L.v.k; $('benchText').textContent=words();
    const grid=$('benchGrid'), row=(name,vals,c)=>{ const r=el('div','br'+(c||'')); r.append(el('b','',name),...vals.map(v=>el('span','',v))); return r; };
    grid.replaceChildren(row('',tr('bench.th'),' bh'),...L.ph.map(p=>row(tr('bench.ph.'+p.k),cells(p),p.k===L.sum.k?' hard':'')));
    $('benchInfo').textContent=[...facts(),gpuShort(GPU_NAME)].filter(Boolean).join(' · ')+(ERRS.size?' · '+tr('ui.errs',{n:errCount()}):''); const b=$('benchApply'); b.classList.toggle('hide',!L.v.to); if(L.v.to) b.textContent=tr('bench.apply',{t:tier(L.v.to)}); }
  function show(){ fill(); $('benchCopy').textContent=tr('bench.copy'); card.classList.remove('hide'); card.scrollTop=0; $('benchClose').focus({preventScroll:true}); }
  function close(){ card.classList.add('hide'); startScreen.classList.remove('hide'); $('benchBtn').focus({preventScroll:true}); }
  $('benchBtn').addEventListener('click',()=>start()); $('benchStop').addEventListener('click',()=>stop()); $('benchClose').addEventListener('click',close); $('benchAgain').addEventListener('click',()=>start());
  $('benchApply').addEventListener('click',()=>{ applyGraphics(last.v.to,true); close(); });
  $('benchCopy').addEventListener('click',()=>copyText(report(),()=>{ $('benchCopy').textContent=tr('bench.copied'); }));
  addEventListener('keydown',e=>{ if(e.key==='Escape' && !card.classList.contains('hide')) close(); });
  return { start, stop, before, after, fill, report, get open(){ return !card.classList.contains('hide'); }, get last(){ return last; } };
})();
