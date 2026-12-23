/* ===================== NÖVÉNYZET =====================
   A gyep a kamerát követő, önmagába visszatérő csempe: a példányok helyét a csúcs-shader tekeri a játékos köré, a sűrűséget a talajtérkép
   (LEVEL: ösvény, víz, építmény), a színt a tájegység adja. Így közel sűrű a fű, mégsem kell az egész tisztásra példányt tenni.
   A szél, a játékos és a hat legközelebbi troll meghajlítja. A virágok és gombák egy-egy példányosított hálóban állnak (egy rajzolási hívás). */
/* KIAD: growSpot, upNormals, updateGrass, decoMat, decoGeo, scatter, GLOWSHROOMS */
const leafMat = std({color:0x8a5a3a, roughness:.95, side:THREE.DoubleSide}); // avar

// ideiglenes változók a példány-mátrixokhoz
const _fm=new THREE.Matrix4(), _fq=new THREE.Quaternion(), _fs=new THREE.Vector3(), _fp=new THREE.Vector3(), _fe=new THREE.Euler(), _ic=new THREE.Color();
// középre sűrűsödő sugár: rMin..rMax, bias>1 a közép felé húz
function rFall(rMin,rMax,bias){ return rMin + (rMax-rMin)*Math.pow(Math.random(), bias); }
// véletlen hely, ahol nőhet valami (nem ösvény, nem víz, nem barlang); ok(x,z) további feltétel
function growSpot(rMin,rMax,bias,ok){ let x=0,z=0; for(let k=0;k<14;k++){ const a=rand(0,6.283), r=rFall(rMin,rMax,bias); x=Math.cos(a)*r; z=Math.sin(a)*r;
    if(LEVEL.path(x,z)<0.25 && LEVEL.wet(x,z)<0.8 && !inCaveFoot(x,z,0.5) && (!ok||ok(x,z))) return [x,z]; } return [x,z]; }

