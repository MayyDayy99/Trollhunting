/* ===================== FARKAS: MODELL ÉS CSONTVÁZ =====================
   Egy csontozott háló (test + bundatincsek) és egy izzó (szem, rúnák, a nyakörv kristálya) közös csontvázon; minden farkas ugyanazt a geometriát használja.
   A test gyűrűkből szőtt csövekből áll, a bunda apró, lapos, a szőr irányába dőlő tincsekből: ezek törik meg a sima körvonalat.
   A csúcs-szín a bundán nem szín, hanem zóna (r: sötét hát, g: világos has, b: sörény): a négy tényleges színt az anyag adja, így a szőrszín játék közben is cserélhető.
   Mozgás-klipek nincsenek: a 26-wolf.js a talpak helyét adja meg, a lábak ebből számolódnak (kétcsontos inverz kinematika), ezért futáskor sem csúszik a talp.
   Tengelyek: +z előre, +y fel, +x a farkas BAL oldala; 1 egység = 1 méter, marmagasság 0,87 m. */
/* KIAD: WOLFKIT */
const WOLFKIT=(function(){
  /* ---- csontok: [x,y,z,szülő] a nyugalmi állásban ---- */
  const HK=1.24, HY=0.985, HZ=0.590, hy=y=>(y-1.075)*HK+HY, hz=z=>(z-0.615)*HK+HZ;   // a fej a saját terében készül, innen kerül (nagyítva) a nyak végére
  const B0={ root:[0,0,0,null], hips:[0,0.78,-0.40,'root'], spine:[0,0.80,-0.10,'hips'], chest:[0,0.77,0.20,'spine'], neck:[0,0.845,0.360,'chest'], neck2:[0,0.920,0.485,'neck'], head:[0,HY,HZ,'neck2'],
    jaw:[0,hy(1.046),hz(0.690),'head'], tongue:[0,hy(1.036),hz(0.800),'jaw'], eyes:[0,hy(1.148),hz(0.716),'head'], earL:[0.066*HK,hy(1.180),hz(0.606),'head'], earR:[-0.066*HK,hy(1.180),hz(0.606),'head'], browL:[0.053*HK,hy(1.182),hz(0.722),'head'], browR:[-0.053*HK,hy(1.182),hz(0.722),'head'],
    tail1:[0,0.800,-0.560,'hips'], tail2:[0,0.750,-0.725,'tail1'], tail3:[0,0.650,-0.855,'tail2'], tail4:[0,0.540,-0.950,'tail3'] };
  for(const [s,k] of [['L',1],['R',-1]]) Object.assign(B0,{ ['fu'+s]:[k*0.112,0.620,0.310,'chest'], ['fl'+s]:[k*0.124,0.452,0.160,'fu'+s], ['fp'+s]:[k*0.122,0.190,0.192,'fl'+s], ['ft'+s]:[k*0.122,0.048,0.232,'fp'+s],
    ['hu'+s]:[k*0.098,0.690,-0.420,'hips'], ['hl'+s]:[k*0.120,0.470,-0.275,'hu'+s], ['hp'+s]:[k*0.114,0.250,-0.498,'hl'+s], ['ht'+s]:[k*0.114,0.048,-0.458,'hp'+s] });
  const NAMES=Object.keys(B0), ID={}; NAMES.forEach((n,i)=>ID[n]=i);

  /* ---- háló-építő ---- */
  let _s=4711; const R=(a,b)=>{ _s=(_s*1664525+1013904223)>>>0; return a+(b-a)*_s/4294967296; };   // saját véletlen-sorozat: a játék sorsolásait nem tolja el
  const sm=(a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); }, win=(x,a,b,e)=>sm(a-e,a+e,x)*(1-sm(b-e,b+e,x));
  const buf=()=>({p:[],n:[],c:[],f:[],si:[],sw:[],ix:[]}), BODY=buf(), GLOW=buf();
  // súly a csontlánc mentén: s=1.5 → fele-fele az 1. és a 2. csont
  function wt(chain,s){ if(chain.length<2) return [[ID[chain[0]],1]]; s=clamp(s,0,chain.length-1); const i=Math.min(chain.length-2,Math.floor(s)), f=s-i, k=f*f*(3-2*f); return k<0.004?[[ID[chain[i]],1]]:k>0.996?[[ID[chain[i+1]],1]]:[[ID[chain[i]],1-k],[ID[chain[i+1]],k]]; }
  function vert(B,p,n,c,f,w){ B.p.push(p.x,p.y,p.z); B.n.push(n.x,n.y,n.z); B.c.push(c[0],c[1],c[2]); B.f.push(f[0],f[1],f[2]); for(let i=0;i<4;i++){ B.si.push(w[i]?w[i][0]:0); B.sw.push(w[i]?w[i][1]:0); } return B.p.length/3-1; }
  // vezérgyűrűk [y, z, fél szélesség, felső sugár, alsó sugár, csont-paraméter, x, szögletesség] → sűrű, sima görbe
  function dense(L,k){ const O=[], n=L.length, g=(i,j)=>{ const r=L[clamp(i,0,n-1)]; return r[j]==null?(j===7?2:0):r[j]; };
    for(let i=0;i<n-1;i++) for(let q=0;q<k;q++){ const t=q/k, t2=t*t, t3=t2*t, o=[]; for(let j=0;j<8;j++){ const a=g(i-1,j), b=g(i,j), c=g(i+1,j), d=g(i+2,j); o.push(0.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t2+(3*b-a-3*c+d)*t3)); } O.push(o); }
    O.push([0,1,2,3,4,5,6,7].map(j=>g(n-1,j))); return O; }
  const _c=new THREE.Vector3(), surf=(f,a,o)=>{ const c=Math.cos(a), s=Math.sin(a), q=2/f.e; return o.copy(f.c).addScaledVector(f.X,Math.sign(c)*Math.pow(Math.abs(c),q)*f.w).addScaledVector(f.U,Math.sign(s)*Math.pow(Math.abs(s),q)*(s>0?f.u:f.d)); };
  /* cső a gyűrűk mentén; col(pont, normál, t, keret) → [r,g,b] zóna vagy [r,g,b,0] nyers szín. Visszaad egy kiértékelőt, amivel tincs, rúna, nyakörv ültethető a felületre. */
  function tube(B,chain,L,n,k,col,fs){ fs=fs||1; const D=dense(L,k), m=D.length, F=[], P=[], N=[]; let len=0;
    for(let i=0;i<m;i++){ const a=D[Math.max(0,i-1)], b=D[Math.min(m-1,i+1)], T=V3(b[6]-a[6],b[0]-a[0],b[1]-a[1]).normalize(), X=V3(1,0,0).addScaledVector(T,-T.x).normalize(), U=V3(0,0,0).crossVectors(T,X);
      if(i) len+=Math.hypot(D[i][0]-D[i-1][0],D[i][1]-D[i-1][1]); F.push({c:V3(D[i][6],D[i][0],D[i][1]),T,X,U,w:Math.max(4e-4,D[i][2]),u:Math.max(4e-4,D[i][3]),d:Math.max(4e-4,D[i][4]),s:D[i][5],e:D[i][7],l:len}); }
    for(let i=0;i<m;i++) for(let j=0;j<n;j++){ P.push(surf(F[i],j/n*6.28318,V3(0,0,0))); N.push(V3(0,0,0)); }
    const tri=[], e1=V3(0,0,0), e2=V3(0,0,0), add=(a,b,c)=>{ tri.push(a,b,c); e1.subVectors(P[b],P[a]); e2.subVectors(P[c],P[a]); e1.cross(e2); N[a].add(e1); N[b].add(e1); N[c].add(e1); };
    for(let i=0;i<m-1;i++) for(let j=0;j<n;j++){ const a=i*n+j, b=i*n+(j+1)%n; add(a,b,a+n); add(b,b+n,a+n); }
    const Rm=F.reduce((q,f)=>q+f.w+f.u,0)/(2*m);   // a szálak a gyűrűkre merőlegesen futnak (állandó sugárral mérve nem csavarodnak el)
    const base=B.p.length/3; for(let i=0;i<m;i++){ const f=F[i], w=wt(chain,f.s); for(let j=0;j<n;j++){ const q=i*n+j, a=j/n*6.28318, c=col(P[q],N[q].normalize(),i/(m-1),f); vert(B,P[q],N[q],c,c.length>3?[0,0,c[3]]:[f.l*fs,Math.abs(Math.atan2(Math.sin(a-1.5708),Math.cos(a-1.5708)))*Rm*fs,1],w); } }
    for(const i of tri) B.ix.push(base+i);
    const tl=(z)=>{ let b=0,q=1e9; F.forEach((f,i)=>{ const d=Math.abs(f.c.z-z); if(d<q){ q=d; b=i; } }); return b/(m-1); };
    return { F, chain, col, tz:tl, ts(s){ let b=0,q=1e9; F.forEach((f,i)=>{ const d=Math.abs(f.s-s); if(d<q){ q=d; b=i; } }); return b/(m-1); },
      at(t,a){ const x=clamp(t,0,1)*(m-1), i=Math.min(m-2,Math.floor(x)), h=x-i, A=F[i], C=F[i+1], p=surf(A,a,V3(0,0,0)).lerp(surf(C,a,_c),h), T=A.T.clone().lerp(C.T,h).normalize(), c=Math.cos(a), s=Math.sin(a), nn=A.X.clone().multiplyScalar(c/A.w).addScaledVector(A.U,s/(s>0?A.u:A.d)).normalize();
        return {p,n:nn,T,X:A.X,U:A.U,s:lerp(A.s,C.s,h),f:A,t}; } }; }
  /* bundatincs: lapos, középen gerinces tüske a felületből; o: L hossz, w fél szélesség, up emelkedés (rad), fl szőrirány (+1 a gyűrűk haladása felé), tw elcsavarás, dr hegy lehajlása */
  function tuft(B,part,t,a,o){ const q=part.at(t,a), n=q.n, d=q.T.clone().multiplyScalar(o.fl); d.addScaledVector(n,-d.dot(n)).normalize(); let s=V3(0,0,0).crossVectors(d,n); const tw=o.tw||0; d.multiplyScalar(Math.cos(tw)).addScaledVector(s,Math.sin(tw)); s=V3(0,0,0).crossVectors(d,n);
    const L=o.L, w=o.w, ax=d.clone().multiplyScalar(Math.cos(o.up)).addScaledVector(n,Math.sin(o.up)), up=V3(0,0,0).crossVectors(s,ax), b0=q.p.clone().addScaledVector(n,-w*0.55), b1=b0.clone().addScaledVector(ax,L*0.46).addScaledVector(up,L*0.045), tip=b0.clone().addScaledVector(ax,L).addScaledVector(up,-L*(o.dr==null?0.10:o.dr));
    const c=o.c||part.col(q.p,n,t,q.f).slice(0,3), W=wt(part.chain,q.s), l0=R(0,9), r0=R(0,3), h=w*0.62, N=(x,y)=>n.clone().multiplyScalar(1.1).addScaledVector(up,y).addScaledVector(s,x).normalize(), at=(b,x,y)=>b.clone().addScaledVector(s,x).addScaledVector(up,y);
    const v=(p,nn,l,r,k)=>vert(B,p,nn,c,[l0+l,r0+r,k],W), A=[v(at(b0,-w,0),N(-0.75,0.2),0,-w,1),v(at(b0,0,h),N(0,0.5),0,0,1.05),v(at(b0,w,0),N(0.75,0.2),0,w,1)], C=[v(at(b1,-w*0.74,0),N(-0.7,0.3),L*0.5,-w,1.4),v(at(b1,0,h*0.8),N(0,0.6),L*0.5,0,1.5),v(at(b1,w*0.74,0),N(0.7,0.3),L*0.5,w,1.4)], e=v(tip,N(0,0.6),L,0,2);
    B.ix.push(A[0],C[0],A[1], A[1],C[0],C[1], A[1],C[1],A[2], A[2],C[1],C[2], C[0],e,C[1], C[1],e,C[2], A[0],A[2],C[0], A[2],C[2],C[0], C[0],C[2],e); }
  // gömböcske (orr, ujj, szem…): méret [x,y,z], forgatás Euler; col zóna vagy nyers szín
  const _q=new THREE.Quaternion(), _e=new THREE.Euler();
  function blob(B,bone,p,r,col,rot,nu,nv){ nu=nu||8; nv=nv||5; if(rot && rot.isQuaternion) _q.copy(rot); else _q.setFromEuler(_e.set(rot?rot[0]:0,rot?rot[1]:0,rot?rot[2]:0)); const W=typeof bone==='string'?[[ID[bone],1]]:bone, b=B.p.length/3, l=R(0,5);
    for(let i=0;i<=nv;i++) for(let j=0;j<nu;j++){ const v=i/nv*Math.PI, u=j/nu*6.28318, x=Math.sin(v)*Math.cos(u), y=Math.cos(v), z=Math.sin(v)*Math.sin(u), q=V3(x*r[0],y*r[1],z*r[2]).applyQuaternion(_q), n=V3(x/r[0],y/r[1],z/r[2]).normalize().applyQuaternion(_q); vert(B,q.add(p),n,col,col.length>3?[0,0,col[3]]:[l+y*r[1],u*r[0],1],W); }
    for(let i=0;i<nv;i++) for(let j=0;j<nu;j++){ const a=b+i*nu+j, c=b+i*nu+(j+1)%nu; if(i) B.ix.push(a,c,a+nu); if(i<nv-1) B.ix.push(c,c+nu,a+nu); } }
  function spike(B,bone,p,tip,r,col){ const d=tip.clone().sub(p), a=V3(1,0,0); if(Math.abs(d.x)>0.8*d.length()) a.set(0,1,0); const x=V3(0,0,0).crossVectors(d,a).normalize(), y=V3(0,0,0).crossVectors(d,x).normalize(), W=[[ID[bone],1]], b=B.p.length/3, n=6;
    for(let j=0;j<n;j++){ const u=j/n*6.28318, o=x.clone().multiplyScalar(Math.cos(u)).addScaledVector(y,Math.sin(u)); vert(B,p.clone().addScaledVector(o,r),o,col,[0,0,0],W); } vert(B,tip,d.normalize(),col,[0,0,0],W); for(let j=0;j<n;j++) B.ix.push(b+j,b+(j+1)%n,b+n); }
  // szalag a felületen: rúna, nyakörv
  function ribbon(B,part,L,w,h,col,close){ const P=L.map(([t,a])=>part.at(t,a)), n=P.length; let prev=null; for(let i=0;i<n;i++){ const q=P[i], a=P[close?(i+n-1)%n:Math.max(0,i-1)], b=P[close?(i+1)%n:Math.min(n-1,i+1)], d=b.p.clone().sub(a.p).normalize(), s=V3(0,0,0).crossVectors(q.n,d).normalize(), c=q.p.clone().addScaledVector(q.n,h), k=w*(close?1:Math.pow(Math.sin(Math.PI*(0.08+0.84*i/(n-1))),0.6)), W=wt(part.chain,q.s);
      const x=vert(B,c.clone().addScaledVector(s,k),q.n,col,[0,0,0],W), y=vert(B,c.clone().addScaledVector(s,-k),q.n,col,[0,0,0],W); if(prev) B.ix.push(prev[0],prev[1],x, prev[1],y,x); prev=[x,y]; if(i===0) L._0=prev; } if(close) B.ix.push(prev[0],prev[1],L._0[0], prev[1],L._0[1],L._0[0]); }
  const headSpace=fn=>{ const a=BODY.p.length, b=GLOW.p.length; fn(); for(const [B,q] of [[BODY,a],[GLOW,b]]) for(let i=q;i<B.p.length;i+=3){ B.p[i]*=HK; B.p[i+1]=hy(B.p[i+1]); B.p[i+2]=hz(B.p[i+2]); } };

  /* ---- a farkas ---- */
  const nz3=(p,f)=>vnoise3(p.x*f+31,p.y*f+7,p.z*f+13), INK=[0.010,0.010,0.013,0], GUM=[0.16,0.030,0.035,0], IVORY=[0.80,0.72,0.52,0], CLAW=[0.035,0.030,0.028,0];
  const cBody=(p,n,t,f)=>{ const k=nz3(p,8)-0.5, s=f.s, bib=win(s,2.15,4.2,0.35)*sm(0.10,0.70,n.z-n.y*0.35+k*0.4); return [sm(0.02,0.70,n.y+k*0.55)*(1-bib), Math.max(sm(0.20,0.85,-n.y+k*0.4)*0.95,bib*0.9), win(s,2.25,4.3,0.45)*(1-bib)*clamp(0.25+n.y*0.5+k*1.3,0,1)*0.85]; };
  const TORSO=tube(BODY,['hips','spine','chest','neck','neck2','head'],[[0.780,-0.590,0.020,0.020,0.024,0],[0.777,-0.562,0.078,0.070,0.086,0],[0.768,-0.495,0.120,0.108,0.134,0],[0.760,-0.40,0.143,0.126,0.154,0],[0.755,-0.30,0.137,0.128,0.142,0.15],[0.754,-0.19,0.125,0.127,0.132,0.5],[0.750,-0.08,0.131,0.131,0.142,0.95],[0.738,0.03,0.153,0.145,0.172,1.2],[0.722,0.13,0.173,0.168,0.202,1.6],
    [0.718,0.23,0.181,0.192,0.218,2.0],[0.736,0.310,0.176,0.202,0.216,2.3],[0.780,0.378,0.165,0.190,0.200,2.7],[0.836,0.432,0.151,0.167,0.178,3.1],[0.888,0.480,0.138,0.143,0.156,3.6],[0.934,0.524,0.124,0.122,0.136,4.2],[0.972,0.566,0.104,0.098,0.110,4.8],[0.992,0.605,0.060,0.056,0.060,5]],22,3,cBody);
  const cHead=(p,n,t,f)=>{ const k=nz3(p,16)-0.5, z=f.c.z; if(z>0.748 && n.y<-0.93) return GUM; if(z>0.742 && n.y<-0.74) return INK;   // szájpadlás, sötét ajakvonal
    const muz=sm(0.730,0.780,p.z), low=sm(0.05,0.60,-n.y+k*0.3), chk=win(p.z,0.585,0.715,0.035)*sm(0.45,0.85,Math.abs(n.x))*sm(-0.65,0.10,-n.y+0.1), spot=1-sm(0.010,0.021,Math.hypot(Math.abs(p.x)-0.040,p.z-0.690)), dk=sm(0.35,0.85,n.y+k*0.35)*(0.95-0.35*muz);
    return [Math.max(dk*(1-chk*0.7),win(p.z,0.690,0.765,0.018)*sm(0.35,0.7,n.y))*(1-spot),Math.max(low,chk*0.85,muz*0.35*(1-dk),spot*0.8),win(p.z,0.50,0.585,0.03)*0.35]; };
  let HEAD; headSpace(()=>{ HEAD=tube(BODY,['head'],[[1.098,0.535,0.036,0.036,0.036,0],[1.112,0.570,0.088,0.072,0.078,0],[1.120,0.625,0.109,0.086,0.094,0],[1.119,0.680,0.106,0.083,0.092,0],[1.106,0.722,0.085,0.072,0.076,0],[1.085,0.758,0.062,0.052,0.060,0,0,2.3],[1.072,0.800,0.0505,0.043,0.049,0,0,2.5],[1.067,0.846,0.0445,0.039,0.044,0,0,2.6],[1.064,0.884,0.0385,0.036,0.037,0,0,2.5],[1.064,0.908,0.0265,0.028,0.026,0,0,2.4],[1.066,0.918,0.004,0.004,0.004,0]],24,3,cHead,1.9);
    blob(BODY,'head',V3(0,1.083,0.909),[0.0245,0.0190,0.0180],INK,null,12,7);
    const cJaw=(p,n)=>n.y>0.90?GUM:n.y>0.62?INK:[0,sm(-0.25,0.35,-n.y)*0.95,0]; tube(BODY,['jaw'],[[1.034,0.640,0.034,0.012,0.024,0],[1.030,0.680,0.058,0.015,0.040,0],[1.024,0.735,0.0535,0.017,0.036,0,0,2.6],[1.022,0.790,0.0450,0.018,0.030,0,0,2.9],[1.023,0.840,0.0390,0.018,0.026,0,0,2.9],[1.025,0.876,0.0310,0.016,0.021,0,0,2.6],[1.028,0.897,0.0185,0.011,0.012,0],[1.029,0.904,0.003,0.002,0.002,0]],14,2,cJaw,1.9);
    tube(BODY,['tongue'],[[1.030,0.735,0.014,0.004,0.004,0],[1.030,0.775,0.026,0.006,0.005,0],[1.029,0.830,0.025,0.006,0.005,0],[1.028,0.864,0.016,0.005,0.004,0],[1.028,0.876,0.002,0.001,0.001,0]],8,2,()=>[0.55,0.095,0.10,0]);
    // fogak: csukott szájnál a másik állkapocs testében vannak, csak nyitva látszanak
    for(const k of [1,-1]){ spike(BODY,'head',V3(k*0.0250,1.034,0.866),V3(k*0.0262,1.000,0.871),0.0078,IVORY); spike(BODY,'jaw',V3(k*0.0195,1.024,0.880),V3(k*0.0205,1.056,0.882),0.0066,IVORY);
      for(let i=0;i<4;i++){ spike(BODY,'head',V3(k*(0.0290+i*0.0030),1.032,0.840-i*0.026),V3(k*(0.0290+i*0.0030),1.007,0.839-i*0.026),0.0066,IVORY); spike(BODY,'jaw',V3(k*(0.0250+i*0.0030),1.022,0.828-i*0.026),V3(k*(0.0250+i*0.0030),1.043,0.827-i*0.026),0.0058,IVORY); }
      // szem: fekete mandula, izzó írisz, kerek pupilla, fénypont; fölötte sötét, befelé lejtő szemöldökcsont. A „szemhéj” az eyes csont függőleges összenyomása
      const A=k>0?0.80:Math.PI-0.80, q=HEAD.at(HEAD.tz(0.720),A), z=q.n.clone().addScaledVector(V3(0,0,1),0.95).normalize(), x=V3(0,0,0).crossVectors(V3(0,1,0),z).normalize(), y=V3(0,0,0).crossVectors(z,x), Q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z)).multiply(new THREE.Quaternion().setFromAxisAngle(V3(0,0,1),k*0.22)), at=(u,v,w)=>q.p.clone().addScaledVector(x,u).addScaledVector(y,v).addScaledVector(z,w);
      blob(BODY,'eyes',at(0,0,-0.001),[0.0285,0.0200,0.0078],INK,Q,14,7); blob(GLOW,'eyes',at(-k*0.0005,0,0.0032),[0.0198,0.0158,0.0072],[1,1,1,0],Q,14,7); blob(BODY,'eyes',at(-k*0.0012,0,0.0096),[0.0106,0.0118,0.0025],INK,Q,12,5); blob(BODY,'eyes',at(0.0052,0.0058,0.0117),[0.0042,0.0042,0.0010],[0.95,0.95,0.95,0],Q,6,4);
      blob(BODY,k>0?'browL':'browR',at(-k*0.001,0.0188,0.0010),[0.0300,0.0066,0.0120],[0.80,0.02,0],Q,12,6);
      // fül: tömör, lekerekített háromszög, belül sötét, a tövéből világos szőr
      const E=tube(BODY,[k>0?'earL':'earR'],[[1.158,0.602,0.046,0.030,0.022,0,k*0.064],[1.188,0.604,0.053,0.030,0.013,0,k*0.071],[1.224,0.601,0.047,0.022,0.003,0,k*0.079],[1.262,0.594,0.033,0.014,0.001,0,k*0.086],[1.290,0.586,0.018,0.008,0.002,0,k*0.091],[1.304,0.581,0.0015,0.001,0.001,0,k*0.093]],12,3,(p,n)=>n.z>0.42 && p.y>1.176?[0.115,0.074,0.062,0]:[0.9,0.05,0.10]);
      for(let i=0;i<4;i++) tuft(BODY,E,0.10+0.04*i,-Math.PI/2+(i-1.5)*0.45,{L:0.060-0.008*Math.abs(i-1.5),w:0.009,up:0.16,fl:1,tw:-(i-1.5)*0.10,c:[0,0.45,0]}); } });

  // LÁBAK
  const LEG={}; for(const [S,k] of [['L',1],['R',-1]]){
    const cF=(p,n)=>{ const q=nz3(p,12)-0.5, d=sm(0.66,0.30,p.y); return [Math.max(sm(0.50,0.80,p.y)*0.55*sm(-0.2,0.6,n.x*k+q),win(p.y,0.12,0.42,0.06)*sm(0.45,0.95,n.z)*0.65),clamp(d*0.75+q*0.4+(n.x*k<-0.3?0.25:0),0,1),0]; };
    LEG['f'+S]=tube(BODY,['chest','fu'+S,'fl'+S,'fp'+S],[[0.840,0.190,0.018,0.030,0.030,0,k*0.085],[0.790,0.225,0.050,0.074,0.074,0.05,k*0.092],[0.700,0.275,0.064,0.086,0.090,0.35,k*0.104],[0.610,0.272,0.063,0.074,0.082,0.85,k*0.114],[0.520,0.222,0.054,0.055,0.064,1.10,k*0.121],[0.450,0.178,0.050,0.048,0.054,1.55,k*0.124],[0.370,0.178,0.043,0.042,0.046,2,k*0.124],[0.275,0.186,0.0380,0.037,0.039,2,k*0.123],[0.195,0.193,0.0380,0.036,0.038,2.5,k*0.122],[0.125,0.212,0.0360,0.034,0.036,3,k*0.122],[0.070,0.226,0.041,0.040,0.036,3,k*0.122],[0.030,0.232,0.036,0.036,0.028,3,k*0.122]],12,2,cF);
    LEG['h'+S]=tube(BODY,['hips','hu'+S,'hl'+S,'hp'+S],[[0.840,-0.430,0.018,0.030,0.030,0,k*0.060],[0.790,-0.430,0.060,0.095,0.090,0.05,k*0.070],[0.700,-0.412,0.078,0.128,0.122,0.40,k*0.092],[0.605,-0.365,0.075,0.106,0.118,0.80,k*0.107],[0.520,-0.312,0.060,0.076,0.088,1.10,k*0.116],[0.455,-0.302,0.047,0.052,0.060,1.60,k*0.119],[0.390,-0.355,0.042,0.046,0.052,2,k*0.118],[0.320,-0.425,0.0365,0.038,0.046,2,k*0.115],[0.255,-0.484,0.0340,0.033,0.042,2.5,k*0.114],[0.180,-0.488,0.0320,0.031,0.034,3,k*0.114],[0.110,-0.472,0.0330,0.032,0.033,3,k*0.114],[0.066,-0.462,0.039,0.039,0.035,3,k*0.114],[0.030,-0.456,0.034,0.035,0.028,3,k*0.114]],12,2,cF);
    for(const [b,x,z,g] of [['ft'+S,k*0.122,0.232,1],['ht'+S,k*0.114,-0.458,0.93]]){ const lt=[0.05,0.80,0]; blob(BODY,b,V3(x,0.040,z+0.026),[0.051*g,0.039,0.060*g],lt,null,12,6);
      for(let i=0;i<4;i++){ const u=(i-1.5)*0.0255*g, w=Math.abs(i-1.5)>1?0.014:0; blob(BODY,b,V3(x+u,0.026,z+0.084*g-w),[0.0155,0.0245,0.0290],lt,[0.12,u*3,0],8,5); spike(BODY,b,V3(x+u*1.05,0.022,z+0.108*g-w),V3(x+u*1.12,0.006,z+0.134*g-w),0.0058,CLAW); } } }

  // FAROK
  const cTail=(p,n,t)=>{ const q=nz3(p,11)-0.5; return [Math.max(sm(-0.1,0.6,n.y+q*0.8)*0.75,sm(0.72,0.90,t+q*0.1)),sm(0.15,0.8,-n.y+q*0.5)*0.75*(1-sm(0.70,0.85,t)),win(t,0.20,0.72,0.12)*clamp(0.3+q*1.4,0,1)*0.5]; };
  const TAIL=tube(BODY,['hips','tail1','tail2','tail3','tail4'],[[0.800,-0.535,0.030,0.032,0.030,0],[0.795,-0.575,0.043,0.044,0.043,0.6],[0.778,-0.655,0.056,0.057,0.054,1.2],[0.742,-0.735,0.071,0.073,0.066,1.8],[0.688,-0.808,0.081,0.084,0.076,2.4],[0.624,-0.876,0.082,0.085,0.076,2.9],[0.556,-0.935,0.071,0.073,0.066,3.4],[0.492,-0.980,0.050,0.051,0.048,3.8],[0.432,-1.014,0.024,0.024,0.024,4],[0.400,-1.030,0.004,0.004,0.004,4]],12,2,cTail);

  /* bunda: sörény, pofaszakáll, mellkas, hátgerinc, könyök, comb, farok. A sűrűséget a körvonal kapja, a sima oldal kevesebbet. */
  const J=(v,j)=>v+R(-j,j), PI=Math.PI, S2T=s=>TORSO.ts(s);
  for(const [s,n,L,w,up] of [[4.45,14,0.085,0.026,0.40],[4.05,16,0.110,0.030,0.38],[3.65,17,0.130,0.034,0.36],[3.25,18,0.148,0.037,0.33],[2.88,19,0.155,0.040,0.29],[2.52,20,0.150,0.041,0.25],[2.18,20,0.135,0.041,0.20],[1.86,19,0.120,0.040,0.16]]) for(let i=0;i<n;i++) tuft(BODY,TORSO,J(S2T(s),0.012),(i+R(0.1,0.9))/n*2*PI,{L:J(L,L*0.18),w:J(w,0.004),up:J(up,0.08),fl:-1,tw:J(0,0.20)});   // sörény és mellszőr
  for(const s of [1.58,1.30,1.02,0.74,0.46,0.18,0.02]) for(let i=0;i<16;i++) tuft(BODY,TORSO,J(S2T(s),0.012),(i+R(0.1,0.9))/16*2*PI,{L:J(0.100,0.015),w:J(0.034,0.004),up:J(0.12,0.04),fl:-1,tw:J(0,0.16)});            // oldal
  for(let i=0;i<34;i++) tuft(BODY,TORSO,lerp(0.12,0.82,i/33),PI/2+R(-0.42,0.42),{L:J(0.115,0.02)+(i>20?0.03:0),w:0.032,up:J(0.20,0.05),fl:-1,tw:J(0,0.15)});   // hátgerinc
  for(let i=0;i<18;i++) tuft(BODY,TORSO,J(lerp(0.30,0.62,i/17),0.01),-PI/2+R(-0.4,0.4),{L:J(0.085,0.015),w:0.030,up:J(0.28,0.06),fl:-1,tw:J(0,0.22)});           // has
  for(const k of [1,-1]){ const A=a=>k>0?a:PI-a; headSpace(()=>{ for(let r=0;r<2;r++) for(let i=0;i<9;i++) tuft(BODY,HEAD,J(HEAD.tz(r?0.606:0.652),0.01),A(lerp(-1.15,r?0.75:0.30,i/8)),{L:J(r?0.082:0.066,0.010),w:0.021,up:J(0.36,0.06),fl:-1,tw:J(-0.12*k,0.14)});   // pofaszakáll
      for(let i=0;i<4;i++) tuft(BODY,HEAD,HEAD.tz(0.600),A(1.0+i*0.17),{L:0.050,w:0.018,up:0.30,fl:-1,tw:J(0,0.2)}); });
    const F=LEG[k>0?'fL':'fR'], H=LEG[k>0?'hL':'hR']; for(let i=0;i<9;i++) tuft(BODY,F,lerp(0.16,0.44,i/8),(k>0?-0.35:PI+0.35)+R(-0.8,0.5)*k,{L:J(0.085,0.012),w:0.032,up:0.10,fl:1,tw:J(0,0.2)});   // lapocka
    for(let i=0;i<8;i++) tuft(BODY,F,lerp(0.36,0.62,i/7),-PI/2+R(-0.4,0.4),{L:J(0.066,0.012),w:0.019,up:0.34,fl:1,tw:J(0,0.2)});                                  // könyök mögött
    for(let i=0;i<14;i++) tuft(BODY,H,J(lerp(0.12,0.62,i/13),0.01),-PI/2+R(-0.55,0.55),{L:J(0.092,0.014),w:0.026,up:0.30,fl:1,tw:J(0,0.2)});                       // comb hátul
    for(let i=0;i<10;i++) tuft(BODY,H,J(lerp(0.12,0.44,i/9),0.01),(k>0?0:PI)+R(-0.7,0.7),{L:J(0.085,0.012),w:0.033,up:0.09,fl:1,tw:J(0,0.2)}); }
  for(let i=0;i<88;i++){ const t=lerp(0.05,0.93,Math.pow(i/87,0.85)); tuft(BODY,TAIL,t,i*2.39996+R(-0.3,0.3),{L:J(0.120,0.016)*(1-0.25*t),w:0.032,up:J(0.28,0.06),fl:1,tw:J(0,0.18)}); }
  for(let i=0;i<9;i++) tuft(BODY,TAIL,0.95,i/9*2*PI,{L:0.10,w:0.022,up:0.18,fl:1});

  // NYAKÖRV: bőrszíj bronz szegecsekkel, a torkánál foglalatban izzó kristály
  { const t=S2T(4.30), n=30, C=[0.115,0.046,0.018,0], BR=[0.62,0.36,0.10,0], ring=(d,h,c)=>ribbon(BODY,TORSO,Array.from({length:n},(_,i)=>[t+d,i/n*2*PI]),0.021,h,c,true); ring(0,0.026,C); ring(-0.010,0.022,[0.05,0.020,0.009,0]); ring(0.010,0.022,[0.05,0.020,0.009,0]);
    for(let i=0;i<10;i++){ const q=TORSO.at(t,PI/2+(i+0.5)/10*2*PI); blob(BODY,wt(TORSO.chain,q.s),q.p.addScaledVector(q.n,0.029),[0.0095,0.0095,0.0095],BR,null,6,4); }
    const q=TORSO.at(t,-PI/2), W=wt(TORSO.chain,q.s), p=q.p.clone().addScaledVector(q.n,0.040); p.y-=0.012; blob(BODY,W,p.clone().addScaledVector(q.n,-0.010),[0.027,0.031,0.012],BR,[-0.75,0,0],10,5); blob(GLOW,W,p.clone().addScaledVector(q.n,0.002),[0.0175,0.0225,0.0125],[1,1,1,0],[-0.75,0,0],6,4); }
  // RÚNÁK: a lapockán csiga, az oldalán három ív, a combján gyűrű, a homlokán jel
  for(const k of [1,-1]){ const F=LEG[k>0?'fL':'fR'], H=LEG[k>0?'hL':'hR'], c=k>0?0:PI, sp=[]; for(let i=0;i<=26;i++){ const u=i/26, r=0.012+0.115*u, a=u*11.5; sp.push([0.27+Math.sin(a)*r*0.62,c+Math.cos(a)*r*5.4]); } ribbon(GLOW,F,sp,0.0062,0.030,[1,1,1]);
    const ci=[]; for(let i=0;i<=18;i++){ const a=i/18*2*PI; ci.push([0.24+Math.sin(a)*0.052,c+Math.cos(a)*0.46]); } ribbon(GLOW,H,ci,0.0058,0.030,[1,1,1],false); const dt=H.at(0.24,c); blob(GLOW,wt(H.chain,dt.s),dt.p.addScaledVector(dt.n,0.027),[0.010,0.010,0.010],[1,1,1,0],null,8,5);
    for(let j=0;j<3;j++){ const L=[]; for(let i=0;i<=12;i++){ const u=i/12; L.push([S2T(0.35+0.28*j)+u*0.055,(k>0?0.62:PI-0.62)-k*(u*1.15-0.10*Math.sin(u*PI))]); } ribbon(GLOW,TORSO,L,0.0056,0.026,[1,1,1]); } }
  headSpace(()=>{ const z=HEAD.tz(0.662), d=0.060; ribbon(GLOW,HEAD,[[z+d,PI/2],[z,PI/2+0.20],[z-d*1.3,PI/2]],0.0036,0.006,[1,1,1]); ribbon(GLOW,HEAD,[[z+d,PI/2],[z,PI/2-0.20],[z-d*1.3,PI/2]],0.0036,0.006,[1,1,1]); });

  const pack=B=>{ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(B.p,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(B.n,3)); g.setAttribute('color',new THREE.Float32BufferAttribute(B.c,3)); g.setAttribute('aFur',new THREE.Float32BufferAttribute(B.f,3)); g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(B.si,4)); g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(B.sw,4)); g.setIndex(B.ix); return g; };
  const gBody=pack(BODY), gGlow=pack(GLOW); gGlow.deleteAttribute('aFur'); gGlow.deleteAttribute('color');

  /* ---- anyag: szálas bunda, puha holdfény-szegély ---- */
  const COATS={ moss:[0x232b22,0x6c7263,0xd3ccb4,0x55743a], night:[0x0b0e13,0x262c35,0x59606b,0x39455a], snow:[0x7f8896,0xc6ccd6,0xf4f5f6,0xdfe5ee], ember:[0x35180d,0x8c4a24,0xe4c49c,0xb4602a] };
  const lin=h=>new THREE.Color(h).convertSRGBToLinear();
  function furMat(coat){ const u={ uBack:{value:lin(0)}, uSide:{value:lin(0)}, uBelly:{value:lin(0)}, uMane:{value:lin(0)}, uFlash:{value:0}, uWet:{value:0} };
    const m=new THREE.MeshStandardMaterial({vertexColors:true,color:0xffffff,roughness:0.92,metalness:0,skinning:true}); m.userData.u=u;
    m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,u); sh.vertexShader='attribute vec3 aFur; varying vec3 vFur;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFur=aFur;');
      sh.fragmentShader='varying vec3 vFur; uniform vec3 uBack,uSide,uBelly,uMane; uniform float uFlash,uWet; float furK;\n'+STY_NOISE+sh.fragmentShader
        .replace('#include <color_fragment>',['{ furK=step(0.12,vFur.z); vec3 zc=clamp(vColor/clamp(vFur.z,0.12,1.0),0.0,1.0); float tip=max(vFur.z-1.0,0.0), body=step(vFur.z,1.02), c=sn2(vFur.yx*vec2(17.0,8.0)+20.0), b=sn2(vec2(vFur.y*70.0+7.0,vFur.x*16.0+3.0));',
          '  float hr=sn2(vec2(vFur.y*230.0,vFur.x*7.0+2.0)), cx=vFur.y*27.0+sn2(vFur.xy*8.0)*1.4, id=floor(cx), u=abs(fract(cx)-0.5)*2.0, v=vFur.x*8.5+sh1(id*7.3)*3.0+u*u*0.45+(hr-0.5)*1.15+sn2(vec2(id,vFur.x*6.0))*0.6, r=fract(v), clump=mix(0.80,1.10,smoothstep(0.0,0.80,r))*(1.0-0.14*smoothstep(0.86,1.0,r)); clump*=(0.92+0.16*sh1(id*3.1+floor(v)*17.0))*(0.86+0.28*hr);   // egymásra lógó, szálakra bomló tincsek: sötétebb tő, világosabb hegy',
          '  vec3 k=mix(uSide,uBack,clamp(zc.r+(b-0.5)*0.45*step(0.02,zc.r),0.0,1.0)); k=mix(k,uBelly,clamp(zc.g+(b-0.5)*0.30*step(0.02,zc.g),0.0,1.0)); k=mix(k,uMane,zc.b);',
          '  k*=mix(1.0,clump,body)*(0.80+0.36*b)*(0.86+0.26*c)*mix(1.0,(0.70+0.55*tip)*(0.86+0.28*sn2(vec2(vFur.y*150.0,vFur.x*5.0))),1.0-body); k*=1.0-0.45*uWet; diffuseColor.rgb=mix(vColor,k,furK); }'].join('\n'))
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(0.52,mix(0.94,0.42,uWet),furK);')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*0.09;')
        .replace('#include <tonemapping_fragment>',['{ float q=1.0-saturate(dot(normalize(vViewPosition),normal)), r=pow(q,2.8)*furK, up=0.35+0.65*saturate(normal.y*0.5+0.6);',
          '  gl_FragColor.rgb+=(vec3(0.24,0.40,0.78)*0.22+diffuseColor.rgb*0.40)*r*up; gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.6,0.42,0.30),uFlash*(0.30+0.5*q)); }\n#include <tonemapping_fragment>'].join('\n')); };
    m.customProgramCacheKey=()=>'wolf-fur'; dye(m,coat); return m; }
  function dye(m,coat){ const c=COATS[coat]||COATS.moss, u=m.userData.u; ['uBack','uSide','uBelly','uMane'].forEach((k,i)=>u[k].value.setHex(c[i]).convertSRGBToLinear()); }

  /* ---- egy farkas: csontok + két háló ---- */
  const LEGS=[]; for(const s of ['L','R']) for(const f of ['f','h']){ const P=n=>B0[f+n+s], d=(a,b)=>[Math.hypot(b[1]-a[1],b[2]-a[2]),Math.atan2(b[2]-a[2],b[1]-a[1])], u=P('u'), l=P('l'), p=P('p'), t=P('t'), par=B0[f==='f'?'chest':'hips'];
      const A=d(u,l), B=d(l,p), C=d(p,t); LEGS.push({ n:['u','l','p','t'].map(q=>f+q+s), fore:f==='f', side:s==='L'?1:-1, o:[u[0]-par[0],u[1]-par[1],u[2]-par[2]], l1:A[0], a1:A[1], l2:B[0], a2:B[1], l3:C[0], a3:C[1], bend:f==='f'?1:-1, x:t[0], y:t[1], z:t[2], lean:Math.PI-Math.abs(C[1]) }); }
  LEGS.sort((a,b)=>(b.fore-a.fore)||(b.side-a.side));   // sorrend: bal első, jobb első, bal hátsó, jobb hátsó
  function make(coat){ const g=new THREE.Group(), B={}, list=[]; for(const n of NAMES){ const b=new THREE.Bone(), d=B0[n], p=d[3]?B0[d[3]]:null; b.name=n; b.position.set(d[0]-(p?p[0]:0),d[1]-(p?p[1]:0),d[2]-(p?p[2]:0)); b.userData.o=b.position.clone(); B[n]=b; list.push(b); (d[3]?B[d[3]]:g).add(b); }
    for(const L of LEGS) B[L.n[0]].rotation.order='ZYX'; for(const n of ['neck','neck2','head','tail1','tail2','tail3','tail4','earL','earR']) B[n].rotation.order='YXZ';
    g.updateMatrixWorld(true); const skel=new THREE.Skeleton(list), mat=furMat(coat), glowMat=new THREE.MeshBasicMaterial({color:0xffffff,skinning:true}), body=new THREE.SkinnedMesh(gBody,mat), glow=new THREE.SkinnedMesh(gGlow,glowMat);
    g.add(body,glow); body.bind(skel); glow.bind(skel); body.castShadow=true; body.receiveShadow=true; body.frustumCulled=glow.frustumCulled=false; enableBloom(glow);
    return { g, B, body, glow, mat, glowMat, u:mat.userData.u, coat(c){ dye(mat,c); } }; }

  /* ---- a póz: P = törzs, nyak, fej, farok adatai + négy talp a farkas saját terében (F: {x,y,z,lean,toe}) ---- */
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)), MH=new THREE.Matrix4(), MC=new THREE.Matrix4(), IH=new THREE.Matrix4(), IC=new THREE.Matrix4(), _v=new THREE.Vector3();
  const TH=B0.chest[2]-B0.hips[2];
  function pose(W,P,F){ const B=W.B, o=n=>B[n].userData.o;
    B.root.position.set(P.x||0,P.y||0,P.z||0); B.root.rotation.set(P.rx||0,0,P.rz||0);
    const pit=Math.asin(clamp((P.cy-P.hy)/TH,-0.95,0.95)), fl=P.flex||0, bd=P.bend||0;   // a far és a mellkas külön süllyed: ebből jön a gerinc dőlése
    B.hips.position.set(P.sx||0,o('hips').y-P.hy,o('hips').z+(P.hz||0)); B.hips.rotation.set(pit-fl*0.9,-bd*0.5,(P.sw||0));
    B.spine.rotation.set(fl*1.0,bd*0.5,-(P.sw||0)*0.6); B.chest.rotation.set(fl*0.55,bd*0.5,-(P.sw||0)*0.4);
    B.hips.updateMatrix(); B.spine.updateMatrix(); B.chest.updateMatrix(); MH.copy(B.hips.matrix); MC.copy(MH).multiply(B.spine.matrix).multiply(B.chest.matrix); IH.copy(MH).invert(); IC.copy(MC).invert();
    const ph=Math.atan2(MH.elements[6],MH.elements[5]), pc=Math.atan2(MC.elements[6],MC.elements[5]);
    B.neck.rotation.set(P.nP*0.55-pc*0.55,(P.hY||0)*0.30+bd*0.3,0); B.neck2.rotation.set(P.nP*0.45-pc*0.30,(P.hY||0)*0.32,0); B.head.rotation.set(P.hP-pc*0.12,(P.hY||0)*0.38,P.hR||0);
    B.jaw.rotation.x=P.jaw||0; const tg=P.tongue||0; B.tongue.rotation.x=tg*0.85; B.tongue.scale.set(1,1,1+tg*0.9); B.tongue.position.copy(o('tongue')); B.tongue.position.z+=tg*0.035; B.eyes.scale.set(1,Math.max(0.06,1-(P.lid||0)),1);
    const ea=P.ear||0; for(const [n,k] of [['earL',1],['earR',-1]]) B[n].rotation.set(-ea*1.05+(P['t'+n]||0),k*(0.10-ea*0.35),-k*(0.08+ea*0.42));
    const bw=P.brow||0; for(const [n,k] of [['browL',1],['browR',-1]]){ const q=B[n], u=q.userData.o; q.position.set(u.x-k*bw*0.002,u.y-(bw>0?bw*0.0075:bw*0.006)*HK,u.z); q.rotation.z=k*bw*0.30; }   // −1 lágy … +1 szigorú
    const tP=P.tP||0, tY=P.tY||0, tC=P.tC||0; B.tail1.rotation.set(tP-ph,tY*0.5,0); B.tail2.rotation.set(tC,tY*0.8,0); B.tail3.rotation.set(tC,tY*0.9,0); B.tail4.rotation.set(tC*0.8,tY*0.9,0);
    for(let i=0;i<4;i++){ const L=LEGS[i], f=F[i], inv=L.fore?IC:IH, pp=L.fore?pc:ph, ln=f.lean;
      _v.set(f.x,f.y+L.l3*Math.cos(ln),f.z-L.l3*Math.sin(ln)).applyMatrix4(inv); const dx=_v.x-L.o[0], dy=_v.y-L.o[1], dz=_v.z-L.o[2], r=Math.hypot(dx,dy)*(dy>0?-1:1), D=clamp(Math.hypot(r,dz),Math.abs(L.l1-L.l2)+0.012,(L.l1+L.l2)*0.998), th=Math.atan2(dz,-r);
      const A=Math.acos(clamp((L.l1*L.l1+D*D-L.l2*L.l2)/(2*L.l1*D),-1,1)), t1=th+L.bend*A, ky=Math.cos(t1)*L.l1, kz=Math.sin(t1)*L.l1, t2=Math.atan2(Math.sin(th)*D-kz,Math.cos(th)*D-ky), t3=Math.atan2(Math.sin(ln),-Math.cos(ln)), r1=wrap(t1-L.a1), r2=wrap(t2-L.a2), r3=wrap(t3-pp-L.a3);
      B[L.n[0]].rotation.set(r1,0,Math.atan2(dx,-dy)-Math.atan2(L.x-B0[L.n[0]][0],0.6)); B[L.n[1]].rotation.x=wrap(r2-r1); B[L.n[2]].rotation.x=wrap(r3-r2); B[L.n[3]].rotation.x=wrap((f.toe||0)-pp-r3); } }
  return { make, pose, dye, COATS, LEGS, B0, tris:gBody.index.count/3+gGlow.index.count/3 };
})();
