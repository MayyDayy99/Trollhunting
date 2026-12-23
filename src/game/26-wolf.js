/* ===================== TÁRS: A FARKAS =====================
   Melletted jár, harcol veled, lefogja a kis trollokat, vonyításával megfutamítja a falkát, fejlődik, és meg lehet simogatni.
   Hogy mikor mit csinál, azt a src/shared/pet.js dönti el (a co-op szerver ugyanazt futtatja); a teste a 26-wolf-model.js, a mozgása a 26-wolf-pose.js.
   Itt találkozik a játékkal: sebzés, elem, hang, effekt, irányítás (E / mancs gomb / kontroller fel), kijelző, menüoldal. */
I18N.hu.pet={ def:'Moha', tab:'Társ', row:'TÁRS',
  act:{send:'Küldés',call:'Vissza',love:'Simogatás',help:'Felsegítés'}, btn:{send:'KÜLD',call:'VISSZA',love:'SIMI',help:'SEGÍT'}, down:'FEKSZIK', mob:'MANCS',
  got:{2:'{name} megtanulta a LEFOGÁST: a kis trollokat a földre rántja.',3:'{name} megtanult VONYÍTANI: három vagy több kis troll közt megfutamítja őket.',5:'{name} megtanulta az ELEMI HARAPÁST: teljes erővel viszi az elemedet.'},
  lv:'{name} fejlődött: {n}. szint', newCoat:'{name} új bundát kapott: {coat}. A menüben, a Társ oldalon adhatod rá.', hurt:'{name} a földön van! Menj oda, és segítsd fel.',
  coats:{moss:'Mohás',night:'Éjfekete',snow:'Hófehér',ember:'Parázs'}, locked:'{coat} · {n}. szint', on:'Velem jön', name:'A neve', level:'{n}. szint', next:'még {n} pont a következőig', top:'a legmagasabb szint',
  page:'<div class="elist"><div class="el" style="--c:#7fe2ff"><b>KÜLDÉS</b><span>célozz egy trollra, és {key}: a farkas azt támadja, messziről is</span></div><div class="el" style="--c:#ff9ab0"><b>SIMOGATÁS</b><span>ha nincs a közelben troll, {key}: odajön, gyógyul tőle, és te is kapsz egy kis életet</span></div><div class="el" style="--c:#ffd27a"><b>FELSEGÍTÉS</b><span>ha a földre kerül, menj oda, és {key}: rögtön talpra áll (egyébként 12 mp múlva)</span></div></div>',
  tip:'A farkas ölésből, segítségből, hullámból és simogatásból tapasztalatot gyűjt, és megmarad a következő játékra. Harapása a kezedben lévő elemet viszi.', kE:'nyomj <b>E</b>-t', kM:'nyomd a <b>mancs</b> gombot',
  hint:{ send:'A farkasod melletted harcol. Célozz egy trollra, és nyomj E-t: azt támadja!', sendM:'A farkasod melletted harcol. Célozz egy trollra, és nyomd meg a mancs gombot: azt támadja!', love:'Nincs a közelben troll: E-vel megsimogathatod a farkast. Mindketten gyógyultok tőle.', loveM:'Nincs a közelben troll: a mancs gombbal megsimogathatod a farkast. Mindketten gyógyultok tőle.' } };
I18N.en.pet={ def:'Moss', tab:'Pet', row:'PET',
  act:{send:'Attack',call:'Come back',love:'Stroke',help:'Help up'}, btn:{send:'SEND',call:'BACK',love:'PET',help:'HELP'}, down:'DOWN', mob:'PAW',
  got:{2:'{name} has learnt to HOLD: it drags small trolls to the ground.',3:'{name} has learnt to HOWL: among three or more small trolls it makes them run.',5:'{name} has learnt the ELEMENTAL BITE: it carries your element at full strength.'},
  lv:'{name} has grown: level {n}', newCoat:'{name} has a new coat: {coat}. Put it on in the menu, on the Pet page.', hurt:'{name} is down! Go there and help it up.',
  coats:{moss:'Mossy',night:'Midnight',snow:'Snow',ember:'Ember'}, locked:'{coat} · level {n}', on:'Comes with me', name:'Its name', level:'Level {n}', next:'{n} points to the next one', top:'the highest level',
  page:'<div class="elist"><div class="el" style="--c:#7fe2ff"><b>ATTACK</b><span>aim at a troll and {key}: the wolf goes for that one, even far away</span></div><div class="el" style="--c:#ff9ab0"><b>STROKE</b><span>with no troll near, {key}: it comes to you and heals, and you get a little health too</span></div><div class="el" style="--c:#ffd27a"><b>HELP UP</b><span>when it is down, go there and {key}: it gets up at once (otherwise after 12 s)</span></div></div>',
  tip:'The wolf gains experience from kills, assists, waves and strokes, and keeps it for the next game. Its bite carries the element in your hand.', kE:'press <b>E</b>', kM:'press the <b>paw</b> button',
  hint:{ send:'Your wolf fights beside you. Aim at a troll and press E: it attacks that one!', sendM:'Your wolf fights beside you. Aim at a troll and press the paw button: it attacks that one!', love:'No troll near: press E to stroke the wolf. It heals both of you.', loveM:'No troll near: press the paw button to stroke the wolf. It heals both of you.' } };
