/* ===================== Sepert ütközés: nyíl, ellenséges lövedék, rálátás =====================
   A gyors dolgok egy képkocka alatt fél-egy métert tesznek meg, ezért nem a végpontot, hanem a teljes megtett SZAKASZT nézzük,
   és mindig a legközelebbi akadály számít. A testek itt a LÁTHATÓ alakjukkal szerepelnek (ar / atop / abot + a SHOTS lista),
   mert a járás-ütköző szándékosan bővebb: azzal a nyíl a fa mellett, a levegőben állna meg. */
/* KIAD: solidTop, shotR, SPAN, _slab, solidSpan, SWEEP, sweepSolids, segSphere, flyShot */
const solidTop=s=>s.atop!=null?s.atop:(s.top>0?s.top:GROUND_Y+5);          // top 0 = magas fal (fa, menhir)
const solidBot=s=>s.abot!=null?s.abot:(s.bottom||GROUND_Y);
const shotR=(s,y)=>s.ar==null?s.r:(typeof s.ar==='number'?s.ar:s.r*(s.ar[0]+s.ar[1]*Math.exp(-Math.max(0,y-GROUND_Y)/s.ar[2])));
const SPAN={lo:0,hi:1};
function _slab(p,v,a,b){   // egy tengely menti sáv -> szűkíti a SPAN-t
  if(Math.abs(v)<1e-9) return p>=a && p<=b;
  let t0=(a-p)/v, t1=(b-p)/v; if(t0>t1){ const q=t0; t0=t1; t1=q; }
  if(t0>SPAN.lo) SPAN.lo=t0; if(t1<SPAN.hi) SPAN.hi=t1; return SPAN.lo<=SPAN.hi; }
// a P + u·D (u: 0..1) szakasz és egy test közös tartománya -> SPAN.lo..hi; hamis, ha nem érinti (pad: a lövedék sugara)
function solidSpan(s,ax,ay,az,dx,dy,dz,pad){
  SPAN.lo=0; SPAN.hi=1;
  if(!_slab(ay,dy,solidBot(s)-pad,solidTop(s)+pad)) return false;
  if(s.kind==='cyl'){
    const ox=ax-s.x, oz=az-s.z, a=dx*dx+dz*dz, b=ox*dx+oz*dz, u=a>1e-12?clamp(-b/a,SPAN.lo,SPAN.hi):SPAN.lo, r=shotR(s,ay+dy*u)+pad, c=ox*ox+oz*oz-r*r;
    if(a<=1e-12) return c<=0;
    const q=b*b-a*c; if(q<=0) return false;
    const w=Math.sqrt(q), t0=(-b-w)/a, t1=(-b+w)/a; if(t0>SPAN.lo) SPAN.lo=t0; if(t1<SPAN.hi) SPAN.hi=t1; return SPAN.lo<=SPAN.hi; }
  if(s.kind==='obox'){ const ex=ax-s.x, ez=az-s.z;
    return _slab(ex*s.ux+ez*s.uz, dx*s.ux+dz*s.uz, -s.hl-pad, s.hl+pad) && _slab(ez*s.ux-ex*s.uz, dz*s.ux-dx*s.uz, -s.hw-pad, s.hw+pad); }
  return _slab(ax,dx,s.minX-pad,s.maxX+pad) && _slab(az,dz,s.minZ-pad,s.maxZ+pad);
}
// az A -> B szakasz első belépése bármelyik tömör testbe: 0..1 (1 = szabad az út), a test: SWEEP.s
const SWEEP={t:1,s:null};
function sweepSolids(ax,ay,az,bx,by,bz,pad){
  const dx=bx-ax, dy=by-ay, dz=bz-az; SWEEP.t=1; SWEEP.s=null;
  for(let k=0;k<2;k++){ const L=k?SHOTS:SOLIDS; for(let i=0;i<L.length;i++){ const s=L[i]; if(s.noArrow) continue;
    if(solidSpan(s,ax,ay,az,dx,dy,dz,pad||0) && SPAN.lo<SWEEP.t){ SWEEP.t=SPAN.lo; SWEEP.s=s; } } }
  return SWEEP.t;
}
// a P + u·D szakasz belépése egy gömbbe (0..1), 2 = nem érinti
function segSphere(p,dx,dy,dz,cx,cy,cz,r){
  const ox=p.x-cx, oy=p.y-cy, oz=p.z-cz, c=ox*ox+oy*oy+oz*oz-r*r; if(c<=0) return 0;
  const a=dx*dx+dy*dy+dz*dz, b=ox*dx+oy*dy+oz*dz; if(a<1e-12||b>=0) return 2;
  const q=b*b-a*c; if(q<0) return 2; const t=(-b-Math.sqrt(q))/a; return t<=1?t:2; }
// ellenséges lövedék egy lépése: pontos parabola + a teljes szakasz vizsgálata; a lövedék a becsapódás pontjára kerül.
// Vissza: '' (repül tovább) | 'player' | 'solid' (fa, kő, palló fogta fel -> van fedezék) | 'ground'
function flyShot(b,dt,grav,R,up,down){
  const p=b.g.position, x=p.x, y=p.y, z=p.z, dx=b.vel.x*dt, dy=b.vel.y*dt-0.5*grav*dt*dt, dz=b.vel.z*dt, gy=GROUND_Y+0.1;
  b.vel.y-=grav*dt; b.life+=dt;
  let t=sweepSolids(x,y,z,x+dx,y+dy,z+dz,0.08), kind=SWEEP.s?'solid':'';
  if(y+dy<=gy){ const g=dy<-1e-6?clamp((gy-y)/dy,0,1):0; if(g<=t){ t=g; kind='ground'; } }
  if(player.alive){ const ox=x-player.pos.x, oz=z-player.pos.z, a=dx*dx+dz*dz, u=a>1e-9?clamp(-(ox*dx+oz*dz)/a,0,1):0, h=y+dy*u-player.pos.y;
    if(u<=t && Math.hypot(ox+dx*u,oz+dz*u)<R && h<up && h>-down){ t=u; kind='player'; } }
  p.set(x+dx*t,y+dy*t,z+dz*t);
  return kind;
}
/* ---- sepert ütközés vége ---- */
