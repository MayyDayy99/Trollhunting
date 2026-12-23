/* ===================== Nyíl-lövedékek (pool) ===================== */
/* KIAD: GRAV, JUMP_V, arrows, ARROW_GEO, fireArrow, HIT_CHIPS, arrowThud, findRicochetTarget, orientArrow, arrowSweep, plantArrow */
const GRAV=9.2;
const JUMP_V=5.2;
const arrows=[];
const ARROW_GEO=arrowBodyGeo(0.82,0.012,0.040);   // közös test mind a 30 nyílnak
function makeArrow(){
  const g=new THREE.Group();
  g.add(new THREE.Mesh(ARROW_GEO, arrowBodyMat));   // vessző + tollak + nock egy rajzhívásban
  // PENGE-FEJ: lapított 4-oldalú kúp (broadhead) + fém nyakgyűrű
  const tip=mesh(new THREE.ConeGeometry(0.052,0.16,4), metalMat.clone(),0,0,-0.46, 1,1,0.30); tip.rotation.x=-Math.PI/2; g.add(tip);  // ELEM: own material clone so the head can be tinted per element
  // ELEM: per-arrow additive glow sprite (color/opacity set by applyArrowVisual)
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:0xffffff,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
  glow.scale.setScalar(0.55); glow.position.set(0,0,-0.42); g.add(glow); enableBloom(glow);
  const elemHolder=new THREE.Group(); elemHolder.position.set(0,0,-0.46); g.add(elemHolder);   // ELEM-PRO: element-head decoration mount (flame/crystal/ooze/spark)
  g.visible=false; g.traverse(o=>{ if(o.isMesh) o.castShadow=true; });
  scene.add(g);
  return { g, tip, glow, elemHolder, flames:null, el:'base', vel:new THREE.Vector3(), prev:new THREE.Vector3(),
           life:0, active:false, stuck:false, dmg:25,
           charge:0, gravK:1, pierceLeft:0, ricochetLeft:0, hitSet:new Set() };   // FEJLESZTÉS: átütés/pattanás/húzás-plafon per-repülés állapot
}
for(let i=0;i<30;i++){ const a=makeArrow(); a.ti=i; arrows.push(a); }   // ti: a nyílhoz tartozó szalag-csóva sorszáma (VFX.trail)
function fireArrow(charge, yawOff){
  const a=arrows.find(x=>!x.active) || arrows[0];
  const fwd=new THREE.Vector3(); camera.getWorldDirection(fwd);
  if(yawOff){ const _c=Math.cos(yawOff), _s=Math.sin(yawOff), _fx=fwd.x, _fz=fwd.z; fwd.x=_fx*_c-_fz*_s; fwd.z=_fx*_s+_fz*_c; fwd.normalize(); }   // FEJLESZTÉS: Megosztott Lövés — vízszintes szórás-szög
  const start=camera.position.clone().addScaledVector(fwd,0.6); start.y-=0.05;
  { const c=camera.position, t=sweepSolids(c.x,c.y,c.z,start.x,start.y,start.z,0); if(t<1) start.lerpVectors(c,start,Math.max(0,t-0.03)); }   // falhoz simulva sem lehet átlőni rajta
  a.g.position.copy(start); a.prev.copy(start);
  const speed=(22+charge*30)*(perfectShot?1.12:1);
  a.vel.copy(fwd).multiplyScalar(speed);
  a.dmg=(18+charge*30)*(player.witherT>0?TROLL_TYPES.shaman.witherDmgMul:1)*RUNM.dmgMul*(perfectShot?1.3:1);   // TURBÓ: TÖKÉLETES lövés +30%   // SÁMÁN-HEX: gyengített sebzés; FEJLESZTÉS: Szakás Hegy dmg-szorzó
  a.life=0; a.active=true; a.stuck=false; a.g.visible=true;
  a.el=currentElement; a.charge=charge*(overT>0?1.5:1); a.perfect=perfectShot; a.resonant=(performance.now()*0.001-lastSwapT)<1.2; applyArrowVisual(a);   // TURBÓ: VIHAR-túltöltés alatt ×1.5 elemi erő
  if(perfectShot) EFX.flash(start.x,start.y,start.z,0xffd27a,0.25,1.4,0.18);   // ELEM: element + charge + rezonancia (gyors váltás után)
  a.gravK = 1 - 0.45*Math.max(0, charge-1); if(a.gravK<0.4) a.gravK=0.4;   // FELHÚZÁS-PLAFON: a charge>1 lapít az íven (kevesebb gravitáció), de sose lebeg
  if(a.el==='base'){ a.pierceLeft=RUNM.pierce+(CARN.frenzy>0?2:0); a.ricochetLeft=RUNM.ricochet; } else { a.pierceLeft=0; a.ricochetLeft=0; }   // ALAP-nyíl pierce/ricochet (elemi marad 1-találat + splash)
  a.hitSet.clear(); a._counted=false;
  orientArrow(a);
  AUD.twang(charge);
  coopOnShot(a, start, fwd, charge);   // CO-OP: a szerver ettől tudja, hogy ez a nyíl úton van (a sorszáma: a.cs)
}
const _orientLook=new THREE.Vector3();
const HIT_CHIPS=[0x5f9168,0x3c5a3e,0x86a878,0x4a3a2a];   // találatkor lepattanó moha / bőr / kéreg
// nyíl becsapódás talajba / fába / kőbe: a lövés felé visszapattanó szilánkok + porpamacs
function arrowThud(x,y,z,vx,vz){
  VFX.debris(x,y,z,7,[0x8b7355,0x6e5a40,0xa89070],3.0,{up:0.1,lift:1.6,life:0.55,grav:12,w:0.035,vx:-vx*0.05,vz:-vz*0.05});
  SMK.spawn(x,y+0.08,z,rand(-0.3,0.3),rand(0.3,0.7),rand(-0.3,0.3),0x4a4034,0.3,0.9,0.5,-0.2,1.2,0.3);
}
function findRicochetTarget(a, fx, fy, fz){   // FEJLESZTÉS: legközelebbi ÉLŐ, még-nem-talált troll 14m-en belül (SP-only)
  let best=null, bestD=14*14;
  for(const m of monsters){
    if(!m.alive || m.dying>0) continue;
    if(a.hitSet.has(m)) continue;          // ugyanazt a trollt sose kétszer egy repülésben
    if(coopIsRemote(m)) continue;          // SP-only: szerver-vezérelt trollra nem pattan
    const dx=m.g.position.x-fx, dy=(m.g.position.y+(m.bodyCY||1))-fy, dz=m.g.position.z-fz;
    const d2=dx*dx+dy*dy+dz*dz;
    if(d2<bestD){ bestD=d2; best=m; }
  }
  return best;
}
function orientArrow(a){
  _orientLook.copy(a.g.position).sub(a.vel);   // a modell hegye -Z felé áll, a lookAt viszont a +Z-t fordítja a célra: hátrafelé nézetjük (eddig tollal előre repült)
  a.g.lookAt(_orientLook);
}
/* a nyíl megtett szakaszán mi jön ELŐBB: troll, csapda, tömör test vagy a talaj (AH.kind: '' | 'troll' | 'tac' | 'solid' | 'ground'; AH.t: 0..1) */
const ARROW_TIP=0.54, AH={kind:'',t:1,m:null,s:null,head:false,mul:1};   // ARROW_TIP: a nyíl közepétől a hegyéig
function arrowSweep(a){
  const P=a.prev, Q=a.g.position, dx=Q.x-P.x, dy=Q.y-P.y, dz=Q.z-P.z, gy=GROUND_Y+0.02;
  AH.t=sweepSolids(P.x,P.y,P.z,Q.x,Q.y,Q.z,0); AH.s=SWEEP.s; AH.kind=AH.s?'solid':''; AH.m=null; AH.head=false; AH.mul=1;
  if(Q.y<=gy){ const t=dy<-1e-6?clamp((gy-P.y)/dy,0,1):0; if(t<=AH.t){ AH.t=t; AH.kind='ground'; AH.s=null; } }
  for(const m of monsters){ if(!m.alive || a.hitSet.has(m)) continue;   // pierce/ricochet: ugyanazt a trollt sose kétszer egy repülésben
    const p=m.g.position; let head=false, mul=1, t=segSphere(P,dx,dy,dz,p.x,p.y+m.headCY,p.z,m.headR);
    if(t<=1){ head=true; mul=2; }                                                                      // FEJ ×2
    else { t=segSphere(P,dx,dy,dz,p.x,p.y+m.bodyCY,p.z,m.bodyR);                                       // TÖRZS ×1
      if(t>1){ t=segSphere(P,dx,dy,dz,p.x,p.y+m.bodyCY*0.42,p.z,m.bodyR*0.72); mul=0.6; } }            // LÁB ×0.6
    if(t<=1 && t<=AH.t && !(AH.m && t===AH.t)){ AH.t=t; AH.kind='troll'; AH.m=m; AH.s=null; AH.head=head; AH.mul=mul; } }
  if(typeof TAC_T!=='undefined') for(const q of TAC_T){ if(!q.on) continue; const t=segSphere(P,dx,dy,dz,q.x,q.y,q.z,q.r); if(t<=1 && t<=AH.t){ AH.t=t; AH.kind='tac'; AH.q=q; AH.m=null; AH.s=null; } }   // spóragömb, rönkcsapda csomója (17-level-tactics.js)
  return AH;
}
// a becsapódás pontjára tett nyíl: a hegye 'depth' mélyen a felületben, a szára és a tolla kint
function plantArrow(a,depth){ const l=a.vel.length()||1; a.g.position.addScaledVector(a.vel,-(ARROW_TIP-depth)/l); a.stuck=true; a.life=0; }
