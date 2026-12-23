/* ===================== Effektek (szikra / por / szilánk) =====================
   A régi "izzó pötty" részecskék helyett a VFX-készletet hívják (a hívási felület változatlan):
   sparks = sebesség mentén megnyúlt, pattogó SZIKRA-csíkok; gore = tömör, nem izzó TÖRMELÉK-lapkák (moha, hús, kő, föld). */
/* KIAD: sparks, gore, AUD, keys, SHOT_CD, MIN_CHARGE, MELEE_CD, MELEE_DMG, mobileMove, lockHint, showLockHint, ensureLock, TOUCH_LOOK_X, TOUCH_LOOK_Y, applyLook,
     uiScale, buzz, updateMobileStick, clearKeys, startDraw, releaseDraw, meleeSwing
   ÍRHATÓ: shake, drawing, charge, shotCd, meleeCd, lmbHeld, mobileSprint, mobileJump, mobileStickEl, dragLook, touchAimK */
const sparks={ burst(x,y,z,n,color,spd,up){ VFX.spray(x,y,z,n,color,spd,{up:-1,lift:spd*(up||0.3),life:0.5,grav:9,drag:0.8,w:0.02,len:0.05}); } };
const gore={ burst(x,y,z,n,color,spd,up){ VFX.debris(x,y,z,n,color,spd,{up:-1,lift:spd*(up||0.3),life:0.75,grav:12,w:0.055}); } };
let shake=0;

/* ===================== Audio (generált minták + szintetizált tartalék) =====================
   A src/assets/sfx/*.mp3 mintákat (window.GAME_ASSETS.sfx = {név:[url,...]}) az első felhasználói
   gesztusnál (unlock) töltjük be és dekódoljuk. Minden metódus a mintát játssza, ha már dekódolva van;
   addig (vagy ha a dekódolás nem sikerül) a régi szintetizált hang szól. */
