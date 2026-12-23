/* ===================== MÉSZÁRLÁS: kivégzések, repülő testrészek, vér, láncreakciók, VÉRSZOMJ =====================
   A troll összevont hálójának csontjai az eredeti ízület-csoportok maradtak (19-troll-looks batchTrollMeshes), ezért egy végtag
   "leszakítása" csak annyi, hogy a csoportját a troll gyökere alá tesszük, és saját fizikát kap: NINCS új háló, anyag vagy rajzolási hívás.
   Minden vér / cafat pool-ból, példányosítva megy (összesen 4 rajzolási hívás). A játékmenet-hatások (láncrobbanás, vérdíj, VÉRSZOMJ)
   csak egyjátékosban élnek; co-opban ugyanez a látvány fut, a sebzés a szerveré. */
/* KIAD: BLOOD, GIBS, EXEC_IDS, CARN, pickExecution, startExecution, hitStop, tickCorpse, carnageScore, startFrenzy, endFrenzy, hordeCap, updateCarnage, resetCarnage */
if(SET.gore==null) SET.gore=true;
const GORE_COL=()=>SET.gore?[0x8a0d10,0x6a070b,0xa8181a]:[0x5f9a2c,0x3f7420,0x86b84a];   // „Vér” kapcsoló ki: moha-zöld nedv

/* ---------- VÉR: tömör, sebesség mentén nyúló cseppek + a földön maradó, nedvesen csillanó fröccsenések ---------- */
const BLOOD=(function(){
  const N=520, SN=200, low=()=>gfxTier==='low';
  const base=[-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], C=new THREE.Color();
  function inst(n,defs){ const g=new THREE.InstancedBufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(base),3)); g.setIndex([0,1,2,0,2,3]);
    const o={g}; for(const k in defs){ const a=new THREE.InstancedBufferAttribute(new Float32Array(n*defs[k]),defs[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k,a); o[k]=a; } g.instanceCount=0; return o; }
  // cseppek
  const D=inst(N,{iP:3,iV:3,iC:4});
  const dm=new THREE.Mesh(D.g,new THREE.ShaderMaterial({ side:THREE.DoubleSide,
    vertexShader:`attribute vec3 iP; attribute vec3 iV; attribute vec4 iC; varying vec2 vQ; varying vec3 vC;
      void main(){ vQ=position.xy; vC=iC.rgb; vec4 mv=viewMatrix*vec4(iP,1.0); vec3 v=(viewMatrix*vec4(iV,0.0)).xyz; float l=length(v.xy);
        vec2 d=l>0.05?v.xy/l:vec2(0.0,1.0); float st=1.0+min(l*0.22,3.2); mv.xy+=(d*position.y*st+vec2(d.y,-d.x)*position.x)*iC.a; gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`varying vec2 vQ; varying vec3 vC;
      void main(){ float r=dot(vQ,vQ); if(r>1.0) discard; vec3 n=vec3(vQ,sqrt(1.0-r)); float s=pow(max(dot(n,normalize(vec3(0.4,0.75,0.6))),0.0),18.0);
        gl_FragColor=vec4(vC*(0.35+0.55*max(n.y,0.0))+vec3(0.5,0.58,0.7)*s*0.55,1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }` }));
  dm.frustumCulled=false; scene.add(dm);
  const dr=[]; for(let i=0;i<N;i++) dr.push({life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,s:0,r:0,g:0,b:0,sp:0}); let di=0;
  // fröccsenések (a talajon)
  const S=inst(SN,{iP:4,iA:4,iC:3}); const uT={value:0};
  const sm=new THREE.Mesh(S.g,new THREE.ShaderMaterial({ transparent:true, depthWrite:false, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2, uniforms:{uT},
    vertexShader:`attribute vec4 iP; attribute vec4 iA; attribute vec3 iC; uniform float uT; varying vec2 vQ; varying vec3 vC; varying vec3 vW; varying vec2 vS;
      void main(){ float age=uT-iA.x; float gr=1.0-exp(-age*16.0); vQ=position.xy; vC=iC; vS=vec2(iA.z,(1.0-smoothstep(iA.y-4.0,iA.y,age))*step(0.0,age)); float c=cos(iA.w), s=sin(iA.w);
        vec2 q=mat2(c,s,-s,c)*position.xy*iP.w*(0.45+0.55*gr); vW=iP.xyz+vec3(q.x,0.0,q.y); gl_Position=(vS.y<=0.0)?vec4(2.0,2.0,2.0,1.0):projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader:`varying vec2 vQ; varying vec3 vC; varying vec3 vW; varying vec2 vS;
      float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      void main(){ float r=length(vQ); vec2 d=r>1e-4?vQ/r:vec2(1.0,0.0); float a=ns(d*2.1+vS.x), b=ns(d*6.5+vS.x*3.7);
        float e=0.30+0.22*a+0.52*b*b*b; float k=smoothstep(e,e-0.07,r);
        vec2 q=vQ*4.2+vS.x*9.0, ce=floor(q); vec2 o=vec2(h2(ce),h2(ce+7.3)); float dd=length(fract(q)-(0.3+0.4*o)); k=max(k,smoothstep(0.24*h2(ce+3.1),0.02,dd)*step(r,0.92)*step(0.45,h2(ce+1.7)));
        float al=k*vS.y; if(al<0.02) discard;
        float n1=ns(vW.xz*9.0), n2=ns(vW.zx*9.0+4.0); vec3 n=normalize(vec3((n1-0.5)*0.55,1.0,(n2-0.5)*0.55)), v=normalize(cameraPosition-vW), h=normalize(v+normalize(vec3(-0.35,0.55,-0.75)));
        float sp=pow(max(dot(n,h),0.0),160.0), fr=pow(1.0-max(dot(n,v),0.0),4.0);
        vec3 c=vC*(0.16+0.20*n1)*(0.55+0.45*smoothstep(e,e-0.3,r))+vec3(0.42,0.52,0.72)*(sp*0.16+fr*0.035);
        gl_FragColor=vec4(c,al*0.93);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }` }));
  sm.frustumCulled=false; sm.renderOrder=1; scene.add(sm); let si=0;
  function splat(x,y,z,r,color,life){ const lim=low()?80:SN, i=si++%lim; S.iP.setXYZW(i,x,y+0.02+(i%40)*0.0006,z,r); S.iA.setXYZW(i,uT.value,life||26,Math.random()*30,Math.random()*6.28);
    C.set(color).convertSRGBToLinear(); S.iC.setXYZ(i,C.r,C.g,C.b); S.iP.needsUpdate=S.iA.needsUpdate=S.iC.needsUpdate=true; S.g.instanceCount=Math.max(S.g.instanceCount,i+1); }
  function drop(x,y,z,vx,vy,vz,s,color,sp){ const d=dr[di++%(low()?200:N)]; d.life=2.2; d.x=x; d.y=y; d.z=z; d.vx=vx; d.vy=vy; d.vz=vz; d.s=s; d.sp=sp==null?0.3:sp; C.set(color).convertSRGBToLinear(); d.r=C.r; d.g=C.g; d.b=C.b; }
  // kúpos fröccs: (dx,dy,dz) az irány, spread 0..1
  function jet(x,y,z,dx,dy,dz,n,speed,spread,cols,size){ if(low()) n=Math.ceil(n*0.5); cols=cols||GORE_COL();
    for(let i=0;i<n;i++){ const v=speed*(0.35+Math.random()*0.8); drop(x+rand(-0.06,0.06),y+rand(-0.06,0.06),z+rand(-0.06,0.06), (dx+rand(-1,1)*spread)*v,(dy+rand(-1,1)*spread)*v,(dz+rand(-1,1)*spread)*v, (size||0.05)*rand(0.45,1.6), pick(cols)); } }
  function update(dt){ uT.value+=dt; let n=0;
    for(const d of dr){ if(d.life<=0) continue; d.life-=dt; d.vy-=15*dt; const k=1-0.6*dt; d.vx*=k; d.vz*=k; d.x+=d.vx*dt; d.y+=d.vy*dt; d.z+=d.vz*dt;
      if(d.y<=GROUND_Y+0.03){ d.life=0; if(Math.random()<d.sp){ C.setRGB(d.r,d.g,d.b).convertLinearToSRGB(); splat(d.x,groundAt(d.x,d.z,GROUND_Y+0.6),d.z,d.s*rand(4,9)+0.08,C.getHex(),14); } continue; }
      D.iP.setXYZ(n,d.x,d.y,d.z); D.iV.setXYZ(n,d.vx,d.vy,d.vz); D.iC.setXYZW(n,d.r,d.g,d.b,d.s); n++; }
    D.g.instanceCount=n; dm.visible=n>0; if(n){ D.iP.needsUpdate=D.iV.needsUpdate=D.iC.needsUpdate=true; } }
  function reset(){ for(const d of dr) d.life=0; for(let i=0;i<SN;i++) S.iA.setXYZW(i,-999,1,0,0); S.iA.needsUpdate=true; D.g.instanceCount=0; S.g.instanceCount=0; }
  function warm(x,y,z){ dm.visible=true; for(let i=0;i<8;i++) drop(x,y+1,z,0,1,0,0.1,0x8a0d10,0); splat(x,y,z,1,0x8a0d10); update(0.016); }
  return { drop, jet, splat, update, reset, warm };
})();

/* ---------- CAFATOK: pattogó hús-, csont-, jég- és kődarabok (2 példányosított háló) ---------- */
const GIBS=(function(){
  const mk=(geo,n,rough)=>{ const im=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:rough,metalness:0.02}),n); im.castShadow=false; im.receiveShadow=true; im.frustumCulled=false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for(let i=0;i<n;i++) im.setColorAt(i,new THREE.Color(1,1,1)); im.count=0; im.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
  const chunkGeo=(function(){ const g=jitter(new THREE.IcosahedronGeometry(1,1),0.34,0.26); g.scale(1,0.72,0.86); g.computeVertexNormals(); return g; })();
  const boneGeo=(function(){ const p=[[0.05,-1],[0.36,-0.92],[0.34,-0.72],[0.17,-0.55],[0.15,0.5],[0.32,0.7],[0.40,0.88],[0.05,1]].map(a=>new THREE.Vector2(a[0],a[1])); return new THREE.LatheGeometry(p,7); })();
  const K=[ {im:mk(chunkGeo,150,0.42), n:150}, {im:mk(boneGeo,50,0.6), n:50} ];
  for(const k of K){ k.p=[]; k.i=0; for(let i=0;i<k.n;i++) k.p.push({life:0,pos:new THREE.Vector3(),vel:new THREE.Vector3(),q:new THREE.Quaternion(),ax:new THREE.Vector3(1,0,0),w:0,s:1,c:new THREE.Color(),wet:0}); }
  const M=new THREE.Matrix4(), S=new THREE.Vector3(), Q=new THREE.Quaternion();
  function spawn(kind,x,y,z,vx,vy,vz,size,color,life,wet){ const k=K[kind], g=k.p[k.i++%(gfxTier==='low'?k.n>>1:k.n)]; g.life=life||rand(3.5,6); g.pos.set(x,y,z); g.vel.set(vx,vy,vz); g.ax.set(rand(-1,1),rand(-1,1),rand(-1,1)).normalize(); g.w=rand(6,20);
    g.q.setFromAxisAngle(g.ax,rand(0,6.28)); g.s=size; g.c.set(color).convertSRGBToLinear(); g.wet=wet==null?1:wet; }
  function burst(x,y,z,n,speed,o){ o=o||{}; if(gfxTier==='low') n=Math.ceil(n*0.55); const cols=o.cols||(SET.gore?[0x9c2622,0x7a1618,0xb04a38,0x6f7f4c]:[0x7fae50,0x5f8a5a,0xa0c070]);
    for(let i=0;i<n;i++){ const a=rand(0,6.283), v=speed*rand(0.35,1), u=rand(0.2,1); spawn(o.bone?1:0,x+rand(-0.25,0.25),y+rand(-0.3,0.35),z+rand(-0.25,0.25), Math.cos(a)*v*(1-u*0.4)+(o.vx||0),u*speed*0.85+(o.up||1.5),Math.sin(a)*v*(1-u*0.4)+(o.vz||0), (o.size||0.1)*rand(0.55,1.5), pick(cols), o.life, o.wet); } }
  function update(dt){ for(const k of K){ let n=0;
    for(const g of k.p){ if(g.life<=0) continue; g.life-=dt; const p=g.pos, v=g.vel;
      if(g.w>0){ v.y-=15*dt; p.addScaledVector(v,dt); g.q.premultiply(Q.setFromAxisAngle(g.ax,g.w*dt)); const f=GROUND_Y+mobGround(p.x,p.z)+g.s*0.6;
        if(p.y<f){ p.y=f; if(g.wet>0 && v.y<-2.5){ g.wet-=0.5; BLOOD.splat(p.x,groundAt(p.x,p.z,GROUND_Y+0.6),p.z,g.s*rand(2.2,4),pick(GORE_COL()),20); }
          if(v.y<-1.6){ v.y*=-0.36; v.x*=0.6; v.z*=0.6; g.w*=0.55; } else { v.set(0,0,0); g.w=0; } }
        else if(g.wet>0 && Math.random()<dt*14) BLOOD.drop(p.x,p.y,p.z,v.x*0.3,v.y*0.3,v.z*0.3,0.022,GORE_COL()[1],0.25); }
      const s=g.s*Math.min(1,g.life*2); M.compose(p,g.q,S.set(s*(k===K[1]?0.45:1),s,s*(k===K[1]?0.45:1))); k.im.setMatrixAt(n,M); k.im.setColorAt(n,g.c); n++; }
    k.im.count=n; k.im.visible=n>0; if(n){ k.im.instanceMatrix.needsUpdate=true; k.im.instanceColor.needsUpdate=true; } } }
  function reset(){ for(const k of K){ for(const g of k.p) g.life=0; k.im.count=0; } }
  function warm(x,y,z){ burst(x,y+1,z,4,2); burst(x,y+1,z,3,2,{bone:true}); update(0.016); }
  return { spawn, burst, update, reset, warm };
})();

