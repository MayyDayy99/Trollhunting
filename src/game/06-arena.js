/* ===================== Aréna / díszlet ===================== */
/* KIAD: flatDisc, GEN_PROP, GEN_SPOTS, CAVE_FRONT_R, CAVE_FOOT, inCaveFoot, altarRune, hillH, FALLS, flammables, tree, ROCK_SPOTS, rock, swayers, MUSH_STEM, MUSH_CAP,
     MUSH_RING, MUSH_DOTS */
worldSeed(1);
applyStylized(groundMat,'ground');
/* fekvő korong az origó körül: a legyező közepe NEM a (0,0) pont. Oda születik a játékos, és ott a középső csúcs pontosan a kamera síkjába esne (w=0):
   ezt a szoftveres megjelenítő elszámolja (a talaj helyén zöld csíkos fal állt az első mozdulatig). */
function flatDisc(r, seg){ const g=new THREE.CircleGeometry(r,seg), x=0.41, y=0.27; g.attributes.position.setXY(0,x,y); g.attributes.uv.setXY(0,(x/r+1)/2,(y/r+1)/2); return g; }
const groundGeo=flatDisc(64,96);
groundGeo.rotateX(-Math.PI/2);   // forgatás a geometriába égetve, hogy a radialTint világ-XZ-ben dolgozzon
radialTint(groundGeo, 0xffffff, 0xb4c0b4, 64);                       // világos mohás közép -> hűvös-sötét perem
mottleTint(groundGeo, [0x33503a,0x2b4531,0x4a6b41,0x4d3d2a], 0.72);  // moha/föld foltok (a repeatelt textúra-monotónia ellen)
const ground=new THREE.Mesh(groundGeo, groundMat);
ground.position.y=GROUND_Y; ground.receiveShadow=true;
scene.add(ground);
MOSS_T.repeat.set(6,6);   // (a talaj már a GROUND_T-t használja) kevésbé sűrű ismétlés — a folt-vertexszínek adják a változatosságot
// középső kő-emelvény
/* ===== EDIT C — central altar (replaces ARENA_R-sized dais). REPLACE lines 224-225 =====
   Compact fixed-radius cairn so it does NOT balloon with ARENA_R; <0.6 high so walkable.
   Adds the cyan rune torus as the spawn-point landmark. */
// GENERÁLT MODELLEK (src/assets/props): ha a GLB megvan, a 07-troll-idol.js tölti be helyettük; nélküle a régi, kódból épített változat
const GEN_PROP=n=>!!(window.GAME_ASSETS && window.GAME_ASSETS[n]);
// a több helyre kerülő generált modellek helyei: a kódból építő függvények gyűjtik, a 07-troll-idol.js tölti be és rakja ki
const GEN_SPOTS={ arch:[], fallen:[], pillars:[], cairn:[], brazier:[], cave:[] };
// GENERÁLT BARLANGSZÁJAK: nagy (a trolloknál jóval magasabb) sziklatömbök a peremfalba ágyazva. A lábnyomukat itt foglaljuk le,
// hogy a menhirek, a peremfal kövei és a fák ne nőjenek beléjük. A barlangok szöge közös a co-op szerverrel (src/shared/config.js).
const CAVE_FRONT_R = SHARED.R_CAVE - 3.0;   // a sziklatömb eleje (a száj kerete): a trollok (R_CAVE-2.4 ± 0.9) a száj belsejéből lépnek ki
// méret: a GLB-k arányaiból (A: mély 0.742 × magas 0.877 × széles 1; B: 0.933 × 0.38 × 1), a régi barlangok 4-szerese
const CAVE_SIZE = { caveMouthA:{ h:16.8, w:19.2, d:14.2 }, caveMouthB:{ h:11.4, w:30.0, d:28.0 } };
const CAVE_MODEL = ['caveMouthA','caveMouthB','caveMouthA','caveMouthB','caveMouthA','caveMouthA','caveMouthB'];   // az 5.0-s szögnél A: a déli holdkapu mellett a széles B nem fér el
const CAVE_FOOT = !GEN_PROP('caveMouthA') ? [] : SHARED.CAVE_ANGS.map((ang, i) => {
  const model = GEN_PROP(CAVE_MODEL[i]) ? CAVE_MODEL[i] : 'caveMouthA', S = CAVE_SIZE[model], rc = CAVE_FRONT_R + S.d / 2;
  return { i, ang, model, h:S.h, hw:S.w / 2, hd:S.d / 2, rc, x:Math.cos(ang) * rc, z:Math.sin(ang) * rc };
});
// igaz, ha (x,z) a barlangtömb ellipszis-lábnyomán belül van (pad: ráhagyás méterben; negatív = csak a mélyebb belseje)
function inCaveFoot(x, z, pad){
  pad = pad || 0;
  for(const f of CAVE_FOOT){
    const c = Math.cos(f.ang), s = Math.sin(f.ang), u = x * c + z * s - f.rc, v = -x * s + z * c;
    const a = f.hd + pad, b = f.hw + pad;
    if(a > 0 && b > 0 && (u * u) / (a * a) + (v * v) / (b * b) < 1) return true;
  }
  return false;
}
if(!GEN_PROP('altarDais')){
  const dais=new THREE.Mesh(vcolAttr(jitter(new THREE.CylinderGeometry(3.4,4.2,0.55,40,2),0.10,0.05),()=>[0.62,0.62,0.66]), envRock);   // AA-indie: festett, mohás kő-emelvény
  dais.position.y=-0.18; dais.receiveShadow=true; dais.castShadow=true; scene.add(dais);
}
const altarRune=mesh(new THREE.TorusGeometry(2.4,0.10,6,32),
  new THREE.MeshStandardMaterial({color:0x16414f,emissive:0x36c5ff,emissiveIntensity:1.1,roughness:.6,flatShading:false}),
  0,0.12,0);
