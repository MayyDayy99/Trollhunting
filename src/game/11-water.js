/* ===================== VÍZ: vízesés, patak, tó =====================
   A pályaterv patakja (LEVEL.riverPts) egyetlen szalag-hálóként: áramló zaj, holdcsillogás, hab a parton és a köveknél. A gázoló trollok és a
   játékos körül gyűrűk futnak szét (WATER.ripple). A víz 5 cm mély, a játékteret nem változtatja; a nedves partot a talaj-shader festi. */
/* KIAD: WATER */
const WATER=(function(){
  const V=[], F=[], I=[], SEG=8, U={ uT:{value:0}, uRip:{value:[0,1,2,3,4,5,6,7].map(()=>new THREE.Vector4(0,0,-9,0))}, uMoon:{value:new THREE.Vector3().copy(MOON_DIR).normalize()}, uCol:{value:new THREE.Color(0.024,0.098,0.142)} };
  // szalag: P = [x,y,z, szélesség-irány x,z, fél szélesség, megtett út]; fall: függőleges lepel
  function ribbon(P, fall){ const b=V.length/3; for(const p of P) for(let k=0;k<=SEG;k++){ const v=k/SEG*2-1; V.push(p[0]+p[3]*v*p[5], p[1], p[2]+p[4]*v*p[5]); F.push(p[6],v,p[5],fall); }
    for(let i=0;i<P.length-1;i++) for(let k=0;k<SEG;k++){ const a=b+i*(SEG+1)+k, c=a+SEG+1; I.push(a,c,a+1, a+1,c,c+1); } }
  { const R=LEVEL.riverPts, P=[]; let u=0; for(let i=0;i<R.length;i++){ const a=R[Math.max(0,i-1)], b=R[Math.min(R.length-1,i+1)], dx=b[0]-a[0], dz=b[1]-a[1], l=Math.hypot(dx,dz)||1; if(i) u+=Math.hypot(R[i][0]-R[i-1][0],R[i][1]-R[i-1][1]);
      P.push([R[i][0],GROUND_Y+0.05,R[i][1], -dz/l,dx/l, R[i][2]+0.35, u]); }
    P.unshift([FALLS.x-1.0,GROUND_Y+0.05,FALLS.z, 0,1,2.9,-2.6],[FALLS.x-2.6,GROUND_Y+0.05,FALLS.z-0.1, 0.1,0.99,2.5,-1.2]); ribbon(P,0); }
  { const P=[], n=12; for(let i=0;i<=n;i++){ const t=i/n; P.push([FALLS.x+1.5-2.7*Math.pow(t,0.55), GROUND_Y+FALLS.h*(1-Math.pow(t,1.9)), FALLS.z, 0,1, 1.35+0.45*t, t*FALLS.h]); } ribbon(P,1); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(V,3)); g.setAttribute('aF',new THREE.Float32BufferAttribute(F,4)); g.setIndex(I);
  const mat=new THREE.ShaderMaterial({ transparent:true, depthWrite:false, side:THREE.DoubleSide, fog:true, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1, uniforms:Object.assign({},THREE.UniformsUtils.clone(THREE.UniformsLib.fog),U),
    vertexShader:`attribute vec4 aF; varying vec4 vF; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vF=aF; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`varying vec4 vF; varying vec3 vW; uniform float uT; uniform vec4 uRip[8]; uniform vec3 uMoon, uCol;
      #include <common>
      #include <fog_pars_fragment>
      float h2(vec2 p){ p=fract(p*vec2(0.1031,0.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
      float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float hgt(vec2 q,float t){ return ns(q*vec2(0.9,1.7)-vec2(t*1.3,0.0))*0.6+ns(q*vec2(2.1,3.3)-vec2(t*2.1,1.7))*0.3+ns(q*vec2(5.3,6.1)-vec2(t*2.9,4.1))*0.13; }
      void main(){
        float e=abs(vF.y), side=(1.0-e)*vF.z, wide=smoothstep(2.6,4.2,vF.z), t=uT*mix(1.0,0.32,wide); vec2 q=vec2(vF.x,vF.y*vF.z);
        if(vF.w<0.5){ float sg=vF.y<0.0?7.0:0.0; side-=0.62*ns(vec2(q.x*0.62,sg+0.5))+0.22*ns(vec2(q.x*2.3,sg+9.0)); q.y+=0.42*sin(q.x*0.55+0.8*sin(q.x*0.23)); }   // szabálytalan part, kanyargó sodrás
        if(vF.w>0.5){   // vízesés: függőleges szálak, lent tömör hab
          float s1=ns(vec2(q.y*5.0+ns(vec2(q.x*0.6,uT))*0.8,q.x*0.55-uT*3.4)), s2=ns(vec2(q.y*11.0,q.x*1.1-uT*5.2)), a=smoothstep(0.30,0.80,s1*0.65+s2*0.5), low=smoothstep(${(FALLS.h*0.62).toFixed(2)},${FALLS.h.toFixed(2)},q.x);
          vec3 c=mix(uCol*1.6,vec3(0.62,0.78,0.92),a*0.75+low*0.35); gl_FragColor=vec4(c,(0.55+0.45*a)*smoothstep(1.0,0.80,e+0.12*s2)); 
        } else {
          float h=hgt(q,t), dx=hgt(q+vec2(0.09,0.0),t)-h, dy=hgt(q+vec2(0.0,0.09),t)-h; vec2 n2=vec2(dx,dy)*2.4*mix(1.0,0.55,wide); float ring=0.0;
          for(int i=0;i<8;i++){ vec4 R=uRip[i]; float age=uT-R.z; if(age<0.0||age>1.6) continue; vec2 d=vW.xz-R.xy; float l=length(d), w=l-age*1.9, k=exp(-w*w*26.0)*(1.0-age/1.6)*R.w; ring+=k; n2+=d/max(l,0.05)*k*0.55*sign(w); }
          vec3 N=normalize(vec3(-n2.x,1.0,-n2.y)), V=normalize(cameraPosition-vW), H=reflect(-V,N); float fr=0.03+0.97*pow(1.0-max(dot(N,V),0.0),5.0), dep=smoothstep(0.0,1.5,side);
          vec3 sky=mix(vec3(0.055,0.090,0.165),vec3(0.018,0.034,0.085),clamp(H.y*1.7,0.0,1.0)); float m=max(dot(H,uMoon),0.0);
          vec3 c=mix(vec3(0.030,0.062,0.052),uCol*0.55,dep)*(0.75+0.7*h)+sky*(0.35+fr*1.9)+vec3(0.75,0.86,1.0)*(pow(m,260.0)*3.4+pow(m,28.0)*0.11);
          float edge=0.26-side+0.30*ns(vec2(q.x*1.6-t*0.7,q.y*2.3)), br=ns(vec2(q.x*2.9-t*1.6,q.y*4.7)), foam=smoothstep(0.04,0.26,edge)*smoothstep(0.30,0.78,br)*0.62, st=ns(vec2(q.x*0.55-t*1.15,q.y*3.4)); foam+=smoothstep(0.70,0.88,st)*smoothstep(0.35,0.75,br)*(1.0-wide)*0.5;
          foam+=smoothstep(7.0,-1.5,q.x)*smoothstep(0.30,0.72,ns(q*2.4-vec2(t*2.2,0.0)))*0.95;   // tajték a vízesés alatt
          foam=clamp(foam+ring*0.55,0.0,1.0); c=mix(c,vec3(0.42,0.55,0.62),foam);
          gl_FragColor=vec4(c,clamp(mix(0.42,0.86,dep)+foam*0.5,0.0,1.0)*smoothstep(0.0,0.24,side+0.10*h-0.03)); }
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        #include <fog_fragment>
      }` });
  const m=new THREE.Mesh(g,mat); m.frustumCulled=false; m.renderOrder=-1; m.layers.set(NOBLOOM_LAYER); scene.add(m);

  /* sziklafal a vízesés mögött + mohás párkány; a kövek anyaga a közös festett kő, a világ-összevonás egy hálóba fűzi őket */
  for(const [x,y,z,sx,sy,sz,r,i] of [[60.9,1.8,4.4,3.0,4.6,4.4,0.3,0],[59.7,1.2,0.2,2.5,3.6,2.4,1.1,2],[59.9,1.2,9.0,2.6,3.9,2.4,2.2,4],[60.6,5.0,1.9,1.9,2.0,1.7,0.7,3],[60.7,5.1,7.3,1.9,2.2,1.8,2.9,1],[60.4,5.9,4.6,2.2,0.9,2.6,1.7,5],
      [56.9,0.2,1.9,0.8,0.8,0.8,0.4,1],[56.6,0.2,7.4,0.9,0.7,0.8,2.0,3],[55.7,0.1,2.2,0.45,0.5,0.5,1.0,5],[55.3,0.1,6.9,0.5,0.45,0.5,0.2,2]]){ const k=mesh(ROCK_GEOS[i],envRock,x,GROUND_Y+y,z,sx,sy,sz); k.rotation.y=r; k.castShadow=false; scene.add(k); }
  shotCyl(60.6,4.6,3.4,0,7); for(const [x,z] of [[56.9,1.9],[56.6,7.4]]) solidCyl(x,z,0.7,{ar:0.7,atop:GROUND_Y+0.9});

  /* part: kövek, nád, tavirózsa; ahol az ösvény átvágja a patakot, lapos gázlókövek */
  const bank=(i,sgn,o)=>{ const R=LEVEL.riverPts, a=R[i], b=R[Math.min(R.length-1,i+1)], c=R[Math.max(0,i-1)], dx=b[0]-c[0], dz=b[1]-c[1], l=Math.hypot(dx,dz)||1, w=a[2]+o; return [a[0]-dz/l*w*sgn, a[1]+dx/l*w*sgn]; }, NR=LEVEL.riverPts.length;
  const stoneG=makeRockGeo(31.7,1,7);
  scatter(stoneG,envRock,MOBILE_INPUT?70:170,()=>{ const [x,z]=bank((Math.random()*NR)|0,Math.random()<0.5?-1:1,rand(-0.35,0.55)); if(LEVEL.path(x,z)>0.55) return null; const s=rand(0.09,0.34); return {x:x+rand(-0.7,0.7),z:z+rand(-0.7,0.7),y:0.02,s,sy:s*rand(0.5,0.85)}; },{recv:true});
  const fords=[]; for(const L of LEVEL.lanePts){ let acc=9; for(let i=0;i<L.length-1;i++){ const a=L[i], b=L[i+1], n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/0.15); for(let k=0;k<n;k++){ acc+=0.15; const x=lerp(a[0],b[0],k/n), z=lerp(a[1],b[1],k/n); if(acc>1.25 && LEVEL.water(x,z)){ acc=0; for(const o of [-0.42,0.42]) fords.push([x+rand(-0.12,0.12)+(b[1]-a[1])*o*0.35,z+rand(-0.12,0.12)-(b[0]-a[0])*o*0.35]); } } } }
  scatter(stoneG,envRock,fords.length,i=>({x:fords[i][0],z:fords[i][1],y:0.01,s:rand(0.40,0.56),sy:0.17}),{recv:true});
  const reedG=(function(){ const v=[]; for(let i=0;i<7;i++){ const a=i*0.9+0.3, r=0.04+0.16*_h3(i,1,2), x=Math.cos(a)*r, z=Math.sin(a)*r, h=0.9+0.8*_h3(i,3,1), lx=x*1.6+0.12*Math.cos(a), lz=z*1.6+0.12*Math.sin(a), w=0.018, q=Math.cos(a*1.7)*w, p=Math.sin(a*1.7)*w; v.push(x-q,0,z-p, x+q,0,z+p, lx+q*0.7,h*0.6,lz+p*0.7, x-q,0,z-p, lx+q*0.7,h*0.6,lz+p*0.7, lx-q*0.7,h*0.6,lz-p*0.7, lx-q*0.7,h*0.6,lz-p*0.7, lx+q*0.7,h*0.6,lz+p*0.7, lx*1.5,h,lz*1.5); }
    const o=new THREE.BufferGeometry(); o.setAttribute('position',new THREE.Float32BufferAttribute(v,3)); o.computeVertexNormals(); upNormals(o,0.7);
    const top=new THREE.SphereGeometry(0.018,8,8).scale(1,5.2,1), sw=y=>0.09*Math.max(0,y)*Math.max(0,y)*0.6;
    return decoGeo([{geo:o,c:(x,y)=>{ const k=clamp(y/1.3,0,1); return [0.06+0.13*k,0.13+0.17*k,0.05+0.03*k]; },sway:sw},{geo:top,c:0x5a3a22,x:0.10,y:1.12,z:0.03,rz:-0.08,sway:sw},{geo:top,c:0x5a3a22,x:-0.08,y:0.95,z:-0.07,rz:0.1,sway:sw}]); })();
  scatter(reedG,decoMat,MOBILE_INPUT?60:150,i=>{ const [x,z]=bank(i%3?Math.round(rand(NR*0.74,NR-3)):(Math.random()*NR)|0,Math.random()<0.5?-1:1,rand(-0.5,0.35)); if(LEVEL.path(x,z)>0.3) return null; return {x:x+rand(-0.4,0.4),z:z+rand(-0.4,0.4),s:rand(0.7,1.25)}; });
  const padG=(function(){ const s=new THREE.CircleGeometry(0.3,16,0.35,5.6); s.rotateX(-Math.PI/2); const pet=new THREE.ConeGeometry(0.05,0.2,4,1); pet.translate(0,0.1,0); const L=[{geo:s,c:(x,y,z)=>{ const k=Math.hypot(x,z)/0.3; return [0.05+0.05*k,0.17+0.09*k,0.07+0.02*k]; }}]; for(let i=0;i<7;i++) L.push({geo:pet,c:0xffc8e4,ry:i*0.9,rz:0.75,y:0.01,glow:0.22,tint:1}); return decoGeo(L); })();
  const pond=[[-21.6,-2.6,3.7],[-18.6,-5.6,2.4],[-24.6,0.5,2.6]];
  scatter(padG,decoMat,MOBILE_INPUT?14:30,()=>{ const p=pond[(Math.random()*3)|0], a=rand(0,6.283), r=p[2]*Math.sqrt(Math.random()), x=p[0]+Math.cos(a)*r, z=p[1]+Math.sin(a)*r; return LEVEL.path(x,z)>0.3?null:{x,z,y:0.075,s:rand(0.7,1.6),c:Math.random()<0.5?0xffffff:0xd8b0ff}; });

  let ri=0, mist=0;
  function ripple(x,z,k){ const r=U.uRip.value[ri]; ri=(ri+1)%8; r.set(x,z,U.uT.value,k==null?1:k); }
  // gázolás: aki a vízben mozog, gyűrűt hagy és fröccsent
  function wade(o,x,z,dt,big){ if(!LEVEL.water(x,z)){ o._wd=0; return false; } const s=Math.hypot(x-(o._wx==null?x:o._wx),z-(o._wz==null?z:o._wz)); o._wx=x; o._wz=z; o._wd=(o._wd||0)+Math.min(s,0.5);
    if(o._wd>(big?0.9:0.75)){ o._wd=0; ripple(x,z,big?1:0.7); const n=big?7:4; VFX.spray(x,GROUND_Y+0.1,z,n,[0xcfe6ff,0x8fb8d8],big?2.6:1.8,{up:0.9,life:0.42,grav:9,w:0.022,len:0.028}); return true; } return false; }
  const me={};
  return { mesh:m, ripple, wade, at:(x,z)=>LEVEL.water(x,z), update(dt){ U.uT.value+=dt;
    if(running){ if(player.feet<GROUND_Y+0.3) wade(me,player.pos.x,player.pos.z,dt,false);
      for(const q of monsters){ if(!q.alive || q.typeId==='wisp' || q.g.position.y>GROUND_Y+0.5) continue; const p=q.g.position; if(Math.abs(p.x-camera.position.x)+Math.abs(p.z-camera.position.z)<44) wade(q,p.x,p.z,dt,true); } }
    mist-=dt; if(mist<=0 && Math.hypot(camera.position.x-FALLS.x,camera.position.z-FALLS.z)<46){ mist=MOBILE_INPUT?0.34:0.16; SMK.spawn(FALLS.x-1.2+rand(-0.5,0.5),GROUND_Y+0.35,FALLS.z+rand(-1.6,1.6),rand(-0.7,-0.2),rand(0.35,0.9),rand(-0.3,0.3),0x9db8d0,0.7,2.6,1.7,-0.12,0.8,0.16); } } };
})();