/* ---------- KIVÉGZÉSEK ---------- */
const EXEC_IDS=['ragdoll','decap','headpop','bisect','legs','pin','gib','inferno','shatter','bloat','overload','splat','launch','storm','bowl','chain'];
const CARN={ blasts:[], corpses:[], recent:[], multi:0, multiT:0, bestMulti:0, blood:0, frenzy:0, frenzies:0, hitStop:0, kinds:{}, album:loadJSON('mr_album')||{}, bounty:null, bountyN:0, seen:0, packQ:[], packT:9, feed:[] };
const _cv=new THREE.Vector3(), _cv2=new THREE.Vector3(), _cq=new THREE.Quaternion(), _ca=new THREE.Vector3();
const corpseMax=()=>gfxTier==='low'?5:(gfxTier==='medium'?9:14);

// melyik kivégzés jár ennek a halálnak? src: 'arrow' | 'bite' (a farkas) | 'dot' | 'grav' | 'slam' | 'push' | 'storm' | 'nova' | 'chain' | 'bowl' | 'trap' | 'spell' | …
function pickExecution(m, head, src, kx){
  if(!m.gen || m.typeId==='wisp') return null;   // a lidérc szellem: marad a szertefoszlás
  const el=(kx && kx.el && kx.el!=='base')?kx.el:m.statusEl, over=Math.max(0,-m.hp)/(m.maxHp||1), pow=kx?kx.pow:0.6;
  if(m.boss) return 'gib';
  if(src==='slam') return 'splat';
  if(src==='push') return 'launch';
  if(src==='storm' && (!el || Math.random()<0.4)) return 'storm';
  if(m.typeId==='brute' && !m.noSplit) return 'gib';   // a Kőbunkó szétrobban, a szilánkjai élve hullanak ki belőle
  if(kx && kx.log) return Math.random()<0.7?'launch':'gib';   // rönkcsapda: elsodorja, és a repülő test a többit is ledönti
  if(m.frozenSolid>0 || src==='nova' || el==='ice') return 'shatter';
  if(src==='bite' && (!el || Math.random()<0.5)){ const r=Math.random(); return r<0.30?'legs':r<0.52?'decap':r<0.70?'bisect':'ragdoll'; }   // a farkas letépi, amit ér
  if(CARN.frenzy>0 && Math.random()<0.6) return 'gib';
  if(head) return (over>0.45 || (kx && kx.perfect) || pow>1.05)?'headpop':'decap';
  if(el==='fire') return Math.random()<0.7?'inferno':'gib';
  if(el==='poison') return 'bloat';
  if(el==='lightning') return 'overload';
  if(kx){ if(kx.leg) return 'legs';
    if(pow>0.7 && pinTarget(m,kx)) return 'pin';
    if(over>0.75) return 'gib';
    return Math.random()<0.42?'bisect':'ragdoll'; }
  return (over>0.4 || Math.random()<0.4)?'gib':'ragdoll';
}
// a nyíl irányában van-e 8 m-en belül fa / szikla / fal, amire felszegezhető
function pinTarget(m, kx){
  const p=m.g.position, y=p.y+(m.bodyCY||1), l=Math.hypot(kx.dx,kx.dz)||1, dx=kx.dx/l, dz=kx.dz/l, d=sweepSolids(p.x,y,p.z,p.x+dx*8,y,p.z+dz*8,0)*8, s=SWEEP.s;
  if(s && !s.iceWall && d>0.6 && y<solidTop(s)-0.3) return (kx.pin={x:p.x+dx*(d-0.28),z:p.z+dz*(d-0.28),d,dx,dz});
  return null;
}
function tintCorpse(m, hex, k, emi){ const c=_tc.set(hex).convertSRGBToLinear(), L=((m.gen&&m.gen._mats)||[]).concat(m._batchMats||[]); for(const x of L){ if(x===m.eyeMat||!x.color) continue; x.color.lerp(c,k); if(x.emissive && emi!=null){ x.emissive.copy(c); x.emissiveIntensity=emi; } } }
const _tc=new THREE.Color();

