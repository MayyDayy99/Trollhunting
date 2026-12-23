/* ===================== KEVESEBB RAJZOLÁS, UGYANAZ A KÉP =====================
   Mérve (magas fokozat, troll nélküli tisztás): képkockánként ~300 rajzolási hívás és ~900 ezer háromszög, a nagyja olyan munka, ami a képen nem látszik.
     1. weldGeo: a háromszögenként megismételt csúcsok összevonása (index), így a csúcs-shader harmadannyiszor fut.
     2. ÁLLÓ ÁRNYÉKOK: a fák, sziklák, építmények árnyéka egyszer készül el, külön árnyéktérképbe; frissítéskor csak a mozgók (trollok, rönkök, malomkerék)
        rajzolódnak rá, előtte pedig a múltkori árnyékuk helyére visszakerül az álló kép. A figyelő (watch) a mégis elmozduló tárgyat átteszi a mozgók közé.
     3. PÉLDÁNYOK: a fűből, virágból, gombából, nádból, sziklából csak a képmezőben lévő, pár képpontnál nagyobb darabok mennek a GPU-ra.
     4. TROLLOK: az árnyékhoz és távolról ugyanannak a csúcspuffernek egy rövidebb indexlistája rajzolódik (trollLodBuild).
   Fejlesztői A/B: #dev + window.__noCull=true (betöltés előtt) -> a régi, teljes rajzolás. */
/* KIAD: evenInstanceColors, LOD_ROOM, TROLL_LODS, trollLodBuild, trollLodAdd, trollLodDrop */

// az azonos csúcsok összevonása helyben; visszatérés: ennyi csúccsal lett kevesebb (0: nem érte meg, vagy nem erre való geometria)
function weldGeo(g){
  const p=g.attributes.position; if(!p || p.count<60 || (g.morphAttributes && Object.keys(g.morphAttributes).length)) return 0;
  const A=Object.keys(g.attributes).map(k=>[k,g.attributes[k]]), n=p.count; let w=0;
  for(const [,a] of A){ if(!(a.array instanceof Float32Array) || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.count!==n) return 0; w+=a.itemSize; }
  const Q=new Int32Array(n*w); let c=0;
  for(const [k,a] of A){ const q=(k==='position'||k==='aOP'||k==='uv')?1e5:2048, s=a.itemSize, v=a.array; for(let i=0;i<n;i++) for(let j=0;j<s;j++) Q[i*w+c+j]=Math.round(v[i*s+j]*q); c+=s; }
  let cap=64; while(cap<n*2) cap*=2; const T=new Int32Array(cap).fill(-1), R=new Uint32Array(n), K=new Uint32Array(n); let m=0;
  for(let i=0;i<n;i++){ const o=i*w; let h=2166136261; for(let j=0;j<w;j++) h=Math.imul(h^Q[o+j],16777619); h^=h>>>13; h=Math.imul(h,1540483477); h=(h^(h>>>15))&(cap-1);
    for(;;){ const t=T[h]; if(t<0){ T[h]=m; K[m]=i; R[i]=m++; break; } const e=K[t]*w; let j=0; while(j<w && Q[e+j]===Q[o+j]) j++; if(j===w){ R[i]=t; break; } h=(h+1)&(cap-1); } }
  if(m>n*0.86) return 0;
  const src=g.index?g.index.array:null, ic=src?g.index.count:n, I=new (m>65535?Uint32Array:Uint16Array)(ic); for(let i=0;i<ic;i++) I[i]=R[src?src[i]:i];
  g.dispose();   // ha már feltöltődött, a régi pufferek felszabadulnak
  for(const [k,a] of A){ const s=a.itemSize, v=new Float32Array(m*s); for(let i=0;i<m;i++) for(let j=0;j<s;j++) v[i*s+j]=a.array[K[i]*s+j]; g.setAttribute(k,new THREE.BufferAttribute(v,s,a.normalized)); }
  g.setIndex(new THREE.BufferAttribute(I,1)); return n-m;
}

/* ---- KÖZÖS ANYAG, EGYEDI SZÍN: a three r128 egy anyaghoz egyetlen példányos programot jegyez meg. Ha két, közös anyagú InstancedMesh közül csak az egyiknek van
   instanceColor-ja, és az rajzolódik előbb, a másik egy nem létező attribútumot keres, és a teljes képkocka elszáll (a kavicsok és a sziklák így állították meg a képet,
   ha a játékos magasról lefelé nézett). Ezért aki színes társsal osztozik az anyagon, fehér színeket kap. Visszatérés: hány halmaz kapott. ---- */