altarRune.rotation.x=-Math.PI/2; altarRune.receiveShadow=true; scene.add(altarRune);

/* ===== EDIT C2 — terrain shape + walkable paths. INSERT immediately AFTER the altarRune block (after old line 225) =====
   (1) Rolling jittered "bog skirt" UNDER + outside the play area — vertical variety in the
       silhouette toward the treeline WITHOUT lifting the flat walk plane (it sits at y=-0.15,
       below GROUND_Y=0, so the player never stands on its jittered verts).
   (2) Flagstone worn paths: 4 flat inlaid discs radiating to the stone-circle gaps,
       flush at y=GROUND_Y+0.005 — decorative, walkable, no collision. */
const bogMossMat=std({color:0x2d4a36,roughness:1,map:MOSS_T,bumpMap:MOSS_T,bumpScale:0.09,vertexColors:true});
const skirtGeo=new THREE.CircleGeometry(150,128);
// VALÓDI függőleges hullámzás a játéktéren KÍVÜL (r>40): a lokális Z a forgatás után világ-Y.
// Sugár-kapuzva, hogy az arénán belül a sík talaj alatt maradjon.
{ const p=skirtGeo.attributes.position;
  for(let i=0;i<p.count;i++){ const r=Math.hypot(p.getX(i),p.getY(i));
    if(r>62) p.setZ(i, rand(-0.7,1.5)*Math.min(1,(r-62)/30)); }
  skirtGeo.computeVertexNormals(); }