// testrész leválasztása: o ízület-csoport, (cx,cy,cz) a tömegközéppontja a saját terében, r a "vastagsága"
function cutPart(m, o, cx, cy, cz, r, stump){
  severSkin(m,o); m.g.attach(o); const s=o.scale, c=new THREE.Vector3(cx*s.x,cy*s.y,cz*s.z), q=o.quaternion;
  const part={ o, c, r, q, pos:new THREE.Vector3().copy(c).applyQuaternion(q).add(o.position), v:new THREE.Vector3(), w:new THREE.Vector3(rand(-6,6),rand(-6,6),rand(-6,6)), rest:0, hits:0, stump:stump!==false, body:false };
  m.corpse.parts.push(part); return part; }
// a világ-sebességet a troll (elforgatott, skálázott) terébe viszi
function push(m, part, vx, vy, vz, spin){ const s=m.scale||1, y=-m.g.rotation.y, c=Math.cos(y), n=Math.sin(y); part.v.set((vx*c+vz*n)/s, vy/s, (-vx*n+vz*c)/s); if(spin!=null) part.w.multiplyScalar(spin); part.rest=0; return part; }
function cutHead(m){ return cutPart(m,m.head,0,0.08,0,0.30); }
function cutArm(m,k){ m.elbows[k].rotation.x=rand(-1.1,-0.1); return cutPart(m,m.arms[k],0,-0.55,0,0.14); }
function cutLeg(m,k){ m.knees[k].rotation.x=rand(0.1,1.1); return cutPart(m,m.legs[k],0,-0.5,0,0.17); }
function cutBody(m, legs){ if(legs) for(const k of legs) m.pelvis.attach(m.legs[k]); const b=cutPart(m,m.pelvis,0,0.42,0,0.42,!legs||legs.length<2); b.body=true; return b; }
function partWorld(m, part, out){ out.copy(part.c).negate().applyQuaternion(part.q).add(part.pos); return m.g.localToWorld(out); }

function startExecution(m, id, head, src, kx){
  if(SET.gore) _rimGore.value.set(0.30,0.010,0.016); else _rimGore.value.set(0.10,0.26,0.03);   // a levágott részek belső színe
  const p=m.g.position, s=m.scale||1, by=p.y+(m.bodyCY||1);
  let dx=kx?kx.dx:p.x-player.pos.x, dz=kx?kx.dz:p.z-player.pos.z; const l=Math.hypot(dx,dz)||1; dx/=l; dz/=l;
  const pow=kx?Math.min(1.6,kx.pow):0.8, C=m.corpse={ id, t:0, ph:0, life:gfxTier==='low'?2.6:4.6, parts:[], dx, dz, pow, src, el:(kx&&kx.el!=='base'?kx.el:null)||m.statusEl, gore:true, seed:Math.random()*9, y0:p.y, bowled:null, depth:m._chain||0 };
  // a gyökérhez kötött kellékek (tüske, moha, beállt nyíl) a törzzsel mozogjanak; fény-foltok el
  m.g.rotation.x=0; m.g.rotation.z=0; m.g.updateMatrixWorld(true);
  for(const o of m.g.children.slice()){ if(o.isSkinnedMesh||o===m.pelvis||o===m.legs.L||o===m.legs.R||o===m.hpbar) continue;
    if(o.isSprite || (o.isMesh && (o.geometry===TROLL_BLOB_GEO || (o.material&&o.material.transparent)))){ o.visible=false; continue; } m.pelvis.attach(o); }
  CARN.corpses.push(m); while(CARN.corpses.length>corpseMax()){ const o=CARN.corpses.shift(); if(o.corpse) o.corpse.life=Math.min(o.corpse.life,o.corpse.t); }
  const cols=GORE_COL(), hx=_cv2.set(0,m.headCY||2,0); hx.add(p);
  const bigSplat=(r,n)=>{ BLOOD.splat(p.x,groundAt(p.x,p.z,GROUND_Y+0.6),p.z,r*s,cols[0],30); for(let i=0;i<(n||2);i++){ const a=rand(0,6.28), d=r*s*rand(0.5,1.1); BLOOD.splat(p.x+Math.cos(a)*d+dx*0.6,GROUND_Y+0.001,p.z+Math.sin(a)*d+dz*0.6,r*s*rand(0.3,0.6),cols[1],26); } };
  switch(id){
    case 'decap': { push(m,cutHead(m),dx*rand(3,5.5),rand(5,7),dz*rand(3,5.5),1.7); BLOOD.jet(hx.x,hx.y-0.25*s,hx.z,dx*0.4,1,dz*0.4,26,6.5,0.35); C.neck=true; hitStop(0.07); break; }
    case 'headpop': { m.head.scale.setScalar(0.0001); BLOOD.jet(hx.x,hx.y,hx.z,dx*0.6,0.5,dz*0.6,46,8,0.8); GIBS.burst(hx.x,hx.y,hx.z,9,5.5,{size:0.075*s,vx:dx*3,vz:dz*3}); GIBS.burst(hx.x,hx.y,hx.z,4,5,{bone:true,size:0.09*s,cols:[0xfff4d8,0xe8d8b0],vx:dx*3,vz:dz*3});
      goreMist(hx.x,hx.y,hx.z,1.1*s); FXD.shock(hx.x,hx.y,hx.z,1.6*s,0.28,0.6); C.neck=true; C.ph=0.25; hitStop(0.09); break; }
    case 'bisect': { const b=cutBody(m,null); push(m,b,dx*(3+3*pow),rand(3.2,4.8),dz*(3+3*pow),0.9); C.stand=p.y>GROUND_Y+mobGround(p.x,p.z)+0.4?0:rand(0.35,0.7); BLOOD.jet(p.x,p.y+1.05*s,p.z,dx*0.3,1,dz*0.3,34,5.5,0.55); GIBS.burst(p.x,p.y+1.05*s,p.z,6,3.4,{size:0.085*s,vx:dx*2,vz:dz*2}); bigSplat(0.9); hitStop(0.05); break; }
    case 'legs': { const k=Math.random()<0.5?'L':'R', o=k==='L'?'R':'L'; push(m,cutLeg(m,k),dx*4+rand(-1.5,1.5),rand(3.5,5),dz*4+rand(-1.5,1.5),1.6); const b=push(m,cutBody(m,[o]),dx*1.5,1.6,dz*1.5,0.25); b.w.x=-3.5; BLOOD.jet(p.x,p.y+0.8*s,p.z,dx*0.5,0.5,dz*0.5,24,5,0.5); bigSplat(0.7,1); break; }
    case 'pin': { C.pin=kx.pin; C.from={x:p.x,z:p.z}; C.dur=Math.max(0.05,C.pin.d/26); C.life+=2.2; BLOOD.jet(p.x,by,p.z,dx,0.2,dz,18,9,0.25); break; }
    case 'launch': { const b=push(m,cutBody(m,['L','R']),dx*rand(11,14),rand(5.5,7.5),dz*rand(11,14),1.1); C.bowl=new Set(); BLOOD.jet(p.x,by,p.z,dx,0.5,dz,16,7,0.4); hitStop(0.05); break; }
    case 'splat': { C.life=3.4; tintCorpse(m,SET.gore?0x4a0a0c:0x2f5216,0.72); bigSplat(1.7,5); BLOOD.jet(p.x,GROUND_Y+0.25,p.z,0,0.35,0,46,8.5,0.9); GIBS.burst(p.x,GROUND_Y+0.3,p.z,12,6.5,{size:0.09*s}); GIBS.burst(p.x,GROUND_Y+0.3,p.z,5,6,{bone:true,size:0.1*s,cols:[0xfff4d8,0xe8d8b0]}); FXD.shock(p.x,GROUND_Y+0.3,p.z,3.2,0.35,0.8); DUSTPOOF.spawn(p.x,GROUND_Y,p.z,2.8*s); hitStop(0.06); break; }
    case 'inferno': { C.gore=false; C.run=rand(1.1,1.7); C.tg=null; m.arms.L.rotation.x=m.arms.R.rotation.x=-2.6; break; }
    case 'bloat': { C.fuse=0.62; break; }
    case 'overload': { C.gore=false; C.fuse=0.6; C.arc=0; break; }
    case 'shatter': { C.gore=false; C.fuse=0.09; tintCorpse(m,0xa9dcf5,0.8,0.12); break; }
    case 'storm': { tearApart(m,{up:rand(8,11),out:4.5,spin:1.6}); goreBlow(m,1); C.stormT=0.5; break; }
    case 'gib': { tearApart(m,{up:rand(4,6.5),out:6.5,spin:1.5,vx:dx*(2+3*pow),vz:dz*(2+3*pow)}); goreBlow(m,m.boss?2.4:(m.typeId==='brute'?1.35:1)); bigSplat(m.boss?2.4:1.35,4); break; }
    default: { const b=push(m,cutBody(m,['L','R']),dx*(3.5+6.5*pow),rand(2.6,4.2),dz*(3.5+6.5*pow),0.55); C.bowl=new Set(); if(src==='arrow'&&Math.random()<0.35) push(m,cutArm(m,pick(['L','R'])),dx*5+rand(-2,2),rand(4,6),dz*5+rand(-2,2),1.8); BLOOD.jet(p.x,by,p.z,dx,0.35,dz,26,8,0.35); bigSplat(0.7,1); }
  }
  if(AUD.squelch) AUD.squelch(id==='gib'||id==='splat'||id==='storm'||id==='headpop'?1:0.55);
}
// az egész test darabokra szakad
function tearApart(m,o){ const s=m.scale||1; const go=(q,ax,az)=>push(m,q,ax*o.out*rand(0.5,1)+(o.vx||0),o.up*rand(0.6,1.15),az*o.out*rand(0.5,1)+(o.vz||0),o.spin), a0=rand(0,6.28);
  const L=[]; if(m.head.scale.x>0.01) L.push(cutHead(m)); L.push(cutArm(m,'L'),cutArm(m,'R'),cutLeg(m,'L'),cutLeg(m,'R'));
  L.forEach((q,i)=>go(q,Math.cos(a0+i*1.257),Math.sin(a0+i*1.257))); const b=cutBody(m,null); push(m,b,(o.vx||0)*0.7+rand(-1,1),o.up*0.6,(o.vz||0)*0.7+rand(-1,1),0.7); }
