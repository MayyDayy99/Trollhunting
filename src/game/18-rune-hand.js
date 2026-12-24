/* ===================== RÚNA-KÉZ: elemváltás kézmozdulattal =====================
   Elemváltáskor a szabad, JOBB KÉZ fölemelkedik, és az elem saját mozdulatát végzi; körülötte az elem rúnaköre rajzolódik ki, benne maga az elem:
     tűz    — fölfelé fordított tenyér, az ujjak szétpattannak, láng csap fel a kör közepéből
     jég    — széttárt kéz a hópehely-kör előtt, a peremen jégtűk nőnek, aztán a kéz összezárul rajta
     méreg  — lefelé fordított tenyér, az ujjak babonáznak, cseppek hullnak a lenti körbe, buborékok szállnak fel
     villám — megfeszült, remegő karom, ívek ugrálnak az ujjbegyek között
     alap   — a nyitott kéz ökölbe zárul, a kör vele együtt összehúzódik és kialszik
   A végén az energia átszáll az íjba: a berakás felizzik, a szárakon fény fut ki a hegyekig.
   A mozdulat csak LÁTVÁNY: az elem azonnal vált, a lövést semmi sem várakoztatja. Húzáskor a kéz rögtön elindul a nyílért (stow). Feszített húrnál a kör
   a nyílon fut végig, gravitációs ütés vagy simogatás közben csak az íj villan.
   A kéz a 18-gravhand.js nézet-keze. A tartások betöltéskor készülnek el csontonként, játék közben gömbi átmenet megy köztük (nincs új háló, nincs új animáció). */
/* KIAD: RUNEHAND, runeRing */

/* RÚNAKÖR: egy négyzet, a rajzolatot a shader számolja (élesen bármekkora méretben): külső, jelekkel teli gyűrű + ellenkező irányba forgó belső ábra.
   uKind: 0 alap, 1 tűz (háromszög), 2 jég (hópehely), 3 méreg (hármas kör), 4 villám (tört csillag); uDraw: 0..1 kirajzolódás. A kör sugara a négyzet 1/1.1-e. */
const RUNE_KIND={base:0,fire:1,ice:2,poison:3,lightning:4};
const RUNE_VS='varying vec2 vP; void main(){ vP=position.xy*1.1; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
const RUNE_FS=['uniform float uKind,uDraw,uAlpha,uR1,uR2; uniform vec3 uCol; varying vec2 vP;',
  'float seg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.0,1.0)); }',
  'float h1(float n){ return fract(sin(n*12.9898+4.1)*43758.5453); }',
  'vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }',
  'vec2 fold(vec2 p,float n){ float w=6.2831853/n, a=atan(p.y,p.x); a=abs(mod(a+w*0.5,w)-w*0.5); return length(p)*vec2(cos(a),sin(a)); }',   // n-fogású tükrözés: egy cikkből lesz a teljes ábra
  'float star(vec2 q,float n,float R,float r){ float w=3.14159265/n; return seg(q,vec2(R,0.0),r*vec2(cos(w),sin(w))); }',
  'void main(){ float r=length(vP); if(r>1.09) discard; float px=(fwidth(vP.x)+fwidth(vP.y))*0.6;',
  ' float turn=fract(atan(vP.x,vP.y)/6.2831853+1.0);',
  ' vec2 a=rot(vP,uR1); float n=uKind<0.5?12.0:16.0, th=fract(atan(a.y,a.x)/6.2831853+1.0)*n, id=floor(th);',
  ' vec2 g=vec2((fract(th)-0.5)*6.2831853*0.885/n, r-0.885);',   // egy rúna-cella saját síkja a két külső kör között
  ' float x0=-0.026, s1=(floor(h1(id)*3.0)-1.0)*0.034, s2=(floor(h1(id+31.0)*3.0)-1.0)*0.034, up=h1(id+7.0)<0.5?1.0:-1.0;',
  ' float gl=min(seg(g,vec2(x0,-0.062),vec2(x0,0.062)), seg(g,vec2(x0,s1),vec2(0.030,s1+0.034*up)));',
  ' gl=min(gl,h1(id+17.0)<0.55?seg(g,vec2(x0,s2),vec2(0.030,s2-0.034*up)):seg(g,vec2(0.030,-0.05),vec2(0.030,0.062)));',
  ' if(uKind<0.5) gl=seg(g,vec2(0.0,-0.045),vec2(0.0,0.045));',
  ' float dO=min(min(abs(r-1.0),abs(r-0.78)),gl);',
  ' vec2 b=rot(vP,uR2), q; float dI=abs(r-0.68);',
  ' if(uKind<0.5){ q=fold(b,4.0); dI=min(dI,min(seg(q,vec2(0.34,0.0),vec2(0.58,0.0)),abs(r-0.26))); }',
  ' else if(uKind<1.5){ q=fold(b,3.0); dI=min(dI,abs(q.x-0.32)); dI=min(dI,abs(length(b)-0.17));',
  '  vec2 f=fold(b,9.0); dI=min(dI,star(f,9.0,0.29,0.20)); }',
  ' else if(uKind<2.5){ q=fold(b,6.0); dI=min(dI,min(seg(q,vec2(0.09,0.0),vec2(0.64,0.0)),min(seg(q,vec2(0.28,0.0),vec2(0.40,0.115)),seg(q,vec2(0.44,0.0),vec2(0.55,0.10))))); dI=min(dI,abs(q.x*0.8660254+q.y*0.5-0.17)); }',
  ' else if(uKind<3.5){ q=fold(b,3.0); dI=min(dI,abs(length(q-vec2(0.31,0.0))-0.255)); vec2 o=fold(rot(b,1.0471976),3.0); dI=min(dI,abs(length(o-vec2(0.50,0.0))-0.055)); dI=min(dI,abs(r-0.12)); }',
  ' else { q=fold(b,7.0); dI=min(dI,star(q,7.0,0.65,0.33)); vec2 z=b*vec2(1.0,1.0); dI=min(dI,min(seg(z,vec2(0.075,0.22),vec2(-0.075,0.01)),min(seg(z,vec2(-0.075,0.01),vec2(0.075,-0.01)),seg(z,vec2(0.075,-0.01),vec2(-0.075,-0.22))))); }',
  ' float mO=smoothstep(uDraw*1.06,uDraw*1.06-0.05,turn), mI=smoothstep(uDraw*1.06,uDraw*1.06-0.05,1.0-turn);',
  ' float w=0.011, cO=smoothstep(w+px,w-px,dO)*mO, cI=smoothstep(w*1.15+px,w*1.15-px,dI)*mI;',
  ' float halo=(exp(-dO*24.0)*mO+exp(-dI*22.0)*mI)*0.34+0.10*uDraw*exp(-r*r*3.2);',
  ' float pen=uDraw<0.995?exp(-pow(abs(turn-uDraw)*26.0,2.0))*smoothstep(0.10,0.0,abs(r-0.89))+exp(-pow(abs(1.0-turn-uDraw)*22.0,2.0))*smoothstep(0.08,0.0,abs(r-0.68)):0.0;',   // ahol épp rajzolódik, fehéren izzik
  ' float k=max(cO,cI); gl_FragColor=vec4(mix(uCol,vec3(1.0),k*0.38+pen*0.5)*(k*1.7+halo+pen*1.6),uAlpha*smoothstep(1.09,1.02,r));',
  ' #include <tonemapping_fragment>\n #include <encodings_fragment>\n}'].join('\n');