gradTint(skirtGeo, 0x5f7663, 0xffffff, -0.7, 1.4, undefined, 'z');   // mélyedések sötétebbek — "nedves láp" mélységjel
const bogSkirt=new THREE.Mesh(skirtGeo, bogMossMat);
bogSkirt.rotation.x=-Math.PI/2; bogSkirt.position.y=-0.15; bogSkirt.receiveShadow=true; bogSkirt.renderOrder=-1;
// (a régi láp-szoknyát a dombos külső táj váltotta — lásd hillH)
/* dombos külső táj a sziklafalon túl: lágy, zaj-alapú hullámzás (a fák/sziklák a hillH() magasságára ülnek) */
function hillH(x,z){ const r=Math.hypot(x,z); if(r<64) return 0; const k=clamp((r-64)/40,0,1); return k*k*(3-2*k)*(0.8+6.2*fbm3(x*0.028+3.1,0.5,z*0.028+7.7,3)); }
(function(){ const g=new THREE.RingGeometry(62.5,215,140,16); g.rotateX(-Math.PI/2); const p=g.attributes.position;
  for(let i=0;i<p.count;i++) p.setY(i, hillH(p.getX(i),p.getZ(i))-0.05);
  g.computeVertexNormals(); vcolAttr(g,(x,y,z)=>{ const k=0.62+0.05*y; return [k,k,k]; });
  { const uv=g.attributes.uv; for(let i=0;i<p.count;i++) uv.setXY(i, p.getX(i)/128+0.5, p.getZ(i)/128+0.5); }   // a belső talajjal azonos textúra-lépték
  const m=new THREE.Mesh(g, groundMat); m.receiveShadow=false; m.frustumCulled=false; scene.add(m); })();

const FALLS={x:57.4,z:4.6,h:6.4};   // vízesés a keleti sziklafalon (11-water.js)
let flammables=[];   // ELEM-ENV: gyúlékony fák (tűz-zóna gyújtja/terjed); korán deklarálva, mert a tree() a világ-építésnél hívódik
function tree(x,z,s){
  s=s||1; const r=Math.hypot(x,z), y=GROUND_Y+hillH(x,z), far=r>BOUND_R+6;
  const g=new THREE.Group(); g.position.set(x,y-(far?0.25:0),z); g.rotation.y=rand(0,6.283);
  const cast=r<BOUND_R-2;   // TELJESÍTMÉNY: csak a tisztáson belüli fák vetnek árnyékot
  if(Math.random()<(far?0.62:(r>BOUND_R?0.28:0.10))){   // FENYŐ: főleg a peremen túl (változatos erdő-sziluett)
    g.scale.set(s*rand(0.95,1.2), s*rand(1.15,1.5), s*rand(0.95,1.2));
    const c=new THREE.Mesh(pickGeo(CONIFER_GEOS), coniferMat); c.castShadow=cast; c.receiveShadow=true; g.add(c); if(cast) treeCasters.push(c);
  } else {
    g.scale.set(s, s*rand(0.92,1.12), s);
    const K=pickGeo(TREE_KIT);
    const trunk=new THREE.Mesh(K.trunk, envBark); trunk.castShadow=cast; trunk.receiveShadow=true; g.add(trunk);
    const canopy=new THREE.Mesh(K.can.puff, canopyMat); canopy.castShadow=cast; canopy.receiveShadow=true; g.add(canopy);
    if(!far || r<90){ const cards=new THREE.Mesh(K.can.cards, leafCardMat); cards.castShadow=false; cards.receiveShadow=false; cards.layers.set(NOBLOOM_LAYER); g.add(cards); }
    if(cast) treeCasters.push(trunk,canopy);
  }
  scene.add(g);
  if(r<BOUND_R+4) contactBlob(x,z,1.5*s);
  // ÜTKÖZŐ: változatlan lábnyom (a törzs ~0.5 sugarú a tövénél)
  solidCyl(x, z, 0.55*s, {mob:true, ar:[0.36,0.55,1.1], atop:y+4.4*s});   // ar: a nyíl a felfelé keskenyedő törzset találja el, nem a levegőt mellette
  flammables.push({x:x, z:z, r:0.55*s, g:g, onFire:false, zone:null});   // ELEM-ENV: a tűz felgyújthatja
  return g;
}
const ROCK_TOP=ROCK_GEOS.reduce((m,g)=>{ g.computeBoundingBox(); return m+g.boundingBox.max.y/ROCK_GEOS.length; },0)*0.93;   // a kövek lapos tetejének átlagos (egység-)magassága
const ROCK_SPOTS=[];   // generált mohás kő esetén csak a helyeket gyűjtjük; a 07-troll-idol.js egy instanced hálóba rakja őket
function rock(x,z,r){
  const sy=r*rand(0.95,1.25), sx=r*rand(1.05,1.3), sz=r*rand(1.05,1.3), ry=rand(0,6.283), y=GROUND_Y+hillH(x,z);
  let m=null;
  if(GEN_PROP('mossRock')) ROCK_SPOTS.push({x, y:y+sy*0.5-0.06, z, sx, sy, sz, ry});   // ugyanaz a hely/méret, mint a kódból épített kőé
  else { m=new THREE.Mesh(pickGeo(ROCK_GEOS), envRock); m.scale.set(sx, sy, sz); m.position.set(x, y+sy*0.5-0.06, z); m.rotation.y=ry;
    m.castShadow=true; m.receiveShadow=true; scene.add(m); }
  if(Math.hypot(x,z)<BOUND_R+4) contactBlob(x,z,r*1.9);
  // ÜTKÖZŐ: MINDEN kő mászható-tetőként regisztrál (rá lehet ugrani, ha eléred a tetejét), és átmenni egyiken sem lehet (mob)
  // a tető a LÁTHATÓ kő teteje (korábban 0,5-0,7 m-rel alacsonyabb volt: a játékos térdig-derékig a kőben állt)
  solidCyl(x, z, r*0.95, {top:y+sy*(0.5+ROCK_TOP)-0.06, climb:true, mob:true, ar:(sx+sz)*0.5*0.92});
  return m; }