function goreMist(x,y,z,r){ const c=GORE_COL(); for(let i=0;i<5;i++) SMK.spawn(x+rand(-0.35,0.35)*r,y+rand(-0.35,0.35)*r,z+rand(-0.35,0.35)*r,rand(-2.4,2.4),rand(-0.4,1.6),rand(-2.4,2.4),SET.gore?0x3a0406:0x2f5216,0.25*r,1.15*r,rand(0.28,0.5),1.2,2.2,0.26); }
function goreBlow(m,k){ const p=m.g.position, s=(m.scale||1)*Math.min(1.5,k), y=p.y+(m.bodyCY||1), brute=m.typeId==='brute';
  BLOOD.jet(p.x,y,p.z,0,0.45,0,Math.round(60*k),8.5,1); GIBS.burst(p.x,y,p.z,Math.round(16*k),7.5,{size:0.115*s,cols:brute?[0xa3b0a6,0x7f8a82,0xc23a34,0xb8ae94]:null,wet:brute?0.5:1}); GIBS.burst(p.x,y,p.z,Math.round(6*k),6.5,{bone:true,size:0.12*s,cols:[0xfff4d8,0xe8d8b0,0xe6dcc4]});
  goreMist(p.x,y,p.z,1.5*s); FXD.shock(p.x,y,p.z,2.6*s,0.32,0.75); FXD.punch(0.35*k); shake=Math.max(shake,0.34*k); LIT.pulse(p.x,y,p.z,SET.gore?0xff5a3a:0x9fdc4a,2.2,5,0.18); hitStop(0.06);
  const d=Math.hypot(p.x-player.pos.x,p.z-player.pos.z); if(d<4.2 && running) screenBlood(1-d/5.2); }
function hitStop(s){ if(!coop && running) CARN.hitStop=Math.max(CARN.hitStop,s); }

// késleltetett láncrobbanás (egyjátékos): a halott troll magával rántja a szomszédait
function chainBlast(m, el, r, mul, delay){ if(coop||!running) return; const C=m.corpse, p=m.g.position; if(C && C.depth>=7) return;
  CARN.blasts.push({t:delay==null?0.1:delay, x:p.x, z:p.z, el, r:r*(CARN.frenzy>0?1.35:1), dmg:Math.min(400,(m.maxHp||40)*mul*(CARN.frenzy>0?1.6:1)), src:m, depth:(C?C.depth:0)+1}); }
function updateBlasts(dt){ for(let i=CARN.blasts.length-1;i>=0;i--){ const b=CARN.blasts[i]; b.t-=dt; if(b.t>0) continue; CARN.blasts.splice(i,1);
    for(const o of nearestTrolls(b.x,b.z,b.src,b.r,8)){ if(!o.alive||coopIsRemote(o)) continue; const d=Math.hypot(o.g.position.x-b.x,o.g.position.z-b.z), k=1-0.45*Math.min(1,d/b.r);
      o.hp-=b.dmg*k*(o.boss?0.25:1); o.hurtFlash=0.2; if(b.el && o.hp>0) applyStatus(o,b.el,null,1); if(o.hp<=0&&o.alive){ o._chain=b.depth; killMonster(o,false,'chain'); } } } }