function evenInstanceColors(root){ const by=new Map(); let n=0; root.traverse(o=>{ if(o.isInstancedMesh) for(const q of [].concat(o.material)){ if(!by.has(q)) by.set(q,[]); by.get(q).push(o); } });
  for(let again=true;again;){ again=false; for(const [mat,L] of by){ const bare=L.filter(o=>!o.instanceColor); if(!bare.length || bare.length===L.length) continue;   // többanyagú halmaz továbbadhatja: amíg van változás
    for(const o of bare){ o.instanceColor=new THREE.BufferAttribute(new Float32Array(o.instanceMatrix.count*3).fill(1),3); n++; } mat.needsUpdate=true; again=true; } }
  return n; }

/* ---- a trollok rövidebb indexlistái: a csúcsokat testrészenként egy rácsba ejtjük, cellánként a középponthoz legközelebbi marad, az összeeső
   háromszögek kiesnek. Az ellentétes irányba néző csúcsok külön cellát kapnak, különben a vékony ruha és fül két oldala összeolvadna (foltos fények). Az indexpuffer eleje a teljes háló, utána a két rövid lista (a hely az összevonáskor lefoglalva): váltani csak a drawRange-et kell. */
const LOD_ROOM=1.1, LOD_CELL=[0.075,0.125];   // tartalék az indexpufferben; a két lista rácsmérete (m, a troll saját léptékében)
const TROLL_LODS=[];
let _lodT=null, _lodC=null, _lodA=null, _lodB=null;
function lodIndexInto(geo,cell,I,n0,at,end){   // -> hány index került I-be az at helytől; 0: nem fért el
  const p=geo.attributes.position.array, si=geo.attributes.skinIndex.array, n=geo.attributes.position.count, own=geo.userData.owner, N=geo.attributes.normal?geo.attributes.normal.array:null, k=1/cell; let cap=1024; while(cap<n*2) cap*=2;
  if(!_lodT || _lodT.length<cap){ _lodT=new Int32Array(cap); _lodC=new Int32Array(cap); _lodB=new Int32Array(cap); _lodA=new Float32Array(cap*4); }
  const T=_lodT, C=_lodC, B=_lodB, A=_lodA; T.fill(-1,0,cap); let m=0;
  for(let i=0;i<n;i++){ const x=Math.floor(p[i*3]*k), y=Math.floor(p[i*3+1]*k), z=Math.floor(p[i*3+2]*k), b=own?own[i]:si[i*4]; let h=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791)^Math.imul(b+1,2654435761); h=(h^(h>>>15))&(cap-1);
    for(;;){ const t=T[h]; if(t<0){ T[h]=m; B[m]=i; A[m*4]=A[m*4+1]=A[m*4+2]=A[m*4+3]=0; C[i]=m++; break; }
      const v=B[t]; if((own?own[v]:si[v*4])===b && Math.floor(p[v*3]*k)===x && Math.floor(p[v*3+1]*k)===y && Math.floor(p[v*3+2]*k)===z && !(N && N[i*3]*N[v*3]+N[i*3+1]*N[v*3+1]+N[i*3+2]*N[v*3+2]<0.1)){ C[i]=t; break; } h=(h+1)&(cap-1); }
    const a=C[i]*4; A[a]+=p[i*3]; A[a+1]+=p[i*3+1]; A[a+2]+=p[i*3+2]; A[a+3]++; }
  for(let c=0;c<m;c++){ const a=c*4, q=1/A[a+3]; A[a]*=q; A[a+1]*=q; A[a+2]*=q; A[a+3]=1e9; }
  for(let i=0;i<n;i++){ const c=C[i], a=c*4, x=p[i*3]-A[a], y=p[i*3+1]-A[a+1], z=p[i*3+2]-A[a+2], d=x*x+y*y+z*z; if(d<A[a+3]){ A[a+3]=d; B[c]=i; } }
  // a kiforduló háromszög elhagyható: ahol egy kifordul, ott a szomszédai már kétszer fedik a felületet, tehát nem marad utána lyuk
  const face=(a,b,c,e,f,g)=>{ const ux=p[b]-p[a], uy=p[b+1]-p[a+1], uz=p[b+2]-p[a+2], vx=p[c]-p[a], vy=p[c+1]-p[a+1], vz=p[c+2]-p[a+2], sx=p[f]-p[e], sy=p[f+1]-p[e+1], sz=p[f+2]-p[e+2], tx=p[g]-p[e], ty=p[g+1]-p[e+1], tz=p[g+2]-p[e+2];
    return (uy*vz-uz*vy)*(sy*tz-sz*ty)+(uz*vx-ux*vz)*(sz*tx-sx*tz)+(ux*vy-uy*vx)*(sx*ty-sy*tx); };
  let o=at; for(let i=0;i<n0;i+=3){ const a=C[I[i]], b=C[I[i+1]], c=C[I[i+2]]; if(a===b||b===c||a===c||face(I[i]*3,I[i+1]*3,I[i+2]*3,B[a]*3,B[b]*3,B[c]*3)<0) continue; if(o+3>end) return 0; I[o]=B[a]; I[o+1]=B[b]; I[o+2]=B[c]; o+=3; }
  return o-at; }
