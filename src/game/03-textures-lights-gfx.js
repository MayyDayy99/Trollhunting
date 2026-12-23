/* r128 bump: sík talajon, vízszintes nézésnél a gradiens nullvektor lehet -> normalize(0)=NaN -> az egész alsó képfél fekete. Őrzött normalizálás. */
/* KIAD: GLOW, SKIN_N, MOSS_T, GROUND_T, WIND_U, SPLAT_U, applyWind, key, dynPr, PT_U, syncRenderSize, initPoints, dynResTick, FORWARD_FX_LIGHTS, syncHdrLights, gfxTier,
     applyGraphics, gfxBasePr, setDynScale, GPU_NAME, GPU_INTEGRATED
   ÍRHATÓ: dynScale */
THREE.ShaderChunk.bumpmap_pars_fragment=THREE.ShaderChunk.bumpmap_pars_fragment.replace('return normalize( abs( fDet ) * surf_norm - vGrad );','vec3 pn_=abs( fDet ) * surf_norm - vGrad; float pl_=dot( pn_, pn_ ); return pl_ > 1e-30 ? pn_ * inversesqrt( pl_ ) : surf_norm;');
/* ===================== Procedurális textúrák (a troll-fájlból) ===================== */
function glowTexture(){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const x=c.getContext('2d');
  const g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.35,'rgba(255,255,255,.55)'); g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=g; x.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(c);
}
function noiseTexture(size, blobs, light, dark){
  const c=document.createElement('canvas'); c.width=c.height=size;
  const x=c.getContext('2d');
  x.fillStyle='#808080'; x.fillRect(0,0,size,size);
  for(let i=0;i<blobs;i++){
    x.fillStyle = Math.random()<.5 ? light : dark; x.globalAlpha=.08+Math.random()*.12;
    x.beginPath(); x.arc(Math.random()*size,Math.random()*size,1+Math.random()*4,0,6.3); x.fill();
  }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(3,3); return t;
}
function mossTexture(){
  const c=document.createElement('canvas'); c.width=c.height=256;
  const x=c.getContext('2d'); x.fillStyle='#2d4a36'; x.fillRect(0,0,256,256);
  const cols=['#37603f','#2a4a32','#456b46','#26412c'];
  for(let i=0;i<900;i++){ x.fillStyle=cols[i%4]; x.globalAlpha=.4;
    x.beginPath(); x.arc(Math.random()*256,Math.random()*256,1+Math.random()*4,0,6.3); x.fill(); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(10,10); return t;
}
const GLOW=glowTexture(), SKIN_N=noiseTexture(128,500,'#aaaaaa','#555555'), MOSS_T=mossTexture();
/* LÁTVÁNY-TURBÓ: dedikált, nagy felbontású talaj-textúra (moha-párnák, föld-foltok, apró lóhere-pöttyök, száraz szálak) */
function groundTexture(){
  const S=512, c=document.createElement('canvas'); c.width=c.height=S; const x=c.getContext('2d'); x.fillStyle='#5a8a48'; x.fillRect(0,0,S,S);
  const blob=(px,py,r,col,a)=>{ for(let ox=-S;ox<=S;ox+=S) for(let oy=-S;oy<=S;oy+=S){ if(px+ox<-r||px+ox>S+r||py+oy<-r||py+oy>S+r) continue;   // csempézhető: a szélen átlógó folt a túloldalon is megjelenik
      const g=x.createRadialGradient(px+ox,py+oy,0,px+ox,py+oy,r); g.addColorStop(0,col); g.addColorStop(1,'rgba(0,0,0,0)'); x.globalAlpha=a; x.fillStyle=g; x.beginPath(); x.arc(px+ox,py+oy,r,0,6.3); x.fill(); } };
  const P1=['#6fa04e','#4f7f40','#7fae58','#456f3a','#89b862'], P2=['#3e5f34','#35522e','#5b4a30','#4a3d28'];
  for(let i=0;i<70;i++) blob(Math.random()*S,Math.random()*S,26+Math.random()*52,P2[(Math.random()*P2.length)|0],0.34);     // nagy sötét föld/árnyék foltok
  for(let i=0;i<900;i++) blob(Math.random()*S,Math.random()*S,3+Math.random()*11,P1[(Math.random()*P1.length)|0],0.5);      // moha-párnák
  for(let i=0;i<1500;i++){ x.globalAlpha=0.5; x.fillStyle=Math.random()<0.7?'#a8cf74':'#31502c'; x.fillRect(Math.random()*S,Math.random()*S,1.5,1.5); }   // lóhere-/árnyék-pöttyök
  x.globalAlpha=0.3; x.strokeStyle='#b9c48a'; x.lineWidth=1;
  for(let i=0;i<260;i++){ const px=Math.random()*S, py=Math.random()*S, a=Math.random()*6.3, l=3+Math.random()*7; x.beginPath(); x.moveTo(px,py); x.lineTo(px+Math.cos(a)*l,py+Math.sin(a)*l); x.stroke(); }   // száraz fűszálak
  x.globalAlpha=1; const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(13,13); return t;
}
const GROUND_T=groundTexture(); GROUND_T.encoding=THREE.sRGBEncoding;
/* LÁTVÁNY-TURBÓ: SZÉL — a fű/páfrány/lomb vertex-shaderben hajladozik (nulla CPU), a fű a játékos lába elől kihajlik.
   Az instanceMatrix UTÁN, világ-térben tolunk (így a szél iránya koherens, nem pengénként forog). */
const WIND_U={ uWind:{value:0}, uPlayer:{value:new THREE.Vector3(0,-99,0)} };
const SPLAT_U={ uSplat:{value:null} };   // talajtérkép (07-level-plan.js tölti fel): ösvény / víz / fű / kövezet
// baked (csak 'canopy'): a világ-térbe összevont lombokhoz (12-world-batch). Az eredeti háló-térbeli magasságot (aOH) és a
// háló-tér (1,0,0.6) kitérés-irányának világ-képét (aSD) csúcs-attribútum hordozza -> ugyanaz a hajladozás, háló-transzform nélkül.
function applyWind(mat, kind, baked){
  baked = baked && kind==='canopy';
  const amp = kind==='canopy' ? '0.042' : (kind==='fern' ? '0.20' : '0.34');
  const oy  = baked ? 'aOH' : 'transformed.y';
  const hgt = kind==='canopy' ? 'clamp('+oy+'-3.1,0.0,3.6)' : 'max(0.0,transformed.y)';
  const pw  = kind==='canopy' ? 'hgt' : 'hgt*hgt';
  mat.onBeforeCompile=function(sh){ sh.uniforms.uWind=WIND_U.uWind; sh.uniforms.uPlayer=WIND_U.uPlayer;
    sh.fragmentShader='#undef DOUBLE_SIDED\n'+sh.fragmentShader;   // kétoldalas lapok (fű, levél-kártya): a hátoldal NE fordítsa meg a normált (különben fekete pengék)
    sh.vertexShader=(baked?'attribute float aOH; attribute vec3 aSD;\n':'')+'uniform float uWind; uniform vec3 uPlayer;\n'+sh.vertexShader.replace('#include <project_vertex>',
      'vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n mvPosition = instanceMatrix * mvPosition;\n#endif\n'+
      '{ vec4 wp4 = modelMatrix * mvPosition; float hgt = '+hgt+'; float ph = wp4.x*0.31 + wp4.z*0.23;\n'+
      '  float sw = sin(uWind*1.5+ph)*0.6 + sin(uWind*2.6+ph*1.9)*0.28 + sin(uWind*0.6+ph*0.31)*0.45;\n'+
      '  float k = '+pw+' * '+amp+';\n'+(baked ? '  mvPosition.xyz += aSD*(sw*k);\n' : '  mvPosition.x += sw*k; mvPosition.z += sw*k*0.6;\n')+
      (kind==='canopy' ? '' :
      '  vec2 pv = wp4.xz - uPlayer.xz; float pd = length(pv) + 0.0001; float pk = smoothstep(1.7,0.25,pd) * step(abs(uPlayer.y - wp4.y), 1.2);\n'+
      '  mvPosition.xz += (pv/pd) * pk * hgt * 0.75; mvPosition.y -= pk * hgt * 0.35;\n')+
      '}\nmvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;'); };
  mat.customProgramCacheKey=function(){ return 'wind-'+kind+(baked?'-b':''); };
  return mat;
}
// A canvas-textúra sRGB-ben készül — enélkül a moha kimosottan (lineárisként értelmezve) jelenik meg.
// Bump-használatkor ugyanez a textúra lineáris marad (a bump magasságtérkép, nem szín).
MOSS_T.encoding=THREE.sRGBEncoding;
MOSS_T.anisotropy=renderer.capabilities.getMaxAnisotropy();

/* ===================== Fények ===================== */
/* ---- EDIT J+ (lighting ranges) — REPLACE lines 178-185 (the whole
        "Fények" block). Colors deliberately UNCHANGED; only ranges/frustum
        grow, plus one extra cool ground-bounce hemisphere for depth. ---- */
scene.add(new THREE.HemisphereLight(0x6583d8, 0x2a3a22, 0.60));
const key=new THREE.DirectionalLight(0xc8d8ff,1.15); key.position.set(34,60,26);
key.castShadow=true; key.shadow.mapSize.set(1024,1024); // FPS: feleakkora árnyék-textúra
key.shadow.camera.left=-64; key.shadow.camera.right=64; key.shadow.camera.top=64; key.shadow.camera.bottom=-64;
key.shadow.camera.near=1; key.shadow.camera.far=160; key.shadow.bias=-0.0005; key.shadow.normalBias=0.03;
scene.add(key);
const rim=new THREE.DirectionalLight(0x9fd8ff,0.5); rim.position.set(-24,28,-44); scene.add(rim);
const moonFill=new THREE.PointLight(0x88aaff,0.4,120,2); moonFill.position.set(-40,30,-60); scene.add(moonFill);

/* ===================== Grafikai fokozatok (ALACSONY/KÖZEPES/MAGAS) ===================== */
/* ---- DINAMIKUS FELBONTÁS: gyenge (főleg integrált) GPU-n a kép a pixelek kitöltésén fullad meg. Mérve 1080p-ben, magas fokozaton:
   Intel UHD 55–70 ms/képkocka (fél felbontáson 23 ms), RTX 4050 12 ms. A cél a folyamatos 60 FPS (50 Hz-es kijelzőn 50): ha a képkocka-idő tartósan e fölé nő, a render-felbontást
   lépcsőzetesen lejjebb vesszük (a HUD DOM, az éles marad); ha a gép bírja, óvatosan vissza a fokozat maximumáig. A tanult szorzót
   megjegyezzük, így a következő indításnál nem a lassú képpel kezd.
   HDR-lánccal a vászon mindig a fokozat teljes felbontásán marad, csak a belső célok kisebbek: a kész képet a felnagyító pass (02-render-hdr.js) viszi fel élesen. ---- */
const DYN_KEY='mr_dynres', DYN_MIN=0.5;
let gfxBasePr=1, dynScale=1;
{ const v=parseFloat(stGet(DYN_KEY)); if(v>=DYN_MIN && v<=1) dynScale=v; }
function dynPr(){ return Math.max(0.5, gfxBasePr*dynScale); }
const GFX_PR=MOBILE_INPUT?{low:1.0,medium:1.15,high:1.25}:{low:1.0,medium:1.5,high:1.5};   // a fokozat legnagyobb képpont-sűrűsége
// PONT-RÉSZECSKÉK mérete a kép magasságához kötve: 2K-n, 4K-n és telefonon is ugyanakkorák a világhoz képest (eddig fix képpontban, így nagy kijelzőn fele akkorák voltak)
const PT_U={value:218}; let ptMats=null;
function syncRenderSize(){ const hdr=!!HDR && bloomOn, pr=dynPr(), cpr=hdr?Math.max(pr,gfxBasePr):pr, cv=renderer.domElement;
  if(renderer.getPixelRatio()!==cpr) renderer.setPixelRatio(cpr); if(cv.width!==Math.floor(innerWidth*cpr) || cv.height!==Math.floor(innerHeight*cpr) || parseFloat(cv.style.width)!==innerWidth) renderer.setSize(innerWidth, innerHeight);
  if(hdr) HDR.setSize(innerWidth*pr, innerHeight*pr); PT_U.value=0.303*innerHeight*pr;
  if(ptMats) for(const m of ptMats) m.size=m.userData.sz*pr/cpr; }   // a three.js saját pontjai a vászonhoz mérnek, nem a belső képhez
function initPoints(){ ptMats=[]; scene.traverse(o=>{ const m=o.material; if(o.isPoints && m.isPointsMaterial && !ptMats.includes(m)){ m.userData.sz=m.size; ptMats.push(m); } }); syncRenderSize(); }
// a böngésző által használt GPU neve (integrált kártyán egyszer szólunk, hogy van-e erősebb)
const GPU_NAME=(function(){ try{ const gl=renderer.getContext(); let s=String(gl.getParameter(gl.RENDERER)||'');
  if(/^WebKit/i.test(s)){ const e=gl.getExtension('WEBGL_debug_renderer_info'); if(e) s=String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)||s); } return s; }catch(_e){ return ''; } })();