// a halál-animáció léptetése; hamis = eltávolítható
function tickCorpse(m, dt){
  const C=m.corpse, g=m.g, p=g.position, s=m.scale||1; C.t+=dt; const t=C.t;
  if(t>C.life){ p.y-=dt*0.75*s; return t<C.life+1.15; }   // elnyeli a láp
  if(C.id==='decap'||C.id==='headpop'){   // fejetlen test: vérszökőkút, tántorgás, összeesés
    if(!C.fell){ const k=C.ph+t+(C.y0>GROUND_Y+mobGround(p.x,p.z)+0.4?1:0), w=Math.sin(k*13); m.arms.L.rotation.x=-0.6+w*0.8; m.arms.R.rotation.x=-0.6-w*0.8; m.pelvis.rotation.z=w*0.10; m.pelvis.rotation.x=-0.16*Math.sin(k*5); m.legs.L.rotation.x=w*0.4; m.legs.R.rotation.x=-w*0.4; p.x+=C.dx*dt*0.9; p.z+=C.dz*dt*0.9;
      C.jet=(C.jet||0)-dt; if(C.jet<=0){ C.jet=0.03; g.updateMatrixWorld(true); _cv.set(0,(m.headCY/s)-1.45,0); m.torso.localToWorld(_cv); const pul=0.65+0.35*Math.sin(t*26); BLOOD.jet(_cv.x,p.y+(m.headCY||2)-0.30*s,_cv.z,0.05,1,0.05,3,6.2*pul,0.16,null,0.04); }
      if(k>0.62){ C.fell=true; const b=push(m,cutBody(m,['L','R']),C.dx*1.4,0.8,C.dz*1.4,0.12); b.w.x+=2.4; } } }
  else if(C.id==='bisect'){ if(!C.fell && t>C.stand){ C.fell=true; const a=rand(0,6.28); push(m,cutLeg(m,'L'),Math.cos(a)*0.9,0.4,Math.sin(a)*0.9,0.22); push(m,cutLeg(m,'R'),-Math.cos(a)*0.9,0.4,-Math.sin(a)*0.9,0.22); }
    else if(!C.fell){ const w=Math.sin(t*17)*0.12; m.legs.L.rotation.x=w; m.legs.R.rotation.x=-w; if(Math.random()<dt*50) BLOOD.jet(p.x,p.y+0.95*s,p.z,0,1,0,2,3.4,0.25); } }
  else if(C.id==='pin'){ const k=t/C.dur;
    if(k<1){ p.x=lerp(C.from.x,C.pin.x,k); p.z=lerp(C.from.z,C.pin.z,k); p.y=C.y0+0.45*k*s; m.pelvis.rotation.x=0.45*k; }
    else if(!C.hit){ C.hit=true; p.set(C.pin.x,C.y0+0.45*s,C.pin.z); g.rotation.y=Math.atan2(-C.dx,-C.dz); const y=p.y+(m.bodyCY||1); BLOOD.jet(p.x,y,p.z,-C.dx*0.5,0.3,-C.dz*0.5,34,5.5,0.7); GIBS.burst(p.x,y,p.z,4,3,{size:0.06*s,vx:-C.dx*2,vz:-C.dz*2}); BLOOD.splat(p.x-C.dx*0.4,GROUND_Y,p.z-C.dz*0.4,1.1*s,GORE_COL()[0],28); FXD.shock(p.x,y,p.z,1.7,0.25,0.6); shake=Math.max(shake,0.3); hitStop(0.05); if(AUD.squelch) AUD.squelch(0.8); }
    else if(!C.fell){ const h=t-C.dur, sw=Math.sin(h*9)*0.35*Math.exp(-h*2.2); m.pelvis.rotation.x=0.12+sw*0.2; m.head.rotation.x=lerp(m.head.rotation.x,0.75,dt*5); for(const k2 of ['L','R']){ m.arms[k2].rotation.x=-0.25+sw; m.elbows[k2].rotation.x=-0.1; m.legs[k2].rotation.x=sw*(k2==='L'?1:-0.7); m.knees[k2].rotation.x=0.25; }
      if(Math.random()<dt*9*Math.exp(-h*0.5)) BLOOD.drop(p.x+rand(-0.1,0.1),p.y+rand(0.5,1.2)*s,p.z+rand(-0.1,0.1),0,-0.5,0,0.035,GORE_COL()[0],0.5);
      if(t>C.life-1.6){ C.fell=true; push(m,cutBody(m,['L','R']),-C.dx*0.9,0,-C.dz*0.9,0.15); } } }
  else if(C.id==='splat'){ const k=Math.min(1,t/0.07); g.scale.set(s*(1+0.55*k),s*(1-0.87*k),s*(1+0.55*k)); p.y=GROUND_Y+mobGround(p.x,p.z)+0.02; }
  else if(C.id==='inferno' && !C.fell){   // ÉLŐ FÁKLYA: rohan a társai közé, aztán felrobban
    if(!C.tg||!C.tg.alive) C.tg=nearestTrolls(p.x,p.z,m,14,1)[0]||null;
    let ax=C.tg?C.tg.g.position.x-p.x:Math.cos(C.seed+t*2), az=C.tg?C.tg.g.position.z-p.z:Math.sin(C.seed+t*2); const d=Math.hypot(ax,az)||1; ax/=d; az/=d; const r=resolveMove(p.x+ax*6.4*dt,p.z+az*6.4*dt,GROUND_Y); p.x=r.x; p.z=r.z; g.rotation.y=Math.atan2(ax,az);
    const w=t*17; m.legs.L.rotation.x=Math.sin(w)*0.95; m.legs.R.rotation.x=-Math.sin(w)*0.95; m.knees.L.rotation.x=Math.max(0,-Math.sin(w))*1.1; m.knees.R.rotation.x=Math.max(0,Math.sin(w))*1.1; m.arms.L.rotation.x=-2.7+Math.sin(w*1.3)*0.5; m.arms.R.rotation.x=-2.7+Math.cos(w*1.2)*0.5; m.arms.L.rotation.z=0.35; m.arms.R.rotation.z=-0.35; p.y=GROUND_Y+mobGround(p.x,p.z)+Math.abs(Math.sin(w))*0.10; if(m.jaw) m.jaw.rotation.x=0.5;
    tintCorpse(m,0x0c0806,Math.min(1,dt*1.6)); VFX.hold(C,p.x,GROUND_Y+0.35*s,p.z,0.62*s,2.7*s,VFX.PAL.fire,0.85); LIT.frame(p.x,p.y+1.4*s,p.z,0xff8a3a,2.4,8); FXD.heat(p.x,p.y+2.0*s,p.z,1.5*s,0.6);
    if(Math.random()<dt*34) RP.spawn(p.x+rand(-0.4,0.4),p.y+rand(0.6,2.2)*s,p.z+rand(-0.4,0.4),-ax*1.5,rand(1.5,3.5),-az*1.5,pick([0xff8a3a,0xffc24d]),rand(0.12,0.24),0.02,rand(0.5,0.9),-1,1);
    if(t>C.run || (C.tg && d<1.2+(C.tg.bodyR||0.6))){ C.fell=true; C.t=0; C.life=3.4; const y=p.y+1.1*s; VFX.ball(p.x,y,p.z,0.5*s,2.7*s,0.6,VFX.PAL.fire); LIT.pulse(p.x,y,p.z,0xff8a3a,5,11,0.5); FXD.shock(p.x,y,p.z,4,0.45,1); FXD.punch(0.4); EFX.ring(p.x,GROUND_Y+0.06,p.z,0xff8a3a,0.5,4.4*s,0.5,0.8); VFX.decal(p.x,GROUND_Y,p.z,2.2*s,0,0x120805,0.8,14,0xff6a1a,3);
      VFX.spray(p.x,y,p.z,26,[0xffd27a,0xff8a3a,0xff5a2a],10,{up:0,lift:2,life:0.8,grav:8,w:0.024,len:0.055}); tintCorpse(m,0x0e0a08,0.92); tearApart(m,{up:6,out:6,spin:1.6}); GIBS.burst(p.x,y,p.z,12,7,{size:0.1*s,cols:[0x17100c,0x2a1a12,0x4a1a10],wet:0}); GIBS.burst(p.x,y,p.z,5,6,{bone:true,size:0.11*s,cols:[0x3a3028,0x6a5a48],wet:0}); shake=Math.max(shake,0.38); if(AUD.slam) AUD.slam(); chainBlast(m,'fire',3.4,0.55,0); } }
  else if(C.id==='bloat' && !C.fell){ const k=Math.min(1,t/C.fuse), wob=Math.sin(t*46)*0.05*k; m.pelvis.scale.set(1+0.85*k*k+wob,1+0.35*k*k-wob,1+0.85*k*k+wob); m.head.rotation.x=-0.5*k; for(const a of ['L','R']) m.arms[a].rotation.z=(a==='L'?-1:1)*1.1*k; tintCorpse(m,0x9fdc4a,Math.min(1,dt*3.5),0.25*k); LIT.frame(p.x,p.y+1.2*s,p.z,0x9fdc4a,1.2*k,5);
    if(k>=1){ C.fell=true; C.t=0; C.life=3.8; const y=p.y+1.2*s, ac=[0x9fdc4a,0x6fae2a,0xc8f26a]; m.pelvis.scale.setScalar(1); tearApart(m,{up:5,out:5.5,spin:1.3}); BLOOD.jet(p.x,y,p.z,0,0.6,0,54,8,1,ac,0.045); GIBS.burst(p.x,y,p.z,12,6,{size:0.1*s,cols:[0x6f8a2a,0x4a6a1c,0x7c4a26],wet:0});
      for(let i=0;i<5;i++){ const a=rand(0,6.28),d=rand(0.3,2.2); BLOOD.splat(p.x+Math.cos(a)*d,GROUND_Y,p.z+Math.sin(a)*d,rand(0.6,1.4)*s,ac[i%3],18); } POISONCLOUD.spawn(p.x,GROUND_Y,p.z,3.2*s); LIT.pulse(p.x,y,p.z,0x9fdc4a,3,8,0.4); FXD.shock(p.x,y,p.z,3,0.4,0.8); shake=Math.max(shake,0.3); if(AUD.squelch) AUD.squelch(1.2); chainBlast(m,'poison',3.6,0.45,0); } }
  else if(C.id==='overload' && !C.fell){ const j=()=>rand(-1,1); p.y=C.y0+0.35*Math.min(1,t*5); m.head.rotation.set(-0.6+j()*0.25,j()*0.3,j()*0.3); for(const a of ['L','R']){ m.arms[a].rotation.set(j()*0.35-0.3,0,(a==='L'?-1:1)*1.25+j()*0.25); m.legs[a].rotation.set(j()*0.3,0,(a==='L'?-1:1)*0.25); } tintCorpse(m,0x0b0a12,Math.min(1,dt*4)); C.arc-=dt; const y=p.y+(m.bodyCY||1); LIT.frame(p.x,y,p.z,0xb9a4ff,1.6+Math.random()*2.6,8);
    if(C.arc<=0){ C.arc=0.05; const a=rand(0,6.28), L=rand(0.9,2.2)*s; EFX.bolt(p.x,y+rand(-0.6,0.8),p.z,p.x+Math.cos(a)*L,Math.max(GROUND_Y+0.05,y+rand(-1.4,1.2)),p.z+Math.sin(a)*L,Math.random()<0.5?0xffffff:0xb48cff,0.10,0.09); }
    if(t>C.fuse){ C.fell=true; C.t=0; C.life=3.2; VFX.column(p.x,GROUND_Y,p.z,0.4*s,14,0xcdbcff,0.2); LIT.pulse(p.x,y,p.z,0xcdbcff,6,12,0.3); FXD.shock(p.x,y,p.z,3.2,0.3,0.9); tintCorpse(m,0x0c0b12,0.9); tearApart(m,{up:7,out:5.5,spin:2}); GIBS.burst(p.x,y,p.z,14,7,{size:0.085*s,cols:[0x14131a,0x24222c,0x3a3644],wet:0}); GIBS.burst(p.x,y,p.z,5,6,{bone:true,size:0.11*s,cols:[0x57525e,0x8a8494],wet:0}); VFX.spray(p.x,y,p.z,22,[0xffffff,0xd8ccff,0x9a78ff],13,{up:-0.3,life:0.3,grav:3,drag:4,w:0.014,len:0.03}); shake=Math.max(shake,0.35); if(AUD.zap) AUD.zap();
      const nx=nearestTrolls(p.x,p.z,m,6,3); for(const o of nx) EFX.bolt(p.x,y,p.z,o.g.position.x,o.g.position.y+(o.bodyCY||1),o.g.position.z,0xffffff,0.16,0.22); chainBlast(m,'lightning',5.2,0.42,0.05); } }
  else if(C.id==='shatter' && !C.fell && t>C.fuse){ C.fell=true; const y=p.y+1.1*s, ic=[0xbfe9ff,0xe8f8ff,0x8fd4ff,0x6fb9e6]; tearApart(m,{up:3.4,out:6.5,spin:1.4,vx:C.dx*2.5,vz:C.dz*2.5}); GIBS.burst(p.x,y,p.z,26,7,{size:0.10*s,cols:ic,wet:0}); GIBS.burst(p.x,y,p.z,5,5,{size:0.07*s}); VFX.spray(p.x,y,p.z,26,[0xffffff,0xbfe9ff,0x8fd4ff],10,{up:-0.2,lift:1,life:0.55,grav:13,w:0.024,len:0.03}); LIT.pulse(p.x,y,p.z,0x9fdcff,3,7,0.3); FXD.shock(p.x,y,p.z,2.4,0.3,0.6); shake=Math.max(shake,0.3); hitStop(0.05); chainBlast(m,'ice',2.8,0.35,0.06); }
  // --- testrészek fizikája (a troll saját terében) ---
  const G=17/s, fl=(GROUND_Y-p.y)/s, up=MOB_STEPS.some(q=>Math.hypot(q[0]-p.x,q[1]-p.z)<q[2]+9), cy=Math.cos(g.rotation.y)*s, sy=Math.sin(g.rotation.y)*s; let moving=false;
  for(const q of C.parts){ if(q.rest>0.35) continue; moving=true; q.v.y-=G*dt; q.pos.addScaledVector(q.v,dt); const w=q.w.length(); if(w>1e-3) q.q.premultiply(_cq.setFromAxisAngle(_ca.copy(q.w).multiplyScalar(1/w),w*dt));
    const f=fl+q.r+(up?mobGround(p.x+q.pos.x*cy+q.pos.z*sy,p.z-q.pos.x*sy+q.pos.z*cy)/s:0); let air=true;
    if(q.pos.y<f){ q.pos.y=f; air=false; const vy=q.v.y*s;
      if(vy<-2.2){ if(q.hits<3){ q.hits++; g.localToWorld(_cv.copy(q.pos)); if(C.gore){ BLOOD.splat(_cv.x,groundAt(_cv.x,_cv.z,GROUND_Y+0.6),_cv.z,(q.body?0.75:0.38)*s*rand(0.8,1.3),pick(GORE_COL()),24); if(q.body) BLOOD.jet(_cv.x,GROUND_Y+0.15,_cv.z,0,0.5,0,8,4,0.8); } if(q.body){ DUSTPOOF.spawn(_cv.x,GROUND_Y,_cv.z,2.2*s,0.9); shake=Math.max(shake,0.12); if(AUD.squelch) AUD.squelch(0.35); } }
        q.v.y*=-0.3; q.v.x*=0.6; q.v.z*=0.6; q.w.multiplyScalar(0.45); }
      else { q.v.y=0; const fr=Math.exp(-dt*7); q.v.x*=fr; q.v.z*=fr; q.w.multiplyScalar(Math.exp(-dt*10)); if(Math.hypot(q.v.x,q.v.z)*s<0.25) q.rest+=dt; }
      _ca.set(0,1,0).applyQuaternion(q.q); if(!(q.o===m.head) && Math.abs(_ca.y)>0.06){ const h=_cv.set(_ca.x,0,_ca.z); if(h.lengthSq()<1e-4) h.set(1,0,0); h.normalize(); _cv2.crossVectors(_ca,h).normalize(); q.q.premultiply(_cq.setFromAxisAngle(_cv2,Math.min(0.5,Math.abs(_ca.y)*9*dt))); q.rest=Math.min(q.rest,0.2); } }
    if(q.body){ // elernyedt végtagok lengése + ütközés a világgal és a társakkal
      const fk=air?1:Math.exp(-dt*8), wv=Math.sin(t*15+C.seed); for(const a of ['L','R']) if(m.arms[a].parent!==g){ const sg=a==='L'?-1:1; m.arms[a].rotation.x=lerp(m.arms[a].rotation.x,air?-1.2+wv*sg*0.9:-0.4,dt*8); m.arms[a].rotation.z=lerp(m.arms[a].rotation.z,sg*(air?0.9:1.15),dt*6); }
      const sp=Math.hypot(q.v.x,q.v.z)*s; if(sp>3){ g.localToWorld(_cv.copy(q.pos)); const r=resolveMove(_cv.x,_cv.z,_cv.y-0.4), ddx=r.x-_cv.x, ddz=r.z-_cv.z;
        if(ddx*ddx+ddz*ddz>1e-4){ q.v.x*=-0.2; q.v.z*=-0.2; if(C.gore) BLOOD.jet(_cv.x,_cv.y,_cv.z,Math.sign(ddx)*0.4,0.3,Math.sign(ddz)*0.4,16,4.5,0.7); shake=Math.max(shake,0.2); if(AUD.squelch) AUD.squelch(0.6); }
        else if(C.bowl && !coop && running && sp>5) for(const o of monsters){ if(!o.alive||C.bowl.has(o)||coopIsRemote(o)) continue; const ox=o.g.position.x-_cv.x, oz=o.g.position.z-_cv.z, rr=(o.bodyR||0.6)+0.75*s; if(ox*ox+oz*oz>rr*rr) continue;   // TEKE: a repülő hulla ledönti a többit
          C.bowl.add(o); o.hp-=(18+0.4*(m.maxHp||40))*(o.boss?0.25:1); o.hurtFlash=0.25; o.rooted=Math.max(o.rooted||0,0.7); const n=Math.hypot(ox,oz)||1; if(!o.boss){ o.g.position.x+=ox/n*0.7; o.g.position.z+=oz/n*0.7; } BLOOD.jet(_cv.x,_cv.y,_cv.z,C.dx,0.4,C.dz,12,6,0.5); shake=Math.max(shake,0.22); if(AUD.hit) AUD.hit();
          if(o.hp<=0){ o._kx={src:'bowl',el:'base',dx:C.dx,dy:0,dz:C.dz,pow:0.8}; killMonster(o,false,'bowl'); } } } }
    else if(C.gore && air && q.stump){ q.dr=(q.dr||0)-dt; if(q.dr<=0){ q.dr=0.035; partWorld(m,q,_cv); BLOOD.drop(_cv.x,_cv.y,_cv.z,q.v.x*s*0.35+rand(-0.4,0.4),q.v.y*s*0.35+rand(0,0.8),q.v.z*s*0.35+rand(-0.4,0.4),rand(0.02,0.05),GORE_COL()[0],0.3); } }
    q.o.position.copy(q.c).negate().applyQuaternion(q.q).add(q.pos); }
  if(m.eyeMat) m.eyeMat.emissiveIntensity=Math.max(0,2*(1-t/0.8));
  return true;
}