function trollLodBuild(e){ const g=e.sm.geometry, I=g.index.array, n0=g.userData.lodN; e.wait=false; let at=n0;
  for(let l=0;l<2;l++){ const c=lodIndexInto(g,LOD_CELL[l],I,n0,at,I.length); if(!c) break; e.r[l+1]=[at,c]; at+=c; }
  if(at>n0) g.index.needsUpdate=true; }
function trollLodAdd(sm,m){ if(sm.geometry.userData.lodN) TROLL_LODS.push({sm,m,wait:true,lv:0,d:0,r:[[0,sm.geometry.userData.lodN],null,null]}); }
function trollLodRange(e,l){ while(l && !e.r[l]) l--; e.sm.geometry.setDrawRange(e.r[l][0],e.r[l][1]); }
function trollLodDrop(m,build){ for(let i=TROLL_LODS.length-1;i>=0;i--) if(TROLL_LODS[i].m===m){ if(build) trollLodBuild(TROLL_LODS[i]); TROLL_LODS.splice(i,1); } }

RCULL=(function(){
  const off=()=>window.__noCull && location.hash.indexOf('dev')>=0;
  /* ---- 2. álló árnyékok ---- */
  const gl=renderer.getContext(), stat=[], all=[], root={visible:true,layers:new THREE.Layers(),children:stat}, clear0=renderer.clear, nothing=()=>{};
  root.layers.mask=-1; let ready=false, on=false, dirty=true, keep=null; const moved=[];
  let sm, base;
  // árnyéktérkép valódi mélység-textúrával; színt nem írunk bele (a színes melléklet csak a keret teljességéhez kell). shade: ebből olvas a fényszámítás, ezért a kártya összehasonlító
  // mintavevőjét kapcsoljuk rá, és a three.js a mélységet kapja textúraként
  function shadowTarget(w,shade){ const t=new THREE.WebGLRenderTarget(w,w,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,format:THREE.RedFormat}), d=t.depthTexture=new THREE.DepthTexture(w,w,THREE.UnsignedIntType), c=t.texture, r=renderer.getRenderTarget(), free=t.dispose;
    d.minFilter=d.magFilter=shade?THREE.LinearFilter:THREE.NearestFilter; renderer.setRenderTarget(t);
    if(shade){ renderer.state.bindTexture(gl.TEXTURE_2D,renderer.properties.get(d).__webglTexture); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL); t.texture=d; }
    renderer.setRenderTarget(r); t.dispose=function(){ t.texture=c; free.call(t); }; return t; }
  /* A MOZGÓK ÁRNYÉKA minden képkockán frissül, és ez sem kerül többe, mint korábban a minden második: ami a képen kívül van, és az árnyéka sem lóg be, az kimarad, a kamerára szerelt íj sem
     vet árnyékot (a talajon úgysem látszott), és az álló térképből csak azok a csempék másolódnak vissza, amikre a múltkor mozgó dolog árnyéka került: ez a menet első rajzolása (tiles). */
  const TN=16, used=new Int32Array(TN), draw=renderer.renderBufferDirect, _im=new THREE.Matrix4(), _v=new THREE.Vector3(), _w=new THREE.Vector3(); let passes=0;
  function mark(x,y,z,r){ const e=key.shadow.matrix.elements, u=(e[0]*x+e[4]*y+e[8]*z+e[12])*TN, v=(e[1]*x+e[5]*y+e[9]*z+e[13])*TN, q=r*TN/128+0.02, a=Math.max(0,Math.floor(u-q)), b=Math.min(TN-1,Math.floor(u+q)), c=Math.max(0,Math.floor(v-q)), d=Math.min(TN-1,Math.floor(v+q));
    if(a<=b) for(let j=c;j<=d;j++) used[j]|=((1<<(b-a+1))-1)<<a; }
  const longest=q=>Math.sqrt(Math.max(q[0]*q[0]+q[1]*q[1]+q[2]*q[2], q[4]*q[4]+q[5]*q[5]+q[6]*q[6], q[8]*q[8]+q[9]*q[9]+q[10]*q[10]));
  // csontonként a legtávolabbi csúcs, ami rajta lóg: a leszakadt, elrepülő testrész is így kap jó helyet
  function reach(o){ const g=o.geometry; if(g.userData.reach) return g.userData.reach; const sk=o.skeleton, R=new Float32Array(sk.bones.length), p=g.attributes.position, I=g.attributes.skinIndex.array, W=g.attributes.skinWeight.array;
    for(let i=0;i<p.count;i+=3){ _v.fromBufferAttribute(p,i).applyMatrix4(o.bindMatrix); for(let k=0;k<4;k++) if(W[i*4+k]>0){ const b=I[i*4+k]; R[b]=Math.max(R[b],_w.copy(_v).applyMatrix4(sk.boneInverses[b]).length()); } }
    for(let b=0;b<R.length;b++) if(R[b]) R[b]=R[b]*1.06+0.04; return g.userData.reach=R; }
  // látszik-e valami, aminek a teteje h magasan van (a test maga vagy az árnyéka): gömb a teteje és az árnyéka csúcsa köré. A fény iránya állandó: 1 m magasság 0,71 m hosszú árnyékot vet
  const seen=(x,z,h,r)=>{ h=Math.max(0,h-GROUND_Y); return !on || inView(x-0.283*h,GROUND_Y+h/2,z-0.217*h,0.62*h+r); };
  const spots=[];   // a rajzolandó tárgy gömbjei: x,y,z,sugár
  function track(o,g){ let vis=false; spots.length=0; const put=(x,y,z,r)=>{ spots.push(x,y,z,r); if(!vis && seen(x,z,y+r,r+0.3)) vis=true; };
    if(o.isSkinnedMesh){ const B=o.skeleton.bones, R=reach(o); for(let i=0;i<B.length;i++) if(R[i]){ const q=B[i].matrixWorld.elements; put(q[12],q[13],q[14],R[i]*longest(q)); } }
    else { if(!g.boundingSphere) g.computeBoundingSphere(); const s=g.boundingSphere, at=M=>{ _v.copy(s.center).applyMatrix4(M); put(_v.x,_v.y,_v.z,s.radius*longest(M.elements)); };
      if(o.isInstancedMesh) for(let i=0;i<o.count;i++) at(_im.fromArray(o.instanceMatrix.array,i*16).premultiply(o.matrixWorld)); else at(o.matrixWorld); }
    if(vis) for(let i=0;i<spots.length;i+=4) mark(spots[i],spots[i+1],spots[i+2],spots[i+3]); return vis; }
  // a csempék visszaállítása: a szükségesek a helyükön, a többi a képen kívül; a mélységet az álló térképről olvassa
  const tiles=(function(){ const p=[], t=[], I=[]; for(let j=0;j<TN;j++) for(let i=0;i<TN;i++){ const n=p.length/3, a=i/TN*2-1, b=j/TN*2-1, d=2/TN; p.push(a,b,0, a+d,b,0, a+d,b+d,0, a,b+d,0); t.push(i,j,i,j,i,j,i,j); I.push(n,n+1,n+2,n,n+2,n+3); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(p,3)); g.setAttribute('tile',new THREE.Float32BufferAttribute(t,2)); g.setIndex(I);
    const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide})); m.castShadow=true; m.frustumCulled=false; m.layers.mask=-1;
    m.customDepthMaterial=new THREE.ShaderMaterial({uniforms:{tD:{value:null},uUsed:{value:used}},depthFunc:THREE.AlwaysDepth,colorWrite:false,toneMapped:false,
      vertexShader:'uniform int uUsed['+TN+']; attribute vec2 tile; void main(){ gl_Position=((uUsed[int(tile.y)]>>int(tile.x))&1)==1?vec4(position.xy,0.0,1.0):vec4(2.0,2.0,2.0,1.0); }',
      fragmentShader:'uniform highp sampler2D tD; void main(){ gl_FragDepth=texelFetch(tD,ivec2(gl_FragCoord.xy),0).r; }'}); return m; })();
  const plain=function(cam,sc,g,mat,o,grp){ if(HW_SHADOW) mat.colorWrite=false; draw.call(renderer,cam,sc,g,mat,o,grp); };
  const tracked=function(cam,sc,g,mat,o,grp){ if(o===tiles){ if((++passes&63)===0) used.fill(-1); mat.uniforms.tD.value=keep.depthTexture; mat.uniformsNeedUpdate=true; draw.call(renderer,cam,sc,g,mat,o,grp); used.fill(0); }   // minden 64. alkalommal az egész, ha valami mégis a számolt helyén kívülre rajzolt volna
    else if(track(o,g)) plain(cam,sc,g,mat,o,grp); };
  // az árnyék-menetnek nem kell az egész jelenetet bejárnia: elég, ami alatt van árnyékvető. A lista a jelenet minden bővülésekor, szűkülésekor újra készül
  let casters=null; for(const f of ['add','remove']){ const g=scene[f]; scene[f]=function(){ casters=null; return g.apply(this,arguments); }; }
  const has=o=>{ if(o.isMesh && o.castShadow) return true; for(const c of o.children) if(has(c)) return true; return false; };
  const caster=m=>{ if(m.shOf!==m.iceShell || m.shHas===undefined){ m.shOf=m.iceShell; m.shHas=has(m.g); } return m.shHas; };   // közepes és alacsony fokozaton a troll nem vet árnyékot, csak a jégtömb rajta
  const hid=[], away=m=>{ if(!caster(m)) return true; if(m.corpse) return false; const p=m.g.position, s=m.g.scale.x||1; return !seen(p.x,p.z,p.y+2.3*s,1.7*s+0.5); };   // egész troll egyben kihagyható; a szétesett testek részei szerteszét hevernek, azokról részenként dől el
  // az árnyéktérkép egy pontja 6 (magas) / 12 cm: a finomabb árnyék-modell csak közelről számít, és az árnyék sosem részletesebb, mint maga a troll a képen
  function dynamicPass(lights,sc,cam){ const hi=gfxTier==='high', cv=camera.visible; for(const e of TROLL_LODS) trollLodRange(e,hi&&e.d<12&&e.lv<2?1:2);
    for(const m of monsters) if(m.g.visible && away(m)){ m.g.visible=false; hid.push(m.g); } camera.visible=false; renderer.renderBufferDirect=tracked;
    if(sc===scene){ if(!casters){ const T=new Set(monsters.map(m=>m.g)); casters={visible:true,layers:scene.layers,children:scene.children.filter(o=>T.has(o)||has(o))}; if(ready) casters.children.unshift(tiles); } sc=casters; }
    try{ base.call(sm,lights,sc,cam); } finally{ renderer.renderBufferDirect=draw; camera.visible=cv; for(const g of hid) g.visible=true; hid.length=0; for(const e of TROLL_LODS) trollLodRange(e,e.lv); } }
  function shadowPass(lights,sc,cam){
    if(!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate)) return; const S=key.shadow, w=S.mapSize.x;
    if(HW_SHADOW && !S.map){ S.map=shadowTarget(w,true); S.camera.updateProjectionMatrix(); used.fill(-1); }
    try{
      if(!ready || lights.length!==1 || lights[0]!==key){ dynamicPass(lights,sc,cam); return; }
      if(dirty || !keep || keep.width!==w){
        if(!keep || keep.width!==w){ if(keep) keep.dispose(); keep=shadowTarget(w,false); }
        const map=S.map; S.map=keep; renderer.renderBufferDirect=plain; try{ base.call(sm,lights,root,cam); } finally{ S.map=map; renderer.renderBufferDirect=draw; } dirty=false; used.fill(-1); sm.needsUpdate=true; }
      renderer.clear=nothing; dynamicPass(lights,sc,cam);
    } finally{ renderer.clear=clear0; renderer.state.buffers.color.setMask(true); } }
  function hook(){ sm=renderer.shadowMap; base=sm.render; sm.render=shadowPass; }
  hook(); renderer.domElement.addEventListener('webglcontextrestored',()=>{ hook(); keep=key.shadow.map=null; dirty=sm.needsUpdate=true; });   // elveszett grafikus környezet után a three.js mindent újraépít, az árnyék-rajzolót is
  const shown=o=>{ for(let p=o;p;p=p.parent) if(!p.visible) return false; return true; };
  function collect(){ const skip=new Set(); for(const g of swayers) g.traverse(o=>skip.add(o)); if(skyGroup) skyGroup.traverse(o=>skip.add(o)); camera.traverse(o=>skip.add(o)); const trees=new Set(treeCasters);
    scene.traverse(o=>{ if(!o.isMesh || o.isSkinnedMesh || skip.has(o) || Array.isArray(o.material) || !(o.castShadow||trees.has(o)) || !shown(o)) return; if(o.isInstancedMesh?!o.userData.still:!o.frustumCulled) return;
      const c=o.userData.cull, s=o.isInstancedMesh?new THREE.InstancedMesh(o.geometry,o.material,c?c.n:o.count):new THREE.Mesh(o.geometry,o.material);   // árnyék-másolat: ugyanaz a geometria, a jeleneten kívül, a teljes példánykészlettel
      if(o.isInstancedMesh){ s.instanceMatrix.array.set((c?c.src:o.instanceMatrix.array).subarray(0,s.count*16)); s.frustumCulled=false; }
      s.matrixWorld.copy(o.matrixWorld); s.layers.mask=o.layers.mask; s.castShadow=true; all.push({o,s,tree:trees.has(o),m:o.matrixWorld.elements.slice()}); });
    sync(); }
  // a fokozat szerint (ALACSONY: a fák nem vetnek árnyékot) kik vannak az álló térképen; az eredeti hálók a képkockánkénti menetből kimaradnak
  function sync(){ stat.length=0; for(const e of all) if(!e.tree || gfxTier!=='low') stat.push(e.s); for(const e of all) e.o.castShadow=false; dirty=true; casters=null; }
  function watch(){ let ch=false; for(let k=all.length-1;k>=0;k--){ const e=all[k], q=e.o.matrixWorld.elements; let same=shown(e.o); for(let i=0;i<16 && same;i++) if(Math.abs(q[i]-e.m[i])>1e-4) same=false; if(!same){ all.splice(k,1); e.o.castShadow=true; moved.push(e.o); ch=true; } } if(ch) sync(); }

  /* ---- 3. példányok kiválogatása ---- */
  const sets=[], PL=new Float32Array(20), PM=new THREE.Matrix4(); let tk=1;
  function planes(){ PM.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse); const e=PM.elements; for(let i=0;i<5;i++){ const s=i&1?1:-1, r=i<2?0:i<4?1:2; let a,b,c,d; if(i<4){ a=e[3]+s*e[r]; b=e[7]+s*e[4+r]; c=e[11]+s*e[8+r]; d=e[15]+s*e[12+r]; } else { a=e[3]+e[2]; b=e[7]+e[6]; c=e[11]+e[10]; d=e[15]+e[14]; } const l=1/Math.hypot(a,b,c); PL[i*4]=a*l; PL[i*4+1]=b*l; PL[i*4+2]=c*l; PL[i*4+3]=d*l; }
    tk=Math.tan(camera.fov*Math.PI/360)/0.7265; }
  const inView=(x,y,z,r)=>{ for(let i=0;i<20;i+=4) if(PL[i]*x+PL[i+1]*y+PL[i+2]*z+PL[i+3]<-r) return false; return true; };
  const inside=(x,y,z)=>{ let d=1e9; if(on) for(let i=0;i<20;i+=4) d=Math.min(d,PL[i]*x+PL[i+1]*y+PL[i+2]*z+PL[i+3]); return d; };   // méterben: milyen mélyen van a pont a képmezőben (negatív: ennyivel kívül)
  function add(im,pad){ const n=im.userData.full||im.count, g=im.geometry; if(!g.boundingSphere) g.computeBoundingSphere(); const c=g.boundingSphere.center, r=g.boundingSphere.radius, src=im.instanceMatrix.array.slice(0,n*16), col=im.instanceColor?im.instanceColor.array.slice(0,n*3):null, S=new Float32Array(n*4);
    for(let i=0;i<n;i++){ const o=i*16, m=src; S[i*4]=m[o]*c.x+m[o+4]*c.y+m[o+8]*c.z+m[o+12]; S[i*4+1]=m[o+1]*c.x+m[o+5]*c.y+m[o+9]*c.z+m[o+13]; S[i*4+2]=m[o+2]*c.x+m[o+6]*c.y+m[o+10]*c.z+m[o+14];
      S[i*4+3]=r*Math.max(Math.hypot(m[o],m[o+1],m[o+2]),Math.hypot(m[o+4],m[o+5],m[o+6]),Math.hypot(m[o+8],m[o+9],m[o+10])); }
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if(col) im.instanceColor.setUsage(THREE.DynamicDrawUsage); const e={im,src,col,S,n,lim:im.count,pad:pad==null?0.35:pad,vis:new Uint8Array(n).fill(2)}; im.userData.cull=e; sets.push(e); }
  function cullSets(){ const cx=camera.position.x, cy=camera.position.y, cz=camera.position.z, mk={low:0.0044,medium:0.0032,high:0.0022}[gfxTier]*tk, m2=mk*mk;
    for(const e of sets){ const S=e.S, v=e.vis, im=e.im; let same=true, n=0; for(let i=0;i<e.n;i++){ let on=0; if(i<e.lim){ const x=S[i*4], y=S[i*4+1], z=S[i*4+2], r=S[i*4+3], dx=x-cx, dy=y-cy, dz=z-cz; if(r*r>m2*(dx*dx+dy*dy+dz*dz) && inView(x,y,z,r+e.pad)) on=1; } if(v[i]!==on){ v[i]=on; same=false; } n+=on; }
      if(same) continue; const A=im.instanceMatrix.array, B=e.src, C=e.col, D=C?im.instanceColor.array:null; let k=0;
      for(let i=0;i<e.n;i++) if(v[i]){ const a=k*16, b=i*16; for(let j=0;j<16;j++) A[a+j]=B[b+j]; if(C){ D[k*3]=C[i*3]; D[k*3+1]=C[i*3+1]; D[k*3+2]=C[i*3+2]; } k++; }
      im.count=n; im.visible=n>0; if(n){ im.instanceMatrix.updateRange.count=n*16; im.instanceMatrix.needsUpdate=true; if(C){ im.instanceColor.updateRange.count=n*3; im.instanceColor.needsUpdate=true; } } } }

  /* ---- a kamerát követő fű: a csempét itt tekerjük a játékos köré, és ami úgyis nullára zsugorodna (ösvény, víz, ritka folt, perem), azt el sem küldjük ---- */
  const grass=[]; let dens=null;
  function densMap(){ const N=256, D=new Float32Array(N*N), S=LEVEL.data, M=LEVEL.N; for(let j=0;j<N;j++) for(let i=0;i<N;i++){ let b=0; for(let v=j*2-1;v<=j*2+2;v++) for(let u=i*2-1;u<=i*2+2;u++) b=Math.max(b,S[(clamp(v,0,M-1)*M+clamp(u,0,M-1))*4+2]);
      const x=(i+0.5)*0.5-64, z=(j+0.5)*0.5-64, cl=0.5+0.30*Math.sin(x*0.31+1.3)*Math.sin(z*0.27-0.7)+0.22*Math.sin(x*0.83-z*0.71); D[j*N+i]=b?b/255*(0.42+0.95*(cl+0.13))+0.01:0; } return D; }
  function addGrass(im,R,inner){ const n=im.userData.full, src=im.instanceMatrix.array.slice(0,n*16); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grass.push({im,src,R,R2:2*R,o2:R*R*0.9604,i2:inner*inner*0.3025,lim:im.count,last:new Float32Array(n*2),id:new Int32Array(n).fill(-1),n:-1}); }
  function cullGrass(){ const cx=camera.position.x, cz=camera.position.z, y=GROUND_Y+0.35; for(const e of grass){ const B=e.src, R=e.R, W=e.R2, q=1/W, A=e.im.instanceMatrix.array; let k=0, same=true;
      for(let i=0;i<e.lim;i++){ const b=i*16, X=B[b+12]-W*Math.floor((B[b+12]-cx+R)*q), Z=B[b+14]-W*Math.floor((B[b+14]-cz+R)*q), dx=X-cx, dz=Z-cz, d=dx*dx+dz*dz; if(d>e.o2||d<e.i2) continue;
        const u=((X+64)*2)|0, v=((Z+64)*2)|0; if(u<0||v<0||u>255||v>255||B[b+3]>dens[v*256+u]) continue; if(!inView(X,y,Z,1.1)) continue;
        if(same && e.id[k]===i && e.last[k*2]===Math.fround(X) && e.last[k*2+1]===Math.fround(Z)){ k++; continue; }
        same=false; e.id[k]=i; e.last[k*2]=X; e.last[k*2+1]=Z; const a=k*16; for(let j=0;j<16;j++) A[a+j]=B[b+j]; A[a+12]=X; A[a+14]=Z; k++; }
      if(!same || k!==e.n){ e.n=k; e.im.count=k; e.im.visible=k>0; if(k){ e.im.instanceMatrix.updateRange.count=k*16; e.im.instanceMatrix.needsUpdate=true; } } } }

  /* ---- 4. trollok: távolról a rövidebb indexlista ---- */
  const LOD_PX={low:5,medium:4,high:3};   // ennyi képpontnál kisebb részlet maradhat el (a belső felbontáson)
  function trollLods(){ const c=camera.position, D=renderer.domElement.height/(2*Math.tan(camera.fov*Math.PI/360)*LOD_PX[gfxTier]); let left=1;
    for(const e of TROLL_LODS){ if(e.wait){ if(left-->0) trollLodBuild(e); continue; }
      const p=e.m.g.position, f=(e.d=Math.hypot(p.x-c.x,p.y-c.y,p.z-c.z))/((e.m.g.scale.x||1)*D), l=f>LOD_CELL[1]*(e.lv>1?0.92:1)?2:f>LOD_CELL[0]*(e.lv>0?0.92:1)?1:0; if(l!==e.lv){ e.lv=l; trollLodRange(e,l); } } }

  // betöltéskor, a tereptárgyak megérkezése után és az első rajzolás előtt; a válogatás csak a start() után él (a bemelegítés mindent kirajzol)
  function init(){ if(off()) return; const G=new Set(), weld=(g,k)=>{ if(!G.has(g)){ G.add(g); api.saved+=weldGeo(g)*k; } }; scene.updateMatrixWorld(true);
    scene.traverse(o=>{ if(o.isInstancedMesh) weld(o.geometry,o.count); else if(o.isMesh && o.userData._worldBatch) weld(o.geometry,1); });
    dens=densMap(); if(grassIM) addGrass(grassIM,13,0); if(grassFar) addGrass(grassFar,31,12);
    scene.traverse(o=>{ if(o.isInstancedMesh && o.userData.still) add(o); });
    if(HW_SHADOW){ collect(); for(const e of all) weld(e.o.geometry,1); ready=true; } }
  function start(){ on=grass.length>0; }
  function limit(im,n){ const e=im.userData.cull||grass.find(q=>q.im===im); if(e) e.lim=n; return !!e; }   // a fokozat ritkítása (syncGrassCount)
  // fejlesztői összehasonlítás: minden vissza a teljes rajzolásra
  function restore(){ on=false; ready=false; casters=null; for(const e of all) e.o.castShadow=!e.tree||gfxTier!=='low'; for(const e of sets){ e.im.count=e.lim; e.im.visible=true; e.im.instanceMatrix.array.set(e.src); e.im.instanceMatrix.updateRange.count=-1; e.im.instanceMatrix.needsUpdate=true; if(e.col){ e.im.instanceColor.array.set(e.col); e.im.instanceColor.updateRange.count=-1; e.im.instanceColor.needsUpdate=true; } e.vis.fill(2); }
    for(const e of grass){ e.im.count=e.lim; e.im.visible=true; e.im.instanceMatrix.array.set(e.src); e.im.instanceMatrix.updateRange.count=-1; e.im.instanceMatrix.needsUpdate=true; e.n=-1; e.id.fill(-1); } for(const e of TROLL_LODS){ e.lv=0; trollLodRange(e,0); } }
  function resume(){ sync(); ready=true; on=true; }
  // renderFrame hívja, a kamera végleges mátrixa után, minden képkockán
  function update(){ if(!on) return; planes(); cullSets(); cullGrass(); trollLods(); if(ready && renderer.shadowMap.needsUpdate) watch(); }
  const api={ init, start, update, sync, limit, restore, resume, inView:(x,y,z,r)=>!on||inView(x,y,z,r), inside, sets, grass, all, moved, saved:0, get ready(){ return ready; } };
  return api;
})();