const AUD=(function(){
  let ctx=null,master=null,noise=null,vol=0.45;
  const SFX_SRC=(window.GAME_ASSETS&&window.GAME_ASSETS.sfx)||{};
  const buf={}, live={}, lastT={}, lastIdx={}, recent={};   // név -> [AudioBuffer]; szóló hangok; utolsó indítás (cooldown); utolsó variáns(ok)
  // HÁTTÉR-RÉTEGEK: zene + éjszakai erdő-atmoszféra, végtelenítve (a fájlok vágása már varratmentes), saját hangerővel a master alatt
  const BEDS={ music:{want:0,src:null,g:null}, amb:{want:0,src:null,g:null} };
  function decode(ab){ return new Promise((res,rej)=>{ const p=ctx.decodeAudioData(ab,res,rej); if(p&&p.catch) p.catch(rej); }); }   // callback-forma: régi Safari is
  // LETÖLTÉS: a webes változatban a hangok külön fájlok (1 MB): a menü megjelenése után, a háttérben jönnek le (prefetch), a hosszú háttér-rétegek a végén.
  // Dekódolni csak az első gesztus után lehet; ami addigra nem jött meg, azt a loadSfx bevárja vagy újra kéri. Az egyfájlos változatban data: URL-ek.
  const raw={};
  const getRaw=url=>raw[url]||(raw[url]=fetch(url,{priority:'low'}).then(r=>{ if(!r.ok) throw new Error(r.status+' '+url); return r.arrayBuffer(); }));
  function prefetch(){ for(const name of Object.keys(SFX_SRC).sort((a,b)=>(a in BEDS)-(b in BEDS))) for(const url of SFX_SRC[name]) if(url.slice(0,5)!=='data:') getRaw(url).catch(()=>{ delete raw[url]; }); }
  function loadSfx(){
    for(const name in SFX_SRC){ const list=buf[name]=[];
      for(const url of SFX_SRC[name]) getRaw(url).catch(()=>{ delete raw[url]; return getRaw(url); }).then(decode).then(b=>{ delete raw[url]; list.push(b); if(BEDS[name]) bed(name,BEDS[name].want,1.5); }).catch(e=>logErr('hang: '+name,e)); } }   // a háttér-réteg dekódolás után azonnal indul, ha kérték
  function unlock(){ if(ctx){ if(ctx.state==='suspended') ctx.resume(); return; }
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return; ctx=new AC();
    master=ctx.createGain(); master.gain.value=vol; master.connect(ctx.destination);
    const len=ctx.sampleRate*0.5, b=ctx.createBuffer(1,len,ctx.sampleRate), d=b.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1; noise=b; loadSfx(); }
  // MINTA lejátszása a master-en át (így a hangerő-beállítás érvényes). o.vary: ±5% hangmagasság; o.rate: fix sebesség;
  // o.max: egyszerre szóló példányok (a legrégebbi gyorsan elhalkul); o.cd: minimális szünet két indítás közt.
  // Igazat ad, ha a minta szól (vagy a cooldown nyelte el) -> ilyenkor a szintetizált tartalék NEM szól.
  // elhalkítás és leállítás a hangszál idejében (t); a régi Safari hibát dob, ha a hang közben magától véget ért
  function halt(s,g,t,tau,end){ try{ if(g) g.gain.setTargetAtTime(0,t,tau); s.stop(end); }catch(e){ logErr('hang leállítása',e); } }
  function play(name,g,o){ const list=buf[name]; if(!ctx||!list||!list.length) return false;
    o=o||{}; const t=ctx.currentTime;
    if(o.cd && lastT[name]!=null && t-lastT[name]<o.cd) return true;
    const v=live[name]||(live[name]=[]), max=o.max||3;
    while(v.length>=max){ const old=v.shift(); halt(old.s,old.g,t,0.012,t+0.06); }
    let i=(Math.random()*list.length)|0; if(list.length>1 && i===lastIdx[name]) i=(i+1)%list.length;   // ne ugyanaz a variáns kétszer egymás után
    if(list.length>=5){ const r=recent[name]||(recent[name]=[]); let n=0; while(r.indexOf(i)>=0 && n++<list.length) i=(i+1)%list.length; r.push(i); if(r.length>Math.min(4,list.length-1)) r.shift(); }   // sok variánsnál az utolsó 4 egyike se ismétlődjön
    lastIdx[name]=i;
    const s=ctx.createBufferSource(), ga=ctx.createGain(); s.buffer=list[i];
    s.playbackRate.value=o.rate||(o.vary?0.95+Math.random()*0.1:1); ga.gain.value=g;
    s.connect(ga).connect(master); s.start(t);
    const rec={s,g:ga}; v.push(rec); s.onended=()=>{ const k=v.indexOf(rec); if(k>=0) v.splice(k,1); };
    lastT[name]=t; return true; }
  // háttér-réteg (zene/atmoszféra) be/ki úsztatással; g: cél-hangerő (0 = ki). Ha még nincs dekódolva, a kérés megmarad és dekódoláskor indul.
  // a hurok a valódi hanganyagon fusson: ha a dekóder meghagyta az MP3 elején/végén a néma kitöltést, azt kihagyjuk (különben kattanó szünet)
  function loopSpan(b){ if(b._lp) return b._lp; const d=b.getChannelData(0), n=d.length, lim=Math.min(n,(b.sampleRate*0.15)|0); let a=0; while(a<lim && Math.abs(d[a])<1e-5) a++;
    let e=n-1; while(e>n-lim && Math.abs(d[e])<1e-5) e--; return b._lp=[a/b.sampleRate,(e+1)/b.sampleRate]; }
  function bed(name,g,fade){ const B=BEDS[name]; if(!B) return; B.want=g; if(!ctx) return; const list=buf[name], t=ctx.currentTime;
    if(g>0 && !B.src && list && list.length){ const s=ctx.createBufferSource(), ga=ctx.createGain(), b=list[0], lp=loopSpan(b); s.buffer=b; s.loop=true; s.loopStart=lp[0]; s.loopEnd=lp[1]; ga.gain.value=0.0001;
      s.connect(ga).connect(master); s.start(t,lp[0]); B.src=s; B.g=ga; }
    if(B.g){ B.g.gain.cancelScheduledValues(t); B.g.gain.setValueAtTime(Math.max(0.0001,B.g.gain.value),t); B.g.gain.linearRampToValueAtTime(Math.max(0.0001,g),t+(fade||1));
      if(g<=0){ const s=B.src; B.src=null; B.g=null; halt(s,null,t,0,t+(fade||1)+0.05); } } }
  function stop(name,fade){ const v=live[name]; if(!ctx||!v) return; const t=ctx.currentTime;
    while(v.length){ const r=v.shift(); halt(r.s,r.g,t,fade||0.03,t+(fade||0.03)*5); } }
  const HIT_EL={fire:'hitFire', ice:'hitIce', poison:'hitPoison', lightning:'hitLightning'};
  function tone(f,t0,dur,type,g,glide){ const o=ctx.createOscillator(),ga=ctx.createGain(); o.type=type||'sine';
    o.frequency.setValueAtTime(f,t0); if(glide) o.frequency.exponentialRampToValueAtTime(Math.max(1,glide),t0+dur);
    ga.gain.setValueAtTime(0.0001,t0); ga.gain.exponentialRampToValueAtTime(g,t0+0.006); ga.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(ga).connect(master); o.start(t0); o.stop(t0+dur+0.02); }
  function nz(t0,dur,g,ftype,f,q){ const s=ctx.createBufferSource(); s.buffer=noise; const bi=ctx.createBiquadFilter();
    bi.type=ftype; bi.frequency.value=f; bi.Q.value=q||1; const ga=ctx.createGain();
    ga.gain.setValueAtTime(0.0001,t0); ga.gain.exponentialRampToValueAtTime(g,t0+0.005); ga.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    s.connect(bi).connect(ga).connect(master); s.start(t0); s.stop(t0+dur+0.02); }
  // érdes állathang (károgás, kuruttyolás): fűrészfog, am Hz-cel megszaggatva, sávszűrőn át
  function rough(f,t0,dur,g,bp,am){ const o=ctx.createOscillator(), l=ctx.createOscillator(), lg=ctx.createGain(), a=ctx.createGain(), b=ctx.createBiquadFilter(), e=ctx.createGain(); o.type='sawtooth'; o.frequency.setValueAtTime(f*0.92,t0); o.frequency.linearRampToValueAtTime(f*1.06,t0+dur*0.3); o.frequency.exponentialRampToValueAtTime(f*0.78,t0+dur);
    l.type='square'; l.frequency.value=am; lg.gain.value=0.42; a.gain.value=0.58; l.connect(lg).connect(a.gain); b.type='bandpass'; b.frequency.value=bp; b.Q.value=1.3; e.gain.setValueAtTime(0.0001,t0); e.gain.exponentialRampToValueAtTime(g,t0+0.02); e.gain.setValueAtTime(g,t0+dur*0.55); e.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(a).connect(b).connect(e).connect(master); o.start(t0); l.start(t0); o.stop(t0+dur+0.02); l.stop(t0+dur+0.02); }
  // farkastorok: fűrészfog, a hangmagasság a megadott pontokon halad [idő, Hz], sávszűrő és halk alaphang; vib: hanglebegés (Hz)
  function wolf(t0,dur,g,P,bp,q,vib){ const o=ctx.createOscillator(), s=ctx.createOscillator(), sg=ctx.createGain(), b=ctx.createBiquadFilter(), e=ctx.createGain(); o.type='sawtooth'; s.type='sine'; sg.gain.value=0.7; b.type='bandpass'; b.frequency.value=bp; b.Q.value=q||1;
    for(const x of [o,s]){ x.frequency.setValueAtTime(P[0][1],t0); for(let i=1;i<P.length;i++) x.frequency.exponentialRampToValueAtTime(P[i][1],t0+P[i][0]); }
    if(vib){ const l=ctx.createOscillator(), lg=ctx.createGain(); l.frequency.value=vib; lg.gain.value=P[0][1]*0.018; l.connect(lg); lg.connect(o.frequency); lg.connect(s.frequency); l.start(t0+0.4); l.stop(t0+dur+0.02); }
    e.gain.setValueAtTime(0.0001,t0); e.gain.exponentialRampToValueAtTime(g,t0+Math.min(0.12,dur*0.18)); e.gain.setValueAtTime(g,t0+dur*0.62); e.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(b); s.connect(sg).connect(b); b.connect(e).connect(master); o.start(t0); s.start(t0); o.stop(t0+dur+0.02); s.stop(t0+dur+0.02); }
  // FOLYAMATOS RÉTEG (patak, tűz): egyszer generált, varrat nélkül ismételt zaj, a hangerejét a távolság állítja (18-level-life.js)
  const LAY={};
  function layer(name,g){ if(!ctx) return; let L=LAY[name]; if(!L){ if(g<0.003) return; const sr=ctx.sampleRate, n=(sr*3.2)|0, m=(sr*0.2)|0, b=ctx.createBuffer(1,n,sr), d=b.getChannelData(0); let a=0;
      if(name==='water') for(let i=0;i<n;i++){ a+=((Math.random()*2-1)-a)*0.30; d[i]=a*(0.72+0.18*Math.sin(i/sr*9.1)+0.10*Math.sin(i/sr*23)); }
      else { let c=0, k=0; for(let i=0;i<n;i++){ a+=((Math.random()*2-1)-a)*0.05; if(Math.random()<15/sr){ c=0.35+Math.random()*0.65; k=1-1/(sr*(0.0015+Math.random()*0.006)); } c*=k; d[i]=a*1.6+(Math.random()*2-1)*c; } }
      for(let i=0;i<m;i++){ const k=i/m; d[i]=d[i]*k+d[n-m+i]*(1-k); }   // a hurok eleje a végéből úszik át
      const s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), h=ctx.createBiquadFilter(), ga=ctx.createGain(); s.buffer=b; s.loop=true; s.loopEnd=(n-m)/sr; f.type='lowpass'; f.frequency.value=name==='water'?1700:3800; h.type='highpass'; h.frequency.value=name==='water'?260:90; ga.gain.value=0.0001; s.connect(f).connect(h).connect(ga).connect(master); s.start(); L=LAY[name]={g:ga,v:0}; }
    if(Math.abs(L.v-g)>0.002){ L.v=g; L.g.gain.setTargetAtTime(Math.max(0.0001,g),ctx.currentTime,0.25); } }
  const ok=()=>ctx;
  return {
    unlock, prefetch, sleep(on){ if(ctx){ const p=on?ctx.suspend():ctx.resume(); if(p&&p.catch) p.catch(ignore); } },
    setVol(v){ vol=v; if(master) master.gain.value=v; },
    music(on){ bed('music',on?0.26:0,on?2.5:1.6); },   // játék közben szól, vereségnél elhalkul
    amb(on){ bed('amb',on?0.42:0,on?2:1.5); },
    beds(){ return { music:!!BEDS.music.src, amb:!!BEDS.amb.src, ctx:ctx?ctx.state:null }; },   // csak olvas (teszt / dev)          // éjszakai erdő: crickets, szél, bagoly — a csöndbe ne a semmiből jöjjenek az effektek
    status(){ const o={}; for(const n in SFX_SRC) o[n]=!!buf[n] && buf[n].length===SFX_SRC[n].length; return o; },   // csak olvas: {név: minden variáns dekódolva?}
    perfect(){ if(!ok())return; if(play('perfect',0.4,{max:2})) return; const t=ctx.currentTime; tone(1320,t,0.10,'sine',0.16,1760); tone(1980,t+0.05,0.14,'sine',0.12,2640); },
    dashS(){ if(!ok())return; nz(ctx.currentTime,0.22,0.16,'bandpass',1500,0.8); },
    combo(n){ if(!ok())return; const t=ctx.currentTime, f=440*Math.pow(1.122,Math.min(12,n)); tone(f,t,0.09,'triangle',0.14,f*1.5); },   // marad szintetizált: emelkedő hangmagasság
    storm(){ if(!ok())return; if(play('storm',0.7,{max:1})) return; const t=ctx.currentTime; nz(t,0.9,0.35,'lowpass',260,0.7); tone(70,t,0.9,'sawtooth',0.22,34); nz(t+0.05,0.25,0.25,'highpass',2600,0.8); },
    spell(el,rank){ if(!ok())return; const t=ctx.currentTime, g=0.18+0.04*(rank||1); stop('bowDraw');
      if(el==='fire' && play('spellFire',0.5+0.05*Math.min(4,rank||1),{max:2})) return;
      if(el==='fire'){ nz(t,0.55,g*1.2,'lowpass',420,0.9); tone(110,t,0.45,'sawtooth',g,52); tone(220,t+0.04,0.32,'triangle',g*0.7,130); }
      else if(el==='ice'){ [1046,1318,1760].forEach((f,i)=>tone(f,t+i*0.035,0.28,'sine',g*0.75,f*1.18)); nz(t,0.24,g*0.6,'highpass',3400,1.4); }
      else if(el==='poison'){ nz(t,0.5,g*0.9,'bandpass',760,2.2); tone(165,t,0.48,'triangle',g*0.8,92); }
      else { nz(t,0.35,g*1.2,'highpass',2200,0.9); tone(95,t+0.08,0.55,'sawtooth',g*1.1,38); tone(880,t,0.16,'square',g*0.6,260); }
    },
    slam(){ if(!ok())return; if(play('slam',0.7,{max:2})) return; const t=ctx.currentTime; nz(t,0.48,0.32,'lowpass',240,0.8); tone(78,t,0.45,'sawtooth',0.28,32); },
    zap(){ if(!ok())return; if(play('zap',0.6,{vary:true,max:2})) return; const t=ctx.currentTime;   // villám-égi csapás (Elemi Ébredés)
      nz(t,0.22,0.28,'highpass',2400,0.8); tone(120,t+0.02,0.5,'sawtooth',0.2,38); nz(t+0.04,0.6,0.22,'lowpass',300,0.7); },
    bowDraw(){ if(!ok())return; if(play('bowDraw',0.3,{max:1})) return; const t=ctx.currentTime;   // íj-feszítés: fa nyikorgás + húr
      nz(t,0.32,0.035,'bandpass',420,4); tone(160,t,0.3,'triangle',0.025,230); },
    peerShot(d){ if(ok()) play('twang',0.26/(1+d*0.10),{rate:0.98+Math.random()*0.08,cd:0.03}); },   // co-op társ íja: a távolsággal halkul
    bowStop(){ if(ok()) stop('bowDraw'); },   // elengedéskor a nyikorgás elhalkul
    twang(c){ if(!ok())return; const t=ctx.currentTime, k=Math.min(1.75,c||0); stop('bowDraw');
      if(play('twang',0.28+0.12*Math.min(1,k),{rate:(1.08-0.08*k)*(0.97+Math.random()*0.06),cd:0.04})) return;   // erősebb húzás -> mélyebb húr; Megosztott Lövésnél egyszer szól
      tone(220-c*40,t,0.18,'triangle',0.3,90); nz(t,0.12,0.2,'bandpass',1400,1.2); },
    whoosh(){ if(!ok())return; if(play('whoosh',0.32,{vary:true})) return; nz(ctx.currentTime,0.16,0.12,'bandpass',900,1.4); },
    rasp(){ if(!ok())return; nz(ctx.currentTime,0.13,0.06,'bandpass',650,1.1); },                                   // tegez/bőr surranás (reload start)
    tap(){ if(!ok())return; const t=ctx.currentTime; tone(420,t,0.05,'sine',0.07,260); nz(t,0.04,0.05,'highpass',2200,0.9); },   // nyél a polcon koppan
    nock(){ if(!ok())return; const t=ctx.currentTime; tone(1500,t,0.04,'square',0.10,700); nz(t,0.03,0.07,'highpass',3000,1.2); tone(240,t,0.06,'triangle',0.05,160); },   // nock bekattan + halk húr-pendülés
    rune(el){ if(!ok())return; const t=ctx.currentTime; if(lastT._ru!=null && t-lastT._ru<0.09) return; lastT._ru=t;   // elemváltás: rövid jel, elemenként más (a nyíl-bekattanással egy hangerőn)
      if(el==='fire'){ nz(t,0.32,0.15,'lowpass',900,0.7); nz(t+0.07,0.28,0.10,'bandpass',1700,0.8); tone(150,t+0.02,0.28,'triangle',0.085,235); }
      else if(el==='ice'){ [1760,2349,3136].forEach((f,i)=>tone(f,t+i*0.045,0.28,'sine',0.052,f*1.02)); nz(t+0.04,0.24,0.035,'highpass',5200,0.9); }
      else if(el==='poison'){ [[0,210,420],[0.09,170,390],[0.20,250,520]].forEach(([d,a,b])=>tone(a,t+d,0.10,'sine',0.12,b)); nz(t,0.32,0.035,'bandpass',620,2.5); }
      else if(el==='lightning'){ for(let i=0;i<4;i++) nz(t+i*0.045+Math.random()*0.02,0.045,0.17,'highpass',2600+Math.random()*1800,0.9); tone(118,t,0.30,'sawtooth',0.05,96); }
      else { tone(330,t,0.18,'sine',0.080,196); nz(t,0.16,0.055,'bandpass',800,1); } },
    heal(){ if(!ok())return; const t=ctx.currentTime; [523,659,784].forEach((f,i)=>tone(f,t+i*0.06,0.28,'sine',0.16,f*1.05)); },   // emelkedő gyógyító-csengő
    hit(){ if(!ok())return; if(play('hit',0.5,{vary:true})) return; const t=ctx.currentTime; tone(150,t,0.18,'sine',0.32,60); nz(t,0.12,0.22,'lowpass',500,0.8); },
    head(){ if(!ok())return; if(play('head',0.45,{vary:true,max:2})) return; const t=ctx.currentTime; tone(1200,t,0.16,'square',0.22,500); tone(800,t,0.2,'sine',0.18,300); },
    hitEl(el,k){ if(!ok())return; const name=HIT_EL[el]; if(!name) return; k=k||1;   // elemi becsapódás; a nyíl-találat 'hit'/'head' hangja mellé, ezért halkabb
      if(play(name,0.3*k,{vary:true})) return; const t=ctx.currentTime;
      if(el==='fire') nz(t,0.25,0.1*k,'lowpass',600,0.8);
      else if(el==='ice'){ tone(2093,t,0.12,'sine',0.06*k,2637); nz(t,0.08,0.05*k,'highpass',4000,1.2); }
      else if(el==='poison') nz(t,0.2,0.08*k,'bandpass',500,3);
      else { nz(t,0.12,0.08*k,'highpass',3000,0.9); tone(1200,t,0.06,'square',0.035*k,300); } },
    growl(){ if(!ok())return; if(play('growl',0.35,{vary:true,max:2,cd:1.1})) return;   // 14 trollhang, ritkítva (cd 1,1 mp)
      const t=ctx.currentTime; tone(90,t,0.4,'sawtooth',0.12,60); },   // gyakran hívják: max 2 egyszerre + 0,3 s szünet
    die(){ if(!ok())return; if(play('die',0.5,{vary:true})) return; const t=ctx.currentTime; tone(260,t,0.5,'sawtooth',0.22,40); nz(t,0.4,0.16,'lowpass',700,0.6); },
    // MÉSZÁRLÁS: nedves cuppanás + reccsenés, emelkedő többszörös-ölés harsona, VÉRSZOMJ-dobbanás (szintetizált)
    // TROLL-ÉSZ hangjai (26-troll-wits.js); v: hangerő a távolságból
    clang(ice,v,big){ if(!ok())return; const t=ctx.currentTime; if(lastT._cl!=null && t-lastT._cl<0.05) return; lastT._cl=t; if(ice){ [2350,3120,4180].forEach((f,i)=>tone(f*(0.94+Math.random()*0.12),t+i*0.012,big?0.34:0.16,'sine',(big?0.10:0.07)*v,f*0.7)); nz(t,big?0.38:0.10,(big?0.26:0.12)*v,'highpass',big?2200:3600,1.1); if(big) nz(t+0.05,0.5,0.14*v,'bandpass',5200,2.5); }
      else { tone(420,t,0.12,'square',0.05*v,250); tone(780,t,0.22,'triangle',0.10*v,560); nz(t,0.09,0.16*v,'bandpass',1500,1.6); } },
    crackle(v){ if(!ok()||v<0.05)return; const t=ctx.currentTime; for(let i=0;i<5;i++) nz(t+i*0.034+Math.random()*0.02,0.03,(0.10+Math.random()*0.10)*v,'highpass',2600+Math.random()*2400,0.9); },
    hiss(v){ if(!ok()||v<0.05)return; const t=ctx.currentTime; nz(t,0.42,0.13*v,'bandpass',5200,1.4); nz(t+0.03,0.34,0.07*v,'highpass',7000,0.8); },
    squeal(v){ if(!ok()||v<0.08)return; if(play('growl',0.30*v,{rate:1.65+Math.random()*0.3,max:3,cd:0.12})) return; tone(420,ctx.currentTime,0.35,'sawtooth',0.06*v,760); },
    roar(v,rate){ if(!ok()||v<0.05)return; const t=ctx.currentTime; if(!play('growl',0.75*v,{rate:0.62*(rate||1),max:3})) tone(70,t,0.8,'sawtooth',0.2*v,46); rough(96*(rate||1),t,0.8,0.10*v,420,23); nz(t,0.7,0.10*v,'lowpass',340,0.8); },
    // A FARKAS hangjai (26-wolf.js), szintetizálva: fűrészfog-torok sávszűrőn át, zihálással
    bark(v){ if(!ok()||v<0.04)return; const t=ctx.currentTime, f=0.92+Math.random()*0.16; for(let i=0,n=Math.random()<0.45?2:1;i<n;i++){ const q=t+i*0.19; wolf(q,0.13,0.55*v,[[0,250*f],[0.035,430*f],[0.13,190*f]],780,1.1); nz(q,0.07,0.22*v,'bandpass',1500,1.2); } },
    snarl(v){ if(!ok()||v<0.04)return; const t=ctx.currentTime; rough(118+Math.random()*16,t,0.42,0.20*v,640,31); nz(t,0.34,0.10*v,'bandpass',900,0.9); },
    snap(v,hard){ if(!ok()||v<0.04)return; const t=ctx.currentTime; nz(t,0.028,0.5*v,'highpass',2300,0.8); nz(t+0.012,0.06,0.42*v,'bandpass',900,2.2); tone(170,t,0.07,'triangle',0.24*v,70); if(hard){ rough(132,t,0.30,0.22*v,560,34); nz(t+0.02,0.16,0.30*v,'lowpass',460,1.4); } },
    yelp(v){ if(!ok()||v<0.04)return; const t=ctx.currentTime; if(lastT._ye!=null && t-lastT._ye<0.35) return; lastT._ye=t; wolf(t,0.24,0.34*v,[[0,520],[0.05,1050],[0.24,430]],1500,1.4); },
    whine(v){ if(!ok()||v<0.04)return; const t=ctx.currentTime; wolf(t,0.55,0.13*v,[[0,560],[0.18,790],[0.36,700],[0.55,470]],1300,2.2); wolf(t+0.62,0.34,0.09*v,[[0,620],[0.12,760],[0.34,500]],1300,2.2); },
    howl(v){ if(!ok()||v<0.03)return; const t=ctx.currentTime; for(const [d,g,f] of [[0,0.34,1],[0.10,0.12,1.5],[0.30,0.07,1.01]]) wolf(t+d,2.1,g*v,[[0,235*f],[0.32,415*f],[0.70,470*f],[1.35,452*f],[1.75,380*f],[2.1,250*f]],620*f,1.6,5.2); nz(t+0.25,1.5,0.030*v,'bandpass',900,0.8); },
    call(){ if(!ok())return; const t=ctx.currentTime; tone(1500,t,0.10,'sine',0.10,2250); tone(2250,t+0.13,0.16,'sine',0.10,1700); },   // füttyentés: gyere vissza
    squelch(k){ if(!ok())return; const t=ctx.currentTime; if(lastT._sq!=null && t-lastT._sq<0.045) return; lastT._sq=t; k=Math.min(1.2,k||0.5); nz(t,0.16+0.12*k,0.20*k,'lowpass',420+Math.random()*260,3.2); nz(t+0.03,0.10,0.13*k,'bandpass',900+Math.random()*500,2.4); tone(92,t,0.20,'sine',0.26*k,38);
      for(let i=0;i<3;i++) nz(t+0.05+Math.random()*0.16,0.05,0.07*k,'bandpass',500+Math.random()*900,5); if(k>0.7) nz(t+0.01,0.05,0.18*k,'highpass',1700,0.9); },
    multi(n){ if(!ok())return; const t=ctx.currentTime, f=110*Math.pow(1.122,Math.min(9,n)); tone(f,t,0.42,'sawtooth',0.13,f*0.98); tone(f*1.5,t,0.36,'sawtooth',0.09,f*1.48); tone(f*2,t+0.05,0.30,'triangle',0.12,f*2); nz(t,0.10,0.14,'lowpass',300,0.8); tone(58,t,0.30,'sine',0.30,34); },
    frenzy(){ if(!ok())return; const t=ctx.currentTime; tone(46,t,0.9,'sawtooth',0.30,92); nz(t,0.8,0.22,'bandpass',340,1.6); for(let i=0;i<4;i++){ tone(62,t+0.25+i*0.42,0.16,'sine',0.34,36); tone(54,t+0.39+i*0.42,0.14,'sine',0.24,32); } },
    // PÁLYA-TAKTIKA (szintetizált): k = hangerő a távolság szerint
    pod(k){ if(!ok())return; const t=ctx.currentTime; nz(t,0.34,0.34*k,'lowpass',520,1.2); tone(120,t,0.32,'sine',0.34*k,42); nz(t+0.03,0.30,0.16*k,'bandpass',1250,2.2); for(let i=0;i<4;i++) nz(t+0.08+i*0.07,0.06,0.09*k,'bandpass',500+Math.random()*700,6); },
    logDrop(k){ if(!ok())return; const t=ctx.currentTime; tone(880,t,0.07,'square',0.10*k,320); nz(t,0.10,0.22*k,'bandpass',2400,1.4); tone(150,t+0.05,0.5,'triangle',0.10*k,92); nz(t+0.06,0.45,0.10*k,'bandpass',420,4); },   // elpattan a kötél, nyikordul a gerenda
    logSwing(k){ if(!ok()||k<0.04)return; const t=ctx.currentTime; nz(t,0.42,0.34*k,'bandpass',260,0.9); tone(70,t,0.40,'sine',0.20*k,48); nz(t+0.12,0.30,0.05*k,'bandpass',700,6); },
    ratchet(k){ if(!ok()||k<0.05)return; const t=ctx.currentTime; tone(310,t,0.03,'square',0.035*k,210); nz(t,0.03,0.05*k,'bandpass',1500,3); },
    shrine(s){ if(!ok())return; const t=ctx.currentTime; if(!s){ tone(196,t,1.3,'sine',0.10,197); tone(294,t+0.15,1.2,'sine',0.08,295); tone(588,t+0.3,0.9,'sine',0.035,590); return; } [392,523,659,1046].forEach((f,i)=>tone(f,t+i*0.07,0.55,'sine',0.13,f*1.01)); nz(t,0.7,0.05,'highpass',4200,0.7); tone(98,t,0.6,'sine',0.22,60); },
    boing(big){ if(!ok())return; const t=ctx.currentTime; tone(big?130:165,t,0.22,'sine',0.30,big?420:380); tone(big?260:330,t+0.02,0.20,'triangle',0.10,big?830:760); nz(t,0.10,0.10,'lowpass',700,1); },
    zipOn(){ if(!ok())return; const t=ctx.currentTime; tone(1400,t,0.05,'square',0.06,900); nz(t,0.14,0.14,'bandpass',2600,2); },
    zipRun(k){ if(!ok())return; const t=ctx.currentTime, f=700+900*k; nz(t,0.13,0.05+0.06*k,'bandpass',f*2.2,3.5); tone(f,t,0.11,'sawtooth',0.012+0.012*k,f*1.06); },
    rock(k){ if(!ok())return; const t=ctx.currentTime; nz(t,0.12,0.30*k,'lowpass',620,1.1); tone(110,t,0.14,'sine',0.24*k,48); nz(t+0.04,0.14,0.10*k,'bandpass',1900,1.6); },
    // ÉLŐVILÁG (18-level-life.js): k = hangerő a távolság szerint
    layer,
    caw(k){ if(!ok()||k<0.04)return; const t=ctx.currentTime, n=2+((Math.random()*2)|0), f=440+Math.random()*110; for(let i=0;i<n;i++) rough(f*(1-i*0.035),t+i*0.31+Math.random()*0.03,0.22,0.20*k,1300,74); },
    croak(k){ if(!ok()||k<0.04)return; const t=ctx.currentTime, f=150+Math.random()*70; rough(f,t,0.17,0.16*k,760,31); rough(f*1.08,t+0.22,0.20,0.15*k,820,34); },
    flap(k){ if(!ok()||k<0.04)return; const t=ctx.currentTime; for(let i=0;i<5;i++) nz(t+i*0.085+Math.random()*0.02,0.07,0.13*k*(1-i*0.13),'bandpass',420+Math.random()*260,1.1); },
    plop(k){ if(!ok()||k<0.04)return; const t=ctx.currentTime; tone(300,t,0.09,'sine',0.16*k,620); nz(t+0.02,0.20,0.09*k,'bandpass',1600,1.1); },
    creak(k){ if(!ok()||k<0.06)return; const t=ctx.currentTime, f=95+Math.random()*40; rough(f,t,0.42,0.045*k,640,23); },
    hurt(){ if(!ok())return; if(play('hurt',0.5,{vary:true,max:2})) return; const t=ctx.currentTime; tone(120,t,0.3,'square',0.3,50); nz(t,0.18,0.2,'lowpass',400,0.7); },
    wave(){ if(!ok())return; if(play('wave',0.45,{max:1})) return; const t=ctx.currentTime; [392,523,659].forEach((f,i)=>tone(f,t+i*0.13,0.4,'triangle',0.28)); },
    over(){ if(!ok())return; stop('bowDraw'); if(play('over',0.5,{max:1})) return; const t=ctx.currentTime; [440,349,262].forEach((f,i)=>tone(f,t+i*0.22,0.6,'sawtooth',0.3,f*0.6)); },
  };
})();