/* ---------- JUTALMAK: többszörös ölés, változatosság, VÉRSZOMJ, vérdíj, album ---------- */
const MULTI_WIN=1.7, FRENZY_T=9;
// KÖZÉPSŐ HUD-OSZLOP: a főellenség-csík, ómen, (mobilon) vérszomj + vérdíj, majd a nagy feliratok EGYMÁS ALATT, egy oszlopban —
// így akkor sem takarják egymást, ha mind egyszerre látszik.
function buildTopStack(){ const s=document.createElement('div'), t=document.createElement('div'); s.id='topstack'; t.className='ts-top'; s.appendChild(t);
  const add=(p,e)=>{ if(e) p.appendChild(e); }; add(t,bossBarEl); if(MOBILE_INPUT) add(t,document.getElementById('frenzy')); add(t,document.getElementById('omenHud')); if(MOBILE_INPUT) add(t,cgEl.bounty);
  add(s,toastEl); add(s,calloutEl); document.body.appendChild(s); }
const cgEl=(function(){ const d=document.createElement('div'); d.id='carnage'; d.innerHTML='<div class="cg-multi"><b></b><span></span></div><div class="cg-feed"></div><div class="cg-bounty"><i></i><span></span><em></em></div>'; document.body.appendChild(d);
  const f=document.createElement('div'); f.id='frenzy'; f.innerHTML='<span></span><div><i></i></div>'; document.body.appendChild(f); const v=document.createElement('div'); v.id='frenzyfx'; document.body.appendChild(v); const b=document.createElement('div'); b.id='bloodscreen'; document.body.appendChild(b);
  return { root:d, multi:d.querySelector('.cg-multi'), mb:d.querySelector('.cg-multi b'), ms:d.querySelector('.cg-multi span'), feed:d.querySelector('.cg-feed'), bounty:d.querySelector('.cg-bounty'), bt:d.querySelector('.cg-bounty span'), be:d.querySelector('.cg-bounty em'), fr:f, frL:f.querySelector('span'), frF:f.querySelector('i'), fx:v, blood:b }; })();
