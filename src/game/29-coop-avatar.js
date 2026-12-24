/* ===================== CO-OP TÁRS: íjász-figura =====================
   Oldalt álló íjász-tartás: a bal kéz előre nyújtva FOGJA az íjat, a jobb a HÚRON van — ugyanaz a kiosztás és ugyanazok a színek, mint a saját
   nézetben (13-hands.js). Mindkét kar kétcsontos: a kéz mindig a célponton (markolat / nock-pont) marad, a könyök magától hajlik.
   A test, a lábak és a kar-szakaszok egy-egy összevont, vertex-színezett háló (társanként ~14 rajzhívás). Talppont y=0, arccal +z felé.
   Annyira húzza az íjat, amennyire a társ (a.k, a szervertől), a nyíl hegye az ő elemének színében izzik; lövéskor elengedi, a kéz továbblendül, majd új nyilat tesz fel.
   Közelharci találatánál az íjjal vág (a.mel): a bal keze a test elől kifelé lendül, a szabad kéz addig a mellkasa előtt van, a húr és a nyíl az íjjal fordul.
   Elemváltáskor a jobb keze előrelendül, és az új elem rúnaköre gyúl ki előtte (húzott íjnál a kör a nyílon fut végig), mint a saját nézetben (18-rune-hand.js).
   Az íj, a húr, a nyíl és mindkét kéz a váll magasságában lévő tengely körül együtt dől a játékos nézési szögével (a.pitch): a társ oda céloz, ahová lő. */
