/* ===================== PÁLYATERV (level design) =====================
   Egy helyen: merre vezetnek az ösvények a hét barlangtól az oltárig, hol folyik a patak, hol állnak a csapdák, a rúnakövek és a négy
   tájegység. Ebből dolgozik a talaj-shader, a fű, a növényzet, a díszlet ÉS a troll-MI is, ezért ami a földön látszik (kitaposott
   ösvény, nedves part), az játékszabályként is igaz: a trollok az ösvényen jönnek, a vízben elázva és lassabban gázolnak.
     ÉSZAK (-z) Holdromok, hideg ezüst   ·  KELET (+x) Vízimalom és patak, üde zöld
     DÉL   (+z) Trolltábor, meleg okker  ·  NYUGAT (-x) Gombaliget, ibolya
   A nedves észak a villám/jég, a száraz dél a tűz/szurok terepe; a csapdák (11-tactic-props.js, 17-level-tactics.js) és az élővilág (18-level-life.js) erre épül. */
/* KIAD: LEVEL */
const LEVEL=(function(){
  // az ösvények, a patak, a csapdák és a rúnakövek helye közös a co-op szerverrel: src/shared/level.js (a csapdák számai: TRAPS, src/shared/config.js)
  const { lanes, river, lanePts, riverPts, smooth, beside }=SHARED.MAP, own=L=>L.map(q=>Object.assign({},q));   // saját másolat: a játék a tárgyakat is ráakasztja (11-tactic-props.js)
  const pods=own(SHARED.MAP.pods), tars=own(SHARED.MAP.tars), logs=own(SHARED.MAP.logs), shrines=own(SHARED.MAP.shrines);
  const bounces=[{x:16.4,z:4.5,v:9.7},{x:4.9,z:14.7,v:9.7},{x:37.7,z:-3.1,v:12.7},{x:-24.8,z:21.9,v:12.7}];   // a kilátókhoz (4,1 m) és a lombházakhoz (7,7 m)
  const zips=[{ax:22.75,az:-19.1,ay:7.7,bx:9.8,bz:-5.6},{ax:-29,az:-16.8,ay:7.7,bx:-12.2,bz:-6.6}];              // drótkötélpályák: lombház pereme -> az oltár előtere
  const walls=[[11.2,1.3,1.62],[-3.6,14.8,0.25],[-9.6,-6.2,-1.02],[-4.4,-10.9,-0.38],[6.2,-9.4,0.58]];          // romos mellvédek az oltár körül [x,z,szög]: derékmagas fedezék
  // lámpások: minden ösvény mellett kettő (kint r≈35, bent r≈20) — a következő hullám ösvényén vörösre váltanak (18-level-life.js)
  const lamps=[]; lanePts.forEach((P,li)=>{ for(const [R,sd] of [[35,1],[20,-1]]){ let b=1; while(b<P.length-1 && Math.hypot(P[b][0],P[b][1])>R) b++; const p=P[b], q=P[b-1], dx=p[0]-q[0], dz=p[1]-q[1], l=Math.hypot(dx,dz)||1; let x=p[0]+dz/l*2.3*sd, z=p[1]-dx/l*2.3*sd;
    for(const g of logs){ const a=(x-g.x)*g.ux+(z-g.z)*g.uz; if(Math.hypot(x-g.x,z-g.z)<6 && Math.abs(a)<4.8){ const k=(a<0?-1:1)*4.8-a; x+=g.ux*k; z+=g.uz*k; } }   // ne a rönk lengési síkjában álljon
    for(const g of tars) if(Math.hypot(x-g.x,z-g.z)<g.r+1){ x-=dx/l*5; z-=dz/l*5; }   // se a szurokban
    lamps.push({x,z,li,ry:Math.atan2(-dz/l*sd,dx/l*sd)+Math.PI/2,far:R>30}); } });
  const willows=[[-21,-10.8],[30.9,5.1],[47.4,-0.9]], arch={x:9.4,z:-34,ux:-0.482,uz:0.876};
  const ruins={x:-4,z:-31.6}, camp={x:-11.4,z:37.4}, mill={x:43.2,z:7.4}, glade={x:-38,z:5};
  // óriásgombák [x, z, magasság]
  const giants=[[-36.6,5.4,5.6],[-41.8,10.6,7.2],[-33.2,12.4,4.8],[-43.6,4.4,5],[-36.2,-7.8,6.2],[-42.4,-9.2,4.6],[-29.6,8.6,3.6],[-44.6,-14.6,5.6],[-37.4,17.2,5.2],[-39.6,-13.2,3.4],[-46.8,8.8,3.6],[-33.6,-9.6,2.8],[-13.6,-24.2,2.6],[-17.4,1.6,2.4]];
  // tájegység-súlyok (összegük 1): észak, kelet, dél, nyugat; dk: az oltár körül 0
  function district(x,z){ const r=Math.hypot(x,z)||1, u=x/r, v=z/r; return { n:v<0?v*v:0, e:u>0?u*u:0, s:v>0?v*v:0, w:u<0?u*u:0, k:clamp((r-11)/11,0,1) }; }
  // színezés tájegységenként: t = {n,e,s,w} -> [r,g,b] szorzó
  function tint(x,z,t,amt){ const d=district(x,z), k=d.k*(amt==null?1:amt), o=[0,0,0]; for(let i=0;i<3;i++) o[i]=1-k+k*(t.n[i]*d.n+t.e[i]*d.e+t.s[i]*d.s+t.w[i]*d.w); return o; }

  /* ---- talajtérkép (512×512, 0,25 m/texel): R = kitaposott ösvény, G = víz (255) és nedves part, B = fű-sűrűség, A = régi kövezet ---- */
  const N=512, W=128, D=new Uint8Array(N*N*4);
  function stroke(ch,P,r,soft,val){ for(let i=0;i<P.length-1;i++){ const a=P[i], b=P[i+1], ra=typeof r==='function'?r(a):r, rb=typeof r==='function'?r(b):r, m=Math.max(ra,rb)+soft, dx=b[0]-a[0], dz=b[1]-a[1], L=dx*dx+dz*dz||1e-6;
      const x0=Math.max(0,Math.floor((Math.min(a[0],b[0])-m+W/2)*N/W)), x1=Math.min(N-1,Math.ceil((Math.max(a[0],b[0])+m+W/2)*N/W)), z0=Math.max(0,Math.floor((Math.min(a[1],b[1])-m+W/2)*N/W)), z1=Math.min(N-1,Math.ceil((Math.max(a[1],b[1])+m+W/2)*N/W));
      for(let iz=z0;iz<=z1;iz++) for(let ix=x0;ix<=x1;ix++){ const x=(ix+0.5)*W/N-W/2, z=(iz+0.5)*W/N-W/2, t=clamp(((x-a[0])*dx+(z-a[1])*dz)/L,0,1), d=Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)-(ra+(rb-ra)*t);
        if(d>=soft) continue; const k=d<=0?1:1-d/soft, v=(k*k*(3-2*k)*val)|0, o=(iz*N+ix)*4+ch; if(v>D[o]) D[o]=v; } } }
  const disc=(ch,x,z,r,soft,val)=>stroke(ch,[[x,z],[x+0.01,z]],r,soft,val);
  const ring=(r,n)=>{ const o=[]; for(let i=0;i<=n;i++) o.push([Math.cos(i/n*6.2832)*r,Math.sin(i/n*6.2832)*r]); return o; };
  for(const l of lanePts) stroke(0,l,p=>1.15+0.045*Math.max(0,Math.hypot(p[0],p[1])-26),1.5,255);   // a barlangok felé szélesedik
  stroke(0,ring(5.6,40),0.7,1.1,230);
  stroke(0,smooth([[6.6,36.5],[-2,36.4],[-11.4,37.4]],6),0.8,1.4,215); stroke(0,smooth([[-29.5,31],[-20,35],[-11.4,37.4]],6),0.8,1.4,215); disc(0,camp.x,camp.z,4.6,3.2,250);   // a trolltábor bejárói és tere
  stroke(0,smooth([[7.2,-30],[2,-31.6],[-4,-31.6]],5),0.6,1.2,170); stroke(0,smooth([[-36,-1.8],[-37.6,3],[-38.4,8.8]],5),0.7,1.2,190); stroke(0,smooth([[35,20.6],[37.4,16],[37.6,11.2],[41,9.8]],5),0.7,1.2,190);
  stroke(1,riverPts,p=>p[2]-0.2,2.1,254);
  stroke(3,lanePts[5].slice(3),1.5,1.0,235); disc(3,ruins.x,ruins.z,6.4,2.4,255); stroke(3,ring(7.2,40),0.9,1.2,150);   // díszút a holdromoktól az oltárig
  { const no=[[0,0,4.4],[camp.x,camp.z,4.4],[ruins.x,ruins.z,3],[mill.x,mill.z,3.2],...tars.map(t=>[t.x,t.z,t.r+0.2]),...shrines.map(s=>[s.x,s.z,1.3]),...bounces.map(b=>[b.x,b.z,0.9]),...CAVE_FOOT.map(f=>[Math.cos(f.ang)*(CAVE_FRONT_R+1),Math.sin(f.ang)*(CAVE_FRONT_R+1),6])];
    const bare=new Uint8Array(N*N*4); for(let i=0;i<N*N;i++){ const x=((i%N)+0.5)*W/N-W/2, z=(((i/N)|0)+0.5)*W/N-W/2, r=Math.hypot(x,z), o=i*4; bare[o]=0;
      let g=1-clamp((r-59)/3,0,1); g*=1-clamp((D[o]/255-0.12)*1.35,0,1); g*=1-clamp((D[o+1]/255-0.62)*4,0,1); g*=1-0.55*clamp(D[o+3]/255,0,1); D[o+2]=(g*255)|0; }
    for(const q of no){ const m=q[2]+0.9, x0=Math.max(0,((q[0]-m+W/2)*N/W)|0), x1=Math.min(N-1,((q[0]+m+W/2)*N/W)|0), z0=Math.max(0,((q[1]-m+W/2)*N/W)|0), z1=Math.min(N-1,((q[1]+m+W/2)*N/W)|0);
      for(let iz=z0;iz<=z1;iz++) for(let ix=x0;ix<=x1;ix++){ const d=Math.hypot((ix+0.5)*W/N-W/2-q[0],(iz+0.5)*W/N-W/2-q[1]), o=(iz*N+ix)*4+2; D[o]*=clamp((d-q[2])/0.9,0,1); } } }
  const tex=new THREE.DataTexture(D,N,N,THREE.RGBAFormat); tex.magFilter=tex.minFilter=THREE.LinearFilter; tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping; tex.needsUpdate=true; SPLAT_U.uSplat.value=tex;
  const px=(x,z,ch)=>{ const ix=((x+W/2)*N/W)|0, iz=((z+W/2)*N/W)|0; return ix<0||iz<0||ix>=N||iz>=N?0:D[(iz*N+ix)*4+ch]; };
  const water=(x,z)=>px(x,z,1)>236, wet=(x,z)=>px(x,z,1)/255, path=(x,z)=>px(x,z,0)/255;

  // foglalt helyek a véletlen fa/szikla-ültetésnek (KEEP_CLEAR, 08-forest.js): az ösvények tiszta lő- és menetfolyosók maradnak
  const clear=[]; const line=(P,r,step)=>{ let acc=step; for(let i=0;i<P.length-1;i++){ const a=P[i], b=P[i+1], L=Math.hypot(b[0]-a[0],b[1]-a[1]); for(let s=0;s<L;s+=0.5){ acc+=0.5; if(acc>=step){ acc=0; const t=s/L; clear.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,typeof r==='function'?r(a):r]); } } } };
  for(const l of lanePts) line(l,2.3,2.6); line(riverPts,p=>p[2]+1.3,2.2);
  for(const q of pods) clear.push([q.x,q.z,1.6]); for(const q of tars) clear.push([q.x,q.z,q.r+1.4]); for(const q of logs) clear.push([q.x,q.z,5]); for(const q of shrines) clear.push([q.x,q.z,3]);
  for(const q of bounces) clear.push([q.x,q.z,2.4]); for(const q of zips) line([[q.ax,q.az],[q.bx,q.bz]],2.6,2.4); for(const q of walls) clear.push([q[0],q[1],2.6]); for(const g of giants) clear.push([g[0],g[1],1.2+g[2]*0.25]);
  for(const q of lamps) clear.push([q.x,q.z,1.1]); for(const q of willows) clear.push([q[0],q[1],2.8]);
  clear.push([ruins.x,ruins.z,9.5],[9.4,-34,4.6],[camp.x,camp.z,9.5],[-3,35,4],[-20,32,4],[mill.x,mill.z,5]);
  return { lanes, lanePts, river, riverPts, smooth, beside, pods, tars, logs, shrines, bounces, zips, walls, lamps, willows, arch, ruins, camp, mill, glade, giants, district, tint, water, wet, path, clear, data:D, N, W };
})();