buildTopStack();
// képernyőre fröccsenő vér: 3 előre rajzolt folt-réteg, csak az átlátszóság mozog
const screenBlood=(function(){ const urls={}; let el=null;
  function draw(col){ const c=document.createElement('canvas'); c.width=640; c.height=360; const x=c.getContext('2d'); let sd=7; const R=()=>{ sd=(sd*16807)%2147483647; return sd/2147483647; };
    for(let i=0;i<46;i++){ const a=R()*6.283, d=0.86+R()*0.42, px=320+Math.cos(a)*d*330, py=180+Math.sin(a)*d*185, r=4+R()*R()*44; x.fillStyle=col[i%col.length]; x.globalAlpha=0.55+R()*0.4; x.beginPath(); for(let k=0;k<=18;k++){ const t=k/18*6.283, q=r*(0.72+0.3*Math.sin(t*3+i)+0.16*Math.sin(t*7+i*2)); x.lineTo(px+Math.cos(t)*q,py+Math.sin(t)*q); } x.fill();
      if(r>16){ x.fillRect(px-r*0.07,py,r*0.14,r*(1.2+R()*2.4)); x.beginPath(); x.arc(px,py+r*2,r*0.11,0,6.3); x.fill(); } }
    return 'url('+c.toDataURL()+')'; }
  return function(k){ const key=SET.gore?'r':'g'; if(!urls[key]) urls[key]=draw(SET.gore?['#5c0609','#7c0c10','#3f0406']:['#3f7420','#5f9a2c','#2f5216']); cgEl.blood.style.backgroundImage=urls[key]; if(cgEl.blood.animate) cgEl.blood.animate([{opacity:Math.min(0.6,0.15+k*0.5)},{opacity:Math.min(0.42,0.10+k*0.36),offset:0.35},{opacity:0}],{duration:2300,easing:'ease-out'}); }; })();
function feedLine(txt, cls){ const e=document.createElement('div'); e.className=cls||''; e.textContent=txt; cgEl.feed.insertBefore(e,cgEl.feed.firstChild); while(cgEl.feed.children.length>4) cgEl.feed.removeChild(cgEl.feed.lastChild); setTimeout(()=>{ e.classList.add('out'); setTimeout(()=>e.remove(),350); },2300); }
function multiSplash(n){ const L=tr('ui.multi'), i=Math.min(L.length-1,n-2); cgEl.mb.textContent=L[i]+'!'; cgEl.ms.textContent=n+' '+tr('ui.multiSub'); const e=cgEl.multi; e.className='cg-multi'; reflow(e); e.className='cg-multi go t'+Math.min(4,1+(i>>1)); }
// minden ölésnél: visszaadja a pont-szorzót
function carnageScore(m, id, src){   // co-opban a pontot és a vérszomjat a szerver adja: ott csak a saját ölések kiírása fut le
  if(coop && !m._mine) return 1;
  const key=(src==='chain'||src==='bowl')?src:id; let mul=1;
  CARN.multi=CARN.multiT>0?CARN.multi+1:1; CARN.multiT=MULTI_WIN; if(CARN.multi>CARN.bestMulti) CARN.bestMulti=CARN.multi;
  if(CARN.multi>=2){ multiSplash(CARN.multi); mul+=0.15*Math.min(10,CARN.multi-1); if(AUD.multi) AUD.multi(CARN.multi); if(CARN.multi>=4){ FXD.punch(Math.min(1,0.3+CARN.multi*0.08)); gainUlt(2+CARN.multi); } if(CARN.multi===5||CARN.multi===9) slowT=Math.max(slowT,0.45); }
  if(key){ CARN.kinds[key]=(CARN.kinds[key]||0)+1; const fresh=CARN.recent.indexOf(key)<0; CARN.recent.push(key); if(CARN.recent.length>4) CARN.recent.shift();
    if(fresh) mul+=0.25;
    if(!CARN.album[key]){ CARN.album[key]=1; saveJSON('mr_album',CARN.album); const n=EXEC_IDS.filter(k=>CARN.album[k]).length; addScore(150); toast(tr('ui.newExec',{name:tr('ui.exec')[key],n,max:EXEC_IDS.length}),2000); }
    feedLine(tr('ui.exec')[key]+(fresh&&!coop?'  +25%':''), fresh?'fresh':'');
    if(CARN.frenzy<=0 && !coop){ CARN.blood=Math.min(100,CARN.blood+(m.runt?3:6)+(fresh?3:0)+Math.min(8,CARN.multi)); if(CARN.blood>=100) startFrenzy(); } }
  if(coop) return 1;
  if(CARN.frenzy>0){ CARN.frenzy=Math.min(FRENZY_T,CARN.frenzy+0.35); setHp(player.hp+2); }
  bountyKill(key, m);
  return mul; }