// a fű/páfrány normáljai felfelé hajlanak: a talajjal EGYÜTT kapják a fényt -> puha gyep, nem csillogó tüske-erdő
function upNormals(g,k){ const n=g.attributes.normal; for(let i=0;i<n.count;i++){ const x=n.getX(i)*(1-k), y=n.getY(i)*(1-k)+k, z=n.getZ(i)*(1-k), l=Math.hypot(x,y,z)||1; n.setXYZ(i,x/l,y/l,z/l); } return g; }
// fűcsomó: hajló, elvékonyodó pengék egy geometriában
function grassTuftGeo(blades,SEG,w,spread){
  const pos=[], ix=[];
  for(let i=0;i<blades;i++){
    const yaw=i*6.283/blades+rand(-0.35,0.35), cx=Math.cos(yaw), cz=Math.sin(yaw), qx=-cz, qz=cx, bx=cx*rand(0,spread), bz=cz*rand(0,spread);
    const h=0.40+Math.random()*0.34, bend=0.12+Math.random()*0.18, pts=[];
    for(let k=0;k<=SEG;k++){ const t=k/SEG, ww=w*(1-t*0.92), off=bend*t*t;   // parabolikus hajlás + elvékonyodás
      pts.push([bx+cx*off-qx*ww, h*t*(1-0.18*t*t), bz+cz*off-qz*ww, bx+cx*off+qx*ww, bz+cz*off+qz*ww]); }
    const o=pos.length/3; for(let k=0;k<SEG;k++) pos.push(pts[k][0],pts[k][1],pts[k][2], pts[k][3],pts[k][1],pts[k][4]); { const B=pts[SEG]; pos.push((B[0]+B[3])/2,B[1],(B[2]+B[4])/2); }
    for(let k=0;k<SEG;k++){ const a=o+k*2; if(k<SEG-1) ix.push(a,a+1,a+3, a,a+3,a+2); else ix.push(a,a+1,a+2); }
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setIndex(ix); g.computeVertexNormals(); return upNormals(g,0.72);
}
const GRASS_U={ uCam:{value:new THREE.Vector3()}, uTr:{value:[0,1,2,3,4,5].map(()=>new THREE.Vector4(0,0,0.001,0))} };   // uTr: a legközelebbi trollok (x,z,sugár,erő)
const DISTRICT_GLSL='vec3 dTint(vec2 g){ float r=length(g); vec2 u=g/max(r,1.0), q=u*u; vec4 w=vec4(u.y<0.0?q.y:0.0,u.x>0.0?q.x:0.0,u.y>0.0?q.y:0.0,u.x<0.0?q.x:0.0);\n'+
  ' return mix(vec3(1.0), vec3(0.72,0.98,1.36)*w.x+vec3(0.88,1.20,0.90)*w.y+vec3(1.62,1.10,0.60)*w.z+vec3(1.12,0.86,1.34)*w.w, 0.8*smoothstep(11.0,24.0,r)); }\n';
function grassWrapMat(R, inner){
  const mat=std({color:0xffffff, roughness:1, vertexColors:true, side:THREE.DoubleSide}), r1=R.toFixed(1), r2=(2*R).toFixed(1);
  mat.onBeforeCompile=function(sh){ Object.assign(sh.uniforms,{uWind:WIND_U.uWind,uPlayer:WIND_U.uPlayer,uSplat:SPLAT_U.uSplat,uCam:GRASS_U.uCam,uTr:GRASS_U.uTr});
    sh.fragmentShader='#undef DOUBLE_SIDED\n'+sh.fragmentShader;
    sh.vertexShader='uniform float uWind; uniform vec3 uPlayer, uCam; uniform sampler2D uSplat; uniform vec4 uTr[6]; vec2 gO; float gS;\n'+DISTRICT_GLSL+sh.vertexShader
      .replace('#include <color_vertex>','vec2 ip=instanceMatrix[3].xz; gO=mod(ip-uCam.xz+'+r1+','+r2+')-'+r1+'+uCam.xz; float h1=instanceMatrix[0].w, h2=instanceMatrix[1].w, ds=length(gO-uCam.xz);\n'+
        ' vec4 sm=texture2D(uSplat,gO/128.0+0.5); float cl=0.5+0.30*sin(gO.x*0.31+1.3)*sin(gO.y*0.27-0.7)+0.22*sin(gO.x*0.83-gO.y*0.71);\n'+
        ' gS=step(h1,sm.b*(0.42+0.95*cl))*(1.0-smoothstep('+(R*0.74).toFixed(1)+','+(R*0.98).toFixed(1)+',ds))*(0.72+0.62*cl)'+(inner?'*smoothstep('+(inner*0.55).toFixed(1)+','+(inner*0.95).toFixed(1)+',ds)':'')+';\n'+
        ' vColor.xyz=color.xyz*mix(vec3(0.050,0.150,0.052),vec3(0.165,0.330,0.095),h2*0.6+0.4*cl)*dTint(gO)*mix(1.0,0.72,smoothstep(0.1,0.7,sm.g));')
      .replace('#include <begin_vertex>','vec3 transformed=position*gS;')
      .replace('#include <project_vertex>','vec4 mvPosition=vec4((instanceMatrix*vec4(transformed,1.0)).xyz,1.0); mvPosition.xz+=gO-instanceMatrix[3].xz;\n'+   // a mátrix alsó sorában a tő két véletlenszáma ül (sűrűség, árnyalat): a 12-render-cull.js ugyanazzal válogat
        '{ float hgt=max(0.0,transformed.y), ph=gO.x*0.31+gO.y*0.23, sw=sin(uWind*1.5+ph)*0.6+sin(uWind*2.6+ph*1.9)*0.28+sin(uWind*0.6+ph*0.31)*0.45, k=hgt*hgt*0.40; mvPosition.x+=sw*k; mvPosition.z+=sw*k*0.6;\n'+
        '  vec2 pv=gO-uPlayer.xz; float pd=length(pv)+0.0001, pk=smoothstep(1.7,0.25,pd)*step(abs(uPlayer.y),1.2); mvPosition.xz+=(pv/pd)*pk*hgt*0.75; mvPosition.y-=pk*hgt*0.35;\n'+
        (inner?'':'  for(int i=0;i<6;i++){ vec4 T=uTr[i]; vec2 d=gO-T.xy; float l=length(d)+0.0001, q=smoothstep(T.z,T.z*0.35,l)*T.w; mvPosition.xz+=(d/l)*q*hgt*0.8; mvPosition.y-=q*hgt*0.55; }\n')+
        '}\nmvPosition=modelViewMatrix*mvPosition; gl_Position=projectionMatrix*mvPosition;'); };
  mat.customProgramCacheKey=()=>'grass-wrap-'+r1; return mat;
}
(function(){ const make=(N,R,inner,geo)=>{ gradTint(geo, 0x4a5a40, 0xfffbd0, 0, 0.55, 1.15);   // sötét tő -> meleg, napszítta hegy
    const im=new THREE.InstancedMesh(geo, grassWrapMat(R,inner), N); im.castShadow=im.receiveShadow=false; im.frustumCulled=false; im.layers.set(NOBLOOM_LAYER); im.userData.full=N;
    const side=Math.ceil(Math.sqrt(N)), cell=2*R/side;
    const order=[]; for(let i=0;i<side*side;i++) order.push(i); for(let i=order.length-1;i>0;i--){ const j=(Math.random()*(i+1))|0, t=order[i]; order[i]=order[j]; order[j]=t; }   // kevert sorrend: kevesebb példánynál is egyenletes marad
    for(let i=0;i<N;i++){ const c=order[i];
      _fp.set((c%side+Math.random())*cell-R, GROUND_Y-0.02, (((c/side)|0)+Math.random())*cell-R); _fe.set(0,rand(0,6.283),(Math.random()-0.5)*0.22); _fq.setFromEuler(_fe);
      const s=rand(0.85,1.35); _fs.set(s,rand(0.8,1.45),s); _fm.compose(_fp,_fq,_fs); im.setMatrixAt(i,_fm); const h=q=>{ const v=Math.sin((_fp.x+q)*12.9898+(_fp.z+q)*78.233)*43758.5453; return v-Math.floor(v); }; im.instanceMatrix.array[i*16+3]=h(0); im.instanceMatrix.array[i*16+7]=h(3.7); }
    im.instanceMatrix.needsUpdate=true; scene.add(im); return im; };
  grassIM=make(MOBILE_INPUT?1300:3400, 13, 0, grassTuftGeo(6,2,0.021,0.10));
  grassFar=make(MOBILE_INPUT?1500:5600, 31, 12, grassTuftGeo(4,1,0.034,0.16)); syncGrassCount();
})();

// a kamera helye + a hat legközelebbi troll: ahol járnak, lefekszik a fű
const _gNear=[];
function updateGrass(){ const c=camera.position; GRASS_U.uCam.value.copy(c); _gNear.length=0;
  for(const m of monsters){ if(!m.alive) continue; const p=m.g.position, d=(p.x-c.x)*(p.x-c.x)+(p.z-c.z)*(p.z-c.z); if(d>324) continue; m._gd=d; let i=_gNear.length; if(i<6) _gNear.push(m); else if(_gNear[5]._gd>d) i=5; else continue;
    while(i>0 && _gNear[i-1]._gd>d){ _gNear[i]=_gNear[i-1]; i--; } _gNear[i]=m; }
  for(let i=0;i<6;i++){ const m=_gNear[i], T=GRASS_U.uTr.value[i]; if(m) T.set(m.g.position.x,m.g.position.z,(m.bodyR||0.7)*1.5,clamp(1.4-m.g.position.y,0,1)); else T.w=0; } }

/* DÍSZ-ANYAG: egyetlen shader a virágoknak, gombáknak, óriásgombáknak, kristályoknak: aD = (saját fény, a példányszín súlya, szél-hajlás) csúcsonként */
const decoMat=std({color:0xffffff, roughness:.72, vertexColors:true, side:THREE.DoubleSide});
decoMat.onBeforeCompile=function(sh){ sh.uniforms.uWind=WIND_U.uWind; sh.uniforms.uPlayer=WIND_U.uPlayer;
  sh.vertexShader='attribute vec3 aD; varying float vGl; uniform float uWind; uniform vec3 uPlayer;\n'+sh.vertexShader
    .replace('#include <color_vertex>','vColor.xyz=color.xyz; vGl=aD.x;\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz*=mix(vec3(1.0),instanceColor.xyz,aD.y);\n#endif')
    .replace('#include <project_vertex>','vec4 mvPosition=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\n mvPosition=instanceMatrix*mvPosition;\n#endif\n'+
      '{ float ph=mvPosition.x*0.31+mvPosition.z*0.23, sw=sin(uWind*1.5+ph)*0.6+sin(uWind*2.6+ph*1.9)*0.28; mvPosition.x+=sw*aD.z; mvPosition.z+=sw*aD.z*0.6;\n'+
      '  vec2 pv=mvPosition.xz-uPlayer.xz; float pd=length(pv)+0.0001, pk=smoothstep(1.2,0.2,pd)*step(abs(uPlayer.y),1.2)*min(1.0,aD.z*8.0); mvPosition.xz+=(pv/pd)*pk*0.3; mvPosition.y-=pk*0.12; }\n'+
      'mvPosition=modelViewMatrix*mvPosition; gl_Position=projectionMatrix*mvPosition;');
  sh.fragmentShader='#undef DOUBLE_SIDED\nvarying float vGl;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=vColor*vGl;'); };