/* KIAD: AVATAR */
const AVATAR=(function(){
  const mat=std({vertexColors:true, roughness:0.85}), C=h=>{ const c=new THREE.Color(h); return [c.r,c.g,c.b]; };
  const CLOTH=[0.060,0.105,0.064], DARK=[0.034,0.060,0.038], LEATHER=C(0x5a3420), GOLD=C(0xb98a4a), SKIN=C(0xd9a98c), BOOT=C(0x2e2018), WOOD=C(0x8a5a2b);
  const tint=(g,c,lo)=>{ g.computeBoundingBox(); const a=g.boundingBox.min.y, h=g.boundingBox.max.y-a||1; return vcolAttr(g,(x,y)=>{ const k=(lo==null?0.72:lo)+(1-(lo==null?0.72:lo))*(y-a)/h; return [c[0]*k,c[1]*k,c[2]*k]; }); };
  const lathe=(pts,seg)=>new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),seg||14);
  const L1=0.30, L2=0.34, YAW=-0.87;   // felkar, alkar (a tenyér közepéig), törzs-elfordulás
  const torso=mergeGeos([
    {geo:tint(lathe([[0.02,0.80],[0.235,0.80],[0.215,0.96],[0.175,1.06],[0.185,1.20],[0.205,1.36],[0.185,1.48],[0.10,1.56],[0.02,1.57]]),CLOTH,0.6)},   // tunika szoknyarésszel
    {geo:tint(lathe([[0.18,1.00],[0.196,1.02],[0.196,1.07],[0.18,1.09]]),LEATHER)}, {geo:tint(roundBox(0.07,0.06,0.03,0.01),GOLD), y:1.045, z:0.19},   // öv + csat
    {geo:tint(new THREE.CylinderGeometry(0.052,0.062,0.46,9),LEATHER), x:-0.10, y:1.34, z:-0.21, rz:-0.32},   // háti tegez a jobb váll fölött
    {geo:tint(new THREE.SphereGeometry(0.075,9,7),CLOTH), x:-0.20, y:1.49, sy:0.9}, {geo:tint(new THREE.SphereGeometry(0.075,9,7),CLOTH), x:0.20, y:1.49, sy:0.9}]);   // vállak
  const head=mergeGeos([
    {geo:tint(new THREE.SphereGeometry(0.150,14,11),SKIN,0.85), y:1.76, z:0.030}, {geo:tint(new THREE.ConeGeometry(0.026,0.07,6),SKIN), y:1.745, z:0.185, rx:Math.PI/2},   // arc + orr
    {geo:tint(new THREE.SphereGeometry(0.020,7,6),DARK), x:-0.055, y:1.785, z:0.158}, {geo:tint(new THREE.SphereGeometry(0.020,7,6),DARK), x:0.055, y:1.785, z:0.158},   // szemek
    {geo:tint(new THREE.SphereGeometry(0.190,16,12,0,Math.PI*2,0,2.05),CLOTH,0.6), y:1.785, z:-0.035, rx:-0.42}, {geo:tint(new THREE.ConeGeometry(0.095,0.20,9),CLOTH), y:1.93, z:-0.145, rx:-0.85},   // csuklya
    {geo:tint(new THREE.TorusGeometry(0.135,0.042,7,16),DARK), y:1.575, z:0.005, rx:Math.PI/2}]);   // sálgallér
  const leg=mergeGeos([{geo:tint(new THREE.CylinderGeometry(0.095,0.066,0.50,10),LEATHER,0.8), y:-0.24}, {geo:tint(new THREE.CylinderGeometry(0.078,0.070,0.36,10),BOOT,0.8), y:-0.64}, {geo:tint(roundBox(0.115,0.085,0.27,0.035),BOOT), y:-0.835, z:0.055}]);
  const upper=mergeGeos([{geo:tint(new THREE.CylinderGeometry(0.066,0.054,L1,9),CLOTH), y:-L1/2}, {geo:tint(new THREE.SphereGeometry(0.055,8,6),CLOTH), y:-L1}]);
  const fore=mergeGeos([{geo:tint(new THREE.CylinderGeometry(0.056,0.050,0.12,9),CLOTH), y:-0.06}, {geo:tint(new THREE.CylinderGeometry(0.052,0.041,0.15,9),LEATHER), y:-0.19}, {geo:tint(new THREE.CylinderGeometry(0.050,0.047,0.035,9),GOLD), y:-0.19}, {geo:tint(new THREE.CylinderGeometry(0.030,0.032,0.06,8),SKIN), y:-0.285},
    {geo:tint(roundBox(0.062,0.10,0.085,0.026),SKIN), y:-L2}, {geo:tint(roundBox(0.055,0.050,0.080,0.022),SKIN), x:0.030, y:-L2-0.030}]);   // ruhaujj, karvédő, csukló, ököl
  const bowG=mergeGeos([{geo:tint(taperTube([V3(0,-0.80,-0.30),V3(0,-0.70,-0.21),V3(0,-0.40,-0.055),V3(0,0,0),V3(0,0.40,-0.055),V3(0,0.70,-0.21),V3(0,0.80,-0.30)],t=>0.013+0.016*Math.sin(t*Math.PI),30,8),WOOD,0.85)},
    {geo:tint(new THREE.CylinderGeometry(0.036,0.036,0.17,9),BOOT)}, {geo:tint(new THREE.SphereGeometry(0.024,7,6),GOLD), y:-0.80, z:-0.30}, {geo:tint(new THREE.SphereGeometry(0.024,7,6),GOLD), y:0.80, z:-0.30}]);
  const strG=new THREE.CylinderGeometry(0.006,0.006,1,5); tint(strG,C(0xe6e0d0),1); strG.deleteAttribute('uv'); const shaftG=mergeGeos([{geo:arrowBodyGeo(0.82,0.011,0.045)},{geo:tint(new THREE.ConeGeometry(0.030,0.10,6),C(0xbfc6d2)), z:-0.45, rx:-Math.PI/2}]);
  const SHR=V3(-0.205,1.49,0).applyAxisAngle(V3(0,1,0),YAW), SHL=V3(0.205,1.49,0).applyAxisAngle(V3(0,1,0),YAW), GRIP=V3(0.055,1.575,0.715), DOWN=V3(0,-1,0), UP=V3(0,1,0), HINT_L=V3(0.5,-1,0), HINT_R=V3(-0.55,0.10,-1), DOWN_R=V3(-0.52,1.06,0.02), DOWN_L=V3(0.55,1.02,0.10), CAST=V3(-0.36,1.57,0.36), CHEST=V3(-0.16,1.30,0.24), CUT0=V3(-0.30,1.38,0.50), CUT1=V3(0.60,1.52,0.34);
  const _d=V3(0,0,0), _e=V3(0,0,0), _h=V3(0,0,0), _k=V3(0,0,0), _n=V3(0,0,0), _t=V3(0,0,0), AXIS=1.50, NECK=1.57, TURN=new THREE.Quaternion(0,1,0,0);   // TURN: félfordulat y körül (a nyíl hegye a nyíl-hálóban -z felé van)
  const clampK=v=>v<0?0:(v>1?1:v), ease=v=>v*v*(3-2*v);
  function limb(up, lo, S, T, hint){ _d.subVectors(T,S); const len=Math.min(_d.length(),L1+L2-0.004); _d.normalize(); const c=(L1*L1+len*len-L2*L2)/(2*L1*len), s=Math.sqrt(Math.max(0,1-c*c));   // kétcsontos kar: könyök a `hint` oldalán
    _h.copy(hint).addScaledVector(_d,-hint.dot(_d)).normalize(); _e.copy(S).addScaledVector(_d,L1*c).addScaledVector(_h,L1*s);
    up.position.copy(S); up.quaternion.setFromUnitVectors(DOWN,_h.subVectors(_e,S).normalize()); lo.position.copy(_e); lo.quaternion.setFromUnitVectors(DOWN,_h.subVectors(T,_e).normalize()); }
  function build(colHex){
    const g=new THREE.Group(), body=new THREE.Group(), trim=new THREE.MeshStandardMaterial({color:colHex, emissive:colHex, emissiveIntensity:0.35, roughness:0.6}); g.add(body); body.rotation.y=YAW;
    const M=(geo,parent,m)=>{ const o=new THREE.Mesh(geo,m||mat); o.castShadow=true; o.receiveShadow=true; parent.add(o); return o; };
    M(torso,body); const hd=M(head,g), legs=[-1,1].map(s=>{ const l=M(leg,body); l.position.set(s*0.115,0.88,0); return l; });
    const col=M(new THREE.TorusGeometry(0.185,0.020,6,18),g,trim); col.position.set(0,1.53,0); col.rotation.x=Math.PI/2;   // a játékos színe a galléron
    for(let i=0;i<3;i++){ const fl=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:colHex,transparent:true,opacity:0.85,depthWrite:false,blending:THREE.AdditiveBlending})); fl.scale.setScalar(0.12); fl.position.set(-0.03+(i-1)*0.045,1.62,-0.215); body.add(fl); }   // izzó tollak a tegezben
    const uR=M(upper,g), fR=M(fore,g), uL=M(upper,g), fL=M(fore,g), bow=M(bowG,g), s1=M(strG,g), s2=M(strG,g), arrow=M(shaftG,g); bow.position.copy(GRIP); s1.castShadow=s2.castShadow=false;
    const tip=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending})); tip.scale.setScalar(0.34); tip.position.z=-0.45; tip.visible=false; arrow.add(tip);
    const ring=runeRing(); g.add(ring.m); const av={ g, body, legs, hd, uR, fR, uL, fL, bow, s1, s2, arrow, tip, ring, face:0, cast:9, mel:9, held:false, was:null, k:0, kk:0, el:'base', shot:9, ph:0, amp:0, pitch:0, aim:0, dead:false, down:0, lift:0, t:Math.random()*9 }; g.rotation.order='YXZ'; pose(av,0,0,0); return av;
  }
  /* egy képkocka: vx,vz = sebesség a figura saját terében (a lábak abba az irányba lépnek) */
  function pose(a, dt, vx, vz){
    a.down=clampK(a.down+(a.dead?dt*1.6:-dt*2.4)); const fl=a.down*a.down*(a.dead?1:3-2*a.down);   // elesett társ: gyorsulva hátrazuhan (az íj és a kezek széttárulnak), újraéledéskor feláll
    a.g.rotation.x=-1.50*fl; a.lift=0.22*fl; a.t+=dt; a.shot+=dt; a.kk+=((a.k||0)-a.kk)*(1-Math.exp(-dt*14)); const s=a.shot, hold=0.30+0.70*a.kk, sp=Math.hypot(vx,vz), br=Math.sin(a.t*1.7)*0.006;
    a.amp+=((sp>0.4?Math.min(1,sp/4.6):0)-a.amp)*(1-Math.exp(-dt*9)); a.ph+=dt*(4+sp*1.55);
    { const c=Math.cos(YAW), n=Math.sin(YAW), k=sp>0.01?1/sp:0, bx=(vx*c-vz*n)*k, bz=(vx*n+vz*c)*k, sw=Math.sin(a.ph)*0.62*a.amp; a.legs[0].rotation.set(-sw*bz-0.05,0,sw*bx-0.10); a.legs[1].rotation.set(sw*bz-0.05,0,-sw*bx+0.10); }
    const bob=Math.abs(Math.cos(a.ph))*0.035*a.amp-0.02*a.amp; a.body.position.y=bob; 
    a.aim+=(Math.max(-0.35,Math.min(0.75,a.pitch||0))-a.aim)*(1-Math.exp(-dt*14)); const pc=Math.cos(a.aim), ps=Math.sin(a.aim), tilt=v=>{ const y=v.y-AXIS, z=v.z; v.y=AXIS+y*pc+z*ps; v.z=z*pc-y*ps; return v; };   // lefelé kevesebbet dől: az íj alsó szára ne menjen a lábba
    { const n=-a.aim*0.6*(1-fl)+0.16*fl; a.hd.rotation.x=n; a.hd.position.set(0,bob+br*0.4+NECK*(1-Math.cos(n)),-NECK*Math.sin(n)); }   // a fej a nyaknál billen
    if(a.el!==a.was){ if(a.was!==null && !a.dead && EL[a.el]){ a.cast=0; a.held=a.k>0.15; a.ring.el(a.el); a.g.updateMatrixWorld(true); a.g.worldToLocal(_t.copy(camera.position)); a.face=Math.max(-0.95,Math.min(0.95,Math.atan(_t.x/(_t.z||1e-4)))); } a.was=a.el; }   // elemet váltott
    else if(!a.held && a.cast<0.62 && (a.k>0.15 || s<0.5)) a.cast=0.62;   // közben húzni kezd: a kéz már megy is a húrra
    a.cast+=dt; const c=a.cast, q=a.held||a.dead?0:ease(clampK(c/0.14))*(1-ease(clampK((c-0.62)/0.20)));
    const pull=(1-q)*(s<0.05?lerp(hold,1,s/0.05):s<0.55?Math.sin(s*70)*0.05*Math.exp(-s*14):hold*ease(clampK((s-0.55)/0.35))), Z0=GRIP.z-0.30;   // készenlét (hold) -> teljes húzás -> a húr visszacsap -> új nyíl
    { const on=a.el!=='base'&&!!EL[a.el]; a.tip.visible=on; if(on){ a.tip.material.color.setHex(EL[a.el].glow); a.tip.material.opacity=0.35+0.5*a.kk; } }
    _n.set(GRIP.x,GRIP.y+br,Z0-0.34*pull); a.arrow.visible=s<0.05 || s>0.50; tilt(a.arrow.position.set(GRIP.x+0.035,_n.y+0.004,_n.z+0.41));   // a nyíl az íj külső (bal) oldalán
    a.arrow.rotation.set(-a.aim,Math.PI,0);
    _k.copy(_n); if(s>=0.05 && s<0.55){ const o=ease(clampK((s-0.05)/0.12))*(1-ease(clampK((s-0.28)/0.27))), b=1-ease(clampK((s-0.28)/0.27)); _k.set(GRIP.x-0.16*o,GRIP.y+br+0.02*o,lerp(Z0,Z0-0.34,b)-0.13*o); }   // elengedés után a kéz a fül mögé lendül, aztán vissza a húrra
    if(q>0) _k.lerp(CAST,q); tilt(_k); tilt(_n); tilt(a.bow.position.set(GRIP.x,GRIP.y+br,GRIP.z)); a.bow.rotation.set((s>0.05?-0.10*Math.exp(-(s-0.05)*9):0)-a.aim,0,0);
    a.mel+=dt; const cut=a.mel<0.46 && fl<=0; if(cut){ const o=ease(clampK((a.mel-0.07)/0.13)), w=ease(clampK(a.mel/0.07))*(1-ease(clampK((a.mel-0.22)/0.24))), up=Math.sin(o*Math.PI);   // befelé húz -> kifelé vág -> visszaáll
      _t.copy(CUT0).lerp(CUT1,o); _t.y+=0.10*up; _t.z+=0.22*up; a.bow.position.lerp(tilt(_t),w); a.bow.rotation.set(a.bow.rotation.x,lerp(-0.55,0.45,o)*w,lerp(-0.55,1.25,o)*w); _k.lerp(tilt(_t.copy(CHEST)),w);
      a.arrow.position.set(0.035,0.004,0.11-0.34*pull).applyEuler(a.bow.rotation).add(a.bow.position); a.arrow.quaternion.copy(a.bow.quaternion).multiply(TURN); }
    if(fl>0){ const q=Math.min(1,fl*1.8); a.arrow.visible=false; _k.lerp(DOWN_R,q); a.bow.position.lerp(DOWN_L,q); a.bow.rotation.set(a.bow.rotation.x*(1-q)+0.12*q,1.35*q,-0.25*q);
      const w=Math.sin(q*3.14); [[0.24,0.16],[-0.12,0.40]].forEach(([d,u],i)=>{ const r=a.legs[i].rotation; r.x-=0.76*d*q+0.65*u*w; r.z-=0.65*d*q-0.76*u*w; }); }   // d: terpesz a föld síkjában, u: a láb fellendül zuhanás közben (a törzs YAW-val elfordítva áll, ezért két tengely)
    [[a.s1,0.80],[a.s2,-0.80]].forEach(([m,y])=>{ if(fl>0||cut){ _t.set(0,y,-0.30).applyEuler(a.bow.rotation).add(a.bow.position); _n.set(0,0,-0.30).applyEuler(a.bow.rotation).add(a.bow.position); } else tilt(_t.set(GRIP.x,GRIP.y+br+y,Z0)); _d.subVectors(_n,_t); const l=_d.length(); m.position.copy(_t).addScaledVector(_d,0.5); m.scale.y=l; m.quaternion.setFromUnitVectors(UP,_d.normalize()); });
    limb(a.uR,a.fR,SHR,_k,HINT_R); limb(a.uL,a.fL,SHL,_t.copy(a.bow.position),HINT_L);
    a.uL.position.y+=bob; a.fL.position.y+=bob*0.5; a.uR.position.y+=bob; a.fR.position.y+=bob*0.5;
    castFx(a,dt,c,q,ps,pc);
  }
  /* a váltás fénye: rúnakör a kéz előtt (vagy a nyílon), benne az elem, a végén az íjba száll */
  function castFx(a,dt,c,q,ps,pc){ const R=a.ring, on=c<0.70 && !a.dead && EL[a.el]; R.m.visible=!!on; if(!on) return;
    const z=clampK((c-0.50)/0.18), col=EL[a.el].fx, u=R.u; u.uDraw.value=a.held?1:ease(clampK(c/0.30)); u.uAlpha.value=clampK(c/0.05)*(1-z); u.uR1.value+=dt*2; u.uR2.value-=dt*1.4; R.m.rotation.set(-a.aim,a.face*(a.held?0.7:1),0);   // félig a néző felé fordul: oldalról is körnek látszik
    if(a.held){ const k=clampK(c/0.55), l=lerp(-0.40,0.48,k); R.m.position.copy(a.arrow.position); R.m.position.y+=ps*l; R.m.position.z+=pc*l; R.m.scale.setScalar(lerp(0.10,0.17,k)); return; }
    R.m.position.copy(_k); R.m.position.y+=0.05+ps*0.12; R.m.position.z+=pc*0.12; R.m.scale.setScalar(0.27*(0.7+0.3*q)*(1-0.7*z)); if(!dt || q<0.4) return;
    a.g.updateMatrixWorld(true); a.g.localToWorld(_t.copy(R.m.position)); if(a.el!=='fire') LIT.frame(_t.x,_t.y,_t.z,col,0.45*q*(1-z),1.8);
    else if(z<0.5) VFX.hold(a,_t.x,_t.y-0.08,_t.z,0.055*q,0.30*q,VFX.PAL.fire,q,true);
    if(a.el==='lightning' && Math.random()<dt*34){ a.g.localToWorld(_h.copy(_k)); const w=Math.random()*6.283; VFX.bolt(_h.x,_h.y,_h.z,_t.x+Math.cos(w)*0.22,_t.y+Math.sin(w)*0.22,_t.z,0xcdbcff,0.07,0.03,0.010,true); }
    if(Math.random()<dt*46){ const w=Math.random()*6.283, up=a.el==='fire'?0.9:(a.el==='ice'?-0.2:0.35); if(z<=0) RP.spawn(_t.x+Math.cos(w)*0.2,_t.y+Math.sin(w)*0.2,_t.z,rand(-0.1,0.1),up*rand(0.4,1),rand(-0.1,0.1),col,0.05,0.01,rand(0.3,0.6),0,1);
      else { a.bow.getWorldPosition(_h); for(let i=0;i<4;i++){ const k=Math.random(); RP.spawn(lerp(_t.x,_h.x,k),lerp(_t.y,_h.y,k)+0.1*Math.sin(k*3.14),lerp(_t.z,_h.z,k),0,0,0,col,0.06,0.01,0.25,0,0); } } }
  }
  function dispose(a){ a.g.traverse(o=>{ if(o.isSprite) o.material.dispose(); else if(o.isMesh && o.material!==mat){ if(o!==a.ring.m) o.geometry.dispose(); o.material.dispose(); } }); }   // a közös hálók megmaradnak
  return { build, pose, dispose };
})();