const swayers=[];
const MUSH_STEM=(function(){ const g=new THREE.CylinderGeometry(0.075,0.12,0.44,8,2,true), p=g.attributes.position; for(let i=0;i<p.count;i++){ const y=p.getY(i), t=(y+0.22)/0.44; p.setX(i,p.getX(i)*(1+0.18*Math.sin(t*3.1))+0.03*t*t); p.setZ(i,p.getZ(i)*(1+0.18*Math.sin(t*3.1))); } p.needsUpdate=true; g.translate(0,0.22,0); g.computeVertexNormals(); return g; })();
// légyölő galóca: esztergált kalap vastag peremmel és lemezekkel; a pöttyök külön, domború korongok, így közelről is élesek; a száron gallér
const MUSH_PROF=[[0.055,0.028],[0.265,-0.012],[0.302,0.006],[0.312,0.040],[0.282,0.104],[0.215,0.164],[0.115,0.206],[0,0.220]];
const MUSH_CAP=new THREE.LatheGeometry(MUSH_PROF.map(q=>new THREE.Vector2(q[0],q[1])),16), MUSH_RING=new THREE.LatheGeometry([[0.140,0.270],[0.128,0.292],[0.074,0.338]].map(q=>new THREE.Vector2(q[0],q[1])),10);
const MUSH_DOTS=(function(){ const top=MUSH_PROF.slice(3), pos=[], nor=[], N=13, K=7;
  for(let i=0;i<N;i++){ const r=0.292*Math.sqrt((i+0.35)/N), a=i*2.4+0.4, s=(0.046-0.05*r)*(0.8+0.45*((i*0.618)%1)); let j=0; while(j<top.length-2 && top[j+1][0]>r) j++; const p=top[j], q=top[j+1], t=(p[0]-r)/(p[0]-q[0]), y=lerp(p[1],q[1],t), nl=Math.hypot(q[1]-p[1],p[0]-q[0]);
    const c=Math.cos(a), n=Math.sin(a), nr=(q[1]-p[1])/nl, ny=(p[0]-q[0])/nl, C=[r*c,y,r*n], U=[nr*c,ny,nr*n], T=[-n,0,c], B=[ny*c,-nr,ny*n];   // a kalap helyi síkja: normál, érintő, lejtő
    const at=(k,h)=>{ const w=k*6.2832/K, x=Math.cos(w)*s, z=Math.sin(w)*s; pos.push(...[0,1,2].map(m=>C[m]+T[m]*x+B[m]*z+U[m]*h)); nor.push(...[0,1,2].map(m=>U[m]+(h<0?(T[m]*x+B[m]*z)/s*0.9:0))); }, mid=()=>{ pos.push(...[0,1,2].map(m=>C[m]+U[m]*0.017)); nor.push(...U); };
    for(let k=0;k<K;k++){ mid(); at(k+1,-0.007); at(k,-0.007); } }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.normalizeNormals(); return g; })();

  /* ---- megalit kőkör (henge) az aréna peremén: vésett, felfelé keskenyedő menhirek körben ---- */
  /* Az upright kövek a BOUND_R-en kívül, sűrűn körben. Mindegyik álló kő ütközőt kap, így a perem fizikailag is zárt. */
  const N_STONE=34, RING=BOUND_R+3.0; const STONE=makeMenhirGeo(4.2, 1.7,5.6,1.15);
  const stoneIM=new THREE.InstancedMesh(STONE, envRock, N_STONE); stoneIM.userData.still=true; stoneIM.castShadow=true; stoneIM.receiveShadow=true;
  const _sm=new THREE.Matrix4(), _sq=new THREE.Quaternion(), _ss=new THREE.Vector3(), _sp=new THREE.Vector3(), _se=new THREE.Euler();
  let nStone=0;
  for(let i=0;i<N_STONE;i++){ const a=(i/N_STONE)*6.283 + rand(-0.04,0.04), r=RING+rand(-0.6,1.2); const fallen=Math.random()<0.12; const h=rand(0.95,1.35);
    if(inCaveFoot(Math.cos(a)*r, Math.sin(a)*r, 1.2) || Math.hypot(Math.cos(a)*r-FALLS.x, Math.sin(a)*r-FALLS.z)<4.6) continue;   // a barlangtömb és a vízesés helyén nincs menhir
    _se.set(fallen?Math.PI/2*rand(.7,1):(Math.random()-0.5)*0.10, a+rand(-0.2,0.2)+Math.PI/2, (Math.random()-0.5)*0.12);
    _sp.set(Math.cos(a)*r, fallen?0.5:2.4*h, Math.sin(a)*r); _sq.setFromEuler(_se); _ss.set(rand(0.95,1.4),h,rand(0.95,1.4));
    _sm.compose(_sp,_sq,_ss); stoneIM.setMatrixAt(nStone++,_sm); contactBlob(Math.cos(a)*r,Math.sin(a)*r,2.2);
    // ütköző csak az álló köveknek (a ledőltek lapos díszek); cyl a hengeres lábnyomra
    if(!fallen) solidCyl(Math.cos(a)*r, Math.sin(a)*r, 0.95, {ar:0.72, atop:GROUND_Y+4.9*h}); }
  stoneIM.count=nStone; stoneIM.instanceMatrix.needsUpdate=true; scene.add(stoneIM);
  /* ---- folytonos MOHÁS SZIKLAFAL-gyűrű a kövek mögött: nagy vésett sziklák (a moha-tetőt a kő-shader adja) ---- */
  const N_WALL=60, WALLR=BOUND_R+6.0;
  const WALLG=makeRockGeo(41.3, GEO_DETAIL, 12);
  const wallIM=new THREE.InstancedMesh(WALLG, envRock, N_WALL); wallIM.userData.still=true; wallIM.castShadow=true; wallIM.receiveShadow=true;
  const _wm=new THREE.Matrix4(), _wq=new THREE.Quaternion(), _wp=new THREE.Vector3(), _we=new THREE.Euler(), _wsv=new THREE.Vector3();
  let nWall=0;
  for(let i=0;i<N_WALL;i++){ const a=(i/N_WALL)*6.283 + rand(-0.02,0.02), r=WALLR+rand(-1.2,1.2), sc=rand(3.3,5.2);
    if(inCaveFoot(Math.cos(a)*r, Math.sin(a)*r, -1.5)) continue;   // a barlangtömb belsejében nincs peremfal-kő (a szélein összenőhetnek)
    _we.set(rand(-0.25,0.25),rand(0,6.28),rand(-0.25,0.25)); _wq.setFromEuler(_we);
    _wp.set(Math.cos(a)*r, GROUND_Y+sc*rand(0.28,0.5), Math.sin(a)*r); _wsv.set(sc,sc*rand(1.0,1.5),sc);
    _wm.compose(_wp,_wq,_wsv); wallIM.setMatrixAt(nWall++,_wm); }
  wallIM.count=nWall; wallIM.instanceMatrix.needsUpdate=true; scene.add(wallIM);