decoMat.customProgramCacheKey=()=>'deco';
// részek (geo + eltolás + szín + aD) egy hálóvá; a szín függvény is lehet: fn(x,y,z)->[r,g,b]
function decoGeo(parts){ let n=0; const L=parts.map(q=>{ const g=q.geo.index?q.geo.toNonIndexed():q.geo.clone(); _fe.set(q.rx||0,q.ry||0,q.rz||0); _fm.compose(_fp.set(q.x||0,q.y||0,q.z||0),_fq.setFromEuler(_fe),_fs.set(q.sx||q.s||1,q.sy||q.s||1,q.sz||q.s||1)); g.applyMatrix4(_fm); if(!g.attributes.normal) g.computeVertexNormals(); n+=g.attributes.position.count; return [g,q]; });
  const P=new Float32Array(n*3), N=new Float32Array(n*3), C=new Float32Array(n*3), A=new Float32Array(n*3), col=new THREE.Color(); let o=0;
  for(const [g,q] of L){ const p=g.attributes.position, m=g.attributes.normal, k=p.count; for(let i=0;i<k;i++,o+=3){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i); P[o]=x; P[o+1]=y; P[o+2]=z; N[o]=m.getX(i); N[o+1]=m.getY(i); N[o+2]=m.getZ(i);
      if(typeof q.c==='function'){ const c=q.c(x,y,z,i); C[o]=c[0]; C[o+1]=c[1]; C[o+2]=c[2]; } else { col.setHex(q.c==null?0xffffff:q.c); C[o]=col.r; C[o+1]=col.g; C[o+2]=col.b; }
      A[o]=typeof q.glow==='function'?q.glow(x,y,z):(q.glow||0); A[o+1]=q.tint||0; A[o+2]=typeof q.sway==='function'?q.sway(y):(q.sway||0); } }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(P,3)); g.setAttribute('normal',new THREE.BufferAttribute(N,3)); g.setAttribute('color',new THREE.BufferAttribute(C,3)); g.setAttribute('aD',new THREE.BufferAttribute(A,3)); g.computeBoundingSphere(); return g; }
