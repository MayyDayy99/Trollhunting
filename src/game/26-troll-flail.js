/* ===================== LÁNCOS BUZOGÁNY: valódi inga ===================== */
/* KIAD: tickFlail */
// A lánc nem merev rúd: a golyó a nyél végén leng (Verlet, kötött hossz, talaj, test). Csapáskor a lendület viszi előre, járás közben himbálódzik,
// halál után is tovább csúszik/lendül. Fagyott trollnál a lánc is megáll (a marokhoz képest).
const _flP=new THREE.Vector3(), _flD=new THREE.Vector3(), _flQ=new THREE.Quaternion(), _flY=new THREE.Vector3(0,1,0), _flS=new THREE.Vector3();
const FLAIL_LEN=0.5;   // a golyó középpontja a lánc tövétől (a fegyver saját mértékegységében)
function tickFlail(m,dt){
  const ch=m.gen && m.gen.chain; if(!ch || m.frozenSolid>0 || dt<=0) return;
  ch.parent.updateWorldMatrix(true,false);
  _flP.copy(ch.position).applyMatrix4(ch.parent.matrixWorld);
  ch.parent.matrixWorld.decompose(_flD,_flQ,_flS);
  const L=FLAIL_LEN*Math.abs(_flS.y), r=0.2*Math.abs(_flS.y); if(!(L>1e-3)) return;
  let s=m._flail;
  if(!s || Math.hypot(_flP.x-s.px,_flP.y-s.py,_flP.z-s.pz)>4) s=m._flail={x:_flP.x,y:_flP.y-L,z:_flP.z,vx:0,vy:0,vz:0,px:_flP.x,py:_flP.y,pz:_flP.z};
  const n=Math.min(6,Math.max(1,Math.ceil(dt/(1/120)))), h=Math.min(dt,0.05)/n, g=m.g.position, body=(m.bodyR||0.6)*0.62;
  const ax=(_flP.x-s.px)/n, ay=(_flP.y-s.py)/n, az=(_flP.z-s.pz)/n;
  for(let i=0;i<n;i++){
    s.px+=ax; s.py+=ay; s.pz+=az;
    const ox=s.x, oy=s.y, oz=s.z, k=Math.exp(-h*0.9);
    s.vx*=k; s.vz*=k; s.vy=s.vy*k-17*h;
    s.x+=s.vx*h; s.y+=s.vy*h; s.z+=s.vz*h;
    if(m.alive){ const bx=s.x-g.x, bz=s.z-g.z, d=Math.hypot(bx,bz); if(d<body+r && s.y<g.y+(m.headCY||2)){ const q=(body+r)/(d||1e-3); s.x=g.x+(d>1e-3?bx*q:body+r); s.z=g.z+bz*q; } }   // nem megy át a saját gazdáján
    if(s.y<GROUND_Y+r) s.y=GROUND_Y+r;
    _flD.set(s.x-s.px,s.y-s.py,s.z-s.pz); const d=_flD.length()||1e-3; _flD.multiplyScalar(1/d);
    s.x=s.px+_flD.x*L; s.y=s.py+_flD.y*L; s.z=s.pz+_flD.z*L;
    if(h>1e-5){ s.vx=(s.x-ox)/h; s.vy=(s.y-oy)/h; s.vz=(s.z-oz)/h; const v=Math.hypot(s.vx,s.vy,s.vz); if(v>26){ const q=26/v; s.vx*=q; s.vy*=q; s.vz*=q; } }
  }
  ch.quaternion.setFromUnitVectors(_flY,_flD.applyQuaternion(_flQ.invert()));
}