/* ===================== Bemenet (pointer lock + egér + WASD) =====================
   Robusztus: a pointer lock canvas-kattintásra (újra)indul + retry; lock-vesztés
   NEM pause-ol; ha a lock nem elérhető, jobbgomb-húzás = nézés. Mozgás és nézés
   minden frame-ben fut, ezért egyszerre is megy. */
const keys=Object.create(null);
let drawing=false, charge=0, locked=false;
let shotCd=0, meleeCd=0, lmbHeld=false;   // COMBAT: reload-zár + közelharc-időzítő + BAL gomb lenyomva-tartás (bufferelt felhúzás)
const SHOT_CD=0.85, MIN_CHARGE=0.18, MELEE_CD=0.55, MELEE_RANGE=3.4, MELEE_ARC=0.55, MELEE_DMG=24;   // 24: csak a legkisebb trollokat öli 1 ütésre, a többit löki
const cv=renderer.domElement;
const mobileMove={id:null,x:0,y:0,cx:0,cy:0};
let mobileSprint=false, mobileJump=false, mobileStickEl=null;

const lockHint=document.createElement('div'); lockHint.id='lockhint';
lockHint.style.cssText='position:fixed;left:50%;top:calc(50% + 78px);transform:translateX(-50%);z-index:7;'+
  'font:600 14px/1.4 -apple-system,"Segoe UI",sans-serif;color:#cfe0ff;background:rgba(8,14,28,.55);'+
  'border:1px solid rgba(180,200,240,.25);padding:7px 14px;border-radius:10px;pointer-events:none;'+
  'opacity:0;transition:opacity .2s;text-shadow:0 2px 8px rgba(0,0,0,.8);text-align:center;';
