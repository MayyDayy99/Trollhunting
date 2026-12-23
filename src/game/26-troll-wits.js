/* ===================== TROLL-ÉSZ =====================
   Hogy melyik troll kire megy, mikor üt, hová bújik, mikor ugrik félre vagy fut el, azt a src/shared/brain.js dönti el (a co-op szerver ugyanazt futtatja).
   Itt kapja meg a játék világát, és itt lesz látható és hallható, mire jutott: jégpajzs, fejvédés, üvöltés, pánik, villámugrás, méregfelhő.
   A mozgás és az ütés a 26-troll-ai.js-ben van, az ész szándékát az m.mind mezőiből olvassa. Co-opban az m.mind csak a szerver észének látható fele (stand). */
/* KIAD: WITS */
I18N.hu.wit={
  page:'<div class="elist"><div class="el" style="--c:#c3cfa6"><b>FALKA</b><span>körbefog, felváltva üt, és félreugrik, ha sokáig célzol rá — a nagyok mögé bújik</span></div><div class="el" style="--c:#ff7a3d"><b>TŰZTROLL</b><span>gondolkodás nélkül rohan; félholtan dühbe gurul — a víz és a jég lecsillapítja</span></div><div class="el" style="--c:#7fd0ff"><b>JÉGTROLL</b><span>jégpajzs mögött jön: lődd fejbe, kerüld meg, vagy törd össze tűzzel és ütéssel</span></div><div class="el" style="--c:#9fdc4a"><b>MÉREGTROLL</b><span>a hátad mögé kerül, megszúr, és mérges felhőt hagyva elhúzódik — fordulj felé</span></div><div class="el" style="--c:#b48cff"><b>VILLÁMTROLL</b><span>cikázik, és elvillan a célzásod elől — vizesen vagy lefagyasztva nem tud</span></div></div><div class="mtip">Ha elejted a <b>vezért</b> (elit, kőbunkó, sámán), a kisebbek megfutnak. Ha a vezér üvölt, mind egyszerre támad: lődd le előbb! A csapdáid hullámonként <b>kiismerik</b>.</div>',
  learn:{pod:'A trollok kiismerték a spóragömböt: ebben a hullámban kerülik.',log:'A trollok kiismerték a rönkcsapdát: ebben a hullámban kerülik.',tar:'A trollok kiismerték a szurkot: ebben a hullámban kerülik.'},
  hint:{ ice:'Jégpajzsos troll: lődd fejbe vagy kerülj mögé! A tűz és az ütés gyorsan összetöri.', poison:'A méregtroll a hátad mögé kerül. Ha felé fordulsz, megtorpan.', lightning:'A villámtroll elvillan a célzásod elől. Vizesen vagy lefagyasztva nem tud.',
    fire:'A tűztroll félholtan dühbe gurul és felgyorsul. A jég és a víz lecsillapítja.', guard:'A kőbunkó eltakarja a fejét, ha sokáig célzol rá. Lőj a testére, vagy várd ki!', roar:'A vezér üvöltése rohamra hívja a többit. Lődd le, mielőtt befejezi!' } };