// példányosított háló egy függvényből: put(i) -> {x,z,y,ry,rx,rz,s,sy,c} vagy null (kimarad)
function scatter(geo,mat,N,put,o){ o=o||{}; const im=new THREE.InstancedMesh(geo,mat,N); im.castShadow=!!o.cast; im.receiveShadow=!!o.recv; im.frustumCulled=false; im.userData.still=!o.live; if(!o.bloom) im.layers.set(NOBLOOM_LAYER); let n=0; const c=new THREE.Color();   // live: a példányok játék közben változnak, ezért nem válogatható (12-render-cull.js)
  for(let i=0;i<N;i++){ const q=put(i); if(!q) continue; _fe.set(q.rx||0,q.ry!=null?q.ry:rand(0,6.283),q.rz||0); _fm.compose(_fp.set(q.x,(q.y||0)+GROUND_Y,q.z),_fq.setFromEuler(_fe),_fs.set(q.sx||q.s,q.sy||q.s,q.sz||q.s)); im.setMatrixAt(n,_fm); if(q.c!=null||mat===decoMat) im.setColorAt(n,c.setHex(q.c==null?0xffffff:q.c)); n++; }   // közös anyagnál mindig kell példányszín (r128: egy anyag = egy shader-változat)
  im.count=n; im.instanceMatrix.needsUpdate=true; if(im.instanceColor) im.instanceColor.needsUpdate=true; if(o.thin){ im.userData.full=n; THINNED.push(im); syncGrassCount(); } scene.add(im); return im; }