const GPU_INTEGRATED=/Intel|UHD|Iris|Radeon\(TM\) Graphics|Vega \d+ Graphics|Microsoft Basic/i.test(GPU_NAME) && !/\bArc\b/i.test(GPU_NAME);
const DYN={ q:[], sum:0, cpu:0, late:0, lateW:0, lateK:0, lateHold:0, hz:0, probe:0, cool:0, upT:0, upWait:8, sinceUp:99, prev:1, hinted:false };
// raw: két képkocka közti idő; cpu: ebből a fő szál munkája (update + renderFrame). Ha a fő szál a lassú (processzor-korlát,
// pl. sok troll vagy akkus, visszafogott gép), a felbontás csökkentése nem segítene, csak elmosná a képet -> ilyenkor nem nyúlunk hozzá.
function dynResTick(raw, cpu){
  const q=DYN.q, zero=()=>{ q.length=0; DYN.sum=DYN.cpu=DYN.late=0; };
  if(!running || document.hidden || !(raw>0)){ zero(); return; }
  DYN.cool-=raw; DYN.upT-=raw; DYN.sinceUp+=raw; DYN.lateHold-=raw;
  if(DYN.cool>0) return;                                   // átméretezés után pár képkockát nem mérünk
  cpu=Math.min(cpu||0,0.1); const goal=DYN.hz===50?1/50:1/60;   // 60 Hz fölötti kijelzőn is 60 FPS a cél, ott inkább a kép legyen élesebb
  q.push(Math.min(raw,0.1)); DYN.sum+=Math.min(raw,0.1); DYN.cpu+=cpu; if(raw>goal*1.4 && cpu<raw*0.6) DYN.late++;   // kihagyott képfrissítés, amit nem a fő szál okozott
  const trial=DYN.sinceUp<4, tooFar=trial && DYN.late>2 && DYN.lateHold<=0; if(DYN.sum<1.5 && !tooFar) return;   // ~1,5 másodperces ablak; emelés után viszont pár kimaradt kép is elég a visszalépéshez
  const n=q.length, avg=DYN.sum/n, gpu=DYN.cpu/n<avg*0.7, late=DYN.late/n; q.sort((a,b)=>a-b); const quick=q[n*0.1|0], slow=q[n*0.9|0]; zero();
  // A KIJELZŐ ÜTEME: ha egyenletesen ~20 ms-onként jön kép, az lehet 50 Hz-es kijelző, de 144 Hz-es is, amin a GPU épp 48 FPS-t bír -> egy rövid próba-csökkentés dönti el
  if(quick<0.0182){ DYN.hz=60; DYN.probe=0; }
  else if(DYN.hz!==50 && !trial && gpu && quick>0.0192 && slow<0.0215){ if(!DYN.probe && dynScale>DYN_MIN){ DYN.probe=dynScale; setDynScale(Math.max(DYN_MIN,dynScale*0.85)); } else { DYN.hz=50; if(DYN.probe) setDynScale(DYN.probe); DYN.probe=0; } return; }
  let next=dynScale;
  if(tooFar) next=DYN.prev;   // az emelés sok volt: vissza az utolsó jó értékre
  else if(gpu && (late>0.1 || quick>goal*1.1)){ next=dynScale*(avg>1/25?0.8:avg>1/45?0.88:0.94); DYN.lateW=0; }   // a cél alatt, és a GPU a szűk keresztmetszet: le
  else if(gpu && late>0.015 && DYN.lateHold<=0){   // az átlag jó, de rendszeresen kimarad egy-egy kép (apró, ismétlődő akadás): két ablak után egy kis lépés le
    if(++DYN.lateW>1){ DYN.lateW=0; if(DYN.lateK && late>DYN.lateK*0.7){ DYN.lateK=0; DYN.lateHold=120; DYN.upT=0; next=dynScale/0.95; } else { DYN.lateK=late; next=dynScale*0.95; } } }   // ha nem segített, nem a felbontás az oka: vissza, és két percig nem próbáljuk
  else { DYN.lateW=0; if(!late || DYN.lateHold>0){ if(!late) DYN.lateK=0; if(quick<goal*1.04 && avg<goal*1.1 && dynScale<1 && DYN.upT<=0) next=dynScale*1.06; } }   // tartja az ütemet: óvatosan fel
  next=clamp(next,DYN_MIN,1); if(Math.abs(next-dynScale)<0.005) return;
  if(next<dynScale){ if(DYN.sinceUp<6) DYN.upWait=Math.min(120, DYN.upWait*2); DYN.upT=DYN.upWait; DYN.sinceUp=99; }   // fel-le pattogás ellen: egyre ritkábban próbál feljebb
  else { DYN.prev=dynScale; DYN.sinceUp=0; DYN.upT=4; }
  setDynScale(next); if(!DYN.sinceUp) DYN.cool=0.15;
  if(GPU_INTEGRATED && dynScale<0.8 && !DYN.hinted){ DYN.hinted=true; toast(tr('toast.gpuHint'), 8000); }
}
function setDynScale(v){ dynScale=v; DYN.cool=0.4; syncRenderSize(); stSet(DYN_KEY, v.toFixed(2)); }
// a HDR-láncban az effekt-fényeket az összerakó pass számolja (LIT), ezért a megfelelő three.js pontfényeket ott kikapcsoljuk:
// eggyel-kettővel kevesebb fény MINDEN anyag shaderében. A fény-szám csak fokozat-váltáskor változik (akkor úgyis újrafordul minden).
const FORWARD_FX_LIGHTS=[];
function syncHdrLights(){ for(const l of FORWARD_FX_LIGHTS) l.visible=!bloomOn; }
const GFX_KEY='mr_gfx';
let gfxTier=stGet(GFX_KEY)||(MOBILE_INPUT?'low':'high');
function applyGraphics(tier, save){
  const T={ low:   {soft:false, sm:1024, bloom:false},
            medium:{soft:false, sm:1024, bloom:true },
            high:  {soft:true,  sm:2048, bloom:true } }[tier];
  if(!T) return;
  gfxTier=tier; gfxBasePr=Math.min(devicePixelRatio||1, GFX_PR[tier]);
  if(HDR) HDR.setQuality(tier==='high');       // MAGAS: 4x MSAA + AO + 6 lépéses köd; KÖZEPES: MSAA és AO nélkül
  setHdr(T.bloom);                             // ALACSONY (v. HDR-képtelen GPU): közvetlen renderelés; a méreteket is ez állítja be (syncRenderSize)
  SKY_U.uQ.value=(tier==='low')?0:1; syncGrassCount(); syncTreeShadows(); syncHdrLights();
  const wantType=T.soft && !HW_SHADOW?THREE.PCFSoftShadowMap:THREE.PCFShadowMap;   // a kártya árnyék-mintavevőjével minden fokozat ugyanazt a lágy szűrőt kapja (03-light-shader.js)
  key.shadow.bias=-1.024/T.sm; key.shadow.normalBias=61.44/T.sm;   // a durvább térkép egy pontja nagyobb folt a földön, ahhoz nagyobb eltolás kell, különben a sík talaj halvány csíkokban önmagára vet árnyékot
  if(key.shadow.mapSize.x!==T.sm){ key.shadow.mapSize.set(T.sm,T.sm);
    if(key.shadow.map){ key.shadow.map.dispose(); key.shadow.map=null; } renderer.shadowMap.needsUpdate=true; }   // új méretű árnyéktextúra kikényszerítése
  if(renderer.shadowMap.type!==wantType){ renderer.shadowMap.type=wantType;
    scene.traverse(o=>{ const mm=o.material; if(!mm) return; (Array.isArray(mm)?mm:[mm]).forEach(x=>x.needsUpdate=true); });   // shader-újrafordítás az új árnyéktípushoz
  }
  if(save) stSet(GFX_KEY,tier);
  document.querySelectorAll('[data-gfx]').forEach(b=>b.classList.toggle('on', b.dataset.gfx===tier));   // csak a grafika-gombok: a beállítás-kapcsolók is .gfxbtn-ek, azok állapotát nem szabad felülírni
}
applyGraphics(gfxTier,false);
// resize-kezelő (eddig hiányzott: átméretezéskor torzult a kép)
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  gfxBasePr=Math.min(devicePixelRatio||1, GFX_PR[gfxTier]); syncRenderSize();   // a képpont-sűrűség is változhat: böngésző-nagyítás, átvitel másik kijelzőre
});

