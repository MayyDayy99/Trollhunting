/* ===================== FARKAS: MOZGÁS =====================
   A 26-wolf-model.js csontvázát mozgatja, felvett klipek nélkül. Bemenet: hol van, merre néz, mit csinál a farkas (V; egyjátékosban a src/shared/pet.js, co-opban a szerver adja).
   A sebességet a tényleges elmozdulásból méri: ebből jön a járásmód (séta, ügetés, vágta), a lépések üteme és hossza, így a talp a támasz alatt együtt halad a talajjal.
   Minden tevékenységnek saját testtartása van, ezek között simán úszik át; a fej közben arra néz, ami érdekli. */
/* KIAD: WOLFANIM */
const WOLFANIM=(function(){
  const LEGS=WOLFKIT.LEGS, PI2=Math.PI*2, wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)), frac=x=>x-Math.floor(x), sm=(a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
  const tab=(X,Y,v)=>{ if(v<=X[0]) return Y[0]; for(let i=1;i<X.length;i++) if(v<=X[i]) return lerp(Y[i-1],Y[i],(v-X[i-1])/(X[i]-X[i-1])); return Y[Y.length-1]; };
  // járásmódok a sebesség (m/s) függvényében: lépés/mp, a támasz aránya, a lábak eltolása [bal első, jobb első, bal hátsó, jobb hátsó]
  const GV=[0,1.4,3.5,6,9.8], GF=[1.25,1.55,2.45,2.9,3.4], GD=[0.70,0.64,0.44,0.30,0.21], WALK=[0.25,0.75,0,0.5], TROT=[0.5,1,0,0.5], GALLOP=[0.55,1.42,0.12,1];
  const SW=[0,0.3,0.7,1], SW_L=[-0.34,-0.95,0.25,0.16], SW_T=[0.55,0.95,0.15,-0.05];   // a lendülő láb: előbb behajlik, aztán előrenyúl
  // a testtartás összetevői és hogy milyen gyorsan érik el a kívánt értéket (1/mp)
  const RATE={ hy:9, cy:9, hz:9, flex:12, nP:9, hP:10, hR:7, jaw:22, tongue:8, lid:15, ear:12, tP:7, tC:6, brow:8, wag:6, wagF:5, rx:14 };
  const REST={ hy:0, cy:0, hz:0, flex:0, nP:0, hP:0, hR:0, jaw:0, tongue:0, lid:0, ear:0.04, tP:0, tC:0, brow:-0.35, wag:0, wagF:9, rx:0 }, KEYS=Object.keys(RATE);
  // hová állnak a talpak: [kifelé, előre, a lábközép dőlése] elöl és hátul
  const STANCE={ stand:[0,0,0, 0,0,0], sit:[0,0.045,0, 0.035,0.47,1.15], lie:[0.01,0.36,1.18, 0.045,0.28,1.18], crouch:[0.012,0.03,0, 0.012,0.10,0.10], brace:[0.035,0.15,0, 0.030,-0.06,0], shy:[0,0.02,0, 0,0.03,0] };
  const SIT={ hy:0.475, cy:-0.015, hz:0.235, tP:0.28, tC:0.10 }, LIE={ hy:0.525, cy:0.435, tP:0.22, tC:0.08 };

  function make(coat){
    const W=WOLFKIT.make(coat), A={ W, P:Object.assign({},REST), T:Object.assign({},REST), Q:{}, F:LEGS.map(L=>({x:L.x,y:L.y,z:L.z,lean:L.lean,toe:0})), O:LEGS.map(()=>({x:0,z:0,l:0})), fh:[0,0,0,0], ph:0, px:null, pz:0, pyaw:0, vf:0, vs:0, om:0, sp:0, gy:0,
      t:rand(0,9), ty:0, tv:0, lookY:0, lookP:0, land:0, flinch:0, fs:1, tired:0, blink:2, gaze:{x:0,y:0,t:0}, tilt:{v:0,t:4}, tw:[0,0], mode:'', shake:0 };
    A.blob=new THREE.Mesh(TROLL_BLOB_GEO,TROLL_BLOB_MAT); A.blob.renderOrder=-1; A.blob.layers.set(NOBLOOM_LAYER); scene.add(W.g,A.blob); return A; }

  /* ---- melyik tevékenységhez milyen tartás ---- */
  function wanted(A,V,T){
    Object.assign(T,REST); const m=V.mode, t=V.t, sp=A.sp, trot=sm(1.6,2.8,sp), run=sm(4.6,6.8,sp); let st='stand';
    T.nP=0.05*trot+0.17*run; T.hP=-0.03*run; T.ear=0.04+0.12*trot+0.34*run; T.tP=0.10+0.16*trot+0.36*run; T.jaw=0.05*trot+0.10*run;
    const growl=k=>{ T.brow=1; T.ear=Math.max(T.ear,0.55*k); T.jaw=Math.max(T.jaw,0.11*k); T.nP+=0.16*k; T.hP-=0.06*k; };
    switch(m){
      case 'chase': growl(0.8); T.nP+=0.08; T.hP-=0.06; break;
      case 'circle': growl(1); T.nP+=0.18; T.hP-=0.12; T.cy=0.085; T.hy=0.035; T.tP=0.05; break;
      case 'leap': growl(1); if(t<SHARED.PET.leap.wind){ T.hy=0.18; T.cy=0.13; T.hz=-0.05; T.nP=0.10; st='crouch'; } else { const u=(t-SHARED.PET.leap.wind)/SHARED.PET.leap.t; T.flex=u<0.6?-0.20:0.10; T.nP=-0.06; T.hP=-0.16; T.jaw=u>0.10?0.80:0.2; T.ear=0.95; T.tP=0.55; T.rx=lerp(-0.24,0.24,clamp(u,0,1)); } break;
      case 'bite': growl(1); T.jaw=t<SHARED.PET.bite.at?0.85:0.02; T.cy=0.07; T.hy=0.03; T.hz=0.05; T.ear=0.85; st='crouch'; break;
      case 'hold': growl(1); T.hy=0.12; T.cy=0.14; T.nP=0.46; T.hP=-0.10; T.jaw=0.20; T.ear=0.9; T.tP=0.35; st='brace'; break;
      case 'hop': growl(0.6); T.hy=0.05; T.cy=-0.02; T.jaw=0.20; T.rx=-0.08; break;
      case 'howl': { const k=sm(0.10,0.40,t)*(1-sm(1.20,1.42,t)); T.nP=-0.66*k; T.hP=-0.60*k; T.jaw=0.36*k; T.ear=0.75*k; T.lid=0.85*k; T.brow=-0.8; T.cy=-0.02*k; T.hy=0.04*k; T.tP=0.02; break; }
      case 'come': T.ear=0.35; T.brow=-0.9; T.jaw=0.14; T.tongue=0.3; T.wag=0.7; T.wagF=11; T.tP=0.42; break;
      case 'love': Object.assign(T,V.lying?LIE:SIT); st=V.lying?'lie':'sit'; T.lid=0.93; T.ear=0.55; T.brow=-1; T.jaw=0.13; T.tongue=0.35; T.wag=V.lying?0.5:0.9; T.wagF=11.5; T.nP=V.lying?0.02:-0.34; T.hP=V.lying?-0.16:-0.10; T.hR=0.20*Math.sin(A.t*2.3); break;
      case 'down': Object.assign(T,LIE); st='lie'; T.hy=0.545; T.cy=0.465; T.nP=0.60; T.hP=-0.34; T.lid=0.55+0.35*Math.sin(A.t*0.9); T.ear=0.95; T.brow=-1; T.tP=-0.06; break;
      case 'rise': st=t<0.25?'lie':'stand'; if(t<0.25) Object.assign(T,LIE); T.ear=0.5; break;
      default:   // a gazdája mellett
        if(V.shy){ T.ear=0.85; T.brow=-1; T.tP=-0.52; T.nP+=0.18; T.hy=0.05; T.cy=0.03; st='shy'; }
        else if(V.alert<9){ if(sp<1.2){ growl(1); T.cy=0.05; T.hy=0.02; T.tP=0.34; } }
        else if(V.alert<17){ T.ear=0; T.nP-=0.10; T.brow=0.35; T.tP=Math.max(T.tP,0.30); }
        else if(V.rest && V.restT>14 && sp<0.4){ Object.assign(T,LIE); st='lie'; T.nP=-0.12; T.hP=0.08; T.wag=V.glad?0.45:0; }
        else if(V.rest && V.restT>1.5 && sp<0.4){ Object.assign(T,SIT); st='sit'; T.nP=-0.10; T.hP=0.08; T.wag=V.glad?0.55:0.06; }
        else if(V.glad && sp<3){ T.wag=0.45; T.tP+=0.16; }
        if(!V.shy && V.alert>=9){ T.hR=A.tilt.v; } }
    return st; }

  /* ---- egy képkocka. V: {x,z,y (ugrás),yaw,scale,mode,t,rest,restT,shy,lying,alert (a legközelebbi troll),glad,look:{x,y,z}|null,snap} ---- */
  function animate(A,V,dt){
    const W=A.W, S=V.scale||1, P=A.P, T=A.T, Q=A.Q; dt=Math.min(0.05,Math.max(1e-4,dt)); A.t+=dt;
    if(A.px==null || V.snap){ A.px=V.x; A.pz=V.z; A.pyaw=V.yaw; A.gy=mobGround(V.x,V.z); A.vf=A.vs=A.om=0; }
    const c=Math.cos(V.yaw), s=Math.sin(V.yaw), kv=1-Math.exp(-dt*14), vx=clamp((V.x-A.px)/dt,-14,14), vz=clamp((V.z-A.pz)/dt,-14,14);
    A.vf+=((vx*s+vz*c)/S-A.vf)*kv; A.vs+=((vx*c-vz*s)/S-A.vs)*kv; A.om+=(clamp(wrap(V.yaw-A.pyaw)/dt,-9,9)-A.om)*kv; A.px=V.x; A.pz=V.z; A.pyaw=V.yaw; A.sp=Math.hypot(A.vf,A.vs)*S;
    if(V.mode!==A.mode){ if(A.mode==='leap'||A.mode==='hop') A.land=A.mode==='leap'?1:0.5; A.mode=V.mode; if(V.mode==='rise') A.shake=0.85; }
    const st=STANCE[wanted(A,V,T)]; for(const k of KEYS) P[k]+=(T[k]-P[k])*(1-Math.exp(-dt*RATE[k])); Object.assign(Q,P);

    /* lépések */
    const wind=SHARED.PET.leap.wind, fly=V.mode==='leap'&&V.t>wind?clamp((V.t-wind)/SHARED.PET.leap.t,0,1):-1, hop=V.mode==='hop'?clamp(V.t/0.30,0,1):-1, air=fly>=0||hop>=0;
    const gs=Math.hypot(A.vf,A.vs)+Math.abs(A.om)*0.35, wG=air?0:sm(0.15,0.60,gs), f=tab(GV,GF,gs), D=tab(GV,GD,gs), kT=sm(1.9,2.7,gs), kR=sm(4.6,6.0,gs), amp=clamp(gs/1.8,0.25,1), Ts=D/f, lift=lerp(lerp(0.065,0.115,kT),0.165,kR)*amp;
    if(gs>0.12) A.ph=frac(A.ph+f*dt);
    let hF=0, hB=0; for(let i=0;i<4;i++){ const L=LEGS[i], o=A.O[i], F=A.F[i], j=L.fore?0:3, r=1-Math.exp(-dt*10), ox=o.x, oz=o.z; o.x+=(L.side*st[j]-o.x)*r; o.z+=(st[j+1]-o.z)*r; o.l+=(st[j+2]-o.l)*r;
      const slip=Math.min(0.075,Math.hypot(o.x-ox,o.z-oz)/dt*0.045);   // ha álltában arrébb teszi a lábát, meg is emeli
      let gx=0, gy=0, gz=0, gl=0, gt=0; if(wG>0.001){ const u=frac(A.ph+lerp(lerp(WALK[i],TROT[i],kT),GALLOP[i],kR)), ax=-(A.vs+A.om*L.z)*Ts, az=-(A.vf-A.om*L.x)*Ts;   // ennyit halad a talaj a test alatt egy támasz ideje alatt
        if(u<D){ const q=u/D, e=sm(0.70,1,q); gx=ax*(q-0.5); gz=az*(q-0.5); gl=lerp(0.16,-0.34,q)*amp; gt=0.55*e*amp; gy=0.050*e*amp; }
        else { const q=(u-D)/(1-D), e=q*q*(3-2*q); gx=ax*(0.5-e); gz=az*(0.5-e); gy=lift*Math.sin(Math.PI*Math.pow(q,0.85))+0.050*amp*(1-sm(0,0.35,q)); gl=tab(SW,SW_L,q)*amp; gt=tab(SW,SW_T,q)*amp; } }
      let x=L.x+o.x+gx*wG, y=L.y+gy*wG+slip*(1-wG), z=L.z+o.z*(1-wG)+gz*wG, l=L.lean+o.l*(1-wG)+gl*wG, e=gt*wG;
      if(fly>=0){ const u=fly; if(L.fore){ y+=tab([0,0.35,0.8,1],[0.08,0.30,0.16,0.02],u); z+=tab([0,0.35,0.8,1],[0.10,0.34,0.30,0.18],u); l+=tab([0,0.35,0.8,1],[-0.3,0.70,0.45,0.10],u); } else { y+=tab([0,0.4,0.8,1],[0.01,0.20,0.20,0.10],u); z+=tab([0,0.4,0.8,1],[-0.16,-0.33,-0.05,0.12],u); l+=tab([0,0.4,0.8,1],[-0.45,-0.35,-0.2,0],u); e=tab([0,0.4,1],[0.7,0.9,0.1],u); } }
      else if(hop>=0){ const q=Math.sin(Math.PI*hop); y+=0.07*q; z+=(L.fore?-0.05:0.06)*q; l+=-0.35*q; e=0.5*q; }
      const wx=V.x+(c*x+s*z)*S, wz=V.z+(-s*x+c*z)*S, h=air?0:clamp((mobGround(wx,wz)-A.gy)/S,-0.22,0.30); A.fh[i]+=(h-A.fh[i])*(1-Math.exp(-dt*18)); if(L.fore) hF+=A.fh[i]*0.5; else hB+=A.fh[i]*0.5;
      F.x=x; F.y=y+A.fh[i]; F.z=z; F.lean=l; F.toe=e; }

    /* a test ringása a lépésekkel */
    const ph=A.ph, w=wG, tr=kT*(1-kR), wk=1-kT; Q.hy-=hB*0.8; Q.cy-=hF*0.8;
    { const b=0.026*tr*Math.cos(PI2*2*(ph-D*0.5))*w+0.008*wk*Math.cos(PI2*2*ph)*w; Q.hy+=b+0.050*kR*w*Math.cos(PI2*(ph-0.07)); Q.cy+=b+0.050*kR*w*Math.cos(PI2*(ph-0.64)); Q.flex+=0.20*kR*w*Math.cos(PI2*(ph-0.86)); Q.nP+=0.11*kR*w*Math.cos(PI2*(ph-0.62))+0.035*wk*w*Math.cos(PI2*2*ph); }
    Q.sx=0.014*wk*w*Math.sin(PI2*ph); Q.sw=0.045*wk*w*Math.sin(PI2*ph)+0.03*tr*w*Math.sin(PI2*ph); Q.bend=clamp(A.om*0.10,-0.42,0.42); Q.rz=-clamp(A.sp*A.om*0.016,-0.20,0.20); Q.x=0; Q.y=0;

    /* pillanatnyi hatások: földet érés, megrándulás, rázkódás, lélegzet, lihegés, pislogás */
    A.land=Math.max(0,A.land-dt*6); A.flinch=Math.max(0,A.flinch-dt*5); Q.hy+=0.07*A.land; Q.cy+=0.11*A.land+0.06*A.flinch; Q.hR+=0.30*A.flinch*A.fs; Q.bend+=0.22*A.flinch*A.fs; Q.ear=Math.max(Q.ear,A.flinch);
    if(V.mode==='hold'){ const q=A.t*41, e=sm(0.10,0.25,V.t); Q.bend+=0.17*Math.sin(q-0.7)*e; Q.hR+=0.30*Math.sin(q+0.9)*e; A.jerk=0.42*Math.sin(q)*e; } else A.jerk=0;
    Q.tearL=Q.tearR=0; if(A.shake>0){ if(V.mode!=='rise'||V.t>0.35) A.shake-=dt; if(A.shake<0.62){ const e=sm(0,0.12,A.shake)*sm(0.62,0.50,A.shake), q=A.t*46; Q.sw+=0.26*Math.sin(q)*e; Q.hR-=0.42*Math.sin(q-0.9)*e; Q.tearL=0.6*Math.sin(q)*e; Q.tearR=-0.6*Math.sin(q)*e; Q.lid=Math.max(Q.lid,0.8*e); } }
    A.tired=clamp(A.tired+dt*(A.sp>5?0.14:-0.07),0,1); const calm=V.mode==='follow'||V.mode==='down'||V.mode==='love'; { const p=A.tired*(calm&&!V.shy&&V.alert>=9?1:0), q=Math.sin(A.t*(V.mode==='down'?4:23)); Q.jaw+=p*(0.13+0.045*q); Q.tongue=Math.max(Q.tongue,0.65*p); Q.cy+=0.005*q*p+0.005*Math.sin(A.t*(V.mode==='down'?1.6:2.4)); }
    A.blink-=dt; if(A.blink<0){ if(A.blink<-0.13) A.blink=rand(1.8,5.5); else Q.lid=Math.max(Q.lid,1); }
    for(let i=0;i<2;i++){ A.tw[i]=Math.max(0,A.tw[i]-dt*5); if(calm && Math.random()<dt*0.16) A.tw[i]=1; const e=Math.sin(A.tw[i]*9)*A.tw[i]*0.45; if(i) Q.tearR+=e; else Q.tearL+=e; }

    /* tekintet: a célra néz; ha nincs, nézelődik. Közben néha félrebillenti a fejét */
    let ly=0, lp=0; const g=A.gaze; g.t-=dt; if(g.t<=0){ g.t=rand(1.2,3.8); g.x=rand(-0.85,0.85); g.y=rand(-0.12,0.16); } A.tilt.t-=dt; if(A.tilt.t<=0){ A.tilt.t=A.tilt.v?rand(4,10):rand(1.0,1.9); A.tilt.v=A.tilt.v||!V.glad?0:pick([-1,1])*rand(0.24,0.36); }
    const blind=V.mode==='howl'||V.mode==='down'||V.mode==='love'||V.mode==='hold'; if(!blind){ if(V.look){ const dx=V.look.x-V.x, dz=V.look.z-V.z, d=Math.hypot(dx,dz)||0.01; ly=clamp(wrap(Math.atan2(dx,dz)-V.yaw),-1.15,1.15); lp=clamp(Math.atan2(V.look.y-(GROUND_Y+A.gy+0.98*S),Math.max(0.6,d-0.4*S)),-0.75,0.65); } else if(A.sp<1.6){ ly=g.x; lp=g.y; } }
    { const r=1-Math.exp(-dt*(V.mode==='follow'?5.5:11)); A.lookY+=(ly-A.lookY)*r; A.lookP+=(lp-A.lookP)*r; Q.hY=A.lookY+A.jerk; Q.nP-=A.lookP*0.35; Q.hP-=A.lookP*0.65; }
    // farok: rugózva követi a testet, örömében csóvál
    { const to=Q.wag*0.75*Math.sin(A.t*Q.wagF)-A.om*0.10; A.tv+=((to-A.ty)*150-A.tv*15)*dt; A.ty+=A.tv*dt; Q.tY=A.ty; Q.tP+=0.09*tr*w*Math.sin(PI2*2*ph)+0.13*kR*w*Math.sin(PI2*ph); if(Q.wag>0.3) Q.sw+=0.035*Math.sin(A.t*Q.wagF); }

    { const G=mobGround(V.x,V.z); A.gy+=clamp(G-A.gy,-4*dt,4*dt); }
    W.g.position.set(V.x,GROUND_Y+A.gy+(V.y||0),V.z); W.g.rotation.y=V.yaw; W.g.scale.setScalar(S); WOLFKIT.pose(W,Q,A.F);
    const b=A.blob, q=S*(1-0.25*Math.min(1,V.y||0)); b.position.set(V.x,GROUND_Y+mobGround(V.x,V.z)+0.025,V.z); b.rotation.y=V.yaw; b.scale.set(0.62*q,1,1.02*q); }

  // a pofa hegye a világban (vérhez, elemi szikrához, zihálás párájához)
  const mouth=(A,o)=>{ const h=A.W.B.head; h.updateWorldMatrix(true,false); return o.set(0,-0.045,0.33).applyMatrix4(h.matrixWorld); };
  const show=(A,on)=>{ A.W.g.visible=on; A.blob.visible=on; };
  return { make, animate, mouth, show };
})();