function startFrenzy(){ CARN.frenzy=FRENZY_T; CARN.blood=0; CARN.frenzies++; document.body.classList.add('frenzy'); callout(tr('ui.frenzyOn'),true); FXD.punch(1); shake=Math.max(shake,0.4); slowT=Math.max(slowT,0.35); if(AUD.frenzy) AUD.frenzy(); buzz(60); shotCd=0; }
function endFrenzy(){ CARN.frenzy=0; document.body.classList.remove('frenzy'); }
/* vérdíjak: mindig él egy apró feladat, teljesítve pont + VIHAR-töltés + gyógyulás, és azonnal jön a következő */
const BOUNTIES=[ {k:'decap',ids:['decap','headpop'],n:3}, {k:'multi',multi:4,n:1}, {k:'chain',ids:['chain'],n:3}, {k:'shatter',ids:['shatter'],n:3}, {k:'inferno',ids:['inferno'],n:3}, {k:'pin',ids:['pin','bowl','launch'],n:2}, {k:'overload',ids:['overload'],n:3}, {k:'bloat',ids:['bloat'],n:3}, {k:'vary',vary:5,n:5}, {k:'smash',ids:['splat','launch','bowl'],n:3} ];
function nextBounty(){ let b; do{ b=pick(BOUNTIES); }while(CARN.bounty && b.k===CARN.bounty.k); CARN.bounty={k:b.k, d:b, c:0, set:{}, n:b.n+(b.ids?Math.min(4,CARN.bountyN>>1):0)}; drawBounty(true); }
function drawBounty(pop){ const b=CARN.bounty; if(!b) return; cgEl.bt.textContent=tr('ui.bounties')[b.k].replace('{n}',b.d.multi||b.n); cgEl.be.textContent=b.c+'/'+b.n; if(pop){ cgEl.bounty.classList.remove('pop'); reflow(cgEl.bounty); cgEl.bounty.classList.add('pop'); } }
function bountyKill(key, m){ const b=CARN.bounty; if(!b) return; const d=b.d; let hit=false;
  if(d.multi) hit=CARN.multi>=d.multi; else if(d.vary){ if(key && !b.set[key]){ b.set[key]=1; hit=true; } } else hit=d.ids.indexOf(key)>=0;
  if(!hit) return; b.c++; if(b.c<b.n){ drawBounty(true); return; }
  CARN.bountyN++; const pts=Math.round((250+wave*25)*RUNM.scoreMul); addScore(pts); gainUlt(20); setHp(player.hp+15); toast(tr('ui.bountyDone',{n:pts}),1800); if(AUD.heal) AUD.heal(); CARN.blood=Math.min(99,CARN.blood+25); nextBounty(); }
/* FALKA: egy barlangból kitóduló kölyöktrollok — a tömeges ölés alapanyaga (csak egyjátékos) */
const hordeCap=()=>coop?14:(gfxTier==='low'?13:(gfxTier==='medium'?16:20));
function updateHorde(dt){
  if(coop||!running) return;
  if(CARN.packQ.length){ CARN.packD=(CARN.packD||0)-dt; if(CARN.packD<=0){ CARN.packD=0.16; const c=CARN.packQ.shift(), hp=Math.max(6,Math.round(waveBaseHp(wave)*0.34)), m=makeMonster('grunt',rand(0.58,0.68),hp,Math.min(5.4,(2.6+wave*0.12)*rand(0.9,1.15)),c.el); m.runt=true; m.noSplit=true; m.dmgMul=(m.dmgMul||1)*0.5;
    const ix=-c.x/R_CAVE, iz=-c.z/R_CAVE; m.g.position.set(c.x+ix*2.4+rand(-1.3,1.3),GROUND_Y,c.z+iz*2.4+rand(-1.3,1.3)); monsters.push(m); aliveCount++; trollSpawnFx(m); LTAC.enter(m,c.cave); } return; }
  if(toSpawn<=0 || intermission>0 || wave<2) return; CARN.packT-=dt; if(CARN.packT>0 || aliveCount>hordeCap()-5) return;
  CARN.packT=Math.max(7,15-wave*0.5); toSpawn--; const cave=LTAC.packCave(), n=4+Math.min(3,wave>>2), el=Math.random()<0.5?null:pick(['fire','ice','poison','lightning']); for(let i=0;i<n;i++){ CARN.packQ.push({x:cave.x,z:cave.z,el,cave}); prepTroll('grunt',el); } CARN.packD=0.7; callout(tr('ui.pack'),false); if(AUD.growl) AUD.growl(); }
function updateCarnage(dt){   // minden képkocka (25-main-loop): fizika-poolok + időzítők + HUD
  BLOOD.update(dt); GIBS.update(dt); if(!running) return;
  updateBlasts(dt); updateHorde(dt);
  if(CARN.multiT>0){ CARN.multiT-=dt; if(CARN.multiT<=0) CARN.multi=0; }
  if(!coop && !CARN.bounty) nextBounty();
  if(CARN.frenzy>0){ CARN.frenzy-=dt; if(CARN.frenzy<=0) endFrenzy(); } else if(CARN.multiT<=0 && CARN.blood>0) CARN.blood=Math.max(0,CARN.blood-dt*1.1);
  const v=CARN.frenzy>0?CARN.frenzy/FRENZY_T:CARN.blood/100, q=Math.round(v*200); if(q!==CARN.seen){ CARN.seen=q; cgEl.frF.style.transform='scaleX('+(q/200)+')'; }
  const lb=CARN.frenzy>0; if(lb!==CARN._lb){ CARN._lb=lb; cgEl.frL.textContent=tr(lb?'ui.frenzyOn':'ui.frenzy'); } }
function resetCarnage(){ SPLITQ.length=0; BLOOD.reset(); GIBS.reset(); endFrenzy(); Object.assign(CARN,{blasts:[],corpses:[],recent:[],multi:0,multiT:0,bestMulti:0,blood:0,frenzies:0,hitStop:0,kinds:{},bounty:null,bountyN:0,packQ:[],packT:9,_lb:null}); cgEl.feed.textContent=''; cgEl.multi.className='cg-multi'; cgEl.frL.textContent=tr('ui.frenzy'); document.body.classList.toggle('coopgame',!!coop); }
I18N.hu.ui.setGore='Vér'; I18N.en.ui.setGore='Blood';
Object.assign(I18N.hu.ui,{ multi:['DUPLA','TRIPLA','NÉGYES','MÉSZÁRLÁS','VÉRFÜRDŐ','HENTESMUNKA','TROLLAPOKALIPSZIS'], multiSub:'troll egyszerre', frenzy:'VÉRSZOMJ', frenzyOn:'VÉRSZOMJ!', pack:'FALKA KÖZELEG!', newExec:'ÚJ KIVÉGZÉS: {name} ({n}/{max})', bountyDone:'VÉRDÍJ BEHAJTVA! +{n}', statMulti:'legnagyobb mészárlás', statExec:'kivégzésfajta', statBounty:'vérdíj',
  exec:{ragdoll:'ÁTLŐVE',decap:'LEFEJEZVE',headpop:'FEJ SZÉTLŐVE',bisect:'KETTÉSZAKÍTVA',legs:'LÁB LETÉPVE',pin:'FELSZEGEZVE',gib:'CAFATOKBAN',inferno:'ÉLŐ FÁKLYA',shatter:'SZILÁNKOKRA TÖRVE',bloat:'SZÉTPUKKASZTVA',overload:'AGYONCSAPVA',splat:'KILAPÍTVA',launch:'ELHAJÍTVA',storm:'VIHAR TÉPTE SZÉT',bowl:'TROLLTEKE',chain:'LÁNCREAKCIÓ'},
  bounties:{decap:'Szedd le {n} troll fejét',multi:'Ölj meg {n} trollt egyszerre',chain:'Végezz {n} trollal láncreakcióban',shatter:'Törj szilánkokra {n} trollt',inferno:'Gyújts fel {n} élő fáklyát',pin:'Szegezz fel vagy hajíts el {n} trollt',overload:'Csapj agyon villámmal {n} trollt',bloat:'Pukkassz szét méreggel {n} trollt',vary:'Ölj {n} különböző módon',smash:'Zúzz szét {n} trollt a kezeddel'} });
Object.assign(I18N.en.ui,{ multi:['DOUBLE','TRIPLE','QUAD','MASSACRE','BLOODBATH','BUTCHERY','TROLL APOCALYPSE'], multiSub:'trolls at once', frenzy:'BLOODLUST', frenzyOn:'BLOODLUST!', pack:'A PACK IS COMING!', newExec:'NEW EXECUTION: {name} ({n}/{max})', bountyDone:'BOUNTY CLAIMED! +{n}', statMulti:'biggest massacre', statExec:'execution types', statBounty:'bounties',
  exec:{ragdoll:'SHOT THROUGH',decap:'DECAPITATED',headpop:'HEAD BLOWN OFF',bisect:'TORN IN HALF',legs:'LEG RIPPED OFF',pin:'NAILED UP',gib:'BLOWN TO BITS',inferno:'LIVING TORCH',shatter:'SHATTERED',bloat:'POPPED',overload:'FRIED',splat:'FLATTENED',launch:'LAUNCHED',storm:'TORN BY THE STORM',bowl:'TROLL BOWLING',chain:'CHAIN REACTION'},
  bounties:{decap:'Take {n} troll heads',multi:'Kill {n} trolls at once',chain:'Kill {n} trolls with chain reactions',shatter:'Shatter {n} trolls',inferno:'Light {n} living torches',pin:'Nail up or launch {n} trolls',overload:'Fry {n} trolls with lightning',bloat:'Pop {n} trolls with poison',vary:'Kill in {n} different ways',smash:'Smash {n} trolls by hand'} });