lockHint.textContent=lang==='hu'?'Kattints az egér rögzítéséhez · vagy húzd a jobb egérgombot a nézéshez':'Click to lock the mouse · or drag with right mouse button to look';
document.body.appendChild(lockHint);
function showLockHint(on){ lockHint.style.opacity=on?'1':'0'; }

const POINTERLOCK_SUPPORTED=!!cv.requestPointerLock;
let lockRetryT=null, lockTry=0;
function requestLock(){ if(!POINTERLOCK_SUPPORTED){ showLockHint(running); return; }
  try{ const r=cv.requestPointerLock(); if(r&&typeof r.then==='function') r.catch(ignore); }catch(_e){ showLockHint(running); } }
function ensureLock(){ const f=document.activeElement; if(f&&f!==document.body&&f.blur) f.blur();   // játék közben ne maradjon fókuszban menügomb
  if(MOBILE_INPUT||padOn){ showLockHint(false); return; } if(!running||locked) return; requestLock(); clearTimeout(lockRetryT); lockTry=0;   // kontrollerrel nincs szükség egérzárra
  const again=()=>{ if(running&&!locked&&lockTry++<8){ requestLock(); lockRetryT=setTimeout(again,260); } }; lockRetryT=setTimeout(again,260); }   // Esc után a böngésző bő egy másodpercig nem ad új egérzárat: addig próbáljuk