// ---- FERNS (instanced, soften treeline + altar fringe) ----
// 5-levelű páfrány-geometria a régi 1 kúp-"tüske" helyett: hajló, lapos frondok egy geometriában
function fernGeo(){
  const pos=[], fronds=5;
  for(let i=0;i<fronds;i++){
    const yaw=i*1.26+rand(-0.2,0.2), cx=Math.cos(yaw), cz=Math.sin(yaw);
    const w=0.075, px=-cz*w, pz=cx*w, h=0.72+Math.random()*0.35, bend=0.42+Math.random()*0.22;
    const mx=cx*bend*0.5, mz=cz*bend*0.5, my=h*0.62, tx=cx*bend, tz=cz*bend, ty=h*0.88;
    pos.push(-px,0.02,-pz, px,0.02,pz, mx,my,mz);
    pos.push(-px,0.02,-pz, mx,my,mz, mx-px*0.5,my,mz-pz*0.5);
    pos.push(mx-px*0.5,my,mz-pz*0.5, mx+px*0.5,my,mz+pz*0.5, tx,ty,tz);
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.computeVertexNormals(); return upNormals(g,0.68);
}
const fernMatV=applyWind(std({color:0xffffff, roughness:1, vertexColors:true, side:THREE.DoubleSide}),'fern');   // a zöldet a per-instance szín adja
const FERN_TINT={n:[0.72,0.98,1.3],e:[0.9,1.15,0.9],s:[1.5,1.05,0.6],w:[1.12,0.88,1.3]};
(function(){ const N=260, FROND=fernGeo();
  gradTint(FROND, 0x3d4f3c, 0xffffff, 0, 0.9, 1.1);   // sötét tő -> világosabb levélhegy
  const im=new THREE.InstancedMesh(FROND, fernMatV, N); im.userData.still=true; im.layers.set(NOBLOOM_LAYER); im.castShadow=false; im.receiveShadow=false; im.frustumCulled=false;
  const A=new THREE.Color(0x30583a), B=new THREE.Color(0x6f9c50);
  for(let i=0;i<N;i++){ const a=rand(0,6.283);
    // háromnegyedük az erdőszélen, a többi a tisztás belsejében és a patak mentén
    let x,z; if(i%4){ const r=rand(ARENA_R-6, ARENA_R+12); x=Math.cos(a)*r; z=Math.sin(a)*r; } else [x,z]=growSpot(12,48,1,(x,z)=>i%8?LEVEL.wet(x,z)>0.12:zoneFree(x,z,0.3));
    const h=rand(0.9,1.8);
    _fp.set(x, GROUND_Y, z);
    _fe.set((Math.random()-0.5)*0.2, rand(0,6.283), (Math.random()-0.5)*0.2); _fq.setFromEuler(_fe);
    _fs.set(rand(0.8,1.5), h, rand(0.8,1.5)); _fm.compose(_fp,_fq,_fs); im.setMatrixAt(i,_fm);
    if(im.setColorAt){ _ic.copy(A).lerp(B, Math.random()); { const k=LEVEL.tint(x,z,FERN_TINT); _ic.r*=k[0]; _ic.g*=k[1]; _ic.b*=k[2]; } im.setColorAt(i,_ic); } }
  if(im.instanceColor) im.instanceColor.needsUpdate=true;
  im.instanceMatrix.needsUpdate=true; scene.add(im);
})();

// ---- PEBBLES (instanced ground stones, worn-flagstone fleck) ----
(function(){ const N=190, PEB=makeRockGeo(23.1,0,5).scale(0.17,0.17,0.17);   // vésett mini-szikla (festett kő-anyag)
  const im=new THREE.InstancedMesh(PEB, envRock, N); im.userData.still=true; im.castShadow=false; im.receiveShadow=true; im.frustumCulled=false;
  const A=new THREE.Color(0xb0b5be), B=new THREE.Color(0xffffff);
  for(let i=0;i<N;i++){ const a=rand(0,6.283), r=rFall(2, ARENA_R+14, 1.2), s=rand(0.5,1.6);
    _fp.set(Math.cos(a)*r, GROUND_Y+0.05*s, Math.sin(a)*r);
    _fe.set(rand(0,3.14), rand(0,6.283), rand(0,3.14)); _fq.setFromEuler(_fe);
    _fs.set(s, s*rand(0.5,0.8), s); _fm.compose(_fp,_fq,_fs); im.setMatrixAt(i,_fm);
    if(im.setColorAt){ _ic.copy(A).lerp(B, Math.random()); im.setColorAt(i,_ic); } }
  if(im.instanceColor) im.instanceColor.needsUpdate=true;
  im.instanceMatrix.needsUpdate=true; scene.add(im);
})();

// ---- FALLEN LEAVES (instanced flat litter quads) ----
(function(){ const N=250, LEAF=(function(){ const g=new THREE.BufferGeometry(), v=[], P=[[0,-0.11],[0.045,-0.05],[0.06,0.02],[0.035,0.08],[0,0.12],[-0.035,0.08],[-0.06,0.02],[-0.045,-0.05]];   // hegyes ovális levél-forma (a téglalap helyett)
    for(let i=0;i<P.length;i++){ const a=P[i], b=P[(i+1)%P.length]; v.push(0,0,0, a[0],a[1],0, b[0],b[1],0); } g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); g.computeVertexNormals(); return g; })();
  const im=new THREE.InstancedMesh(LEAF, leafMat, N); im.userData.still=true; im.layers.set(NOBLOOM_LAYER); im.castShadow=false; im.receiveShadow=false; im.frustumCulled=false;
  const LC=[0xffffff,0xe8d0a8,0xb8d0a0,0xd8b890];
  for(let i=0;i<N;i++){ const a=rand(0,6.283), r=rFall(2, ARENA_R+8, 1.4);
    _fp.set(Math.cos(a)*r, GROUND_Y+0.02, Math.sin(a)*r);
    _fe.set(-Math.PI/2 + (Math.random()-0.5)*0.4, rand(0,6.283), (Math.random()-0.5)*0.4); _fq.setFromEuler(_fe);
    const s=rand(0.7,1.5); _fs.set(s,s,s); _fm.compose(_fp,_fq,_fs); im.setMatrixAt(i,_fm);
    if(im.setColorAt){ _ic.setHex(LC[(Math.random()*LC.length)|0]).lerp(new THREE.Color(0xffffff), Math.random()*0.25); im.setColorAt(i,_ic); } }
  if(im.instanceColor) im.instanceColor.needsUpdate=true;
  im.instanceMatrix.needsUpdate=true; scene.add(im);
})();

