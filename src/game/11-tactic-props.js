/* ===================== TAKTIKAI TÁRGYAK — modellek és ütközők =====================
   Spóragömbök, szurokgödrök, rönkcsapdák, rúnakövek, ugrógombák, drótkötélpályák. Itt csak a látvány és az ütközők épülnek fel, a működés a
   17-level-tactics.js-ben van. Ami áll, az a közös festett anyagokból készül (a 12-world-batch.js összevonja); ami mozog vagy eltűnik, az
   példánymátrix vagy saját háló (frustumCulled=false -> kimarad az összevonásból). Új shader-változat nem kell hozzájuk. */
/* KIAD: LOG_L, LOG_Y, LOG_UP, TPROPS */
const LOG_L=SHARED.TRAPS.log.len, LOG_Y=SHARED.TRAPS.log.y, LOG_UP=SHARED.TRAPS.log.up;   // rönkcsapda: kötélhossz, a forgáspont magassága, a felhúzott szög (rad)
const TPROPS=(function(){
  const smoothstep01=k=>{ k=clamp(k,0,1); return k*k*(3-2*k); };
  const {rnd,put,world,tone,block,stoneP,boneP}=PROPS.kit, m4=new THREE.Matrix4(), q4=new THREE.Quaternion(), e4=new THREE.Euler(), p4=new THREE.Vector3(), s4=new THREE.Vector3();
  const last=L=>L[L.length-1], moving=m=>{ m.frustumCulled=false; return m; };
  // egy példány helye (a mozgó példányokat a 17-level-tactics.js ezzel frissíti); s=0: eltűnik
  function setI(im,i,x,y,z,ry,sx,sy,rx,rz){ e4.set(rx||0,ry||0,rz||0); m4.compose(p4.set(x,y,z),q4.setFromEuler(e4),s4.set(sx,sy==null?sx:sy,sx)); im.setMatrixAt(i,m4); im.instanceMatrix.needsUpdate=true; }
  // hajlított, bordás levél / szirom: P = [[kifelé, fel], ...], W = fél szélességek
  function strip(P,W,bow){ const v=[], row=i=>{ const [r,y]=P[i], w=W[i]; return [[r-bow*w,y,-w],[r+bow*w*0.7,y,0],[r-bow*w,y,w]]; };
    for(let i=0;i<P.length-1;i++){ const a=row(i), b=row(i+1); for(let k=0;k<2;k++) v.push(...a[k],...b[k+1],...a[k+1],...a[k],...b[k],...b[k+1]); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); return smoothNormals(g,80); }
  const out={ setI, pods:[], tars:[], logs:[], shrines:[], bounces:[], zips:[] };

  /* ---- SPÓRAGÖMBÖK: bőrös szirmok közt lüktető, erezett tömlő ---- */
  { const P=[], pet=strip([[0.12,0.02],[0.40,0.08],[0.58,0.28],[0.60,0.54],[0.50,0.76],[0.62,0.95]],[0.10,0.21,0.26,0.22,0.13,0.01],0.35);
    for(let i=0;i<6;i++) P.push({geo:pet,ry:i*1.047+0.2,sy:i%2?1:0.84,c:(x,y,z)=>{ const k=0.35+0.75*clamp(y,0,1), v=0.86+0.28*vnoise3(x*7,y*7,z*7); return [0.20*k*v,0.105*k*v,0.17*k*v]; },sway:y=>0.02*Math.max(0,y-0.3)});
    for(let i=0;i<5;i++){ const a=i*1.257+0.5; P.push({geo:taperTube([V3(Math.cos(a)*0.2,0.12,Math.sin(a)*0.2),V3(Math.cos(a)*0.55,0.10,Math.sin(a)*0.55),V3(Math.cos(a+0.3)*0.95,-0.05,Math.sin(a+0.3)*0.95)],t=>0.075*(1-0.75*t),5,6),c:0x17100f}); }
    scatter(decoGeo(P),decoMat,LEVEL.pods.length,i=>({x:LEVEL.pods[i].x,z:LEVEL.pods[i].z,s:1.08,ry:i*1.3}),{cast:true});
    const sk=new THREE.SphereGeometry(0.5,24,13).toNonIndexed(), p=sk.attributes.position; sk.deleteAttribute('uv');
    for(let i=0;i<p.count;i++){ let x=p.getX(i), y=p.getY(i), z=p.getZ(i); const a=Math.atan2(z,x), t=y*2, r=Math.hypot(x,z)/0.5, k=1+0.075*Math.cos(a*8)*r+(t<0?0.16*t:0); p.setXYZ(i,x*k,y*1.08-(t>0.86?(t-0.86)*1.6:0),z*k); } smoothNormals(sk,80);
    const vein=(x,y,z)=>{ const a=Math.atan2(z,x), t=clamp(y/0.5,-1,1); return [0.5+0.5*Math.cos(a*8+0.6*Math.sin(t*4)), t, vnoise3(x*9,y*9,z*9)]; };
    const g=decoGeo([{geo:sk,c:(x,y,z)=>{ const [b,t,n]=vein(x,y,z), k=(0.35+0.65*b)*(0.72+0.28*t), w=n>0.70?0.45:1; return [0.52*k*w,0.66*k*w,0.10*k]; },glow:(x,y,z)=>{ const [b,t,n]=vein(x,y,z); return 0.22+1.15*b*b*(0.45+0.55*Math.max(0,t))*(n>0.70?0.25:1); },tint:0.5}]);
    out.podIM=scatter(g,decoMat,LEVEL.pods.length,i=>({x:LEVEL.pods[i].x,z:LEVEL.pods[i].z,y:0.68,s:1,ry:i}),{bloom:true,cast:true,live:true});
    LEVEL.pods.forEach((q,i)=>{ solidCyl(q.x,q.z,0.5,{mob:true,ar:0.46,atop:GROUND_Y+1.15}); contactBlob(q.x,q.z,1.3); out.pods.push({x:q.x,z:q.z,ry:i*1.3,solid:last(SOLIDS)}); }); }

  /* ---- SZUROKGÖDRÖK: fényes fekete tócsa sárperemmel, félig elsüllyedt csontokkal ---- */
  { const tarMat=std({color:0x020202,roughness:.24,metalness:.0}); const wob=(a,s)=>1+0.10*Math.sin(a*3+s)+0.06*Math.sin(a*5-s*2)+0.04*Math.sin(a*9+s);
    LEVEL.tars.forEach((q,ti)=>{ const R=q.r, NA=44, RR=[0,0.25,0.5,0.72,0.88,1], v=[], pt=(k,i)=>{ const a=i/NA*6.2832, r=RR[k]*R*wob(a,ti*2.1)*0.94, x=Math.cos(a)*r, z=Math.sin(a)*r; return [x,0.055*(1-RR[k]*RR[k])+0.03*(vnoise3(x*0.9,ti,z*0.9)-0.5)*(k<5?1:0)+(k===5?-0.02:0.012),z]; };
      for(let k=0;k<RR.length-1;k++) for(let i=0;i<NA;i++){ const a=pt(k,i), b=pt(k,i+1), c=pt(k+1,i+1), d=pt(k+1,i); if(k) v.push(...a,...b,...c); v.push(...a,...c,...d); }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); smoothNormals(g,80); const m=moving(put(g,tarMat,q.x,0.012,q.z,0,false));
      // sárperem: lapos, rögös gyűrű
      const w=[], ring=(k,i)=>{ const a=i/NA*6.2832, r=(R*0.93+[0,0.16,0.42,0.80][k])*wob(a,ti*2.1), x=Math.cos(a)*r, z=Math.sin(a)*r, h=[0,0.10,0.085,-0.02][k]*(0.6+0.9*vnoise3(x*1.7,3+ti,z*1.7)); return [x,h,z]; };
      for(let k=0;k<3;k++) for(let i=0;i<NA;i++){ const a=ring(k,i), b=ring(k,i+1), c=ring(k+1,i+1), d=ring(k+1,i); w.push(...a,...b,...c,...a,...c,...d); }
      const mud=new THREE.BufferGeometry(); mud.setAttribute('position',new THREE.Float32BufferAttribute(w,3)); vcolAttr(mud,(x,y,z)=>{ const k=0.45+0.5*vnoise3(x*2.6,1,z*2.6); return [0.62*k,0.42*k,0.28*k]; }); put(smoothNormals(mud,70),stoneP,q.x,0,q.z,0,false);
      // csontok és egy ledőlt figyelmeztető karó
      const B=[]; for(let i=0;i<4;i++){ B.push({geo:tone(taperTube([V3(-0.34,0.0,i*0.22),V3(-0.36,0.34-0.03*i,i*0.22),V3(-0.10,0.55-0.04*i,i*0.22+0.03)],t=>0.036*(1-0.6*t),6,5),1,0.95,0.85)}); if(i<3) B.push({geo:tone(taperTube([V3(0.34,0.0,i*0.22),V3(0.35,0.30,i*0.22),V3(0.14,0.46,i*0.22)],t=>0.034*(1-0.6*t),6,5),1,0.95,0.85)}); }
      const sk=new THREE.SphereGeometry(0.19,14,10).toNonIndexed(); sk.deleteAttribute('uv'); vcolAttr(sk,(x,y,z)=>{ const e=Math.min(Math.hypot(x-0.075,y-0.01,(z-0.17)*0.6),Math.hypot(x+0.075,y-0.01,(z-0.17)*0.6)); return e<0.055?[0.05,0.04,0.04]:[1,0.95,0.86]; }); B.push({geo:sk,x:0.5,y:0.10,z:0.95,sx:0.86,sz:1.15,rx:-0.25,ry:0.6});
      put(mergeGeos(B),boneP,q.x+R*0.34,0,q.z-R*0.42,ti*1.9+0.5);
      const a=Math.atan2(-q.z,-q.x)+(ti?0.75:-0.75), sx=q.x+Math.cos(a)*(R+0.95), sz=q.z+Math.sin(a)*(R+0.95), S=[{geo:tone(taperTube([V3(0,-0.1,0),V3(0.05,0.9,0.02),V3(-0.02,1.72,0)],t=>0.07*(1-0.3*t),6,7,0.2),0.6,0.5,0.42)},{geo:tone(roundBox(0.74,0.24,0.06,0.02),0.78,0.62,0.46),y:1.22,z:0.07,rz:0.09}];
      put(mergeGeos(S),envWoodV,sx,0,sz,Math.PI/2-a); put(sk,boneP,sx,1.84,sz,Math.PI/2-a); solidCyl(sx,sz,0.13,{mob:true,ar:0.09,atop:GROUND_Y+1.95}); contactBlob(sx,sz,0.6);
      out.tars.push({x:q.x,z:q.z,r:R,mesh:m}); });
    out.bubIM=new THREE.InstancedMesh(new THREE.SphereGeometry(1,14,7,0,6.2832,0,Math.PI*0.5),tarMat,16); moving(out.bubIM); for(let i=0;i<16;i++) setI(out.bubIM,i,0,-9,0,0,0.0001); scene.add(out.bubIM); }

  /* ---- RÖNKCSAPDÁK: kapu az ösvény fölött, felhúzott tüskés rönkkel; a tartókötél csomóját kell ellőni ---- */
  { const post=(function(){ const L=[]; for(const s of [-1,1]){ L.push({geo:tone(taperTube([V3(s*2.62,-0.15,0),V3(s*2.60,2.4,0.03),V3(s*2.56,LOG_Y+0.42,0)],t=>0.20*(1-0.18*t),9,9,0.16),0.70,0.60,0.52)}); for(const z of [-1,1]) L.push({geo:tone(taperTube([V3(s*2.62,-0.1,z*1.02),V3(s*2.60,2.62,z*0.06)],t=>0.085,3,6,0.1),0.58,0.50,0.44)});
          for(let k=0;k<4;k++) L.push({geo:tone(new THREE.TorusGeometry(0.205,0.032,5,14).rotateX(Math.PI/2).toNonIndexed(),0.62,0.50,0.34),x:s*2.57,y:LOG_Y-0.26+k*0.062}); }
        L.push({geo:tone(taperTube([V3(-3.05,LOG_Y,0),V3(0,LOG_Y+0.07,0),V3(3.05,LOG_Y,0)],t=>0.165,12,9,0.14),0.72,0.62,0.54)}); for(const s of [-1,1]) for(let k=0;k<3;k++) L.push({geo:tone(new THREE.TorusGeometry(0.175,0.030,5,14).rotateY(Math.PI/2).toNonIndexed(),0.62,0.50,0.34),x:s*(1.19+k*0.06),y:LOG_Y+0.03}); for(const q of L) q.geo.deleteAttribute('uv'); return mergeGeos(L); })();
    // a lengő rész a forgáspont terében: lefelé lóg, a hossztengelye x
    const beam=(function(){ const L=[], g=new THREE.CylinderGeometry(0.37,0.40,3.5,18,10).toNonIndexed(), p=g.attributes.position; g.deleteAttribute('uv'); for(let i=0;i<p.count;i++){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i), a=Math.atan2(z,x), k=1+0.07*(vnoise3(Math.cos(a)*2.4+5,y*0.7,Math.sin(a)*2.4)-0.5); p.setXYZ(i,x*k,y,z*k); }
      vcolAttr(g,(x,y,z)=>{ const r=Math.hypot(x,z), end=Math.abs(y)>1.74, band=Math.abs(Math.abs(y)-0.72)<0.10; if(end){ const k=0.9+0.35*Math.sin(r*46); return [1.25*k,1.05*k,0.78*k]; } if(band) return [0.17,0.18,0.21]; const k=0.62+0.4*vnoise3(x*3,y*0.8,z*3); return [k,k*0.86,k*0.74]; }); L.push({geo:smoothNormals(g,46),rz:Math.PI/2,y:-LOG_L});
      for(let i=0;i<7;i++) for(const s of [-1,1]) for(const u of [-0.30,0.24]){ const x=-1.5+i*0.5+(u>0?0.25:0); if(Math.abs(x)>1.62) continue; const c=new THREE.ConeGeometry(0.062,0.46,6).toNonIndexed(); c.deleteAttribute('uv'); c.translate(0,0.55,0); vcolAttr(c,(a,y)=>{ const k=clamp((y-0.36)*2.4,0,1); return [0.55+0.95*k,0.46+0.86*k,0.38+0.66*k]; }); L.push({geo:smoothNormals(c,50),x,y:-LOG_L,rx:s*(Math.PI/2)+u*s}); }
      for(const s of [-1,1]) for(const d of [-1,1]) L.push({geo:tone(taperTube([V3(s*1.25,0,d*0.05),V3(s*1.25,-LOG_L*0.5,d*0.17),V3(s*1.25,-LOG_L+0.10,d*0.40)],t=>0.034,5,5),0.72,0.58,0.40)});
      for(const s of [-1,1]){ const t=new THREE.TorusGeometry(0.425,0.036,5,18).rotateY(Math.PI/2).toNonIndexed(); t.deleteAttribute('uv'); L.push({geo:tone(t,0.72,0.58,0.40),x:s*1.25,y:-LOG_L}); } return mergeGeos(L); })();
    const knot=decoGeo([{geo:new THREE.TorusKnotGeometry(0.125,0.048,44,7,2,3),c:0xffa030,glow:1.5,tint:1},{geo:new THREE.SphereGeometry(0.10,10,8),c:0xffd070,glow:2.4,tint:1},...[0,1,2].map(i=>({geo:strip([[0,0],[0.02,-0.24],[-0.03,-0.52]],[0.05,0.065,0.02],0.2),x:Math.cos(i*2.1)*0.1,z:Math.sin(i*2.1)*0.1,ry:i*2.1,y:-0.1,c:0x8c1710,glow:0.12,sway:y=>0.10*Math.max(0,-y)}))]);
    out.knotIM=scatter(knot,decoMat,LEVEL.logs.length,()=>({x:0,z:0,y:-9,s:1}),{bloom:true,live:true});
    LEVEL.logs.forEach((q,i)=>{ const ry=Math.atan2(q.ux,q.uz), cx=Math.cos(ry), sx=Math.sin(ry), at=(lx,lz)=>[q.x+lx*cx+lz*sx, q.z-lx*sx+lz*cx];   // helyi x = keresztben, z = az oltár felé
      put(post,envWoodV,q.x,0,q.z,ry); for(const s of [-1,1]){ const [px,pz]=at(s*2.6,0); solidCyl(px,pz,0.30,{mob:true,ar:0.21,atop:GROUND_Y+LOG_Y+0.4}); contactBlob(px,pz,1.0); for(const d of [-1,1]){ const [bx,bz]=at(s*2.62,d*0.75); solidCyl(bx,bz,0.16,{mob:true,ar:0.10,atop:GROUND_Y+0.8}); } } shotStrip(q.x,q.z,cx,-sx,3.05,0.17,LOG_Y-0.17,LOG_Y+0.22);
      const m=moving(put(beam,envWoodV,q.x,LOG_Y,q.z,ry)); m.rotation.order='YXZ'; m.rotation.x=-LOG_UP;
      shotStrip(q.x,q.z,cx,-sx,1.78,0.38,0,0.1); const shot=last(SHOTS);   // a rönk ütközője: a 17-level-tactics.js viszi a lengéssel
      // karó az ösvény szélén + a kötél a rönktől a karóig, rajta a csomó
      const side=i%2?-1:1, lz=LOG_L*Math.sin(LOG_UP), ly=LOG_Y-LOG_L*Math.cos(LOG_UP), [gx,gz]=at(side*1.95,lz+1.5), stake=[{geo:tone(taperTube([V3(0,-0.2,0),V3(0.02,0.35,0),V3(0,0.78,0)],t=>0.10*(1-0.35*t),4,7,0.2),0.66,0.56,0.48)}]; put(mergeGeos(stake),envWoodV,gx,0,gz,0); solidCyl(gx,gz,0.18,{mob:true,ar:0.11,atop:GROUND_Y+0.78}); contactBlob(gx,gz,0.5);
      const A=V3(side*0.75,ly-0.38,lz+0.05), B=V3(side*1.95,0.55,lz+1.5), rope=moving(put(mergeGeos([{geo:tone(taperTube([A,A.clone().lerp(B,0.5),B],t=>0.034,3,6),0.80,0.64,0.44)}]),envWoodV,q.x,0,q.z,ry));
      out.logs.push({x:q.x,z:q.z,ux:q.ux,uz:q.uz,ry,mesh:m,shot,rope,knot:SHARED.logKnot(q,i)}); }); }   // a csomó a kötél 36 %-ánál lóg; a szerver ugyaninnen számolja

  /* ---- RÚNAKÖVEK: faragott kő, izzó jel, kőkör; az éppen élőt gyűrű és fényoszlop mutatja ---- */
  { const c=document.createElement('canvas'); c.width=512; c.height=128; const x=c.getContext('2d'); x.strokeStyle='#fff'; x.lineCap='round'; x.lineJoin='round';
    const glyph=[   // erő (három nyílhegy), gyógyulás (levél), vérszomj (karomnyom), vihar (csiga)
      ()=>{ for(let i=0;i<3;i++){ x.beginPath(); x.moveTo(-26,24-i*24+6); x.lineTo(0,-i*24+6); x.lineTo(26,24-i*24+6); x.stroke(); } },
      ()=>{ x.beginPath(); x.moveTo(0,44); x.lineTo(0,-10); x.stroke(); x.beginPath(); x.moveTo(0,-46); x.quadraticCurveTo(40,-10,0,30); x.quadraticCurveTo(-40,-10,0,-46); x.stroke(); },
      ()=>{ for(let i=-1;i<2;i++){ x.beginPath(); x.moveTo(i*22+12,-40+Math.abs(i)*8); x.quadraticCurveTo(i*22+2,0,i*22-12,40-Math.abs(i)*8); x.stroke(); } },
      ()=>{ x.beginPath(); for(let i=0;i<=40;i++){ const a=i*0.30, r=4+i*1.02, px=Math.cos(a)*r, py=Math.sin(a)*r; if(i) x.lineTo(px,py); else x.moveTo(px,py); } x.stroke(); }];
    glyph.forEach((f,i)=>{ x.save(); x.translate(64+i*128,64); for(const [w,a] of [[17,0.16],[11,0.35],[6,1]]){ x.lineWidth=w; x.globalAlpha=a; f(); } x.restore(); });
    const tex=new THREE.CanvasTexture(c), COL={n:0x8fb8ff,e:0x6fe08a,s:0xff7a3a,w:0xc07cff};
    const stele=(function(){ const g=new THREE.BoxGeometry(1.06,2.5,0.40,6,14,4).toNonIndexed(), p=g.attributes.position; g.deleteAttribute('uv');
      for(let i=0;i<p.count;i++){ const px=p.getX(i), y=p.getY(i), z=p.getZ(i), t=(y+1.25)/2.5, w=1.06-0.24*t+0.10*Math.sin(t*3.1), top=t>0.93?0.22*(0.25-Math.pow(px/0.53,2)):0, n=vnoise3(px*3.4,y*2.2,z*3.4)-0.5; p.setXYZ(i,px*w+n*0.05,y+top,z*(1-0.22*t)+n*0.05); }
      vcolAttr(g,(px,y,z)=>{ const k=(0.62+0.38*clamp((y+1.25)/1.2,0,1))*(0.84+0.3*vnoise3(px*4,y*4,z*4)), groove=z>0.12&&(Math.abs(Math.abs(px)-0.36)<0.035||Math.abs(y-0.98)<0.035||Math.abs(y+0.72)<0.035)?0.45:1; return [k*groove,k*groove,k*1.06*groove]; });
      const L=[{geo:smoothNormals(g,40),y:1.30},{geo:block(1.5,0.24,0.85),y:0.10},{geo:block(1.22,0.18,0.66),y:0.29}]; for(const s of [-1,1]) L.push({geo:block(0.30,0.52,0.30),x:s*0.86,y:0.22,z:0.20,ry:s*0.4},{geo:block(0.36,0.12,0.36),x:s*0.86,y:0.52,z:0.20,ry:s*0.4}); return mergeGeos(L); })();
    const ringG=(function(){ const L=[]; for(let i=0;i<14;i++){ const a=i*0.4488, w=rnd(0.62,0.80); L.push({geo:block(w,0.10,0.30,0.04),x:Math.cos(a)*2.12,z:Math.sin(a)*2.12,y:0.015,ry:-a+Math.PI/2+rnd(-0.08,0.08)}); } return mergeGeos(L); })();
    LEVEL.shrines.forEach((q,i)=>{ const r=Math.hypot(q.x,q.z), ox=q.x/r, oz=q.z/r, y=mobGround(q.x+ox*2.05,q.z+oz*2.05), sx=q.x+ox*2.05, sz=q.z+oz*2.05, ry=Math.atan2(-ox,-oz); put(stele,envRock,sx,y,sz,ry); solidBox(sx,sz,0.55,0.55,{mob:true,noArrow:true}); shotStrip(sx,sz,Math.cos(ry),-Math.sin(ry),0.52,0.20,y,y+2.75); contactBlob(sx,sz,1.6);
      if(q.k!=='n') put(ringG,stoneP,q.x,0,q.z,0,false); const g=new THREE.PlaneGeometry(0.80,0.80); { const uv=g.attributes.uv; for(let k=0;k<uv.count;k++) uv.setX(k,(uv.getX(k)+i)/4); }
      const mt=new THREE.MeshBasicMaterial({map:tex,color:COL[q.k],transparent:true,opacity:0.25,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-2}), glyphM=new THREE.Mesh(g,mt), [gx,gz]=world(sx,sz,ry,0,0.215); glyphM.position.set(gx,GROUND_Y+y+1.48,gz); glyphM.rotation.y=ry; scene.add(glyphM); enableBloom(glyphM);
      out.shrines.push({x:q.x,z:q.z,y:q.k==='n'?0.36:0,k:q.k,col:COL[q.k],mat:mt,sx,sz}); });
    const seal=new THREE.Mesh(new THREE.CircleGeometry(2.0,44).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:runeSeal.material.map,color:0xffffff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-2})); seal.position.y=-9; scene.add(seal); enableBloom(seal);
    const gc=document.createElement('canvas'); gc.width=4; gc.height=128; { const y=gc.getContext('2d'), gr=y.createLinearGradient(0,0,0,128); gr.addColorStop(0,'rgba(255,255,255,0)'); gr.addColorStop(0.45,'rgba(255,255,255,0.16)'); gr.addColorStop(0.9,'rgba(255,255,255,0.75)'); gr.addColorStop(1,'rgba(255,255,255,0.95)'); y.fillStyle=gr; y.fillRect(0,0,4,128); }
    const beamG=mergeBeams([[1.70,1],[1.05,0.85],[0.45,0.7]]), beam=new THREE.Mesh(beamG,new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(gc),color:0xffffff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide})); beam.position.y=-90; beam.frustumCulled=false; beam.layers.set(NOBLOOM_LAYER); scene.add(beam);
    function mergeBeams(R){ const pos=[], uv=[]; for(const [r,h] of R) for(let i=0;i<24;i++){ const a=i/24*6.2832, b=(i+1)/24*6.2832, H=15*h, A=[Math.cos(a)*r,0,Math.sin(a)*r], B=[Math.cos(b)*r,0,Math.sin(b)*r], q=0.8, C=[B[0]*q,H,B[2]*q], D=[A[0]*q,H,A[2]*q]; pos.push(...A,...B,...C,...A,...C,...D); uv.push(0,0,1,0,1,1,0,0,1,1,0,1); } const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); return g; }
    out.seal=seal; out.beam=beam; }

  /* ---- UGRÓGOMBÁK: rugalmas, gyűrűs kalap; ráállva a kilátókra és a lombházakra dob ---- */
  { const lathe=(pts,n)=>{ const g=new THREE.LatheGeometry(pts.map(q=>new THREE.Vector2(q[0],q[1])),n).toNonIndexed(); g.deleteAttribute('uv'); return smoothNormals(g,62); };
    const cap=lathe([[0,0.565],[0.20,0.575],[0.42,0.55],[0.64,0.49],[0.82,0.40],[0.94,0.285],[0.965,0.215],[0.93,0.175],[0.84,0.185]],36), gill=lathe([[0.90,0.185],[0.58,0.25],[0.26,0.215]],26), stem=lathe([[0.25,0.24],[0.22,0.13],[0.29,0.03],[0.36,-0.06]],14), skirt=lathe([[0.235,0.17],[0.36,0.115],[0.40,0.075]],16);
    // csigavonalas kalap: messziről is más, mint a díszgombák — "ide ugorj"
    const swirl=(x,z)=>{ const r=Math.hypot(x,z), a=Math.atan2(z,x); return smoothstep01((Math.sin(a*3+r*8.5)+0.25)*2.2); };
    const g=decoGeo([{geo:cap,c:(x,y,z)=>{ const r=Math.hypot(x,z), w=swirl(x,z), k=0.8+0.2*vnoise3(x*5,1,z*5); return r>0.955||y<0.2?[1.0*k,0.72*k,0.38*k]:[lerp(0.80,1.0,w)*k,lerp(0.10,0.66,w)*k,lerp(0.03,0.16,w)*k]; },glow:(x,y,z)=>{ const r=Math.hypot(x,z); return r>0.955||y<0.2?0.9:0.10+0.85*swirl(x,z); }},{geo:gill,c:(x,y,z)=>{ const s=0.7+0.3*Math.cos(Math.atan2(z,x)*26); return [1.0*s,0.58*s,0.26*s]; },glow:0.7},{geo:stem,c:0xb8a888,glow:0.05},{geo:skirt,c:0xd8c8a0,glow:0.08}]);
    out.bounceIM=scatter(g,decoMat,LEVEL.bounces.length,i=>({x:LEVEL.bounces[i].x,z:LEVEL.bounces[i].z,s:1,ry:i}),{bloom:true,cast:true,live:true});
    LEVEL.bounces.forEach((q,i)=>{ solidCyl(q.x,q.z,0.92,{climb:true,mob:true,top:GROUND_Y+0.44,ar:[0.98,0.0,1.0]}); contactBlob(q.x,q.z,1.5); out.bounces.push({x:q.x,z:q.z,v:q.v,ry:i}); }); }

  /* ---- DRÓTKÖTÉLPÁLYÁK: oszlop a lombház szélén, belógó kötél az oltár felé, csiga fogantyúval ---- */
  { const P=[]; LEVEL.zips.forEach(q=>{ const dx=q.bx-q.ax, dz=q.bz-q.az, L=Math.hypot(dx,dz), ux=dx/L, uz=dz/L, ry=Math.atan2(ux,uz), y0=q.ay+2.30, y1=2.58, sag=0.95, Y=t=>y0+(y1-y0)*t-sag*4*t*(1-t);
      const mast=(h)=>mergeGeos([{geo:tone(taperTube([V3(0,-0.05,0),V3(0.02,h*0.5,0),V3(0,h+0.18,0)],t=>0.105*(1-0.2*t),6,8,0.15),0.70,0.60,0.52)},{geo:tone(taperTube([V3(0,h*0.62,-0.04),V3(0,h*0.86,0.22),V3(0,h+0.02,0.34)],t=>0.05,4,6),0.62,0.54,0.46)},{geo:tone(roundBox(0.16,0.13,0.62,0.03),0.72,0.62,0.54),y:h+0.05,z:0.10},...[0,1,2].map(k=>({geo:(g=>{ g.deleteAttribute('uv'); return tone(g,0.72,0.58,0.40); })(new THREE.TorusGeometry(0.115,0.022,5,12).rotateX(Math.PI/2).toNonIndexed()),y:h-0.10-k*0.05}))]);
      const ax=q.ax-ux*0.62, az=q.az-uz*0.62, bx=q.bx+ux*0.62, bz=q.bz+uz*0.62;
      put(mast(2.30),envWoodV,ax,q.ay,az,ry); solidCyl(ax,az,0.13,{bottom:q.ay-0.4,top:q.ay+2.5,ar:0.10}); put(mast(y1),envWoodV,bx,0,bz,ry+Math.PI); solidCyl(bx,bz,0.16,{mob:true,ar:0.10,atop:GROUND_Y+y1+0.15}); contactBlob(bx,bz,0.7);
      const pts=[]; for(let i=0;i<=18;i++){ const t=i/18; pts.push(V3(q.ax+dx*t,Y(t),q.az+dz*t)); } pts.unshift(V3(ax,y0+0.05,az)); pts.push(V3(bx,y1+0.05,bz)); put(tone(taperTube(pts,()=>0.024,40,5),0.50,0.40,0.29),envWoodV,0,0,0,0,false);
      // kopott jel a földön, ahol a fogantyú elenged
      out.zips.push({ax:q.ax,az:q.az,ay:q.ay,dx,dz,L,ux,uz,ry,Y}); });
    const iron=0x1b1d22, bar=decoGeo([{geo:new THREE.CylinderGeometry(0.075,0.075,0.05,14),rz:Math.PI/2,y:0.045,c:iron},{geo:new THREE.BoxGeometry(0.035,0.30,0.06),x:0.045,y:-0.09,c:iron},{geo:new THREE.BoxGeometry(0.035,0.30,0.06),x:-0.045,y:-0.09,c:iron},{geo:new THREE.CylinderGeometry(0.018,0.018,0.34,6),y:-0.36,c:0x6a4a2a},{geo:new THREE.CylinderGeometry(0.032,0.032,0.62,9),rz:Math.PI/2,y:-0.53,c:0x7a4a22},{geo:new THREE.CylinderGeometry(0.040,0.040,0.11,9),rz:Math.PI/2,x:0.24,y:-0.53,c:0xffb050,glow:0.7},{geo:new THREE.CylinderGeometry(0.040,0.040,0.11,9),rz:Math.PI/2,x:-0.24,y:-0.53,c:0xffb050,glow:0.7}]);
    out.barIM=scatter(bar,decoMat,2,i=>{ const q=out.zips[i]; return {x:q.ax,z:q.az,y:q.Y(0),s:1,ry:q.ry}; },{bloom:true,live:true}); }

  /* ---- halvány fényudvar minden célba vehető / használható tárgyon (egy rajzolási hívás) ---- */
  { const N=out.pods.length+out.logs.length+out.bounces.length+out.zips.length, pos=[], col=new Float32Array(N*3); for(const q of out.pods) pos.push(q.x,GROUND_Y+0.8,q.z); for(const q of out.logs) pos.push(q.knot.x,q.knot.y,q.knot.z); for(const q of out.bounces) pos.push(q.x,GROUND_Y+0.55,q.z); for(const q of out.zips) pos.push(q.ax,q.Y(0)-0.5,q.az);
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3));
    const m=new THREE.Points(g,new THREE.PointsMaterial({map:GLOW,size:1.9,sizeAttenuation:true,vertexColors:true,transparent:true,opacity:0.42,depthWrite:false,blending:THREE.AdditiveBlending})); m.frustumCulled=false; scene.add(m); enableBloom(m);
    out.halo=(i,r,gg,b)=>{ col[i*3]=r; col[i*3+1]=gg; col[i*3+2]=b; g.attributes.color.needsUpdate=true; }; out.haloAt={pod:0,log:out.pods.length,bounce:out.pods.length+out.logs.length,zip:out.pods.length+out.logs.length+out.bounces.length}; }
  return out;
})();