I18N.en.wit={
  page:'<div class="elist"><div class="el" style="--c:#c3cfa6"><b>THE PACK</b><span>surrounds you, takes turns, and jumps aside when you aim too long — hides behind the big ones</span></div><div class="el" style="--c:#ff7a3d"><b>FIRE TROLL</b><span>charges without thinking and rages when half dead — water and ice cool it down</span></div><div class="el" style="--c:#7fd0ff"><b>ICE TROLL</b><span>comes behind an ice shield: shoot the head, go round it, or smash it with fire and blows</span></div><div class="el" style="--c:#9fdc4a"><b>POISON TROLL</b><span>sneaks behind you, stabs once and leaves in a poison cloud — turn to face it</span></div><div class="el" style="--c:#b48cff"><b>LIGHTNING TROLL</b><span>zigzags and blinks out of your aim — not when it is wet or frozen</span></div></div><div class="mtip">Bring down the <b>leader</b> (elite, brute, shaman) and the small ones run. When a leader roars, they all attack at once: shoot it first! In each wave they <b>learn</b> your traps.</div>',
  learn:{pod:'The trolls have learnt about spore pods: they avoid them for this wave.',log:'The trolls have learnt about log traps: they avoid them for this wave.',tar:'The trolls have learnt about the tar: they avoid it for this wave.'},
  hint:{ ice:'Ice shield: shoot the head or get behind it! Fire and blows break it fast.', poison:'Poison trolls sneak behind you. They hesitate when you turn to face them.', lightning:'Lightning trolls blink out of your aim. They cannot when wet or frozen.',
    fire:'Fire trolls rage and speed up when half dead. Ice and water cool them down.', guard:'Brutes cover their head when you aim too long. Shoot the body or wait it out!', roar:'The roar of a leader calls the others to charge. Shoot it before it finishes!' } };
Object.assign(I18N.hu.lvl.hint,Object.fromEntries(Object.entries(I18N.hu.wit.hint).map(([k,v])=>['wit_'+k,v])));
Object.assign(I18N.en.lvl.hint,Object.fromEntries(Object.entries(I18N.en.wit.hint).map(([k,v])=>['wit_'+k,v])));
I18N.hu.menu.tabs[4]='Trollok'; I18N.en.menu.tabs[4]='Trolls';