// ---- VIRÁGOK: foltokban nőnek, tájegységenként más szín (észak ezüst-kék, kelet fehér-sárga, dél lángvörös, nyugat ibolya) ----
(function(){ const stem=new THREE.CylinderGeometry(0.007,0.013,0.36,4,2,true); stem.translate(0,0.18,0); const leaf=new THREE.ConeGeometry(0.028,0.2,3,1); leaf.scale(1,1,0.25); leaf.translate(0,0.1,0);
  const petal=(function(){ const g=new THREE.BufferGeometry(), v=[]; for(let i=0;i<5;i++){ const a=i*1.2566, b=a+0.52, c=a-0.52, R=0.105, q=0.062; v.push(0,0,0, Math.cos(c)*q,0.018,Math.sin(c)*q, Math.cos(a)*R,0.036,Math.sin(a)*R, 0,0,0, Math.cos(a)*R,0.036,Math.sin(a)*R, Math.cos(b)*q,0.018,Math.sin(b)*q); }
    g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); g.computeVertexNormals(); return upNormals(g,0.8); })();
  const bend=y=>0.05*Math.max(0,y)*Math.max(0,y)*8;
  const G=decoGeo([{geo:stem,c:0x3c6a34,sway:bend},{geo:leaf,c:0x3f7038,rz:0.75,y:0.04,sway:bend},{geo:leaf,c:0x3f7038,rz:-0.7,ry:1.2,y:0.02,sway:bend},{geo:petal,c:0xffffff,y:0.355,rx:0.22,tint:1,glow:0.10,sway:bend},{geo:new THREE.SphereGeometry(0.026,6,4),c:0xffce5a,y:0.375,glow:0.25,sway:bend}]);
  const PAL={n:[0xa8c4ff,0xdfe9ff,0x7fa0f0],e:[0xffffff,0xffe27a,0xfff3c0],s:[0xff6a3a,0xffa04a,0xe0402e],w:[0xb884ff,0xe09cff,0x8f6cf0],k:[0xfff0b8,0xffffff,0xffc86a]};
  const N=MOBILE_INPUT?150:420, beds=[]; for(let i=0;i<46;i++){ const [x,z]=growSpot(6,47,0.8,(x,z)=>zoneFree(x,z,0.2)||Math.random()<0.25), d=LEVEL.district(x,z); let k='k', b=0.35; for(const q of ['n','e','s','w']) if(d[q]*d.k>b){ b=d[q]*d.k; k=q; } beds.push([x,z,PAL[k],rand(0.8,2.4)]); }
  scatter(G,decoMat,N,()=>{ const b=beds[(Math.random()*beds.length)|0], a=rand(0,6.283), r=b[3]*Math.sqrt(Math.random()), x=b[0]+Math.cos(a)*r, z=b[1]+Math.sin(a)*r; if(LEVEL.path(x,z)>0.4||LEVEL.wet(x,z)>0.85) return null; const s=rand(0.8,1.7); return {x,z,s,sy:s*rand(0.8,1.25),rx:rand(-0.12,0.12),rz:rand(-0.12,0.12),c:b[2][(Math.random()*3)|0]}; },{thin:true});
})();

