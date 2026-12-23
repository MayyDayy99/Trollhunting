/* ===================== ÉLŐ PÁLYA =====================
   Ami a pályán magától mozog, és amit a játékos kiolvashat belőle:
     · lámpások: tájegységenként más színű fény; a következő hullám ösvényein VÖRÖSRE váltanak (LTAC.hot), a barlangszájban izzó szemek gyűlnek
     · hollók: romokon, falakon, lámpásokon ülnek, közeledő trollra felrebbennek (hátulról jövő támadás jele); hullám-kezdetkor csapat tör ki a fő
       barlangból, két hullám közt az elesettek helyére szállnak
     · békák a parton, ugró halak, hulló levelek és szirmok, lepkék a lámpások körül, forgó malomkerék, lobogó tábortűz
   Csak látvány és hang: a játékszabályt nem érinti, ezért co-opban is fut. Saját véletlen-sorozatot használ, hogy a játék sorsolásait ne tolja el.
   Minden állat a közös dísz-anyagból (decoMat) készül, példányosítva: nincs új shader, összesen 7 rajzolási hívás; ami nincs a képen, az nem kerül a készletbe. */
/* KIAD: LIFE */
const LIFE=(function(){
  let _s=31337; const R=(a,b)=>{ _s=(_s*1664525+1013904223)>>>0; return a+(b-a)*_s/4294967296; }, any=L=>L[(R(0,L.length))|0], HALF=MOBILE_INPUT?0.5:1;
  const M1=new THREE.Matrix4(), M2=new THREE.Matrix4(), MA=new THREE.Matrix4(), MH=new THREE.Matrix4(), MIR=new THREE.Matrix4().makeScale(-1,1,1), Q1=new THREE.Quaternion(), Q2=new THREE.Quaternion(), QF=new THREE.Quaternion();
  const V=new THREE.Vector3(), S=new THREE.Vector3(), E=new THREE.Euler(0,0,0,'YXZ'), C=new THREE.Color(), ZAX=new THREE.Vector3(0,0,1);
  const camD=(x,z)=>Math.hypot(x-camera.position.x,z-camera.position.z), low=()=>gfxTier==='low';
  const seen=(x,y,z,far)=>{ const d=camD(x,z); return d<far && RCULL.inView(x,y,z,1.1+d*0.06); };   // az előző kép látómezeje, ráhagyással

  /* ---- modellek ---- */
  // áramvonalas test: gyűrűk [z, y, fél szélesség, fél magasság] egymás után
  function loft(L,n){ const a0=L[0], a1=L[L.length-1], sg=Math.sign(a1[0]-a0[0]), P=[[a0[0]-sg*a0[2]*0.4,a0[1],0.0004,0.0004],...L,[a1[0]+sg*a1[2]*0.4,a1[1],0.0004,0.0004]], v=[], ix=[]; for(const p of P) for(let k=0;k<n;k++){ const a=k/n*6.2832; v.push(Math.cos(a)*p[2],p[1]+Math.sin(a)*p[3],p[0]); }
    for(let i=0;i<P.length-1;i++) for(let k=0;k<n;k++){ const a=i*n+k, b=i*n+(k+1)%n; ix.push(a,b,a+n, b,b+n,a+n); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
  const tris=(v,n)=>{ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); if(n) g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3)); else g.computeVertexNormals(); return g; };
  // tollak: tőtől (x,z) az a szögben (0 = +x, 90° = -z), lekerekített véggel; soronként kicsit más dőlésű normállal, hogy a fény elválassza őket
  function feathers(L){ const v=[], n=[]; for(const [x,z,a,l,w,y,w0] of L){ const ux=Math.cos(a), uz=-Math.sin(a), px=-uz, pz=ux, e=l*0.88, b=w0||w*0.55, k=v.length;
      const p=(t,s,h)=>v.push(x+ux*t+px*s,y+(h||0),z+uz*t+pz*s); p(0,-b); p(0,b); p(e,w); p(0,-b); p(e,w); p(e,-w); p(e,-w); p(e,w); p(l,w*0.2);
      for(let i=k;i<v.length;i+=3) n.push(px*0.30,1,pz*0.30); } return tris(v,n); }
  const D2=Math.PI/180, blk=(r,g,b,m)=>(x,y,z)=>{ const k=m*(0.75+0.5*vnoise3(x*31,y*31,z*31)); return [r*k,g*k,b*k]; };
  const inst=(geo,N,bloom)=>{ const im=new THREE.InstancedMesh(geo,decoMat,N); im.frustumCulled=false; im.castShadow=false; im.receiveShadow=false; if(!bloom) im.layers.set(NOBLOOM_LAYER); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    M1.makeScale(0,0,0); for(let i=0;i<N;i++){ im.setMatrixAt(i,M1); im.setColorAt(i,C.setHex(0xffffff)); } im.count=0; scene.add(im); return im; };
  const flush=(im,n)=>{ if(n||im.count) im.instanceMatrix.needsUpdate=true; im.count=n; };

  // HOLLÓ: test (csőr, farok, láb), szárny-kar és evezőtollas szárnyvég külön, hogy a csapás a csuklóban is hajoljon
  const RB=(function(){ const bodyC=(x,y,z)=>{ const k=0.70+0.6*clamp(y*6+0.3,0,1), f=0.85+0.3*vnoise3(x*40,y*40,z*22); return [0.040*k*f,0.049*k*f,0.076*k*f]; }, dark=0x0c0d11, L=[
      {geo:loft([[-0.215,-0.002,0.020,0.016],[-0.17,0,0.045,0.036],[-0.10,0,0.070,0.064],[-0.01,0.004,0.087,0.085],[0.07,0.020,0.082,0.083],[0.13,0.050,0.062,0.064],[0.175,0.080,0.052,0.053],[0.215,0.098,0.052,0.051],[0.255,0.100,0.042,0.040],[0.284,0.096,0.024,0.024]],12),c:bodyC},
      {geo:loft([[0.270,0.096,0.022,0.023],[0.31,0.094,0.016,0.019],[0.35,0.087,0.009,0.011],[0.378,0.076,0.002,0.003]],8),c:dark},
      {geo:feathers([[0,-0.15,90*D2,0.27,0.022,-0.004],[0.016,-0.15,84*D2,0.255,0.020,-0.006],[-0.016,-0.15,96*D2,0.255,0.020,-0.006],[0.030,-0.15,77*D2,0.23,0.019,-0.009],[-0.030,-0.15,103*D2,0.23,0.019,-0.009]]),c:blk(0.030,0.036,0.054,1)}];
    for(const s of [-1,1]){ L.push({geo:taperTube([V3(s*0.036,-0.055,0.005),V3(s*0.040,-0.105,-0.008),V3(s*0.041,-0.158,0.012)],t=>0.016-0.008*t,4,6),c:dark}); for(const [a,l] of [[-0.45,0.05],[0,0.058],[0.45,0.05],[3.14,0.034]]) L.push({geo:new THREE.BoxGeometry(0.009,0.008,l),x:s*0.041+Math.sin(a)*l*0.5,y:-0.158,z:0.012+Math.cos(a)*l*0.5,ry:a,c:dark});
      L.push({geo:new THREE.SphereGeometry(0.0085,8,6),x:s*0.0465,y:0.112,z:0.233,c:0xb4c4f0,glow:0.9,tint:1}); }
    return decoGeo(L); })();
  const wingC=(a,b)=>(x,y,z)=>{ const k=(z>-0.03?1.25:0.75+0.35*vnoise3(x*60,1,z*9)); return [0.030*k*a,0.037*k*a,0.058*k*b]; };
  const RA=decoGeo([{geo:feathers([0,1,2,3,4,5,6].map(i=>[0.012+0.036*i,0.015,(93-i*2.5)*D2,0.175-0.003*i,0.024,-0.0015*i])),c:wingC(0.9,0.9)},{geo:feathers([0,1,2,3,4].map(i=>[0.010+0.052*i,0.045,(92-i*2)*D2,0.088,0.032,0.007,0.03])),c:wingC(1.25,1.35)},{geo:taperTube([V3(0,0,0.030),V3(0.13,0.006,0.052),V3(0.245,0,0.046)],t=>0.019-0.007*t,5,6),c:blk(0.036,0.044,0.068,1)}]);
  const RH=decoGeo([{geo:feathers([0,1,2,3,4,5].map(i=>[0.055-0.010*i,0.040-0.011*i,(4+i*15)*D2,0.300-0.021*i,0.0185,-0.002*i,0.012])),c:wingC(0.8,0.8)},{geo:feathers([0,1,2].map(i=>[0.0+0.03*i,0.045,(62-i*16)*D2,0.10,0.030,0.006,0.026])),c:wingC(1.2,1.3)},{geo:taperTube([V3(0,0,0.046),V3(0.07,0.003,0.048),V3(0.15,0,0.036)],t=>0.012-0.007*t,4,6),c:blk(0.036,0.044,0.068,1)}]);
  { const X=new THREE.Vector3(0.12,-0.10,-0.985).normalize(), Z=new THREE.Vector3().crossVectors(X,V.set(0.90,0.43,0)).normalize(), Y=new THREE.Vector3().crossVectors(Z,X); QF.setFromRotationMatrix(M1.makeBasis(X,Y,Z)); }   // összecsukott szárny: hátrafelé, a test oldalára simulva
  const NB=Math.round(14*HALF), NF=Math.round(16*HALF), birdB=inst(RB,NB+NF), birdA=inst(RA,(NB+NF)*2), birdH=inst(RH,(NB+NF)*2);

  // HAL és BÉKA
  const FG=decoGeo([{geo:loft([[-0.155,0,0.005,0.026],[-0.10,0,0.013,0.030],[-0.02,0,0.028,0.052],[0.06,0.002,0.030,0.056],[0.125,0.002,0.022,0.040],[0.168,-0.002,0.007,0.013]],10),c:(x,y)=>{ const k=clamp(0.5-y*11,0,1); return [0.10+0.55*k,0.22+0.50*k,0.27+0.50*k]; },glow:0.10},
    {geo:tris([0,0.022,-0.145, 0,0.090,-0.250, 0,0.004,-0.205, 0,-0.022,-0.145, 0,0.022,-0.145, 0,0.004,-0.205, 0,-0.022,-0.145, 0,0.004,-0.205, 0,-0.080,-0.245]),c:0x3f7f86,glow:0.08},{geo:tris([0,0.050,0.05, 0,0.100,-0.035, 0,0.044,-0.07]),c:0x3f7f86,glow:0.08},
    {geo:new THREE.SphereGeometry(0.009,6,5),x:0.021,y:0.012,z:0.128,c:0x08090a},{geo:new THREE.SphereGeometry(0.009,6,5),x:-0.021,y:0.012,z:0.128,c:0x08090a}]);
  const BG=(function(){ const skin=(x,y,z)=>{ const u=clamp((y-0.030)*28,0,1), m=vnoise3(x*46,y*46,z*46)>0.60?0.50:1; return u>0.35?[0.17*m,0.40*m,0.08*m]:[0.52,0.55,0.30]; }, leg=(x,y,z)=>{ const m=vnoise3(x*40,y*40,z*40)>0.58?0.55:1; return [0.15*m,0.35*m,0.07*m]; };
    const L=[{geo:loft([[-0.105,0.034,0.016,0.012],[-0.070,0.046,0.050,0.038],[-0.010,0.058,0.069,0.050],[0.045,0.064,0.066,0.046],[0.085,0.060,0.049,0.033],[0.112,0.053,0.022,0.016]],16),c:skin,tint:0.8},{geo:taperTube([V3(-0.052,0.052,0.076),V3(-0.030,0.050,0.108),V3(0,0.050,0.120),V3(0.030,0.050,0.108),V3(0.052,0.052,0.076)],t=>0.0032,10,5),c:0x10200a}];
    for(const s of [-1,1]) L.push({geo:new THREE.SphereGeometry(0.0175,12,9),x:s*0.036,y:0.103,z:0.056,c:0xc88a18,glow:0.35},{geo:new THREE.SphereGeometry(0.0175,8,6),x:s*0.0440,y:0.104,z:0.0615,ry:s*0.75,sx:0.74,sy:0.42,sz:0.58,c:0x030303},
        {geo:taperTube([V3(s*0.034,0.052,-0.078),V3(s*0.074,0.060,-0.048),V3(s*0.096,0.050,0.012)],t=>0.026-0.011*t,7,9),c:leg,tint:0.8},{geo:taperTube([V3(s*0.097,0.050,0.014),V3(s*0.100,0.030,-0.030),V3(s*0.088,0.012,-0.080)],t=>0.014-0.005*t,6,8),c:leg,tint:0.8},{geo:taperTube([V3(s*0.087,0.010,-0.084),V3(s*0.104,0.007,-0.040),V3(s*0.122,0.004,0.010)],t=>0.009+0.006*t,5,7),sy:0.6,c:leg,tint:0.8},
        {geo:taperTube([V3(s*0.044,0.052,0.046),V3(s*0.074,0.038,0.044),V3(s*0.070,0.006,0.074)],t=>0.017-0.007*t,6,8),c:leg,tint:0.8},{geo:new THREE.SphereGeometry(0.017,9,6),x:s*0.071,y:0.005,z:0.082,sy:0.30,sz:1.25,c:leg,tint:0.8});
    return decoGeo(L); })();
  const NFI=3, NFR=Math.round(9*HALF)+1, fishIM=inst(FG,NFI), frogIM=inst(BG,NFR); for(let i=0;i<NFR;i++) frogIM.setColorAt(i,C.setHex(any([0xffffff,0xd8ff9c,0xffd88c,0xb8f0c8])));

  // SZEMPÁR a barlangok sötétjében: ferde mandula, függőleges pupilla
  const EG=decoGeo([-1,1].reduce((L,s)=>L.concat([{geo:new THREE.SphereGeometry(0.1,14,8),x:s*0.17,sx:1.25,sy:0.60,sz:0.30,rz:s*0.38,c:0xffffff,glow:2.4,tint:1},{geo:new THREE.SphereGeometry(0.1,8,6),x:s*0.155,y:-0.004,z:0.026,sx:0.20,sy:0.56,sz:0.12,c:0x000000}]),[]));
  const NE=3, eyeIM=inst(EG,CAVES.length*NE,true);
  // LEVÉL / SZIROM / LEPKE: egyetlen kis lap
  const LG=decoGeo([{geo:(function(){ const P=[[0,-0.10],[0.042,-0.045],[0.055,0.02],[0.032,0.075],[0,0.11],[-0.032,0.075],[-0.055,0.02],[-0.042,-0.045]], v=[]; for(let i=0;i<P.length;i++){ const a=P[i], b=P[(i+1)%P.length]; v.push(0,0.012,0, b[0],0,b[1], a[0],0,a[1]); } return tris(v); })(),c:0xffffff,tint:1,glow:0.09}]);
  const NL=Math.round(64*HALF), NM=6, leafIM=inst(LG,NL+NM);

  /* ---- FÉNYEK: lámpások, kristályok, malomablak, világító gombák, óriásgombák, barlangszájak. A legközelebbi néhány kap valódi (halasztott) fényt, ---- */
  /* ---- lágy be- és kiúsztatással, hogy mozgás közben egyik se "pattanjon" be                                                                    ---- */
  const LC={n:0x8fbcff,e:0xffc46a,s:0xffb040,w:0xc08cff,k:0xffc46a}, HOT=new THREE.Color(0xff1c08), HOTG=new THREE.Color(0xff1404).convertSRGBToLinear(), AL=[];   // HOT: a fény színe, HOTG: az izzó üvegé (lineáris)
  const lamps=LEVEL.lamps.map((q,i)=>{ const d=LEVEL.district(q.x,q.z); let k='k', b=0.42; for(const c of ['n','e','s','w']) if(d[c]*d.k>b){ b=d[c]*d.k; k=c; } const o={x:q.lx,y:GROUND_Y+1.9,z:q.lz,i,li:q.li,h:0,on:false,ph:R(0,6.28),base:new THREE.Color(LC[k]),col:new THREE.Color(LC[k]),glass:new THREE.Color(LC[k]).convertSRGBToLinear(),int:0.95,r:6.6,w:0}; AL.push(o); return o; });
  for(const q of PROPS.crystals) AL.push({x:q.x,y:GROUND_Y+0.9*q.s,z:q.z,col:new THREE.Color(0x5a9cff),int:0.75,r:3.2+2.0*q.s,ph:R(0,6.28),w:0,slow:true});
  for(const q of PROPS.windows) AL.push({x:q.x,y:GROUND_Y+q.y,z:q.z,col:new THREE.Color(0xffa848),int:0.85,r:5.2,ph:R(0,6.28),w:0});
  for(const q of GLOWSHROOMS) AL.push({x:q.x,y:GROUND_Y+q.y+0.25,z:q.z,col:new THREE.Color(q.v?0x9a5cff:0x34b0ff),int:0.6,r:3.4,ph:R(0,6.28),w:0,slow:true});
  for(const g of LEVEL.giants) AL.push({x:g[0],y:GROUND_Y+g[2]*0.72,z:g[1],col:new THREE.Color(0xb070ff),int:0.6,r:2+g[2]*1.0,ph:R(0,6.28),w:0,slow:true});
  const caves=CAVES.map((c,i)=>{ const o={x:Math.cos(c.ang)*50.4,y:GROUND_Y+1.5,z:Math.sin(c.ang)*50.4,ang:c.ang,li:i,h:0,col:new THREE.Color(0xff2a0c),int:1.5,r:8.5,ph:R(0,6.28),w:0,slow:true}; AL.push(o); return o; });
  const best=[];
  function lights(dt,t){ const K=low()?3:(gfxTier==='medium'?4:7); best.length=0;
    for(const l of lamps){ const h=running?LTAC.hot(l.li):0; l.h+=clamp(h-l.h,-dt*1.2,dt*1.6); if(h>0&&!l.on){ l.on=true; if(camD(l.x,l.z)<46){ VFX.flare(l.x,l.y,l.z,0xff4a18,1.5,0.55); VFX.spray(l.x,l.y,l.z,7,[0xffa050,0xff5a20],2.4,{up:0.6,life:0.55,grav:4,w:0.016,len:0.05}); } } else if(h<=0) l.on=false;
      const f=0.88+0.08*Math.sin(t*9.7+l.ph)+0.05*Math.sin(t*21.3+l.ph*2.3), p=lerp(f,0.78+0.32*Math.sin(t*5.2),l.h); l.f=p; l.col.copy(l.base).lerp(HOT,l.h); PROPS.lampIM.setColorAt(l.i,C.copy(l.glass).lerp(HOTG,l.h).multiplyScalar(p*0.62)); }
    PROPS.lampIM.instanceColor.needsUpdate=true;
    for(const c of caves){ const h=running?LTAC.hot(c.li):0; c.h+=clamp(h-c.h,-dt*0.8,dt*0.8); }
    for(const a of AL){ const d=Math.hypot(a.x-camera.position.x,a.y-camera.position.y,a.z-camera.position.z), i=a.int*(a.ang!=null?a.h:1)*(1+0.5*(a.h||0)); a.c=d<(a.ang!=null?60:36)?i:0; a.sc=a.c>0.01?i*a.r/(6+d):0; a.top=false;
      if(a.sc>0){ let k=best.length; if(k<K) best.push(a); else if(best[K-1].sc<a.sc) k=K-1; else continue; while(k>0&&best[k-1].sc<a.sc){ best[k]=best[k-1]; k--; } best[k]=a; } }
    for(const a of best) a.top=true;
    for(const a of AL){ a.w=clamp(a.w+(a.top?dt*2.2:-dt*2.2),0,1); if(a.w>0.01) LIT.frame(a.x,a.y,a.z,a.col,(a.c||a.int*0.2)*a.w*(a.f||(a.slow?0.85+0.15*Math.sin(t*1.1+a.ph):0.9+0.1*Math.sin(t*8+a.ph))),a.r); } }

  /* ---- TÁBORTŰZ, MALOM ---- */
  const fires=PROPS.fires.map(f=>({x:f.x,y:GROUND_Y+f.y,z:f.z,s:f.s,a:{},b:{},emb:0,smo:0})); let drop=0, rip=0, creak=2;
  function camp(dt,t){ for(const f of fires){ const d=camD(f.x,f.z), k=0.86+0.14*Math.sin(t*7.3)*Math.sin(t*3.1+1); if(d>62) continue;
      VFX.hold(f.a,f.x,f.y,f.z,0.92*f.s*0.5,0.95*f.s*k,VFX.PAL.fire,0.95); VFX.hold(f.b,f.x+0.16*Math.sin(t*2.1),f.y,f.z+0.14*Math.cos(t*1.7),0.60*f.s*0.5,1.28*f.s*(1.86-k)*0.8,VFX.PAL.fire,0.75);
      LIT.frame(f.x,f.y+1.3,f.z,0xff9a48,1.35*k,11.5);
      f.emb-=dt; if(f.emb<=0 && !low()){ f.emb=R(0.05,0.16); RP.spawn(f.x+R(-0.35,0.35),f.y+R(0.3,0.8),f.z+R(-0.35,0.35),R(-0.35,0.35),R(1.1,2.9),R(-0.35,0.35),R(0,1)<0.5?0xffb347:0xff7a3d,R(0.08,0.16),0.01,R(1.0,2.2),-0.25,0.4,0.9); }
      f.smo-=dt; if(f.smo<=0){ f.smo=low()?0.9:0.42; SMK.spawn(f.x+R(-0.2,0.2),f.y+1.9,f.z+R(-0.2,0.2),R(-0.1,0.25),R(0.7,1.1),R(-0.1,0.15),0x4a4c58,0.7,3.4,4.2,-0.05,0.15,0.20); } } }
  function mill(dt,t){ const W=PROPS.wheel; if(!W) return; W.rotation.z-=dt*(0.52+0.05*Math.sin(t*0.9)); const x=W.position.x, z=W.position.z, d=camD(x,z); if(d>34) return;
    drop-=dt; if(drop<=0 && !low()){ drop=0.09; const a=R(2.3,3.7); VFX.spray(x+Math.cos(a)*1.75,W.position.y+Math.sin(a)*1.75,z+R(-0.35,0.35),1,[0xcfe6ff,0x9fc4e6],0.5,{up:-0.4,life:0.6,grav:9,w:0.018,len:0.05}); }   // a felszálló oldalon csöpög
    rip-=dt; if(rip<=0){ rip=0.85; WATER.ripple(x-1.2,z+R(-0.3,0.3),0.55); if(!low()) VFX.spray(x-1.0,GROUND_Y+0.12,z,3,[0xcfe6ff,0x8fb8d8],1.2,{up:0.7,life:0.35,grav:9,w:0.016,len:0.025}); }
    creak-=dt; if(creak<=0){ creak=R(2.4,4.6); if(running) AUD.creak(clamp(1-d/20,0,1)); } }

  /* ---- HOLLÓK ---- */
  // ülőhelyek [x, z, magasság]; a magasságok a kész modelleken mértek
  const PERCH=[[-8.12,-35.24,5.32],[-6.26,-36.46,5.32],[-4.13,-37.03,3.26],[-1.74,-36.61,4.73],[1.25,-33.38,2.85],[9.4,-34,5.25],[41.6,7.4,4.24],[44.8,7.4,4.24],[-4.8,34,2.66],[-15.3,31,2.66],[-17,39.94,3.64],[-12.55,43.27,3.17],[-6.85,41.83,3.47],
    [11.2,1.4,1.03],[-3.5,14.8,1.02],[-9.55,-6.11,1.02],[-4.4,-10.9,1.03],[6.25,-9.49,1.02],[-16.27,-14.4,4.35],[-14.95,-13.6,3.40],[2.93,-19.95,4.35],[2.33,-18.5,3.42],[11.8,7.95,2.68],[-15.6,6.35,2.95],[-13.4,9.25,2.95]]
    .concat(LEVEL.lamps.map(q=>[q.x,q.z,2.25])).map(p=>({x:p[0],z:p[1],y:GROUND_Y+p[2],by:null})), FEET=0.158;
  const birds=[], flock=[], dead=[]; let deadI=0, cawT=6, curPlan=null;
  const START=[0,3,5,6,8,11,13,14,16,18,20,23,25,31]; for(let i=0;i<NB;i++){ const p=PERCH[START[i%START.length]], b={st:0,p,x:p.x,y:0,z:p.z,yaw:R(-3,3),ty:0,pit:-0.28,rol:0,open:0,ph:R(0,6),s:R(0.98,1.16),t:0,T:1,look:R(0,3),go:R(14,60),peck:0,A:[0,0,0,0,0,0,0,0,0,0,0,0]}; b.y=p.y+FEET*b.s; b.ty=b.yaw; p.by=b; birds.push(b); }
  for(let i=0;i<NF;i++) flock.push({st:2,x:0,y:0,z:0,yaw:0,pit:0,rol:0,open:1,ph:R(0,6),s:R(1.25,1.6),t:0,T:1,A:[0,0,0,0,0,0,0,0,0,0,0,0]});
  // repülés: harmadfokú ív (elrugaszkodás – emelkedés – ráereszkedés), végén pontosan az ülőhelyen
  function launch(b,x,y,z,o){ o=o||{}; const dx=x-b.x, dy=y-b.y, dz=z-b.z, d=Math.hypot(dx,dz)||1, up=o.up!=null?o.up:clamp(2+d*0.20,2.4,8), side=o.side!=null?o.side:R(-0.22,0.22)*d, sx=-dz/d*side, sz=dx/d*side, A=b.A;
    A[0]=b.x; A[1]=b.y; A[2]=b.z; A[3]=b.x+dx*0.22+sx; A[4]=b.y+Math.max(0,dy)*0.5+up; A[5]=b.z+dz*0.22+sz; A[6]=x-dx*0.26+sx*0.8; A[7]=y+up*0.55; A[8]=z-dz*0.26+sz*0.8; A[9]=x; A[10]=y; A[11]=z;
    b.st=1; b.t=-(o.delay||0); b.T=(Math.hypot(d,dy)*1.12+up*0.8)/(o.v||8.4); }
  function safe(p,far){ const P=player.pos; if(Math.hypot(p.x-P.x,p.z-P.z)<far) return false; for(const m of monsters) if(m.alive && Math.hypot(m.g.position.x-p.x,m.g.position.z-p.z)<7) return false; return true; }
  function flee(b){ let q=null; for(let k=0;k<24&&!q;k++){ const p=any(PERCH); if(!p.by && Math.hypot(p.x-b.x,p.z-b.z)>9 && Math.hypot(p.x-b.x,p.z-b.z)<46 && safe(p,11)) q=p; } if(!q) return false;
    if(b.p&&b.p.by===b) b.p.by=null; b.p=q; q.by=b; launch(b,q.x,q.y+FEET*b.s,q.z); b.go=R(22,70); return true; }
  function land(b,x,z){ if(b.p&&b.p.by===b) b.p.by=null; b.p={x,z,y:GROUND_Y+mobGround(x,z),by:b,gnd:true}; launch(b,x,b.p.y+FEET*b.s,z,{up:3.5}); b.go=R(9,24); }
  function threat(b){ const P=player.pos; if(Math.hypot(P.x-b.x,P.z-b.z)<(b.p.gnd?5.6:4.6) && Math.abs(P.y-b.y)<4) return true; for(const m of monsters){ if(!m.alive) continue; const q=m.g.position; if(Math.abs(q.x-b.x)<5.2 && Math.abs(q.z-b.z)<5.2 && b.y-q.y<4.6) return true; } return false; }
  function draw(b,n){ E.set(b.pit,b.yaw,b.rol); Q1.setFromEuler(E); M1.compose(V.set(b.x,b.y,b.z),Q1,S.setScalar(b.s)); birdB.setMatrixAt(n,M1);
    const o=b.open, fl=b.flap||0, hd=b.hand||0; for(let s=0;s<2;s++){ Q1.setFromAxisAngle(ZAX,fl); Q2.copy(QF).slerp(Q1,o); M2.compose(V.set(lerp(0.080,0.050,o),lerp(-0.012,0.040,o),lerp(0.085,0.035,o)),Q2,S.set(lerp(0.92,1,o),1,lerp(0.56,1,o))); if(s) MA.multiplyMatrices(M1,MIR).multiply(M2); else MA.multiplyMatrices(M1,M2); birdA.setMatrixAt(n*2+s,MA);
      Q1.setFromAxisAngle(ZAX,hd*o); M2.compose(V.set(0.240,0,0),Q1,S.set(lerp(0.62,1,o),1,lerp(0.85,1,o))); MH.multiplyMatrices(MA,M2); birdH.setMatrixAt(n*2+s,MH); } }
  function fly(b,dt){ b.t+=dt; if(b.t<0) return true; const u=Math.min(1,b.t/b.T), e=u<0.5?lerp(u,2*u*u,0.45):lerp(u,1-2*(1-u)*(1-u),0.45), i=1-e, A=b.A, c0=i*i*i, c1=3*i*i*e, c2=3*i*e*e, c3=e*e*e, d0=3*i*i, d1=6*i*e, d2=3*e*e;
    b.x=c0*A[0]+c1*A[3]+c2*A[6]+c3*A[9]; b.y=c0*A[1]+c1*A[4]+c2*A[7]+c3*A[10]; b.z=c0*A[2]+c1*A[5]+c2*A[8]+c3*A[11];
    const vx=d0*(A[3]-A[0])+d1*(A[6]-A[3])+d2*(A[9]-A[6]), vy=d0*(A[4]-A[1])+d1*(A[7]-A[4])+d2*(A[10]-A[7]), vz=d0*(A[5]-A[2])+d1*(A[8]-A[5])+d2*(A[11]-A[8]), h=Math.hypot(vx,vz)||1, climb=vy/Math.hypot(h,vy);
    let dy=Math.atan2(vx,vz)-b.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy)); const y=clamp(dy,-dt*7,dt*7); b.yaw+=y; b.rol=lerp(b.rol,clamp(-y/Math.max(dt,0.004)*0.45,-0.8,0.8),1-Math.exp(-dt*6));
    const ld=clamp((u-0.84)/0.16,0,1)*(b.st===1?1:0), tk=clamp(1-u*b.T/0.5,0,1); b.pit=lerp(b.pit,-clamp(climb*0.75,-0.55,0.75)-0.65*ld,1-Math.exp(-dt*9)); b.open=clamp(b.open+dt*7,0,1);
    const hard=clamp(climb*1.6+0.35+ld*0.9+tk*0.7,0.10,1); b.ph+=dt*6.283*lerp(2.6,5.6,Math.max(hard,ld)); const s=Math.sin(b.ph), am=0.16+0.62*hard; b.flap=0.14+0.10*(1-hard)+am*s; b.hand=-0.10+am*0.75*Math.sin(b.ph-1.0)-(s<0?0.10:0.0);
    return u<1; }
  function sit(b,dt,t){ b.open=clamp(b.open-dt*5,0,1); b.flap=0.5; b.hand=0; b.rol=lerp(b.rol,0,1-Math.exp(-dt*10)); b.look-=dt; if(b.look<=0){ b.look=R(0.7,3.4); b.ty=b.yaw+R(-1.1,1.1); if(b.p.gnd&&R(0,1)<0.7) b.peck=R(0.7,1.6); }
    b.yaw+=clamp(b.ty-b.yaw,-dt*6,dt*6); let pit=-0.30+0.04*Math.sin(t*1.7+b.ph); if(b.peck>0){ b.peck-=dt; pit=0.15+0.55*Math.max(0,Math.sin(b.peck*11)); } if(b.caw>0){ b.caw-=dt; pit=-0.05-0.28*Math.abs(Math.sin(b.caw*9.5)); } b.pit=lerp(b.pit,pit,1-Math.exp(-dt*14)); b.y=b.p.y+FEET*b.s; b.x=b.p.x; b.z=b.p.z; }
  // hullám-kezdet: a jelzett barlangokból csapat tör ki és a fejek fölött a túloldali erdő fölé húz
  function omen(P){ let k=0, n=0; const go=(li,c)=>{ const a=CAVES[li].ang, ca=Math.cos(a), sa=Math.sin(a); for(let i=0;i<c&&k<flock.length;i++,k++){ const b=flock[k], o=R(-1.4,1.4), sd=R(-14,14); b.x=ca*51-sa*o; b.y=GROUND_Y+R(1.5,3.4); b.z=sa*51+ca*o; b.yaw=Math.atan2(-ca,-sa); b.st=2; const A=b.A;
        A[0]=b.x; A[1]=b.y; A[2]=b.z; A[3]=ca*24-sa*o*3; A[4]=GROUND_Y+R(4,7.5); A[5]=sa*24+ca*o*3; A[6]=-ca*4-sa*sd; A[7]=GROUND_Y+R(9,15); A[8]=-sa*4+ca*sd; A[9]=-ca*84-sa*sd*2.2; A[10]=GROUND_Y+R(24,34); A[11]=-sa*84+ca*sd*2.2; b.st=3; b.t=-i*0.09-R(0,0.06); b.T=R(7.6,9.6); b.pit=0; b.rol=0; b.open=1; n++; } };
    go(P.main,Math.ceil(NF*0.62)); for(const li of P.lanes) if(li!==P.main) go(li,3); if(n){ const c=CAVES[P.main], q=clamp(1.15-camD(c.x,c.z)/75,0.25,1); AUD.flap(q); AUD.caw(q); } }
  function ravens(dt,t){ let n=0; const P=running?LTAC.cur:null; if(P!==curPlan){ curPlan=P; if(P&&toSpawn>0) omen(P); }
    if(running && (coop?toSpawn<=0&&!aliveCount:intermission>0) && deadI>0){ for(const b of birds){ if(b.st!==0||b.p.gnd||deadI<=0||R(0,1)>dt*2.5) continue; const q=dead[--deadI]; if(q && safe({x:q[0],z:q[1]},7) && !LEVEL.water(q[0],q[1])) land(b,q[0]+R(-0.6,0.6),q[1]+R(-0.6,0.6)); } }   // két hullám közt a hollók az elesettekre szállnak
    let air=0; for(const b of birds) if(b.st===1) air++;
    cawT-=dt; if(cawT<=0){ cawT=R(7,18); const b=any(birds), d=camD(b.x,b.z); if(b.st===0&&d<40){ b.caw=0.66; if(running) AUD.caw(clamp(0.8-d/50,0,1)); } }
    for(const b of birds){ if(b.st===1){ if(!fly(b,dt)){ b.st=0; b.ty=b.yaw; b.look=R(0.4,1.4); } }
      else { sit(b,dt,t); b.go-=dt; const T=threat(b); if(T||(b.go<=0&&air<3)){ if(flee(b)){ air++; if(T){ const k=clamp(1-camD(b.x,b.z)/26,0,1); if(running&&k>0.03){ AUD.flap(k*0.9); if(R(0,1)<0.45) AUD.caw(k*0.8); } if(k>0.15&&!low()) for(let i=0;i<2;i++) VFX.debris(b.x,b.y,b.z,1,0x14161e,1.2,{up:0.5,life:1.1,grav:2.2,w:0.03}); } } else b.go=R(3,8); } }
      if(seen(b.x,b.y,b.z,85)){ draw(b,n); birdB.setColorAt(n++,C.setHex(0xffffff)); } }
    for(const b of flock) if(b.st===3){ if(!fly(b,dt)) b.st=2; else if(b.t>=0){ if(seen(b.x,b.y,b.z,110)){ draw(b,n); birdB.setColorAt(n++,C.copy(HOTG).multiplyScalar(2.2)); } if(b.t<4 && !low() && R(0,1)<dt*20) RP.spawn(b.x+R(-0.2,0.2),b.y+R(-0.1,0.1),b.z+R(-0.2,0.2),R(-0.3,0.3),R(-0.2,0.5),R(-0.3,0.3),0xff4416,R(0.12,0.24),0.01,R(0.7,1.5),0.25,0.6,0.9); } }
    birdB.instanceColor.needsUpdate=true; flush(birdB,n); flush(birdA,n*2); flush(birdH,n*2); }
  function startle(x,z,r){ for(const b of birds) if(b.st===0 && Math.hypot(b.x-x,b.z-z)<r && Math.abs(b.y)<9) if(flee(b)&&running){ const k=clamp(1-camD(b.x,b.z)/30,0,1); if(k>0.05) AUD.flap(k*0.8); }
    for(const f of frogs) if(f.st===0 && Math.hypot(f.x-x,f.z-z)<r*0.6) hop(f); }
  function died(x,z){ dead[deadI++%14]=[x,z]; if(deadI>14) deadI=14; }

  /* ---- BÉKÁK a parton: veszélyre a vízbe ugranak, később máshol bújnak elő ---- */
  const SPOT=[]; { const P=LEVEL.riverPts; for(let k=0;k<400&&SPOT.length<34;k++){ const i=1+((R(0,1)*R(0.55,1)<0.33?R(0,P.length-2):R(P.length*0.5,P.length-3))|0), a=P[i-1], b=P[i+1]||P[i], p=P[i], l=Math.hypot(b[0]-a[0],b[1]-a[1])||1, s=R(0,1)<0.5?-1:1, w=p[2]+R(0.25,0.6), x=p[0]-(b[1]-a[1])/l*w*s, z=p[1]+(b[0]-a[0])/l*w*s;
      if(LEVEL.path(x,z)>0.2 || LEVEL.water(x,z) || SPOT.some(q=>Math.hypot(q.x-x,q.z-z)<2.2) || SOLIDS.some(c=>c.r!=null&&Math.hypot(c.x-x,c.z-z)<c.r+0.25)) continue; SPOT.push({x,z,cx:p[0],cz:p[1]}); } }
  const frogs=[]; for(let i=0;i<NFR&&SPOT.length;i++){ const q=SPOT[(i*3)%SPOT.length]; frogs.push({st:0,q,x:q.x,y:GROUND_Y,z:q.z,yaw:R(-3,3),pit:0,sq:1,t:R(1,9),s:R(1.25,1.8),A:null}); }
  function hop(f){ const dx=f.q.cx-f.x, dz=f.q.cz-f.z, d=Math.hypot(dx,dz)||1, l=Math.min(d,R(0.8,1.15)); f.A=[f.x,f.z,f.x+dx/d*l,f.z+dz/d*l]; f.st=1; f.t=0; f.yaw=Math.atan2(dx,dz); }
  function frogsUp(dt,t){ let n=0; for(const f of frogs){ const d=camD(f.x,f.z);
      if(f.st===2){ f.t-=dt; if(f.t<=0){ const q=any(SPOT), e=camD(q.x,q.z); if(e>8 && !frogs.some(o=>o!==f&&o.q===q)){ f.q=q; f.x=q.x; f.z=q.z; f.y=GROUND_Y; f.yaw=R(-3,3); f.st=0; f.t=R(2,9); f.pit=0; } else f.t=1; } continue; }
      if(d>48) continue;
      if(f.st===0){ f.t-=dt; f.pit=-0.10; f.sq=1+0.03*Math.sin(t*5+f.x); if(f.t<=0){ if(f.cr>0){ f.cr-=dt; f.sq=1+0.16*Math.abs(Math.sin(f.cr*14)); if(f.cr<=0) f.t=R(5,16); } else { f.cr=0.5; if(running&&d<26) AUD.croak(clamp(0.7-d/36,0,1)); } }
        let T=Math.hypot(player.pos.x-f.x,player.pos.z-f.z)<2.7&&player.feet<1.5; if(!T) for(const m of monsters) if(m.alive && Math.abs(m.g.position.x-f.x)<2.3 && Math.abs(m.g.position.z-f.z)<2.3){ T=true; break; } if(T) hop(f); }
      else { f.t+=dt; const u=Math.min(1,f.t/0.40); f.x=lerp(f.A[0],f.A[2],u); f.z=lerp(f.A[1],f.A[3],u); f.y=GROUND_Y+1.5*u*(1-u); f.pit=-0.75+1.5*u; f.sq=1.12-0.25*Math.sin(u*3.14); if(u>=1){ f.y=GROUND_Y; if(LEVEL.water(f.x,f.z)||Math.hypot(f.q.cx-f.x,f.q.cz-f.z)<0.2){ WATER.ripple(f.x,f.z,0.8); if(d<34) VFX.spray(f.x,GROUND_Y+0.08,f.z,6,[0xcfe6ff,0x8fb8d8],1.7,{up:1,life:0.4,grav:9,w:0.018,len:0.03}); if(running) AUD.plop(clamp(0.8-d/24,0,1)); f.st=2; f.t=R(9,20); continue; } hop(f); } }
      if(!seen(f.x,f.y,f.z,32)) continue;
      E.set(f.pit,f.yaw,0); M1.compose(V.set(f.x,f.y,f.z),Q1.setFromEuler(E),S.set(f.s*(2-f.sq),f.s*f.sq,f.s)); frogIM.setMatrixAt(n++,M1); }
    flush(frogIM,n); }

  /* ---- HALAK: a patak széles részein és a tóban kiugranak ---- */
  const DEEP=LEVEL.riverPts.filter(p=>p[2]>1.95&&Math.hypot(p[0],p[1])<52), fish=[]; for(let i=0;i<NFI;i++) fish.push({st:0,x:0,y:0,z:0,ux:0,uz:0,t:0,T:1,h:1,l:1,s:1}); let nextFish=4;
  function fishUp(dt){ let n=0; nextFish-=dt; if(nextFish<=0){ nextFish=R(2.2,6.5); const f=fish.find(q=>!q.st); let q=null; for(let k=0;k<12&&!q;k++){ const p=any(DEEP), d=camD(p[0],p[1]); if(d>4.5&&d<30&&LEVEL.path(p[0],p[1])<0.3) q=p; }
      if(f&&q){ const a=R(0,6.283), w=q[2]*0.45; f.st=1; f.t=0; f.l=R(0.7,1.3); f.h=R(0.45,0.95); f.s=R(1.1,1.9); f.ux=Math.cos(a); f.uz=Math.sin(a); f.x=q[0]+R(-w,w)-f.ux*f.l*0.5; f.z=q[1]+R(-w,w)-f.uz*f.l*0.5; f.T=2*Math.sqrt(2*(f.h+0.15)/9.2); splash(f.x,f.z,0.9); } }
    for(const f of fish){ if(!f.st) continue; f.t+=dt; const u=f.t/f.T; if(u>=1){ f.st=0; splash(f.x+f.ux*f.l,f.z+f.uz*f.l,1.1,true); continue; } const y=GROUND_Y-0.15+4*(f.h+0.15)*u*(1-u), vy=4*(f.h+0.15)*(1-2*u);
      E.set(-Math.atan2(vy,f.l),Math.atan2(f.ux,f.uz)+0.35*Math.sin(f.t*38),0.5*Math.sin(f.t*9)); M1.compose(V.set(f.x+f.ux*f.l*u,y,f.z+f.uz*f.l*u),Q1.setFromEuler(E),S.setScalar(f.s)); fishIM.setMatrixAt(n++,M1); }
    flush(fishIM,n); }
  function splash(x,z,k,snd){ WATER.ripple(x,z,k); const d=camD(x,z); if(d<32) VFX.spray(x,GROUND_Y+0.08,z,low()?4:9,[0xdceeff,0x8fb8d8],2.0*k,{up:1.1,life:0.45,grav:9,w:0.02,len:0.032}); if(snd&&running) AUD.plop(clamp(0.9-d/28,0,1)); }

  /* ---- SZEMEK a barlangokban ---- */
  const eyes=[]; CAVES.forEach((c,li)=>{ for(let k=0;k<NE;k++) eyes.push({li,ca:Math.cos(c.ang),sa:Math.sin(c.ang),k,o:(k-1)*1.15+R(-0.25,0.25),y:R(1.0,1.5)+(k===1?0.75:0),r:R(52.2,53.4),w:0,on:false,t:R(0,9),bl:R(1,5),s:R(0.85,1.25)}); });
  const EC=[0xffb42a,0xa8e84a,0xffd070].map(c=>new THREE.Color(c).convertSRGBToLinear());
  function eyesUp(dt,t){ let n=0; for(const e of eyes){ const h=caves[e.li].h, cx=e.ca*50, cz=e.sa*50, near=Math.hypot(player.pos.x-cx,player.pos.z-cz)<8.5; e.t-=dt; if(e.t<=0){ e.on=!e.on; e.t=e.on?R(3.5,8):R(5,15); }
      const show=(h>0.25||(e.on&&e.k<2))&&!near; e.w=clamp(e.w+(show?dt*2.4:-dt*6),0,1); if(e.w<=0.02) continue; e.bl-=dt; if(e.bl<-0.16) e.bl=R(1.2,5.5); const b=e.bl<0?Math.abs(e.bl+0.08)/0.08:1, r=e.r-0.9*h+0.12*Math.sin(t*0.7+e.o*3), o=e.o+0.10*Math.sin(t*0.9+e.y*5), x=e.ca*r-e.sa*o, z=e.sa*r+e.ca*o, y=GROUND_Y+e.y+0.06*Math.sin(t*1.6+e.o);
      const s=e.s*(1+0.35*h); E.set(-Math.atan2(camera.position.y-y,camD(x,z)),Math.atan2(camera.position.x-x,camera.position.z-z),0.06*Math.sin(t*0.8+e.o*9)); M1.compose(V.set(x,y,z),Q1.setFromEuler(E),S.set(s*(0.6+0.4*e.w),s*Math.max(0.04,b*e.w),s)); eyeIM.setMatrixAt(n,M1); eyeIM.setColorAt(n++,C.copy(EC[(e.li+e.k)%3]).lerp(HOTG,h).multiplyScalar(0.55)); }
    flush(eyeIM,n); if(n) eyeIM.instanceColor.needsUpdate=true; }

  /* ---- HULLÓ LEVELEK, SZIRMOK és LEPKÉK ---- */
  const LP={n:[0xbcd4ff,0xe6eeff],e:[0xffffff,0xffd0e0],s:[0xff8a3a,0xe0542a],w:[0xd0a0ff,0xff9ae0],k:[0xc8d880,0xffd070]}, leaves=[], RADL=15;
  for(let i=0;i<NL;i++) leaves.push({x:R(-RADL,RADL),y:R(0,7),z:R(-RADL,RADL),v:R(0.45,0.85),a:R(0,6.28),b:R(0.7,1.6),c:R(0,6.28),s:R(0.7,1.25),gnd:0,nw:true});
  const moths=[]; for(let i=0;i<NM;i++) moths.push({ph:R(0,6.28),sp:R(2.2,3.6),r:R(0.28,0.62),y:R(-0.15,0.35)});
  function tintLeaf(i,x,z){ const d=LEVEL.district(x,z); let k='k', b=0.30; for(const q of ['n','e','s','w']) if(d[q]*d.k>b){ b=d[q]*d.k; k=q; } leafIM.setColorAt(i,C.setHex(any(LP[k]))); leafIM.instanceColor.needsUpdate=true; }
  function leavesUp(dt,t){ const cx=camera.position.x, cz=camera.position.z, N=low()?(NL*0.4)|0:NL, wx=0.55+0.25*Math.sin(t*0.31), wz=0.20*Math.sin(t*0.23+1);
    for(let i=0;i<N;i++){ const f=leaves[i]; if(f.nw){ f.nw=false; tintLeaf(i,f.x+cx,f.z+cz); f.x+=cx; f.z+=cz; }
      if(f.gnd>0){ f.gnd-=dt; if(f.gnd<=0){ f.x=cx+R(-RADL,RADL); f.z=cz+R(-RADL,RADL); f.y=GROUND_Y+R(5.5,8); tintLeaf(i,f.x,f.z); } }
      else { const g=Math.sin(t*f.b+f.a); f.y-=f.v*dt*(0.75+0.5*g*g); f.x+=(wx+g*0.55)*dt; f.z+=(wz+Math.cos(t*f.b*0.8+f.c)*0.45)*dt; if(f.y<GROUND_Y+0.03){ f.y=GROUND_Y+0.03; f.gnd=2.2; } }
      let w=false; if(f.x-cx>RADL){ f.x-=2*RADL; w=true; } else if(f.x-cx<-RADL){ f.x+=2*RADL; w=true; } if(f.z-cz>RADL){ f.z-=2*RADL; w=true; } else if(f.z-cz<-RADL){ f.z+=2*RADL; w=true; } if(w) tintLeaf(i,f.x,f.z);
      const s=f.s*(f.gnd>0?Math.min(1,f.gnd/0.7):Math.min(1,(8.2-f.y)*1.5))*clamp((Math.abs(f.x-cx)+Math.abs(f.z-cz)+Math.abs(f.y-camera.position.y)*0.6-0.9)*0.8,0,1), k=f.gnd>0?0:1; E.set(k*(0.9*Math.sin(t*f.b*1.9+f.a)),f.c+t*0.5*k*f.b,k*(1.0*Math.cos(t*f.b*1.5+f.c))); M1.compose(V.set(f.x,f.y,f.z),Q1.setFromEuler(E),S.setScalar(Math.max(0,s))); leafIM.setMatrixAt(i,M1); }
    let n=N; if(N===NL){ let l=null, bd=22; for(const q of lamps){ const d=camD(q.x,q.z); if(d<bd&&q.h<0.3){ bd=d; l=q; } } if(l) for(const m of moths){ const a=t*m.sp+m.ph, r=m.r*(1+0.35*Math.sin(t*2.7+m.ph*3)), x=l.x+Math.cos(a)*r, z=l.z+Math.sin(a*1.13)*r, y=l.y+m.y+0.16*Math.sin(t*3.9+m.ph*2);
        E.set(0.2,-a,1.15*Math.sin(t*34+m.ph)); M1.compose(V.set(x,y,z),Q1.setFromEuler(E),S.setScalar(0.52)); leafIM.setMatrixAt(n,M1); leafIM.setColorAt(n++,C.setHex(0xfff0cc)); } if(l) leafIM.instanceColor.needsUpdate=true; }
    flush(leafIM,n); }

  /* ---- a tájegységek lebegő fénye: holdkristály-por északon, spóraeső nyugaton ---- */
  let mote=0; function motes(dt){ if(low()) return; mote-=dt; if(mote>0) return; mote=0.11; const a=any(AL); if(!a.slow||a.ang!=null||camD(a.x,a.z)>24) return; const up=a.y<GROUND_Y+2.2; RP.spawn(a.x+R(-0.7,0.7)*(up?1:2),a.y+R(-0.2,0.4),a.z+R(-0.7,0.7)*(up?1:2),R(-0.12,0.12),up?R(0.25,0.6):R(-0.35,-0.1),R(-0.12,0.12),a.col,R(0.07,0.15),0.02,R(1.8,3.4),0,0.1,0.8); }

  /* ---- folyamatos hangok a távolság szerint: patak, vízesés, malom, tűz ---- */
  let snd=0; function sound(dt){ snd-=dt; if(snd>0) return; snd=0.2; if(!running){ AUD.layer('water',0); AUD.layer('fire',0); return; } let d=99; for(let i=0;i<LEVEL.riverPts.length;i+=4){ const p=LEVEL.riverPts[i]; d=Math.min(d,camD(p[0],p[1])-p[2]); } const q=(d,r)=>{ const k=clamp(1-d/r,0,1); return k*k; };
    let w=0.10*q(Math.max(0,d),13)+0.34*q(camD(FALLS.x,FALLS.z),36)+(PROPS.wheel?0.12*q(camD(PROPS.wheel.position.x,PROPS.wheel.position.z),17):0), f=0; for(const c of fires) f+=0.34*q(camD(c.x,c.z),17); for(const b of braziers) f+=0.10*q(camD(b.x,b.z),7); AUD.layer('water',Math.min(0.4,w)); AUD.layer('fire',Math.min(0.4,f)); }

  function update(dt,t){ lights(dt,t); camp(dt,t); mill(dt,t); ravens(dt,t); frogsUp(dt,t); fishUp(dt); eyesUp(dt,t); leavesUp(dt,t); motes(dt); sound(dt); }
  return { update, startle, died, omen, birds, flock, frogs, fish, eyes, lamps, caves, PERCH, SPOT };
})();