const RUNE_GEO=new THREE.PlaneGeometry(2,2);
function runeRing(){   // egy új kör (saját értékekkel, közös shaderrel)
  const u={uKind:{value:0},uDraw:{value:1},uAlpha:{value:0},uR1:{value:0},uR2:{value:0},uCol:{value:new THREE.Color(1,1,1)}};
  const m=new THREE.Mesh(RUNE_GEO,new THREE.ShaderMaterial({uniforms:u,vertexShader:RUNE_VS,fragmentShader:RUNE_FS,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,extensions:{derivatives:true}}));
  m.frustumCulled=false; m.renderOrder=9; m.visible=false; enableBloom(m);
  return { m, u, el(id){ u.uKind.value=RUNE_KIND[id]||0; u.uCol.value.setHex(id==='base'?0xd6def0:EL[id].fx).convertSRGBToLinear(); } };
}

const RUNEHAND=(function(){
  const V=(a,b,c)=>new THREE.Vector3(a,b,c), FING=['Index','Middle','Ring','Pinky'], NAMES=['Wrist','Palm','Thumb1','Thumb2','Thumb3'];
  for(const f of FING) NAMES.push(f+'1',f+'2',f+'3');
  /* TARTÁSOK az ARMS terében (-x a képen jobbra, +y fel, -z előre). at: a csukló helye, f: merre mutatnak az ujjak, n: merre néz a tenyér, el: a könyök helye;
     c: a három ujjperc hajlása fokban, s: terpesz, th: a hüvelyk percei kéz-térben (ujjak -z, hüvelyk +y, tenyér +x) */
  const ELBOW=[-0.37,-0.47,0.02], TH={ flat:[[0.24,0.74,-0.63],[0.18,0.50,-0.85],[0.10,0.36,-0.93]], open:[[0.16,0.86,-0.48],[0.14,0.72,-0.68],[0.10,0.62,-0.78]], soft:[[0.45,0.66,-0.60],[0.50,0.38,-0.78],[0.42,0.20,-0.88]],
    claw:[[0.66,0.56,-0.50],[0.86,0.20,-0.47],[0.62,-0.10,-0.78]], fist:[[0.80,0.30,-0.52],[0.42,-0.42,-0.80],[0.06,-0.96,-0.26]] };
  const POSES={
    fireA:{at:[-0.275,-0.255,-0.40], f:[0.34,0.12,-0.93], n:[0.04,0.92,0.30], c:[62,66,42], s:0.02, th:TH.claw},
    fireB:{at:[-0.268,-0.205,-0.42], f:[0.40,0.06,-0.91], n:[0.02,0.90,0.40], c:[4,8,6],   s:0.26, th:TH.open},
    fireC:{at:[-0.262,-0.190,-0.425],f:[0.40,0.08,-0.91], n:[0.02,0.90,0.42], c:[16,20,14],s:0.20, th:TH.open},
    iceA:{at:[-0.285,-0.225,-0.42], f:[0.10,0.95,-0.30], n:[0.12,-0.25,-0.96], c:[4,8,6],   s:0.27, th:TH.open},
    iceB:{at:[-0.280,-0.205,-0.44], f:[0.10,0.94,-0.32], n:[0.12,-0.28,-0.95], c:[24,34,24],s:0.20, th:TH.soft},
    iceC:{at:[-0.275,-0.200,-0.45], f:[0.12,0.92,-0.36], n:[0.12,-0.32,-0.94], c:[72,84,50],s:0.02, th:TH.fist},
    poisonA:{at:[-0.370,-0.110,-0.46], f:[0.88,0.02,-0.47], n:[0.05,-0.99,0.08], c:[22,22,16], s:0.16, th:TH.soft, el:[-0.66,-0.40,-0.10]},
    poisonB:{at:[-0.360,-0.082,-0.47], f:[0.88,0.08,-0.46], n:[0.08,-0.98,0.10], c:[34,30,20], s:0.20, th:TH.soft, el:[-0.66,-0.40,-0.10]},
    lightningA:{at:[-0.285,-0.240,-0.41], f:[0.22,0.92,-0.32], n:[0.86,-0.10,0.42], c:[30,70,48], s:0.12, th:TH.claw},
    lightningB:{at:[-0.275,-0.205,-0.43], f:[0.24,0.92,-0.30], n:[0.84,-0.10,0.46], c:[6,46,38],  s:0.27, th:TH.claw},
    baseA:{at:[-0.275,-0.225,-0.42], f:[0.22,0.84,-0.49], n:[0.30,0.36,0.88], c:[8,12,8],   s:0.20, th:TH.flat},
    baseB:{at:[-0.270,-0.215,-0.43], f:[0.24,0.80,-0.54], n:[0.34,0.38,0.85], c:[84,96,62], s:0.00, th:TH.fist} };
  /* MOZDULATOK: keys [mikorra (mp), melyik tartás]; send: ekkor indul az energia az íj felé; kör: o a tenyér közepétől, n a síkjának iránya, r a sugara */
  const G={ fire:     {keys:[[0.15,'fireA'],[0.26,'fireB'],[0.64,'fireC']],            send:0.50, o:[0,0.012,0],      n:[0.02,0.90,0.42], r:0.130},
            ice:      {keys:[[0.16,'iceA'],[0.46,'iceB'],[0.60,'iceC'],[0.68,'iceC']], send:0.56, o:[0.005,0.02,-0.07], n:[0.10,-0.06,1],   r:0.128},
            poison:   {keys:[[0.16,'poisonA'],[0.34,'poisonB'],[0.66,'poisonB']],      send:0.52, o:[0.050,-0.125,0],  n:[0.0,0.88,0.48],  r:0.112},
            lightning:{keys:[[0.14,'lightningA'],[0.22,'lightningB'],[0.62,'lightningB']], send:0.48, o:[0.01,-0.01,0], n:[0.20,0.62,0.76], r:0.125},
            base:     {keys:[[0.15,'baseA'],[0.24,'baseA'],[0.40,'baseB'],[0.52,'baseB']], send:0.40, o:[0.01,0.02,0.02], n:[0.12,0.30,0.95], r:0.115} };
  const DOWN=0.26, FLY=0.13;   // ennyi idő alatt süllyed vissza a kéz, illetve ér át a fény az íjhoz
  const B={}, P={}, Qx=new THREE.Quaternion(), _p=new THREE.Quaternion(), _q=new THREE.Quaternion(), _d=V(), _y=V(), _a=V(), _b=V(), _c=V(), _w=V(), _m=new THREE.Matrix4(), X=V(1,0,0), Z=V(0,0,1);
  const keepP=V(), back=new THREE.Quaternion(); let bones=null, keep=[], root0=null, cur=null, from=null;
  const blank=()=>({p:V(),q:new THREE.Quaternion(),h:new THREE.Quaternion(),b:NAMES.map(()=>new THREE.Quaternion())});
  function mix(o,a,b,k){ o.p.lerpVectors(a.p,b.p,k); o.q.copy(a.q).slerp(b.q,k); o.h.copy(a.h).slerp(b.h,k); for(let i=0;i<o.b.length;i++) o.b[i].copy(a.b[i]).slerp(b.b[i],k); return o; }
  function aim(b,x,y,z){ b.updateWorldMatrix(true,false); b.parent.getWorldQuaternion(_p); _d.set(x,y,z).normalize().applyQuaternion(_p.invert());   // a csont hossztengelye (+y) a megadott kéz-térbeli irányba áll
    _y.set(0,1,0).applyQuaternion(b.quaternion); b.quaternion.premultiply(_q.setFromUnitVectors(_y,_d)); }
  function build(o,rest){   // egy tartás leírása -> csontonkénti elfordulás
    const z=V(...o.f).normalize().negate(), x=V(...o.n); x.addScaledVector(z,-x.dot(z)).normalize(); const y=V().crossVectors(z,x), r=blank();
    r.p.set(...o.at); r.h.setFromRotationMatrix(_m.makeBasis(x,y,z));
    const az=V(...(o.el||ELBOW)).sub(r.p).normalize(), ax=x.clone().addScaledVector(az,-x.dot(az)).normalize(); r.q.setFromRotationMatrix(_m.makeBasis(ax,V().crossVectors(az,ax),az));   // az alkar a könyök felé fut
    bones.forEach((b,i)=>b.quaternion.copy(rest[i]));
    const R=Math.PI/180; FING.forEach((f,i)=>{ const s=[0.087,0.017,-0.061,-0.156][i]+o.s*[1,0.18,-0.62,-1.45][i]; let a=0; o.c.forEach((c,j)=>{ a+=c*R*(1+i*0.05); const t=s*Math.max(0,Math.cos(a)); aim(B[f+(j+1)], Math.sin(a), Math.sin(t), -Math.cos(a)*Math.cos(t)); }); });
    o.th.forEach((d,j)=>aim(B['Thumb'+(j+1)],d[0],d[1],d[2]));
    bones.forEach((b,i)=>r.b[i].copy(b.quaternion));
    r.b[1].copy(rest[0]).premultiply(r.h).premultiply(_q.copy(r.q).invert()).premultiply(_p.copy(rest[0]).invert()).multiply(rest[1]);   // a tenyér a csuklónál hajlik el az alkartól
    return r;
  }
  /* a gravitációs mozdulat végén álló kéz pillanatnyi tartása: az elemváltás innen folytatja, nem a kép alól */
  function grab(o){ const r=GRAVHAND.view.root; o.q.copy(r.quaternion); o.p.copy(bones[0].position).applyQuaternion(r.quaternion).add(r.position); o.h.copy(r.quaternion).multiply(bones[0].quaternion).multiply(bones[1].quaternion).multiply(back); bones.forEach((b,i)=>o.b[i].copy(b.quaternion)); return o; }
  const lowered=(r)=>{ const d=mix(blank(),r,r,0); d.p.x-=0.05; d.p.y-=0.40; d.p.z+=0.07; return d; };   // ugyanaz a tartás a kép alsó széle alatt
  const ready=GRAVHAND.ready.then(()=>{ const host=GRAVHAND.view.root, rig=host.children[0]; if(!rig) return;
    try{ rig.traverse(o=>{ if(o.isBone) B[o.name]=o; }); bones=NAMES.map(n=>B[n]); host.remove(rig); rig.updateMatrixWorld(true);   // a játékostól függetlenül, a saját terében számolunk
      const rest=bones.map(b=>b.quaternion.clone()); for(const k in POSES) P[k]=build(POSES[k],rest); bones.forEach((b,i)=>b.quaternion.copy(rest[i])); host.add(rig);
      for(const id in G){ const g=G[id], K=g.keys.map(([t,k])=>[t,P[k]]), last=K[K.length-1]; g.K=K; g.first=lowered(K[0][1]); g.end=last[0]+DOWN; K.push([g.end,lowered(last[1])]); }
      keep=bones.map(()=>new THREE.Quaternion()); back.copy(rest[0]).multiply(rest[1]).invert(); root0=host.quaternion.clone(); cur=blank(); from=blank(); }
    catch(e){ bones=null; logErr('rúna-kéz',e); } });

  /* --- ami a kéz körül látszik: minden a kamerához kötött térben, hogy fordulás és futás közben is a kézen maradjon --- */
  const ring=runeRing(); ARMS.add(ring.m);
  const DOTS=makeRichPool(260, THREE.AdditiveBlending, 'add'); ARMS.add(DOTS.pts); DOTS.pts.renderOrder=10; enableBloom(DOTS.pts);
  // jégtűk a kör peremén (a kör síkjában mérve, sugár = 1): hatszögletű, két végén hegyes szilánkok
  const ice=new THREE.Mesh((function(){ const p=[]; for(let i=0;i<14;i++){ const a=i/14*6.2831853+0.12*Math.sin(i*5.1), L=0.30+0.16*(i%2)+0.07*Math.sin(i*3.7), w=0.040+0.012*(i%3), t=0.28+0.10*Math.sin(i*2.3), D=V(Math.cos(a),Math.sin(a),t).normalize(), S=V(-Math.sin(a),Math.cos(a),0), T=V().crossVectors(D,S), O=V(Math.cos(a),Math.sin(a),0).multiplyScalar(0.84);
      const at=(j)=>O.clone().addScaledVector(D,L*0.34).addScaledVector(S,Math.cos(j*Math.PI/3)*w).addScaledVector(T,Math.sin(j*Math.PI/3)*w), tip=O.clone().addScaledVector(D,L), foot=O.clone().addScaledVector(D,-0.05);
      for(let j=0;j<6;j++) for(const v of [at(j),at(j+1),tip,at(j+1),at(j),foot]) p.push(v.x,v.y,v.z); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(p,3)); g.computeVertexNormals(); return g; })(), ELEM_HEAD_RES.iceMat);
  ice.visible=false; ice.frustumCulled=false; ARMS.add(ice);
  // méregcseppek: az ujjbegyeken híznak, megnyúlnak, a körbe hullanak
  const dropGeo=new THREE.LatheGeometry([[0,-1],[0.55,-0.82],[0.92,-0.42],[1,0],[0.80,0.45],[0.40,1.0],[0.14,1.7],[0,2.2]].map(p=>new THREE.Vector2(p[0],p[1])),10); dropGeo.deleteAttribute('uv');
  const drops=[0,1,2,3].map(i=>{ const m=new THREE.Mesh(dropGeo,ELEM_HEAD_RES.poisonMat); m.visible=false; m.frustumCulled=false; ARMS.add(m); return {m, u:0, land:false, i, x:0,y:0,z:0}; });
  const HOT={fire:[0xff8a3a,0xffc24d,0xfff1c4], ice:[0xffffff,0xd8f2ff,0x8fd4ff], poison:[0xc8f26a,0x9fdc4a,0xe2ff9a], lightning:[0xffffff,0xd8ccff,0xa88cff], base:[0xf4f7ff,0xcfe0ff,0xffe9c0]}, OWN={};

  const S={on:false, el:'base', t:0, sent:false, w:0, wrote:false, out:-1, K:null, end:1, live:0, acc:0, arc:0, lit:false};   // w: mennyire ez a mozdulat mozgatja a kezet (a gravitációs ütés átveszi), out: a húzás miatt távozó kéz órája
  const bolt={fly:-1, el:'base', a:V(), dur:FLY}, limb={k:1, el:'base'}, glow={k:0}, shaft={k:1, el:'base'}; let lit='base';   // lit: amelyik elem színében az íj berakása épp ég

  const dot=(p,vx,vy,vz,c,s0,s1,life,g,d,a)=>{ S.live=Math.max(S.live,life+0.1); DOTS.spawn(p.x,p.y,p.z,vx,vy,vz,c,s0,s1,life,g||0,d||0,a); };
  const inlay=()=>{ bowInlayMat.emissive.setHex(lit==='base'?0x2b4254:EL[lit].glow); bowInlayMat.emissiveIntensity=(lit==='base'?0.25:1.0)+glow.k*glow.k*4.5; };
  /* az íj átveszi az elemet: felizzik a berakás, a két szárban fény fut ki a hegyekig, a markolatnál szikrák */
  function arrive(el){ lit=el; glow.k=1; limb.k=0; limb.el=el; inlay(); if(!drawing) bowLag.swap=1;
    camera.updateMatrixWorld(true); bow.updateMatrix(); _w.set(0,0.02,0.02).applyMatrix4(bow.matrix).applyMatrix4(ARMS.matrixWorld);
    const col=EL[el].fx, rx=Math.cos(player.yaw), rz=-Math.sin(player.yaw), vx=playerMotion.x, vz=playerMotion.z; VFX.flare(_w.x,_w.y,_w.z,col,el==='base'?0.26:0.45,0.22);
    for(let i=0;i<8;i++){ const a=i*0.785+rand(0,0.5), c=Math.cos(a)*1.5; VFX.streak(_w.x,_w.y,_w.z, vx+rx*c,Math.sin(a)*1.5+0.4,vz+rz*c, col, rand(0.18,0.3), 3, 2.5, 0.006, 0.06); } }
  function send(dur){ if(S.sent) return; S.sent=true; bolt.fly=0; bolt.el=S.el; bolt.dur=dur||FLY; palm(bolt.a); }
  const palm=(o)=>o.set(0.014,0.004,-0.070).applyQuaternion(cur.h).add(cur.p);   // a tenyér közepe az ARMS terében
  const hide=()=>{ ring.m.visible=ice.visible=false; for(const d of drops) d.m.visible=false; VFX.drop(OWN); };

  /* setElement hívja, miután az elem már átváltott (was: az előző) */
  function cast(el,was){
    if(!running || !player.alive) return;
    if(bolt.fly>=0){ bolt.fly=-1; lit=bolt.el; } else if(!S.on) lit=was;   // gyors tekerésnél az úton lévő fény elvész, az új mozdulat viszi a sajátját
    AUD.rune(el);
    if(drawing){ shaft.k=0; shaft.el=el; ring.el(el); arrive(el); return; }
    const g=G[el], gv=GRAVHAND.view; if(!bones || BOWHANDS.PAT.k>0.05 || (!S.on && gv.k>0.05 && gv.show>0.38)){ arrive(el); return; }   // simogat, vagy épp lesújt: csak az íj felel
    const ins=GRAVHAND.inset(), old=S.on || gv.k>0.05; if(S.on) mix(from,cur,cur,0); else if(old) grab(from); else mix(from,g.first,g.first,0); mix(cur,from,from,0); if(old) from.p.x-=ins; else cur.p.x+=ins; gv.show=gv.k=0;
    S.on=true; S.el=el; S.t=0; S.sent=false; S.w=1; S.out=-1; S.K=g.K; S.end=g.end; S.acc=0; S.lit=false; GRAVHAND.glyph.color.setHex(EL[el].fx).convertSRGBToLinear(); shaft.k=1; hide(); ring.el(el); ring.u.uR1.value=rand(0,6.28); ring.u.uR2.value=el==='fire'?Math.PI/2:(el==='lightning'?0:rand(0,6.28));
    for(const d of drops){ d.u=-0.10-d.i*0.13; d.land=false; }
  }
  // a kéz másfelé kell: a húzás azonnal elviszi, a gravitációs ütés átveszi a helyén (a megkezdett energia még átér az íjba)
  function stow(){ if(!S.on || S.out>=0) return; send(0.08); S.out=0; mix(from,cur,cur,0); }
  function yieldTo(){ if(!S.on) return false; send(0.08); S.on=false; hide(); return true; }   // a tartás néhány század másodperc alatt átolvad az ütésbe (S.w)

  /* csontok: a keverő (Idle, Lift, Slam, Push) minden képkockában a saját értékét kapja vissza, és utána kerül rá ez a tartás */
  function lift(){ if(!S.wrote) return; S.wrote=false; for(let i=0;i<bones.length;i++) bones[i].quaternion.copy(keep[i]); bones[0].position.copy(keepP); GRAVHAND.view.root.quaternion.copy(root0); }
  function write(w){ const r=GRAVHAND.view.root; S.wrote=true; keepP.copy(bones[0].position); bones[0].position.multiplyScalar(1-w); r.position.lerp(cur.p,w); r.quaternion.slerp(cur.q,w); for(let i=0;i<bones.length;i++){ keep[i].copy(bones[i].quaternion); bones[i].quaternion.slerp(cur.b[i],w); } }   // a csukló saját elmozdulása is a keverőé (gyökérmozgás)
  function pose(dt){
    if(!S.on){ if(S.w>0){ S.w=Math.max(0,S.w-dt/0.09); if(GRAVHAND.view.k>0.5) write(S.w*S.w*(3-2*S.w)); } return; }
    S.t+=dt; const el=S.el;
    if(S.out>=0){ S.out+=dt; const k=S.out/0.10; if(k>=1){ S.on=false; S.w=0; hide(); return; } mix(cur,from,from,0); cur.p.y-=0.42*k*(2-k); cur.p.x-=0.05*k; }
    else { let a=from, ta=0, done=true; for(let i=0;i<S.K.length;i++){ const tb=S.K[i][0], b=S.K[i][1]; if(S.t<tb){ let k=(S.t-ta)/(tb-ta); mix(cur,a,b,i===0?easeOutCubic(k):easeInOut(k)); done=false; break; } a=b; ta=tb; }
      if(done){ S.on=false; S.w=0; hide(); return; }
      cur.p.x+=GRAVHAND.inset();
      if(S.t>=G[el].send) send(); }
    const root=GRAVHAND.view.root; root.visible=true; write(1);
    // élő ujjak: a méreg babonáz, a villám görcsösen remeg, a többi épp csak mozdul
    for(let f=0;f<4;f++) for(let j=1;j<4;j++){ const d=el==='poison'?0.30*Math.sin(S.t*15-f*1.15-j*0.5)*(j===1?1:0.6):(el==='lightning'?rand(-0.085,0.085):0.03*Math.sin(S.t*9+f)); B[FING[f]+j].quaternion.multiply(Qx.setFromAxisAngle(X,-d)); }
    if(el==='lightning'){ root.position.x+=rand(-0.0014,0.0014); root.position.y+=rand(-0.0014,0.0014); }
  }

  const tipAt=(name,o)=>ARMS.worldToLocal(B[name+'3'].localToWorld(o.set(0,0.020,0)));   // ujjbegy az ARMS terében
  const onRim=(o,a,k)=>o.set(Math.cos(a)*k,Math.sin(a)*k,0).multiplyScalar(ring.m.scale.x/1.1).applyQuaternion(ring.m.quaternion).add(ring.m.position);
  const world=(o)=>o.applyMatrix4(ARMS.matrixWorld);
  /* minden, ami világít: a kamera végleges állása UTÁN hívandó (a világban élő láng és ív különben lemaradna a kézről) */
  function draw(dt){
    if(glow.k>0){ glow.k=Math.max(0,glow.k-dt*2.2); inlay(); }
    if(!S.on && bolt.fly<0 && limb.k>=1 && shaft.k>=1){ if(S.live>0){ S.live-=dt; DOTS.update(dt); } return; }
    camera.updateMatrixWorld(true); bow.updateMatrix(); const el=S.el, hot=HOT[el];
    if(S.on){ const g=G[el], t=S.t, u=ring.u, gone=S.out>=0?clamp(S.out/0.07,0,1):clamp((t-g.send)/0.16,0,1), d=clamp((t-0.03)/0.30,0,1);
      if(!S.sent || lit!==el) inlay();   // amíg a fény nem ért át, az íj a régi elem színében ég
      const r=g.r*(1-GRAVHAND.inset()*1.4)*(0.72+0.28*easeOutCubic(d))*(1-0.80*gone*gone)*(1+(el==='lightning'?rand(-0.02,0.02):0.015*Math.sin(t*20))); palm(_c); ring.m.visible=gone<1; ring.m.scale.setScalar(r*1.1);
      ring.m.position.set(...g.o).multiplyScalar(1-0.7*gone).add(_c); ring.m.quaternion.setFromUnitVectors(Z,_d.set(...g.n).normalize());
      u.uDraw.value=easeInOut(d); u.uAlpha.value=clamp(t/0.06,0,1)*(1-gone)*(el==='lightning'?rand(0.72,1):1); u.uR1.value+=dt*(1.5+9*gone); u.uR2.value-=dt*(el==='fire'||el==='lightning'?0.5:1.1+7*gone);
      S.acc+=dt*(gfxTier==='low'?34:62)*(1-gone); let n=S.acc|0; S.acc-=n;
      while(n-->0){ onRim(_a,rand(0,6.283),rand(0.80,1.0));   // a peremről leváló szemcsék minden elemnél, az elem saját mozgásával
        if(el==='fire') dot(_a,rand(-0.03,0.03),rand(0.12,0.34),rand(-0.03,0.03),pick(hot),rand(0.012,0.022),0.003,rand(0.25,0.45),-0.5,1);
        else if(el==='ice') dot(_a,rand(-0.03,0.03),rand(-0.05,0.02),rand(0,0.04),pick(hot),rand(0.010,0.018),0.002,rand(0.25,0.5),0.12,1);
        else if(el==='poison') dot(_a,rand(-0.01,0.01),rand(0.06,0.18),rand(-0.01,0.01),pick(hot),rand(0.009,0.016),0.020,rand(0.25,0.45),-0.1,1,0.85);
        else if(el==='lightning') dot(_a,rand(-0.6,0.6),rand(-0.4,0.6),rand(-0.4,0.4),pick(hot),rand(0.009,0.016),0.002,rand(0.08,0.18),0,4);
        else { _b.copy(_c).sub(_a); dot(_a,_b.x*3.2,_b.y*3.2,_b.z*3.2,pick(hot),rand(0.010,0.016),0.003,0.28); } }
      const up=clamp((t-0.17)/0.10,0,1)*(1-clamp((t-0.52)/0.18,0,1))*(S.out>=0?1-gone:1);   // az elem maga a kéz körül
      if(el==='fire'){ if(!S.lit && t>0.19){ S.lit=true; for(let i=0;i<20;i++) dot(_c,rand(-0.35,0.35),rand(0.15,0.80),rand(-0.3,0.3),pick(hot),rand(0.014,0.026),0.003,rand(0.25,0.5),0.6,1.6); }   // szétpattanó ujjak: kilobban a láng
        world(_w.copy(_c)); VFX.hold(OWN,_w.x,_w.y-0.014,_w.z,0.022+0.020*up,0.05+0.15*up,VFX.PAL.fire,up,true);
        if(up>0.3 && Math.random()<dt*40){ _a.copy(_c); _a.x+=rand(-0.02,0.02); dot(_a,rand(-0.05,0.05),rand(0.3,0.6),rand(-0.05,0.05),pick(hot),rand(0.012,0.022),0.003,rand(0.3,0.5),-0.4,1); } }
      else if(el==='ice'){ const k=easeOutCubic(clamp((t-0.12)/0.30,0,1))*(1-gone); ice.visible=k>0.02; ice.position.copy(ring.m.position); ice.quaternion.copy(ring.m.quaternion); ice.scale.set(r,r,r*Math.max(0.05,k)*1.2).multiplyScalar(0.55+0.45*k); ice.rotateZ(u.uR1.value*0.2);
        if(!S.lit && gone>0){ S.lit=true; for(let i=0;i<22;i++){ onRim(_a,rand(0,6.283),rand(0.9,1.5)); _b.copy(_a).sub(ring.m.position); dot(_a,_b.x*rand(1,4),_b.y*rand(1,4)+0.1,_b.z+rand(0,0.3),pick(hot),rand(0.006,0.014),0.001,rand(0.25,0.5),0.7,2); } }   // a bezáródó kéz szétroppantja a tűket
        if(Math.random()<dt*26*up){ onRim(_a,rand(0,6.283),rand(0,0.8)); dot(_a,rand(-0.04,0.04),-0.07,rand(0,0.05),0x5f9fd0,0.05,0.12,rand(0.35,0.6),0.05,1,0.10); } }   // lefelé kúszó hideg pára
      else if(el==='poison'){ for(const d of drops){ d.u+=dt*2.6; const m=d.m; if(d.u<0 || (gone>0 && d.u<0.4)){ m.visible=false; continue; }
          if(d.u<0.42){ tipAt(FING[d.i],_a); d.x=_a.x; d.y=_a.y; d.z=_a.z; const q=d.u/0.42; m.scale.set(0.0076*q,0.0076*q*(1+0.5*q),0.0076*q); m.position.set(d.x,d.y-0.008*q,d.z); m.visible=true; }
          else { const f=(d.u-0.42)/2.6, y=d.y-0.006-0.1*f-3.2*f*f, floor=g.o[1]+_c.y; m.visible=y>floor; m.position.set(d.x,y,d.z); m.scale.set(0.0066,0.0066*(1.5+f*3),0.0066);
            if(!m.visible && !d.land){ d.land=true; _a.set(d.x,floor,d.z); for(let i=0;i<8;i++) dot(_a,rand(-0.18,0.18),rand(0.12,0.36),rand(-0.18,0.18),pick(hot),rand(0.010,0.018),0.003,rand(0.18,0.30),1.6,1); }
            if(d.u>1.05){ d.u=0; d.land=false; } } }
        if(Math.random()<dt*22*up){ onRim(_a,rand(0,6.283),rand(0,0.75)); dot(_a,0,rand(0.08,0.2),0,pick(hot),0.012,rand(0.026,0.040),rand(0.3,0.5),-0.1,1,0.75); }   // nagyobb, felszálló buborékok
        if(Math.random()<dt*30*up){ onRim(_a,rand(0,6.283),rand(0,0.7)); dot(_a,rand(-0.02,0.02),rand(0.05,0.12),0,0x5f9a24,0.06,0.15,rand(0.4,0.6),-0.05,1,0.13); } }   // és lassan gomolygó pára
      else if(el==='lightning' && up>0.05){
        S.arc-=dt; if(S.arc<=0){ S.arc=rand(0.016,0.034); const i=(Math.random()*4)|0, q=Math.random(), w=rand(0,6.283); tipAt(FING[i],_a); if(q<0.30) tipAt('Thumb',_b); else if(q<0.52) tipAt(FING[i<3?i+1:0],_b); else { onRim(_b,w,0.97); if(q>0.74) onRim(_a,w+rand(0.45,1.0),0.97); }
          dot(_a,0,0,0,0xffffff,0.040,0.010,0.07); dot(_c,0,0,0,0xa88cff,0.11,0.07,0.06,0,0,0.35); world(_a); world(_b); VFX.bolt(_a.x,_a.y,_a.z,_b.x,_b.y,_b.z,pick([0xffffff,0xcdbcff,0xb9a4ff]),rand(0.05,0.10),0.012,rand(0.0060,0.0105),true); } }
      if(el!=='fire' && up>0.05){ world(_w.copy(_c)); LIT.frame(_w.x,_w.y,_w.z,EL[el].fx,up*(el==='lightning'?rand(0.35,0.9):(el==='base'?0.25:0.5)),1.3); } }
    // az energia íve a tenyértől az íj markolatáig
    if(bolt.fly>=0){ const h=HOT[bolt.el], k0=bolt.fly, k1=Math.min(1,k0+dt/bolt.dur); bolt.fly=k1; _b.set(0,0.02,0.02).applyMatrix4(bow.matrix);
      const N=Math.max(3,Math.ceil((k1-k0)*(gfxTier==='low'?26:60))); for(let i=0;i<N;i++){ const k=k0+(k1-k0)*(i+1)/N, e=k*k*(3-2*k); _a.lerpVectors(bolt.a,_b,e); const s=Math.sin(e*Math.PI); _a.y+=0.075*s; _a.z-=0.10*s;
        dot(_a,rand(-0.05,0.05),rand(-0.05,0.05),rand(-0.03,0.03),pick(h),rand(0.030,0.056),0.006,rand(0.12,0.30),0,1.5); if(i===N-1){ dot(_a,0,0,0,0xffffff,0.10,0.03,0.05); dot(_a,0,0,0,h[1],0.16,0.08,0.05,0,0,0.5); } }
      if(k1>=1){ bolt.fly=-1; arrive(bolt.el); } }
    // a két szárban kifutó fény
    if(limb.k<1){ const h=HOT[limb.el], k0=limb.k; limb.k=Math.min(1,k0+dt/0.24); const N=Math.max(1,Math.round((limb.k-k0)*22)), M=limbProfile.length-1; for(let i=0;i<N;i++){ const f=(k0+(limb.k-k0)*(i+1)/N)*M, j=Math.min(M-1,f|0), q=f-j, p=limbProfile[j], n=limbProfile[j+1];
        for(const s of [1,-1]){ _a.set(lerp(p[0],n[0],q),s*lerp(p[1],n[1],q),lerp(p[2],n[2],q)-0.012).applyMatrix4((s>0?limbU:limbL).matrix).applyMatrix4(bow.matrix); dot(_a,rand(-0.02,0.02),rand(-0.02,0.02),0,pick(h),limb.el==='base'?0.030:0.048,0.006,rand(0.18,0.34),0,1); } } }
    // elemváltás feszített húrnál: a kör a húrtól a hegyig fut a nyíl körül
    if(shaft.k<1){ shaft.k=Math.min(1,shaft.k+dt/0.30); const k=easeOutCubic(shaft.k), u=ring.u; if(!drawing || S.on){ shaft.k=1; if(!S.on) ring.m.visible=false; }
      else { nockArrow.updateMatrix(); _d.set(0,0,-1).transformDirection(nockArrow.matrix).transformDirection(bow.matrix); ring.m.quaternion.setFromUnitVectors(Z,_d); _a.set(0,0,lerp(0.70,-0.02,k)).applyMatrix4(nockArrow.matrix).applyMatrix4(bow.matrix); ring.m.position.copy(_a);
        ring.m.scale.setScalar(lerp(0.050,0.085,k)); u.uDraw.value=1; u.uAlpha.value=0.85*Math.sin(Math.min(1,shaft.k*1.02)*Math.PI); u.uR1.value+=dt*7; u.uR2.value-=dt*6; ring.m.visible=shaft.k<1; for(let i=0;i<2;i++) dot(_a,rand(-0.1,0.1),rand(-0.1,0.1),rand(-0.1,0.1),pick(HOT[shaft.el]),0.012,0.002,rand(0.12,0.25),0,2); } }
    S.live=Math.max(0,S.live-dt); DOTS.update(dt);
  }
  /* VARÁZSLAT a feszített íjon: a nyílhegy körül az elem rúnaköre a húzással együtt rajzolódik meg; ha teljes, felizzik és szikrázik, lövéskor a nyíl magával rántja, és tágulva szétfoszlik */
  const seal=runeRing(), AT=V(-0.024,0.065,-0.13); bow.add(seal.m); let sealEl=null, hotK=0;
  function charm(dt,ratio,ready){ const cast=spellKick>0, m=seal.m, u=seal.u; m.visible=cast || (drawing && ready && ratio>0.12); if(!m.visible){ sealEl=null; hotK=0; return; }
    if(sealEl===null || (!cast && sealEl!==currentElement)){ sealEl=currentElement; seal.el(sealEl); }
    const p=cast?1-spellKick:0, e=p*(2-p), full=cast || ratio>=0.98; hotK=full?Math.min(1,hotK+dt*7):0;
    u.uDraw.value=cast?1:clamp((ratio-0.10)/0.86,0,1); u.uAlpha.value=cast?(1-p)*1.3:(0.55+0.45*ratio+hotK*(0.35+0.15*Math.sin(idleT*18)))*easeInOut(shaft.k); u.uR1.value+=dt*(0.8+ratio*2.4+9*p); u.uR2.value-=dt*(1.2+ratio*3.2+7*p);   // húzás közbeni elemváltáskor a nyílon végigfutó kör olvad bele
    m.position.copy(AT); m.position.z-=0.45*e; m.scale.setScalar(cast?0.092+0.16*e:lerp(0.034,0.084,easeOutCubic(clamp(ratio,0,1)))*(1+0.10*hotK));
    if(full && !coop && Math.random()<dt*(cast?160:44)){ bow.updateMatrix(); const w=rand(0,6.283), k=m.scale.x*0.92, s=cast?0.9:0.12; _a.set(m.position.x+Math.cos(w)*k,m.position.y+Math.sin(w)*k,m.position.z).applyMatrix4(bow.matrix); dot(_a,Math.cos(w)*s,Math.sin(w)*s,cast?-0.8:0,pick(HOT[sealEl]),0.014,0.002,rand(0.15,0.35),0,2); } }
  function reset(){ lift(); seal.m.visible=false; if(S.on) GRAVHAND.view.root.visible=false; S.on=false; S.w=0; S.lit=false; S.out=-1; bolt.fly=-1; limb.k=shaft.k=1; glow.k=0; lit=currentElement; hide(); if(S.live>0){ DOTS.update(9); S.live=0; } inlay(); }
  return { ready, cast, stow, yieldTo, lift, pose, draw, charm, reset, S, G, P, POSES, ring, get up(){ return S.on && !(S.out>0.034); } };
})();