// ---- GOMBÁK: vörös kalapú csoportok a fák tövében, világító kék-ibolya gombák nyugaton és a víz mellett ----
const GLOWSHROOMS=[];
(function(){ const ST=MUSH_STEM, CAP=MUSH_CAP;
  const G=decoGeo([{geo:ST,c:0xe8dcc2},{geo:MUSH_RING,c:0xf2e6cc,x:0.022},{geo:CAP,c:(x,y,z)=>{ const r=Math.hypot(x-0.03,z), h=y-0.42; if(h<0.03 && r<0.28) return r>0.1?[0.74,0.60,0.44]:[0.30,0.22,0.16]; const k=clamp(h/0.21,0,1); return [lerp(0.60,0.47,k),lerp(0.085,0.026,k),lerp(0.030,0.014,k)]; },x:0.03,y:0.42},{geo:MUSH_DOTS,c:0xf6ead2,x:0.03,y:0.42}]);
  const gills=new THREE.CircleGeometry(0.27,14); gills.rotateX(Math.PI/2);
  const GL=decoGeo([{geo:ST,c:0xa9dfe8,glow:0.18},{geo:CAP,c:(x,y,z)=>{ const k=clamp((y-0.4)/0.24,0,1); return [0.10+0.16*k,0.42+0.3*k,0.78+0.2*k]; },x:0.03,y:0.42,sy:0.8,glow:0.42,tint:1},{geo:gills,c:0x9fe8ff,x:0.03,y:0.405,glow:0.7,tint:1}]);
  const taken=[], room=(x,z,s)=>{ const r=0.3*s; for(const q of taken) if(Math.hypot(q[0]-x,q[1]-z)<(q[2]+r)*0.9) return false; taken.push([x,z,r]); return true; };   // a kalapok nem nőnek egymásba (az egyik szára átdöfte a másikat)
  const N=MOBILE_INPUT?50:120, spots=[]; for(let i=0;i<34;i++) spots.push(growSpot(5,50,0.9));
  scatter(G,decoMat,N,i=>{ const b=spots[i%spots.length]; for(let k=0;k<6;k++){ const a=rand(0,6.283), r=rand(0,0.8)+k*0.05, x=b[0]+Math.cos(a)*r, z=b[1]+Math.sin(a)*r, s=rand(0.35,1.35)*(r<0.3?1.15:0.8); if(LEVEL.path(x,z)>0.4||LEVEL.water(x,z)||!room(x,z,s)) continue; return {x,z,s,rx:rand(-0.12,0.12),rz:rand(-0.12,0.12)}; } return null; },{cast:!MOBILE_INPUT,thin:true});
  const M=MOBILE_INPUT?26:64, pos=[], cl=[]; let base=null;
  scatter(GL,decoMat,M,i=>{ if(i%4===0) base=growSpot(8,50,0.7,(x,z)=>{ const d=LEVEL.district(x,z); return d.w>0.45||LEVEL.wet(x,z)>0.15||Math.random()<0.06; }); let x, z, s, ok=false; for(let k=0;k<6 && !ok;k++){ const a=rand(0,6.283), r=i%4?rand(0.25,0.9)+k*0.06:0; x=base[0]+Math.cos(a)*r; z=base[1]+Math.sin(a)*r; s=i%4?rand(0.5,1.0):rand(1.1,1.9); ok=room(x,z,s); }
    const w=LEVEL.district(x,z), v=w.w*w.k>0.4; if(!ok||LEVEL.water(x,z)) return null; if(i%4===0) GLOWSHROOMS.push({x,z,y:0.5*s,v}); pos.push(x,GROUND_Y+0.5*s,z); cl.push(...(v?[0.62,0.36,1.0]:[0.32,0.78,1.0])); return {x,z,s,rx:rand(-0.12,0.12),rz:rand(-0.12,0.12),c:v?0xd09cff:0xffffff}; },{bloom:true});
  const pg=new THREE.BufferGeometry(); pg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); pg.setAttribute('color',new THREE.Float32BufferAttribute(cl,3));
  const halo=new THREE.Points(pg,new THREE.PointsMaterial({map:GLOW,size:1.7,sizeAttenuation:true,vertexColors:true,transparent:true,opacity:0.34,depthWrite:false,blending:THREE.AdditiveBlending})); halo.frustumCulled=false; scene.add(halo); enableBloom(halo);
})();
/* ===================== /FOLIAGE ===================== */

/* ---- EDIT K+ (sky/moon/stars/treeline) — REPLACE lines 261-269
        (the "/* hold + csillagok *​/" block through the stars IIFE). ---- */

/* gradient sky-dome: huge back-side sphere, vertex-coloured zenith->horizon.
   Renders behind everything; fog:false so it stays a clean gradient. */