let dragLook=false, dragBtn=-1, lastMX=0, lastMY=0;
const LOOK_S=0.0022;
const TOUCH_LOOK_X=2.35, TOUCH_LOOK_Y=1.85;
function applyLook(dx,dy,xMul,yMul){ const sv=SET.sens*(drawing?(1-0.22*Math.min(1,charge)):1)*(MOBILE_INPUT?touchAimK:1);   // célzás közben finomabb (feszítéssel arányos)
  player.yaw-=dx*LOOK_S*(xMul||1)*sv; player.pitch=clamp(player.pitch-dy*LOOK_S*(yMul||xMul||1)*sv*(SET.invY?-1:1),-1.45,1.45); }

/* a FIZIKAI billentyű számít (e.code): így futás közben (Shift) is működnek az 1–5 gombok, és minden kiosztáson (QWERTZ, AZERTY) ugyanott van a mozgás; a nyilak is mozgatnak */
const KEY_ALIAS={Space:' ',ShiftLeft:'shift',ShiftRight:'shift',ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'};
function keyName(e){ const c=e.code||'', m=/^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(c); return KEY_ALIAS[c] || (m?m[1]:(e.key||'')).toLowerCase(); }
addEventListener('keydown',e=>{ if(e.ctrlKey||e.metaKey||e.altKey) return;   // böngésző-parancsok (pl. Ctrl+S) nem játék-gombok, és nem is ragadnak be
  const k=keyName(e); keys[k]=true; setPadOn(false);
  if(running && (k.length===1||k==='tab')) e.preventDefault();   // ne görgessen, ne nyissa a Firefox gyorskeresőjét, és a szóköz ne nyomja meg az utoljára kattintott gombot
  if(k==='f'){ if(running) meleeSwing(); return; }   // közelharc billentyűről is; nyomva tartva ismétel
  if(e.repeat) return;
  if(running && k>='1' && k<='5' && k.length===1) setElement(EL_ORDER[+k-1]);   // ELEM: 1–5
  else if(k==='escape'){ if(running) pauseGame(); }
  else if(k==='b' && /dev/.test(location.hash)){ bowTune=!bowTune; bowTuneEl.style.display=bowTune?'block':'none'; if(bowTune) applyBowAdj(); }
  else if(k==='r'){ if(running) fireVihar(); }   // VIHAR ultimate
  else if(k==='q'){ tryDash(); }                    // TURBÓ: kitérés
  else if(k==='e'){ if(running) WOLF.act(); }       // a farkas: küldés, vissza, simogatás, felsegítés (26-wolf.js)
  else if(k==='tab'){ if(running){ if(radarKeyEl) radarKeyEl.classList.toggle('dim'); legendT=99; } }
  else if(bowTune){ const A=bowAdj;
    if(k==='j') A.ry-=0.05; else if(k==='l') A.ry+=0.05;
    else if(k==='i') A.rx-=0.05; else if(k==='k') A.rx+=0.05;
    else if(k==='u') A.rz-=0.05; else if(k==='o') A.rz+=0.05;
    else if(k==='n') A.s=Math.max(0.2,A.s-0.04); else if(k==='m') A.s+=0.04;
    else if(k==='p') A.mx=-A.mx;
    else if(k==='z') A.mz=-A.mz;
    applyBowAdj(); }
});
addEventListener('keyup',e=>{ keys[keyName(e)]=false; if(e.key==='Meta') clearKeys(); });   // Macen a Cmd alatt felengedett gombokról nem jön jelzés
// ELEM: egér-GÖRGŐVEL is váltható az elem (le = következő, fel = előző; körbe)
// Az egérgörgő fogásonként vált (a finom felbontású görgő is), az érintőpad mozdulatonként egyet: a lendülettel kifutó görgetés különben végigpörgetné az összeset.
let wheelT=-1e9, wheelS=-1e9, wheelD=0, wheelA=0, wheelHi=0, wheelLo=0;   // utolsó esemény · utolsó váltás · előző lépés · görgő-fogás gyűjtője · az érintőpad-mozdulat csúcsa és azóta mért legkisebb lépése
function wheelStep(e){ const mode=e.deltaMode, d=e.deltaY, w=e.wheelDeltaY; if(!d) return 0;   // -1 / 0 / +1; a deltaMode-ot előbb kell kiolvasni: a Firefox csak így ad valódi egységet
  const now=e.timeStamp, pad=w?Math.abs(w+3*d)<3:mode===0, fresh=now-wheelT>(pad?120:400) || wheelD*d<0; let go;
  if(pad){ const v=Math.abs(d); go=fresh || (now-wheelS>220 && wheelLo<wheelHi*0.5 && v>wheelLo*2+6); if(go||v>wheelHi) wheelHi=wheelLo=v; else if(v<wheelLo) wheelLo=v; }   // lecsengés közben újra gyorsul: új mozdulat
  else { if(fresh) wheelA=0; wheelA+=w?Math.min(1,Math.abs(w)/120):1; go=wheelA>0.75; if(go) wheelA-=1; }
  wheelT=now; wheelD=d; if(go) wheelS=now; return go?Math.sign(d):0; }
addEventListener('wheel',e=>{ if(!running) return; e.preventDefault(); const s=wheelStep(e), n=EL_ORDER.length; if(s) setElement(EL_ORDER[(Math.max(0,EL_ORDER.indexOf(currentElement))+s+n)%n]); }, {passive:false});
let uiScale=1;   // mobil UI-lépték (--u): alacsony/keskeny telefonon kisebb gombok és HUD
function setUiScale(){ uiScale=clamp(Math.min(innerHeight/430, innerWidth/880),0.70,1.08); const st=document.documentElement.style; st.setProperty('--u',uiScale.toFixed(3));
  st.setProperty('--hz',(MOBILE_INPUT?1:clamp(Math.min(innerWidth/1920, innerHeight/1000),1,2.4)).toFixed(3)); }   // nagy asztali kijelző: a HUD és a menük 1080p fölött a képernyővel együtt nőnek (hud.css)
setUiScale(); addEventListener('resize',setUiScale);
function buzz(ms){ if(MOBILE_INPUT && navigator.vibrate){ navigator.vibrate(ms); }   // rezgő visszajelzés: Android-telefon, illetve a kontroller markolata (a Képrázkódás kapcsoló ezt is némítja)
  const v=padOn&&SET.shake&&padDev&&padDev.vibrationActuator; if(v&&v.playEffect){ const t=Array.isArray(ms)?90:ms, p=v.playEffect('dual-rumble',{duration:40+t*3,weakMagnitude:Math.min(1,0.25+t*0.012),strongMagnitude:Math.min(1,t*0.016)}); if(p&&p.catch) p.catch(ignore); } }
let touchAimK=1;   // célzás-lassítás érintésen, ha troll van a célkereszt alatt
function updateMobileStick(){ if(mobileStickEl){ const r=36*uiScale; mobileStickEl.style.transform='translate(calc(-50% + '+(mobileMove.x*r).toFixed(1)+'px),calc(-50% + '+(-mobileMove.y*r).toFixed(1)+'px))'; } }
function resetMobileInput(){ mobileMove.id=null; mobileMove.x=0; mobileMove.y=0; mobileSprint=false; mobileJump=false; updateMobileStick(); document.querySelectorAll('.mobile-btn.on').forEach(b=>b.classList.remove('on'));
  const pad=mobileStickEl&&mobileStickEl.parentElement; if(pad){ pad.classList.remove('active','run'); mobileStickEl.classList.remove('sprint'); pad.style.left=pad.style.top=pad.style.bottom=''; } }
function clearKeys(){ for(const k in keys) keys[k]=false; resetMobileInput(); } // FIX: minden lenyomott billentyű elengedése (blur/pause -> nincs beragadt mozgás)

document.addEventListener('pointerlockchange',()=>{ const was=locked; locked=(document.pointerLockElement===cv); if(was&&!locked&&running) pauseGame();   // az Esc-et egérzár alatt a böngésző nyeli el: a zár elvesztése = szünet
  showLockHint(running&&!locked&&!dragLook); });
document.addEventListener('pointerlockerror',()=>{ locked=false; showLockHint(running&&!dragLook); });

addEventListener('mousemove',e=>{ if(padOn && Math.abs(e.movementX)+Math.abs(e.movementY)>3) setPadOn(false);
  if(locked){ applyLook(e.movementX,e.movementY); }
  else if(dragLook&&running){ applyLook(e.clientX-lastMX,e.clientY-lastMY); lastMX=e.clientX; lastMY=e.clientY; }
});

function startDraw(){ if(running&&player.alive&&shotCd<=0){ drawing=true; charge=0; fullT=0; drawT=0; drawNockIn=0; raspFired=swingFired=tapFired=seatFired=false; if(AUD.bowDraw) AUD.bowDraw(); } }   // reload alatt nem lehet újrahúzni; feszítés-nyikorgás
function releaseDraw(){
  lmbHeld=false;
  if(drawing){ if(AUD.bowStop) AUD.bowStop(); if(charge>=MIN_CHARGE){ perfectShot=(charge>=RUNM.drawCap-1e-6 && fullT<=0.26); STATS.shots++;
      if(perfectShot){ callout(tr('ui.perfect'),true); if(AUD.perfect) AUD.perfect(); gainUlt(1.5); cross.classList.remove('perfect'); void cross.offsetWidth; cross.classList.add('perfect'); }
      if(!castElementSpell(charge)){ fireArrow(charge); for(let k=1;k<=RUNM.multishotN;k++){ fireArrow(charge, (((k+1)>>1)*((k&1)?1:-1))*0.09); } }
      shotCd=SHOT_CD*(player.witherT>0?TROLL_TYPES.shaman.witherReloadMul:1)*RUNM.reloadMul*(overT>0?0.45:1)*(CARN.frenzy>0?0.5:1); lastShotCd=shotCd; perfectShot=false; raspFired=swingFired=tapFired=seatFired=false; } drawing=false; charge=0; fullT=0; powwrap.classList.remove('on'); }   // FEJLESZTÉS: Megosztott Lövés (+N nyíl, szórás) + Fürge Kéz (reload-szorzó)   // min. töltés alatt nem lő; lövés után reload-anim (HEX: lassabb újratöltés)
}
function meleeSwing(){   // bal gomb: gyors közelharc-csapás a néző-kúpban (panic mid-reload)
  if(!(running&&player.alive) || meleeCd>0) return;
  if(!coop){ gravStrike(); return; }   // EGYJÁTÉKOS: gravitációs kéz-kombó (18-gravhand.js); co-op-ban marad a régi, szerver-hiteles vágás
  meleeCd=MELEE_CD; if(AUD.whoosh) AUD.whoosh();
  slashArc.material.uniforms.uColor.value.setHex(EL[currentElement].fx).convertSRGBToLinear();   // a vágás-ív a kiválasztott elem színében
  const fx=-Math.sin(player.yaw), fz=-Math.cos(player.yaw);
  let best=null, bestD=1e9;
  for(const m of monsters){ if(!m.alive||m.dying>0) continue;
    const dx=m.g.position.x-player.pos.x, dz=m.g.position.z-player.pos.z, d=Math.hypot(dx,dz);
    if(d>MELEE_RANGE+(m.bodyR||0.5)) continue;
    if((dx*fx+dz*fz)/(d||1) < 1-MELEE_ARC) continue;   // csak a néző-kúpban (±~56°)
    if(d<bestD){ bestD=d; best=m; } }
  if(!best) return; const m=best, head=(player.pitch>0.35);
  if(coopIsRemote(m)){ m.hurtFlash=0.2; coop.sendMelee({monsterId:m.netId, head, el:currentElement, dmg:MELEE_DMG}); return; }   // co-op: a szerver dönt; az elem negyed erővel hat
  const rz=(m.resist&&m.resist['base'])?m.resist['base']:1;
  m.hp -= MELEE_DMG*(m.frozenSolid>0?1.5:1)*rz*bossDamageMultiplier(m); m.hurtFlash=0.2;
  const dx=m.g.position.x-player.pos.x, dz=m.g.position.z-player.pos.z, d=Math.hypot(dx,dz)||1;
  const kb=1.6/Math.max(0.6,m.scale||1); m.g.position.x+=(dx/d)*kb; m.g.position.z+=(dz/d)*kb;   // visszalökés (a könnyebb/kisebb trollok messzebb repülnek)
  const b=m.g.position, by=b.y+(m.bodyCY||1);
  gore.burst(b.x,by,b.z, 12, 0x4a6a3a, 5, 0.7); sparks.burst(b.x,by,b.z, 7, 0xffe7b8, 4, 0.35);
  shake=Math.max(shake,0.18); if(AUD.hit) AUD.hit();
  // ELEMI ÜTÉS: a kiválasztott elem hatása NEGYED erővel (a nyílhoz képest) — reakció/splash + státusz
  if(currentElement!=='base'){ const _sk=elementMechanic(m.g.position, currentElement, m, MELEE_DMG*0.25, head, m.statusEl, 0.25, false); if(!_sk) applyStatus(m, currentElement, 0); elementalImpact(m.g.position, currentElement, head); }
  if(m.hp<=0 && m.alive) killMonster(m, head, 'push');
}
cv.addEventListener('mousedown',e=>{
  if(!running) return;
  if(!locked){
    if(e.button===2||!POINTERLOCK_SUPPORTED){ dragLook=true; dragBtn=e.button; lastMX=e.clientX; lastMY=e.clientY; showLockHint(false); }
    else ensureLock();
    if(e.button===0){ lmbHeld=true; startDraw(); }    // BAL = íj feszítés (lenyomva-tartás bufferelődik)
    if(e.button===2) meleeSwing();   // JOBB = közelharc
    e.preventDefault(); return;
  }
  if(e.button===0){ lmbHeld=true; startDraw(); }
  if(e.button===2) meleeSwing();
});
cv.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('gesturestart',e=>e.preventDefault());   // iOS: a két ujjas nagyítás ne ragadjon be (a user-scalable=no-t a Safari nem veszi figyelembe)
addEventListener('mouseup',e=>{
  if(e.button===dragBtn){ dragLook=false; dragBtn=-1; showLockHint(running&&!locked); } // csak a kezdő gomb állítja le a nézést
  if(e.button!==0) return;   // BAL gomb lő
  releaseDraw();
});
addEventListener('blur',()=>{ dragLook=false; dragBtn=-1; clearKeys(); if(running) pauseGame(); });
document.addEventListener('visibilitychange',()=>{ if(document.hidden){ clearKeys(); if(running) pauseGame(); } AUD.sleep(document.hidden); });   // telefonon alkalmazás-váltáskor nincs blur: szünet, és a zene sem szól tovább a háttérben
cv.addEventListener('click',()=>{ if(running&&!locked) ensureLock(); });