for(const l of ['hu','en']) for(const k in I18N[l].pet.hint) I18N[l].lvl.hint['pet_'+k]=I18N[l].pet.hint[k];
I18N.hu.menu.tabs[5]=I18N.hu.pet.tab; I18N.en.menu.tabs[5]=I18N.en.pet.tab;

const WOLF=(function(){
  const N=SHARED.PET, COATLV={moss:1,night:3,snow:5,ember:8}, low=()=>gfxTier==='low';
  /* ---- ami megmarad a böngészőben ---- */
  const S=Object.assign({xp:0,coat:'moss',on:true,name:''},loadJSON('mr_pet')||{}); S.xp=Math.max(0,Math.min(99999,+S.xp||0)); S.on=S.on!==false; S.name=(''+(S.name||'')).slice(0,12); if(!COATLV[S.coat] || SHARED.petLevel(S.xp)<COATLV[S.coat]) S.coat='moss';
  let saveT=0; const save=()=>{ S.xp=pet.xp; saveT=0; saveJSON('mr_pet',S); };
  const name=()=>S.name||tr('pet.def'), sizeOf=lv=>lv<5?0.78+0.055*(lv-1):1+0.03*(lv-5);   // fiatal farkasként kezd, és megnő

  /* ---- a világ, ahogy a farkas látja ---- */
  const pet=new SHARED.Pet('pet',{xp:S.xp}), own={x:0,z:0,fx:0,fz:-1,feet:0,alive:true}, nav={x:0,z:0,side:1,dodge:0};
  const W={ owner:own, trolls:WITS.minds, left:0, free:(x,z,r)=>WITS.W.free(x,z,r),
    move(p,ux,uz,step,dist){ nav.x=ux; nav.z=uz; detour(nav,p,dist,N.r); const q=pushMob(p.x+nav.x*step,p.z+nav.z*step,N.r), R=Math.hypot(q.x,q.z), k=R>49?49/R:1; p.x=q.x*k; p.z=q.z*k; } };
  const foe={id:'pet',pet:true,x:0,z:0,y:0,fx:0,fz:1,feet:0,aim:null,pull:N.pull,hurt(m,D){ pet.hurt(D); }};
  const active=()=>S.on && !coop;

  /* ---- test és látvány ---- */
  const A=WOLFANIM.make(S.coat), V={x:0,z:0,y:0,yaw:0,scale:sizeOf(pet.lv),mode:'follow',t:0,rest:true,restT:0,shy:false,lying:false,alert:99,glad:false,look:null,snap:true}, eye={x:0,y:0,z:0}, _m=new THREE.Vector3(), glowTo=new THREE.Color(1.5,0.95,0.22), AMBER=new THREE.Color(1.5,0.95,0.22);
  let gladT=0, lookT=0, atOwner=false, scale=V.scale, flash=0, menuT=0, near=99, dustT=0;
  // szívecskék: simogatáskor szállnak fel
  const HN=18, HEARTS=(function(){ const s=new THREE.Shape(); s.moveTo(0,-0.5); s.bezierCurveTo(-0.95,0.05,-0.62,0.72,-0.26,0.60); s.bezierCurveTo(-0.08,0.55,0,0.36,0,0.26); s.bezierCurveTo(0,0.36,0.08,0.55,0.26,0.60); s.bezierCurveTo(0.62,0.72,0.95,0.05,0,-0.5);
    const im=new THREE.InstancedMesh(new THREE.ShapeGeometry(s,8),new THREE.MeshBasicMaterial({color:0xff5f86,transparent:true,opacity:0.95,side:THREE.DoubleSide,depthWrite:false}),HN); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count=0; im.frustumCulled=false; im.renderOrder=7; scene.add(im); enableBloom(im); return {im,l:[],d:new THREE.Object3D()}; })();
  const heart=(x,y,z)=>{ if(HEARTS.l.length<HN) HEARTS.l.push({x,y,z,t:0,T:rand(1.0,1.5),s:rand(0.034,0.058),p:rand(0,6.28),v:rand(0.28,0.45)}); };
  function tickHearts(dt){ const H=HEARTS, L=H.l; let n=0; for(let i=L.length-1;i>=0;i--){ const h=L[i]; h.t+=dt; if(h.t>=h.T) L.splice(i,1); }
    for(const h of L){ const u=h.t/h.T, k=h.s*Math.min(1,u*6)*(1-Math.pow(u,4)); H.d.position.set(h.x+Math.sin(h.p+h.t*4)*0.03,h.y+h.v*h.t,h.z+Math.cos(h.p+h.t*3.3)*0.03); H.d.quaternion.copy(camera.quaternion); H.d.rotateZ(Math.sin(h.p+h.t*5)*0.25); H.d.scale.setScalar(k); H.d.updateMatrix(); H.im.setMatrixAt(n++,H.d.matrix); }
    if(n||H.im.count){ H.im.count=n; H.im.instanceMatrix.needsUpdate=true; } }

  /* ---- amit a farkas tesz ---- */
  const loud=(x,z,R)=>clamp(1.08-Math.hypot(player.pos.x-x,player.pos.z-z)/R,0,1), mul=()=>(1+wave*0.06)*RUNM.dmgMul;
  function sink(q,dmg,hard,maul){ const m=q&&q.m; if(!m || !m.alive) return; const el=currentElement, strong=pet.lv>=N.strong, p=m.g.position, dx=p.x-pet.x, dz=p.z-pet.z, l=Math.hypot(dx,dz)||1, v=loud(p.x,p.z,30); WOLFANIM.mouth(A,_m);
    let d=dmg*mul(); d*=WITS.block(m,{melee:true,dmg:d/(m.maxHp||1),el,x:pet.x,z:pet.z}); d*=(m.frozenSolid>0?1.5:1)*(m.elite?RUNM.eliteMul:1)*bossDamageMultiplier(m);
    m.hp-=d; m.hurtFlash=0.2; m._kx={src:'bite',el,dx:dx/l,dy:0.2,dz:dz/l,pow:hard?0.9:0.5};
    if(el!=='base' && m.el!==el){ const S0=m.statusEl; if(!(strong && !maul && elementMechanic(p,el,m,d*0.6,false,S0,0.35,false,true)) && m.alive) applyStatus(m,el,strong&&!maul?0.7:0); }   // erős harapás: reakciót is kivált
    BLOOD.jet(_m.x,_m.y,_m.z,-dx/l*0.4,0.35,-dz/l*0.4,hard?22:maul?7:13,hard?6:4.5,0.7); if(el!=='base'&&!low()) VFX.spray(_m.x,_m.y,_m.z,strong?14:6,[EL[el].fx,EL[el].glow],strong?6:4,{up:0.4,life:0.4,grav:6,w:0.02,len:0.04});
    if(AUD.snap) AUD.snap(v,hard); if(hard){ hitStop(0.035); shake=Math.max(shake,0.16*v); DUSTPOOF.spawn(p.x,GROUND_Y+mobGround(p.x,p.z),p.z,1.6); EFX.flash(_m.x,_m.y,_m.z,el==='base'?0xffe7b8:EL[el].fx,0.2,0.9,0.12); }
    if(m.hp<=0 && m.alive) killMonster(m,false,'bite'); else m._kx=null;
    if(m.alive && !maul) WITS.B.bitten(q,foe); }
  function show(e){ const v=loud(pet.x,pet.z,36);
    switch(e.k){
      case 'bark': if(AUD.bark) AUD.bark(v); break;
      case 'leap': if(AUD.snarl) AUD.snarl(v); DUSTPOOF.spawn(pet.x,GROUND_Y,pet.z,1.0); break;
      case 'bite': sink(e.m,e.dmg,e.hard,false); break;
      case 'maul': sink(e.m,e.dmg,false,true); break;
      case 'hold': { const m=e.m.m; if(m){ m.rooted=Math.max(m.rooted||0,e.dur); m.squash={t:0}; GHAND.squash.add(m); } break; }
      case 'howl': { const y=GROUND_Y+mobGround(pet.x,pet.z)+0.05; for(const q of e.list) WITS.B.scare(q,N.howl.scare,'howl'); for(let i=0;i<3;i++) EFX.ring(pet.x,y+i*0.02,pet.z,i?0xbfe6ff:0x7fd6ff,0.4,N.howl.r*(0.45+i*0.28),0.6+i*0.25,0.7-i*0.15); WOLFANIM.mouth(A,_m); FXD.shock(_m.x,_m.y,_m.z,4.5,0.55,0.45); break; }
      case 'hurt': flash=0.9; A.flinch=1; A.fs=Math.random()<0.5?-1:1; if(AUD.yelp) AUD.yelp(v); tufts(e.d>14?9:5); break;
      case 'down': if(AUD.whine) AUD.whine(Math.max(0.35,v)); DUSTPOOF.spawn(pet.x,GROUND_Y,pet.z,1.8); toast(tr('pet.hurt',{name:name()}),2600); break;
      case 'rise': if(AUD.bark) AUD.bark(v*0.8); VFX.ring(pet.x,GROUND_Y+mobGround(pet.x,pet.z)+0.05,pet.z,0x9fe8b0,0.3,1.6,0.5,0.7); break;
      case 'warp': V.snap=true; poof(e.x,e.z); break;
      case 'love': gladT=22; if(e.heal && player.hp<player.maxHp){ setHp(player.hp+e.heal); if(AUD.heal) AUD.heal(); } if(AUD.bark) AUD.bark(0.55); save(); break;
      case 'level': { const lv=e.lv, y=GROUND_Y+mobGround(pet.x,pet.z), got=tr('pet.got')[lv], nc=Object.keys(COATLV).find(k=>COATLV[k]===lv&&lv>1); if(AUD.howl) AUD.howl(0.8); VFX.column(pet.x,y,pet.z,0.9,7,0xffd27a,0.9); EFX.ring(pet.x,y+0.05,pet.z,0xffd27a,0.4,3.2,0.6,0.9); VFX.spray(pet.x,y+0.6,pet.z,20,[0xffe7b8,0xffc24d],5,{up:0.6,lift:2,life:0.8,grav:5,w:0.02,len:0.05});
        toast(got?got.replace('{name}',name()):tr('pet.lv',{name:name(),n:lv}),got?3400:2200); if(nc) later.push({t:3.8,f:()=>toast(tr('pet.newCoat',{name:name(),coat:tr('pet.coats')[nc]}),3400)}); save(); page(); break; } } }
  const later=[], TUFT={moss:[0x55635a,0x8f9a8a,0x4b7a3c],night:[0x23283a,0x4b5570,0x6f7fa8],snow:[0xe8f0f6,0xc2d0dc,0xffffff],ember:[0x5a2a1c,0xb5592c,0xf0a050]};
  const tufts=n=>VFX.debris(pet.x,GROUND_Y+mobGround(pet.x,pet.z)+0.6*scale,pet.z,low()?3:n,TUFT[S.coat],2.4,{up:0.5,lift:1.6,life:0.9,grav:3.2,w:0.035});   // ha megütik, szőrcsomók szállnak (vér nem)
  function poof(x,z){ const y=GROUND_Y+mobGround(x,z); EFX.ring(x,y+0.05,z,0x9fe8d0,0.2,1.7,0.4,0.8); for(let i=0;i<10;i++) RP.spawn(x+rand(-0.4,0.4),y+rand(0.1,1.0),z+rand(-0.4,0.4),rand(-0.6,0.6),rand(0.4,1.6),rand(-0.6,0.6),pick([0x9fe8d0,0xd8fff0,0x7fd6ff]),rand(0.14,0.26),0.03,rand(0.4,0.8),-0.6,1.2,0.9); }

  /* ---- minden képkockában: előbb a döntés (a trollok esze előtt), a végén a kép ---- */
  function update(dt){ WITS.FOES.length=0; if(!active() || !running) return; const p=player.pos, sx=-Math.sin(player.yaw), sz=-Math.cos(player.yaw);
    own.x=p.x; own.z=p.z; own.fx=sx; own.fz=sz; own.feet=player.feet-GROUND_Y; own.alive=player.alive; W.left=toSpawn+CARN.packQ.length+SPLITQ.length; const was=pet.mode, wasShy=pet.shy;
    pet.step(dt,W); for(let i=0;i<pet.events.length;i++) show(pet.events[i]); pet.events.length=0;
    if(pet.mode==='howl' && was!=='howl' && AUD.howl) AUD.howl(loud(pet.x,pet.z,46)); if(pet.shy && !wasShy && AUD.whine) AUD.whine(loud(pet.x,pet.z,30));
    if(pet.prey){ foe.x=pet.x; foe.z=pet.z; foe.y=GROUND_Y+0.7; foe.fx=Math.sin(pet.yaw); foe.fz=Math.cos(pet.yaw); WITS.FOES.push(foe); }
    if((saveT+=dt)>20 && pet.xp!==S.xp) save(); for(let i=later.length-1;i>=0;i--) if((later[i].t-=dt)<=0){ later[i].f(); later.splice(i,1); }
    pamper(dt); tickHint(dt); }
  function draw(dt){ const menu=!running && !document.body.classList.contains('ingame'), on=active() || (menu&&port>0); WOLFANIM.show(A,on); tickHearts(dt); if(!on){ hud(dt); return; }
    if(menu){ menuT+=dt; Object.assign(V,{x:MENU.x,z:MENU.z,y:0,yaw:MENU.yaw,mode:'follow',t:0,rest:true,restT:port>0?2:2+menuT%26,shy:false,lying:false,alert:99,glad:port>0||menuT%9<3,look:port>0.3?camera.position:null}); if(!wasMenu) V.snap=true; }   // a menü mögött a rúnakörben ül, néha lefekszik
    else { near=99; let best=null; for(const m of monsters){ if(!m.alive) continue; const d=Math.hypot(m.g.position.x-pet.x,m.g.position.z-pet.z); if(d<near){ near=d; best=m; } }
      gladT=Math.max(0,gladT-dt); lookT-=dt; if(lookT<=0){ atOwner=Math.random()<0.62; lookT=atOwner?rand(1.8,4.2):rand(1.0,2.6); }
      const f=pet.foe&&pet.foe.m, T=pet.fighting&&f?f:near<22?best:null; if(T){ eye.x=T.g.position.x; eye.z=T.g.position.z; eye.y=T.g.position.y+(T.bodyCY||1.2); } else if(atOwner||pet.mode==='come'){ eye.x=player.pos.x; eye.y=player.pos.y; eye.z=player.pos.z; }
      V.x=pet.x; V.z=pet.z; V.y=pet.y; V.yaw=pet.yaw; V.mode=pet.mode; V.t=pet.t; V.rest=pet.rest; V.restT=pet.restT; V.shy=pet.shy; V.lying=pet.lying; V.alert=near; V.glad=gladT>0||(near>40&&toSpawn<=0); V.look=T||atOwner||pet.mode==='come'?eye:null; }
    wasMenu=menu; scale+=(sizeOf(pet.lv)-scale)*(1-Math.exp(-dt*1.6)); V.scale=scale; WOLFANIM.animate(A,V,dt); V.snap=false;
    flash=Math.max(0,flash-dt*4); A.W.u.uFlash.value=flash; const wet=LEVEL.water(V.x,V.z); A.W.u.uWet.value=clamp(A.W.u.uWet.value+dt*(wet?1.6:-0.09),0,1);
    const el=EL[currentElement]; if(currentElement==='base'||menu) glowTo.copy(AMBER); else { glowTo.setHex(el.fx).convertSRGBToLinear(); const q=1.5/Math.max(0.2,glowTo.r,glowTo.g,glowTo.b); glowTo.multiplyScalar(q); } A.W.glowMat.color.lerp(glowTo,1-Math.exp(-dt*5));
    if(!menu){ WATER.wade(A,V.x,V.z,dt,true); trail(dt); if(pet.mode==='love' && Math.random()<dt*7){ const q=(Math.random()<0.5?-1:1)*rand(0.16,0.34); _m.set(q,rand(0,0.14),-0.08).applyMatrix4(A.W.B.head.matrixWorld); heart(_m.x,_m.y,_m.z); } }   // kétoldalt, a feje mellett szállnak
    hud(dt); }
  /* a Társ lapon a kamera odamegy hozzá: a kártya bal oldalt van, ezért a farkas a kép jobb oldalára kerül */
  const MENU={x:0,z:0,yaw:0.62}, _q=new THREE.Quaternion(), _p=new THREE.Vector3(); let port=0, tab=false, wasMenu=false, fitT=0, fit=null;
  function portrait(dt,menu){ port=menu?port+((tab?1:0)-port)*(1-Math.exp(-dt*3.4)):0; if(port<0.004) port=0; if(!port) return; const k=port*port*(3-2*port), a=MENU.yaw+0.50, y=GROUND_Y+mobGround(MENU.x,MENU.z), T=Math.tan(camera.fov*Math.PI/360)*camera.aspect;
    if((fitT-=dt)<=0){ fitT=0.4; const c=document.querySelector('.menucard'), r=c&&c.getBoundingClientRect(), w=innerWidth; fit=r&&r.width&&w-r.right>w*0.16?{x:(r.right+w)/w-1,w:(w-r.right)/w}:null; }   // a kártya melletti szabad sáv közepe és szélessége
    const D=Math.max(2.7*Math.max(0.9,scale),fit?1.45*scale/(2*T*fit.w):0);
    _p.copy(camera.position); _q.copy(camera.quaternion); camera.position.set(MENU.x+Math.sin(a)*D,y+0.98*scale,MENU.z+Math.cos(a)*D); camera.lookAt(MENU.x,y+0.60*scale,MENU.z); if(fit) camera.rotateY(Math.atan(T*fit.x));
    _p.lerp(camera.position,k); camera.position.copy(_p); _q.slerp(camera.quaternion,k); camera.quaternion.copy(_q); }
  function trail(dt){ if(low()) return; const sp=A.sp, y=GROUND_Y+mobGround(pet.x,pet.z); dustT-=dt*sp;
    if(sp>5.5 && pet.y<0.05 && dustT<=0 && !LEVEL.water(pet.x,pet.z)){ dustT=2.4; const bx=-Math.sin(pet.yaw), bz=-Math.cos(pet.yaw); for(let i=0;i<2;i++) SMK.spawn(pet.x+bx*0.4+rand(-0.15,0.15),y+0.08,pet.z+bz*0.4+rand(-0.15,0.15),bx*rand(0.5,1.4),rand(0.3,0.8),bz*rand(0.5,1.4),0x6b6350,0.18,0.7,rand(0.4,0.7),-0.2,1.4,0.26); }
    if(pet.lv>=N.strong && currentElement!=='base' && pet.fighting && Math.random()<dt*26){ WOLFANIM.mouth(A,_m); const e=EL[currentElement]; RP.spawn(_m.x+rand(-0.08,0.08),_m.y+rand(-0.06,0.08),_m.z+rand(-0.08,0.08),rand(-0.3,0.3),rand(0.2,0.9),rand(-0.3,0.3),pick([e.fx,e.glow]),rand(0.07,0.14),0.02,rand(0.25,0.5),-0.5,1.2,0.9); } }

  /* ---- irányítás ---- */
  function aimed(){ camera.getWorldDirection(_m); const dx=_m.x, dy=_m.y, dz=_m.z, c=camera.position; let best=null, bs=1e9; for(const q of WITS.minds){ const m=q.m; if(!m || !m.alive) continue; const p=m.g.position, ex=p.x-c.x, ey=p.y+(m.bodyCY||1.2)-c.y, ez=p.z-c.z, d=Math.hypot(ex,ey,ez)||1; if(d>N.sent-2) continue;
      const a=Math.acos(clamp((ex*dx+ey*dy+ez*dz)/d,-1,1)), lim=0.045+(m.bodyR||0.6)*1.5/d; if(a<lim && a/lim+d*0.012<bs){ bs=a/lim+d*0.012; best=q; } } return best; }
  let doT=0, doing='call', target=null;   // mit tenne most az E: ezt mutatja a kijelző
  function plan(){ target=null; if(pet.mode==='love'||pet.mode==='come'||pet.mode==='rise') return null; const can=pet.strokable(W); if(pet.mode==='down') return can?'help':null; target=aimed(); if(target) return 'send'; return can?'love':'call'; }
  function act(){ if(!running || !player.alive || !active()) return false; doing=plan(); doT=0.3; switch(doing){
      case 'send': pet.command(target); { const p=target.m.g.position, s=target.m.scale||1; EFX.ring(p.x,p.y+0.06,p.z,0x7fe2ff,2.2*s,0.6*s,0.45,0.9); VFX.flare(p.x,p.y+(target.m.headCY||2.3)+0.7*s,p.z,0x7fe2ff,1.1,0.35); } break;
      case 'love': case 'help': if(!pet.stroke(W)) return false; if(doing==='love'&&AUD.whine) AUD.whine(0.3); turnT=0; free=false; break;
      case 'call': pet.command(null); if(AUD.call) AUD.call(); break;
      default: return false; } buzz(12); return true; }

  /* ---- simogatás: lehajolsz, a kép lágyan felé fordul (amíg te nem mozdítod), és a bal kezed a fejét simogatja ---- */
  let kneel=0, turnT=0, free=false, ly=0, lp=0; const hand=new THREE.Vector3(), PAT=BOWHANDS.PAT;
  function pamper(dt){ const L=pet.mode==='love', C=pet.mode==='come', on=(L||C) && player.alive && player.feet-GROUND_Y<1.2, to=!L?0:pet.lying?0.55:0.10; kneel+=(on?to-kneel:-kneel)*(1-Math.exp(-dt*(on?5:8))); if(kneel<0.003) kneel=0; player.pos.y-=kneel;
    if(!on){ PAT.at=null; free=false; return; }
    if(turnT>0 && Math.abs(player.yaw-ly)+Math.abs(player.pitch-lp)>0.004) free=true; turnT+=dt; if(keys.w||keys.a||keys.s||keys.d||drawing) free=true;
    hand.set(0,0.105,0.035).applyMatrix4(A.W.B.head.matrixWorld);   // a feje búbja
    if(!free){ if(L && pet.lying){ const dx=pet.x-player.pos.x, dz=pet.z-player.pos.z, d=Math.hypot(dx,dz); if(d>1.05) slidePlayer(dx/d*Math.min(3*dt,d-1.05),dz/d*Math.min(3*dt,d-1.05)); }
      const dx=hand.x-player.pos.x, dz=hand.z-player.pos.z, dy=hand.y-0.10-player.pos.y, k=1-Math.exp(-dt*5), wy=Math.atan2(-dx,-dz), wp=Math.atan2(dy,Math.hypot(dx,dz)); player.yaw+=Math.atan2(Math.sin(wy-player.yaw),Math.cos(wy-player.yaw))*k; player.pitch+=(clamp(wp,-1.2,0.6)-player.pitch)*k; }
    ly=player.yaw; lp=player.pitch; PAT.at=L&&!drawing&&pet.t>0.15&&pet.t<N.love.t-0.25?hand:null; }

  /* ---- kijelző: sor az életerő-panelen, gomb telefonon, jel a radaron ---- */
  const PAW='<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16.2" rx="5.2" ry="4.3"/><ellipse cx="5.2" cy="10.6" rx="2.1" ry="2.8"/><ellipse cx="9.4" cy="6.4" rx="2.1" ry="3"/><ellipse cx="14.6" cy="6.4" rx="2.1" ry="3"/><ellipse cx="18.8" cy="10.6" rx="2.1" ry="2.8"/></svg>';
  const row=document.createElement('div'); row.id='petrow'; row.innerHTML='<span class="pp">'+PAW+'</span><span class="pn"></span><i class="pb"><i></i></i><span class="pa"><b>E</b><span></span></span>'; { const w=document.getElementById('hpwrap'); if(w) w.appendChild(row); }
  const eN=row.querySelector('.pn'), eB=row.querySelector('.pb i'), eA=row.querySelector('.pa'), eT=eA.querySelector('span'), btn=document.getElementById('mobilePet'); if(btn) btn.innerHTML=PAW+'<span></span>'; let was='';
  function hud(dt){ const on=active() && document.body.classList.contains('ingame'); if(on && (doT-=dt)<=0){ doT=0.12; doing=running?plan():doing; } const hp=Math.round(100*pet.hp/pet.max), dn=pet.mode==='down', key=on?name()+pet.lv+'|'+hp+'|'+doing+'|'+dn+lang+(dn?Math.ceil(pet.dur-pet.t):'')+padOn:''; if(key===was) return; was=key;
    document.body.classList.toggle('haspet',on); if(!on) return; row.classList.toggle('down',dn); row.classList.toggle('low',!dn&&hp<30); eN.textContent=name()+' '+pet.lv; eB.style.transform='scaleX('+(dn?clamp(pet.t/pet.dur,0,1):hp/100)+')'; eA.style.visibility=doing?'':'hidden'; eA.firstChild.textContent=padOn?'▲':'E'; eT.textContent=doing?tr('pet.act')[doing]:'';
    if(btn){ btn.lastChild.textContent=doing?tr('pet.btn')[doing]:dn?tr('pet.down'):''; btn.classList.toggle('dim',!doing); btn.classList.toggle('hot',doing==='love'||doing==='help'); btn.style.setProperty('--hp',hp); btn.setAttribute('aria-label',tr('pet.mob')); } }
  function icon(draw){ if(active()) draw(pet.x,pet.z,pet.mode==='down'); }

  /* ---- tippek: csak a legelső alkalommal ---- */
  let hintT=9; function tickHint(dt){ if((hintT-=dt)>0) return; hintT=1; const k=MOBILE_INPUT?'M':''; if(wave>=1 && near<18 && !LTAC.seen['pet_send'+k]) LTAC.hint('pet_send'+k); else if(near>30 && pet.strokable(W) && LTAC.seen['pet_send'+k] && !LTAC.seen['pet_love'+k]) LTAC.hint('pet_love'+k); }

  /* ---- menüoldal ---- */
  function page(){ const el=document.getElementById('petPage'); if(!el) return; const lv=pet.lv, X=N.xp, top=lv>=X.length, a=X[lv-1], b=top?a:X[lv], q=top?1:(pet.xp-a)/(b-a), T=k=>tr('pet.'+k), key=MOBILE_INPUT?T('kM'):T('kE');
    el.innerHTML='<div class="petcard"><span class="petpaw">'+PAW+'</span><div class="petid"><label><span></span><input id="petName" type="text" maxlength="12" autocomplete="off" spellcheck="false"></label><div class="petlv"><b></b><i></i></div><div class="petxp"><i></i></div></div></div><div class="setchips petchips"></div>'+tr('pet.page',{key})+'<div class="mtip dim"></div>';
    const $=s=>el.querySelector(s); $('.petid label span').textContent=T('name'); const inp=$('#petName'); inp.value=S.name; inp.placeholder=T('def'); inp.addEventListener('keydown',e=>{ e.stopPropagation(); if(e.key==='Enter') inp.blur(); }); inp.addEventListener('input',()=>{ S.name=inp.value.replace(/\s+/g,' ').slice(0,12); save(); });
    $('.petlv b').textContent=tr('pet.level',{n:lv}); $('.petlv i').textContent=top?T('top'):tr('pet.next',{n:Math.max(1,Math.ceil(b-pet.xp))}); $('.petxp i').style.width=Math.round(q*100)+'%'; $('.mtip').textContent=T('tip');
    const chips=$('.petchips'), chip=(txt,on,f,off)=>{ const c=document.createElement('button'); c.type='button'; c.className='gfxbtn setchip'+(on?' on':''); c.textContent=txt; c.disabled=!!off; c.setAttribute('aria-pressed',on?'true':'false'); c.addEventListener('click',e=>{ e.stopPropagation(); f(); save(); page(); }); chips.appendChild(c); };
    chip(T('on'),S.on,()=>{ S.on=!S.on; was='?'; }); for(const k in COATLV){ const nm=T('coats')[k], lock=lv<COATLV[k]; chip(lock?tr('pet.locked',{coat:nm,n:COATLV[k]}):nm,S.coat===k,()=>{ S.coat=k; A.W.coat(k); A.shake=0.6; },lock); } }

  /* ---- a játék menete ---- */
  function reset(){ const y=player.yaw, fx=-Math.sin(y), fz=-Math.cos(y), a=Math.atan2(fz,fx)-N.side, R=N.heel-0.3; pet.place(player.pos.x+Math.cos(a)*R,player.pos.z+Math.sin(a)*R,Math.atan2(fx,fz)); V.snap=true; near=99; gladT=6; kneel=0; HEARTS.l.length=0; later.length=0; hintT=9; WITS.FOES.length=0; PAT.at=null; scale=sizeOf(pet.lv); }
  WOLFANIM.animate(A,V,0.016);   // a bemelegítés már kész pózban látja
  return { pet, V, A, S, W, update, draw, portrait, reset, page, onTab(v){ if(v&&!tab) page(); tab=v; }, act, icon, aimed, active, save, HEARTS, call(){ if(running&&active()&&pet.command(null)&&AUD.call) AUD.call(); }, wave(n){ if(!active()) return; pet.wave(); if(n>1){ pet.earn(N.gain.wave); save(); } }, killed(m,own){ if(active()&&m.mind) pet.killed(m.mind,own); }, get kneel(){ return kneel; }, get doing(){ return doing; } };
})();