const WITS=(function(){
  const B=new SHARED.Brain(Math.random), minds=[];
  const FOE={id:'me',x:0,z:0,fx:0,fz:-1,aim:null,easy:MOBILE_INPUT}, AIM={k:0,x:0,y:0,z:0,dx:0,dy:0,dz:-1}, look=new THREE.Vector3(), tmpV=new THREE.Vector3();   // érintőn ritkábban ugranak félre: ott lassabb a célzás

  /* ---- a világ, ahogy az ész látja ---- */
  const COV=[], TRAPS=[], ZN=[]; let covN=-1, covT=0, serial=0;
  function covers(dt){ covT-=dt; if(SOLIDS.length!==covN && covT<=0){ covN=SOLIDS.length; covT=1.5; COV.length=0;
      for(const s of SOLIDS) if(s.kind==='cyl' && s.mob && !s.iceWall && s.bottom<GROUND_Y+0.5 && s.top>GROUND_Y+1.9 && s.r>=0.35 && s.r<=3) COV.push([s.x,s.z,s.r,s.top-GROUND_Y]); } return COV; }
  function traps(){ if(!TRAPS.length){ for(const o of LTAC.pods) TRAPS.push({k:'pod',x:o.q.x,z:o.q.z,r:3.4,live:true,o}); for(const o of LTAC.logs) TRAPS.push({k:'log',x:o.q.x,z:o.q.z,r:2.7,live:true,o}); for(const o of LTAC.tars) TRAPS.push({k:'tar',x:o.q.x,z:o.q.z,r:o.q.r+0.4,live:true,o}); }
    for(const h of TRAPS) h.live=h.k==='pod'?h.o.grow>=1:h.k==='log'?h.o.st==='armed'||h.o.st==='swing':h.o.st!=='dry'; return TRAPS; }
  function hot(){ ZN.length=0; for(const c of zones) if(c.kind==='fire'||c.kind==='gas'||c.kind==='frost') ZN.push({k:c.kind,x:c.x,z:c.z,r:c.r}); for(const o of LTAC.tars) if(o.st==='burn') ZN.push({k:'fire',x:o.q.x,z:o.q.z,r:o.q.r}); return ZN; }
  const W={ foes:[FOE], left:0, covers:COV, traps:TRAPS, zones:ZN,
    sees(q,f){ const p=q.m.g.position; return !sightBlocked(p.x,p.y+q.m.bodyCY,p.z,f.x,f.y,f.z); },
    free(x,z,r){ if(x*x+z*z>49*49) return false; const q=pushMob(x,z,r*0.85); return Math.hypot(q.x-x,q.z-z)<0.06; },
    water:(x,z,R)=>SHARED.nearestWater(x,z,R) };
  const REACH={scout:1.5,shard:1.8,wisp:2.2};
  const reach=m=>m.typeId==='brute'?Math.max(2.3,1.55*m.scale):m.typeId==='grunt'?2.3*m.scale:REACH[m.typeId]||2.2*m.scale;
  function join(m){ const q=B.add({id:'t'+(++serial),type:m.typeId,el:m.el||null,scale:m.scale,r:m.bodyR,reach:reach(m),boss:m.boss,elite:m.elite,runt:m.runt,speed:m.speed,x:m.g.position.x,z:m.g.position.z}); q.m=m; m.mind=q; if(q.shell) hint('ice'); return q; }
  function hint(k){ LTAC.hint('wit_'+k); }

  /* ---- látvány: testtartás-súlyok (26-troll-ai.js animateMonster keveri be) ---- */
  const pose=m=>m._pz||(m._pz={g:0,p:0,t:0,r:0,l:0,s:0,tT:0,lT:0,lS:0});
  const RAGE=[0xff8a3a,0xffc24d,0xff5a2a];
  function dress(m,dt){ const q=m.mind; if(!q) return; const z=pose(m), k=1-Math.exp(-dt*11), p=m.g.position, on=m.alive && !(m.frozenSolid>0);
    z.g+=((q.guard>0.5&&on?1:0)-z.g)*k; z.p+=((q.panicT>0&&on?1:0)-z.p)*k; z.r+=((q.mode==='roar'&&q.act==='roar'&&on?1:0)-z.r)*(1-Math.exp(-dt*9)); z.s+=((q.shell&&on?1:0)-z.s)*k;
    if(z.tT>0) z.tT-=dt; z.t+=((z.tT>0&&on?1:0)-z.t)*k; if(z.lT>0) z.lT-=dt; z.l+=((z.lT>0?z.lS:0)-z.l)*(1-Math.exp(-dt*16));
    if(q.rage && on && m.gen){ const f=m._rf||(m._rf=[{},{}]), c=Math.cos(m.g.rotation.y), s=Math.sin(m.g.rotation.y), S=m.scale;   // lángoló vállak, szikraeső a nyomában
      for(let i=0;i<2;i++){ const a=(i?-0.42:0.42)*S, b=-0.10*S; VFX.hold(f[i],p.x+a*c+b*s,p.y+1.78*S,p.z-a*s+b*c,0.34*S,1.25*S,VFX.PAL.fire,0.9); }
      const n=fxSteps(m,'_rx',dt,30); for(let i=0;i<n;i++) if(Math.random()<0.55) RP.spawn(p.x+rand(-0.4,0.4)*S,p.y+rand(0.3,1.9)*S,p.z+rand(-0.4,0.4)*S,rand(-0.3,0.3),rand(0.8,2.2),rand(-0.3,0.3),pick(RAGE),rand(0.10,0.2),0.02,rand(0.4,0.8),-1.2,1.1); } }

  /* ---- JÉGPAJZS: a jégtroll bal karján, a teste előtt; a fej fölötte szabadon marad. Az ép pajzs mélykék, a megrepedt fehéredik és kisebb ---- */
  const SH_N=24, SH=(function(){
    const V=(x,y)=>new THREE.Vector2(x,y), L=[];
    const slab=(h,r)=>gradTint(new THREE.LatheGeometry([V(r*0.30,0),V(r*0.92,h*0.16),V(r,h*0.52),V(r*0.66,h*0.84),V(0.0001,h)],6),0x0d4486,0xe6f8ff,0,h,1.5);
    for(const [i,h,y] of [[-2,0.86,0.34],[-1,1.22,0.12],[0,1.46,0],[1,1.26,0.10],[2,0.82,0.36]]){ const a=i*0.36; L.push({geo:slab(h,0.25),x:Math.sin(a)*0.78,y,z:Math.cos(a)*0.78-0.78,ry:a+0.52,rz:-i*0.05,sz:0.42}); }   // öt lapos kristály egy íven
    for(const [x,y,h,rz] of [[-0.34,0.10,0.40,2.5],[0.30,0.06,0.46,-2.6],[0.02,1.18,0.52,0.18],[-0.52,0.92,0.36,0.7],[0.55,0.88,0.38,-0.65]]) L.push({geo:slab(h,0.10),x,y,z:-Math.abs(x)*0.35+0.10,rz,rx:0.25});
    const geo=mergeGeos(L); geo.computeVertexNormals(); geo.translate(0,-0.72,0);
    const body=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,color:0xffffff,emissive:0x1a64b0,emissiveIntensity:0.5,roughness:0.06,metalness:0.18,transparent:true,opacity:0.86,flatShading:true}),SH_N);
    const rim=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({color:0x7fd6ff,transparent:true,opacity:0.3,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false}),SH_N);
    for(const q of [body,rim]){ q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.count=0; q.frustumCulled=false; q.renderOrder=4; scene.add(q); } enableBloom(rim);
    return {body,rim}; })(), dum=new THREE.Object3D(); dum.rotation.order='YXZ';
  // a kész póz után (25-main-loop.js): a pajzs a testtel fordul; ütés közben a troll oldalra húzza, hogy a fegyvere elférjen
  function draw(dt){ let n=0;
    for(const m of monsters){ const z=m._pz; if(!m.alive || !z || z.s<0.02 || n>=SH_N || !m.g.visible) continue; const q=m.mind, S=m.scale, p=m.g.position, h=q&&q.shell?q.shell.hp/q.shell.max:0, y=m.g.rotation.y;
      z.a=(z.a||0)+((m.atkPhase>0||m._thr>0?1:0)-(z.a||0))*(1-Math.exp(-dt*12)); z.j=Math.max(0,(z.j||0)-dt*5); const a=z.a, c=Math.cos(y), s=Math.sin(y), lx=(0.10+0.62*a)*S, lz=(0.86-0.30*a-0.12*z.j)*S, k=(0.80+0.20*h)*S*Math.min(1,z.s*1.15);
      dum.position.set(p.x+lx*c+lz*s,p.y+(m.pelvis?m.pelvis.position.y-0.98:0)*S+(0.98+0.05*Math.sin(B.t*2.1+n))*S,p.z-lx*s+lz*c); dum.rotation.set(-0.10+0.22*z.j,y+0.9*a,0.06*z.j); dum.scale.set(k,k,k); dum.updateMatrix(); SH.body.setMatrixAt(n,dum.matrix); SH.rim.setMatrixAt(n,dum.matrix); n++; }
    if(n||SH.body.count){ SH.body.count=SH.rim.count=n; SH.body.instanceMatrix.needsUpdate=SH.rim.instanceMatrix.needsUpdate=true; } }

  /* ---- MÉREGPAMACSOK: a visszahúzódó méregtroll hagyja maga után; csak a játékost marják ---- */
  const PUFF=[];
  function puff(x,z){ if(PUFF.length>=14) PUFF.shift(); PUFF.push({x,z,t:0,tick:0}); POISONCLOUD.spawn(x,GROUND_Y,z,1.5,1.5); for(let i=0;i<4;i++) SMK.spawn(x+rand(-0.4,0.4),GROUND_Y+rand(0.3,1.0),z+rand(-0.4,0.4),rand(-0.4,0.4),rand(0.2,0.5),rand(-0.4,0.4),pick([0x3f5a1e,0x5f7e2c]),0.7,1.9,rand(1.2,1.9),-0.15,0.8,0.34); }
  function tickPuffs(dt){ for(let i=PUFF.length-1;i>=0;i--){ const c=PUFF[i]; c.t+=dt; c.tick-=dt; if(c.t>2.6){ PUFF.splice(i,1); continue; }
      if(c.tick<=0){ c.tick=0.5; if(player.alive && player.feet<GROUND_Y+1.3 && Math.hypot(player.pos.x-c.x,player.pos.z-c.z)<1.35){ if(!coop) damagePlayerFrom(c,1.4+wave*0.06); for(const o of PUFF) o.tick=Math.max(o.tick,0.5); return; } } } }   // több pamacsban állva sem mar gyorsabban

  /* ---- események: az ész (vagy co-opban a szerver) szól, itt lesz belőle kép és hang ---- */
  const near=(x,z)=>Math.hypot(player.pos.x-x,player.pos.z-z), loud=(x,z,R)=>clamp(1.08-near(x,z)/R,0,1);
  let toldT=0; const told={};
  function show(k,m,e){ if(k==='learn'){ if(!told[e.trap] && toldT<=0){ told[e.trap]=1; toldT=6; toast(tr('wit.learn')[e.trap],2800); } return; }
    if(!m||!m.g) return; const p=m.g.position, S=m.scale||1, z=pose(m), cy=p.y+(m.bodyCY||1.4), v=loud(p.x,p.z,34);
    switch(k){
      case 'crackle': for(let i=0;i<4;i++) VFX.bolt(p.x+rand(-0.5,0.5)*S,p.y+rand(0.2,2.2)*S,p.z+rand(-0.5,0.5)*S,p.x+rand(-0.7,0.7)*S,p.y+rand(0.2,2.2)*S,p.z+rand(-0.7,0.7)*S,pick([0xcdbcff,0xffffff]),0.18,0.22,0.025,true); LIT.pulse(p.x,cy,p.z,0xb48cff,2.6,6,0.24); if(AUD.crackle) AUD.crackle(v); hint('lightning'); break;
      case 'blink': { const x=e.tx, y=e.tz, ax=p.x, az=p.z; VFX.bolt(ax,cy,az,x,cy,y,0xe8dcff,0.26,0.5,0.06); VFX.bolt(ax,p.y+0.4,az,x,p.y+0.4,y,0x9f7cff,0.22,0.4,0.03,true); ZAPBURST.spawn(ax,cy,az,1.7*S,1,0.2); ZAPBURST.spawn(x,cy,y,2.1*S,1,0.2); LIT.pulse(x,cy,y,0xb48cff,3.4,8,0.28);
        if(!e.remote){ const r=pushMob(x,y,(m.bodyR||0.5)*0.9); p.x=r.x; p.z=r.z; if(m._us){ m._us.x=p.x; m._us.z=p.z; m._us.t=0; m._us.want=0; } } if(m._motion){ m._motion.x=p.x; m._motion.z=p.z; } if(AUD.crackle) AUD.crackle(Math.min(1,v*1.5)); break; }
      case 'dodge': { const a=m.g.rotation.y, q=m.mind; z.lT=0.30; z.lS=q&&q.go?Math.sign((q.gx-p.x)*Math.cos(a)-(q.gz-p.z)*Math.sin(a))||1:(e.s||1); DUSTPOOF.spawn(p.x,GROUND_Y,p.z,1.1*S); if(AUD.whoosh && v>0.3) AUD.whoosh(); break; }
      case 'guard': if(AUD.growl && v>0.2) AUD.growl(); hint('guard'); break;
      case 'clang': z.j=1; { const a=m.g.rotation.y, x=p.x+Math.sin(a)*0.9*S, y=e.shell?cy-0.2:p.y+(m.headCY||2.3), q=p.z+Math.cos(a)*0.9*S; if(e.shell){ VFX.debris(x,y,q,6,[0xbfe9ff,0xe8f8ff,0x8fd4ff],4.5,{up:0.1,lift:1.2,life:0.6,grav:12,w:0.05}); VFX.spray(x,y,q,8,[0xffffff,0xbfe9ff],6,{up:0,life:0.3,grav:9,w:0.02,len:0.04}); VFX.flare(x,y,q,0xbfe6ff,0.9,0.1); } else VFX.spray(x,y,q,10,[0xffe7b8,0xffffff],7,{up:0.1,life:0.3,grav:9,w:0.02,len:0.05}); } if(AUD.clang) AUD.clang(!!e.shell,Math.max(0.25,v)); break;
      case 'shatter': { const a=m.g.rotation.y, x=p.x+Math.sin(a)*0.8*S, q=p.z+Math.cos(a)*0.8*S; z.s=0; VFX.debris(x,cy-0.2,q,22,[0xbfe9ff,0xe8f8ff,0x5fb4f0],7.5,{up:0.1,lift:2.4,life:0.9,grav:13,w:0.08}); VFX.spray(x,cy,q,18,[0xffffff,0xbfe9ff],9,{up:0.1,lift:1.5,life:0.45,grav:9,w:0.024,len:0.05}); EFX.ring(x,GROUND_Y+0.05,q,0x9fd2ff,0.4,2.6*S,0.4,0.8); LIT.pulse(x,cy,q,0x8fd8ff,3.2,8,0.3); VFX.decal(x,GROUND_Y,q,1.3,0,0xd2ecfa,0.5,6); if(AUD.clang) AUD.clang(true,Math.max(0.5,v),true); break; }
      case 'rage': EFX.ring(p.x,p.y+0.05,p.z,0xff7a2a,0.3,2.4*S,0.4,0.9); VFX.ball(p.x,cy,p.z,0.4*S,1.2*S,0.4,VFX.PAL.fire); LIT.pulse(p.x,cy,p.z,0xff7a2a,4,9,0.45); z.tT=0.6; if(AUD.roar) AUD.roar(0.75*v,1.15); hint('fire'); break;
      case 'douse': for(let i=0;i<7;i++) SMK.spawn(p.x+rand(-0.4,0.4)*S,p.y+rand(0.8,1.9)*S,p.z+rand(-0.4,0.4)*S,rand(-0.5,0.5),rand(0.8,1.8),rand(-0.5,0.5),0xe6eff6,0.6,1.8,rand(0.8,1.3),-0.5,0.8,0.5); if(AUD.hiss) AUD.hiss(0.8*v); break;
      case 'panic': if(AUD.squeal) AUD.squeal(v); break;
      case 'limp': if(AUD.squeal && v>0.15) AUD.squeal(v*0.55); break;   // sebesülten a sámánhoz húzódik
      case 'taunt': z.tT=rand(0.55,0.9); if(AUD.growl && Math.random()<0.5 && v>0.3) AUD.growl(); break;
      case 'stab': if(AUD.hiss) AUD.hiss(v); hint('poison'); break;
      case 'gas': puff(e.x,e.z); break;
      case 'roar': if(AUD.roar) AUD.roar(Math.max(0.35,v),0.8); EFX.ring(p.x,p.y+0.06,p.z,0xffb060,0.6,9,0.85,0.7); FXD.shock(p.x,cy+0.5,p.z,5,0.6,0.5); shake=Math.max(shake,0.22*v); hint('roar'); break;
    } }
  /* CO-OP: amit egy troll eszéből a szerver elküld (mp-server/sim.js trollView): ennyi kell a testtartáshoz, a pajzshoz és a farkas célzásához */
  function stand(m,s){ const q=m.mind||(m.mind={m,x:0,z:0,hp:1,on:true,guard:0,panicT:0,mode:'idle',act:null,shell:null,rage:false,go:null,foe:null,foeId:null}); q.foeId=s.f!=null?s.f:null; q.guard=s.g?1:0; q.panicT=s.p?1:0; q.rage=!!s.r; q.mode=SHARED.MODES[s.m]||'idle'; q.act=q.mode==='roar'?'roar':null; q.hp=m.hp/(m.maxHp||1);
    if(s.i!=null){ if(q.shell) q.shell.hp=s.i; else { q.shell={hp:s.i,max:1}; hint('ice'); } } else q.shell=null; return q; }

  /* ---- képkockánként, a trollok mozgása ELŐTT ---- */
  function update(dt){
    if(toldT>0) toldT-=dt;
    if(coop){ minds.length=0; for(const m of monsters){ const q=m.mind; if(!q) continue; dress(m,dt); if(!m.alive||m.dying>0) continue; q.x=m.g.position.x; q.z=m.g.position.z; minds.push(q); } tickPuffs(dt); return; }
    if(!running) return; const p=player.pos; camera.getWorldDirection(look);
    const l=Math.hypot(look.x,look.z)||1; FOE.x=p.x; FOE.z=p.z; FOE.y=p.y-0.3; FOE.fx=look.x/l; FOE.fz=look.z/l; FOE.pull=0;
    if(drawing && charge>0){ AIM.k=Math.min(1,charge/RUNM.drawCap); const c=camera.position; AIM.x=c.x; AIM.y=c.y; AIM.z=c.z; AIM.dx=look.x; AIM.dy=look.y; AIM.dz=look.z; FOE.aim=AIM; } else FOE.aim=null;
    minds.length=0; for(const m of monsters){ if(!m.alive || m.dying>0 || !m.typeId) continue; const q=m.mind||join(m), g=m.g.position; q.x=g.x; q.z=g.z; q.hp=m.hp/(m.maxHp||1); q.on=!(m.rooted>0||m.frozenSolid>0||m.grav||m.knock||m.spawnArc!=null); q.striking=m.atkPhase>0||m._thr>0||m.casting>0||!!m.beaming;
      q.busy=shotPrep(m)>0; q.ready=m.typeId==='shaman'?m.castTimer:(m.rangedTimer||0)-SHOT_WIND; q.burning=m.statusEl==='fire'; q.wet=m.wet>0||m.statusEl==='ice'; minds.push(q); }
    W.left=toSpawn+CARN.packQ.length+SPLITQ.length; covers(dt); traps(); hot(); W.foes=player.alive?(FOES.length?[FOE,...FOES]:ME):NONE;
    B.step(dt,W,minds); for(const e of B.events) show(e.k,e.m&&e.m.m,e); B.events.length=0;
    for(const m of monsters) if(m.mind) dress(m,dt); tickPuffs(dt); }
  const ME=[FOE], NONE=[], FOES=[];   // FOES: akik magukra vonják a trollokat (a farkas, 26-wolf.js)

  const died=(m,trap)=>{ const q=m.mind; if(q && !coop) B.died(q,trap||null); };
  // egy nyíl vagy ütés mennyire jut át a pajzson / a fej elé kapott karon; (x,z): ahonnan jön
  function block(m,o){ const q=m.mind; if(!q || coop || m.frozenSolid>0) return 1; const k=B.block(q,o); for(const e of B.events) show(e.k,e.m&&e.m.m,e); B.events.length=0; return k; }
  function reset(){ B.reset(); PUFF.length=0; for(const k in told) delete told[k]; toldT=0; SH.body.count=SH.rim.count=0; FOES.length=0; }
  const out={x:0,z:0,hit:false};
  return { B, W, FOES, PUFF, minds, stand, update, draw, dress, show, puff, died, block, reset, pose, wave:n=>B.wave(n), struck(m,hit){ if(m.mind && !coop) B.struck(m.mind,hit); }, around(m,x,z){ if(m.mind) return B.around(m.mind,x,z); out.x=x; out.z=z; return out; } };
})();
