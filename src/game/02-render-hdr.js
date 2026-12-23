/* ===================== HDR KÉPFELDOLGOZÓ LÁNC (közepes / magas grafika) =====================
   A jelenet EGYSZER rajzolódik ki, 16 bites (HDR) lineáris célba, mélység-textúrával. Minden további hatás ebből a két
   képből számolódik, képernyő-méretű passokban:
     1) AO        – kontakt-árnyék a mélységből (fél felbontás, csak MAGAS)
     2) SUGARAK   – hold-fénysugarak a lombok / hidak / trollok között (negyed felbontás)
     3) BLOOM     – fényerő-küszöbös, 6 szintű izzás (ami 1 fölé ragyog, az izzik; nincs külön "feketített" jelenet-pass)
     4) ÖSSZERAKÁS – torzítás (lökéshullám, hőlebegés) -> halasztott fények + térfogati derengésük -> talajköd -> bloom ->
                     tónusgörbe -> szín-grade -> vignetta, filmzaj, sRGB
   Miért: 8 bites, anyagonként tone-mappelt képben a halmozódó effektek fehérre égtek, és a szelektív bloom miatt a teljes
   jelenet kétszer rajzolódott. Itt a tónusgörbe a legvégén fut, ezért a tűz telített marad, a jelenet-pass pedig feleződött.
   ALACSONY fokozat (mobil alap) és HDR-képtelen GPU: közvetlen renderelés, anyagonkénti tone-map — mint eddig. */
/* KIAD: BLOOM_LAYER, NOBLOOM_LAYER, enableBloom, BLOOM_PASS_U, bloomOn, TONE_GLSL, invToneColor, HDR_U, HDR_OUT, hdrDisplayMat, LIT, FXD, FXS, HDR, HDR_K, setHdr,
     renderFrame */
const BLOOM_LAYER = 1;
const NOBLOOM_LAYER = 2;   // nagy áttetsző rétegek (köd, fény-tócsa): történeti réteg-jelölés, a kamera mindkettőt látja
const enableBloom = (o)=>{ if(o) o.traverse(c=>c.layers.enable(BLOOM_LAYER)); };
const BLOOM_PASS_U = {value:0};                                   // a VFX-shaderek uBloom kapcsolója: a külön bloom-pass megszűnt, mindig 0
let bloomOn = false;                                              // applyGraphics állítja: a HDR-lánc be van-e kapcsolva

/* --- közös tónusgörbe (ugyanaz, mint a 01-settings-stats CustomToneMapping) és az INVERZE. Az inverz azokhoz kell, amik
   eleve kész, kijelző-lineáris színt adnak (ég, hold, hegyek, köd): így a lánc végi tónusgörbe pont az eredeti színt adja vissza. --- */
const TONE_EXPOSURE = 1.1/0.6;
const _ACES_IN  = new THREE.Matrix3().set(0.59719,0.35458,0.04823, 0.07600,0.90834,0.01566, 0.02840,0.13383,0.83777);
const _ACES_OUT = new THREE.Matrix3().set(1.60475,-0.53108,-0.07367, -0.10208,1.10813,-0.00605, -0.00327,-0.07276,1.07602);
const _ACES_IN_I = _ACES_IN.clone().invert(), _ACES_OUT_I = _ACES_OUT.clone().invert();
const _glM3=(m)=>'mat3('+Array.from(m.elements).map(v=>v.toFixed(6)).join(',')+')';
const TONE_GLSL=[
  'vec3 gtFit(vec3 v){ return (v*(v+0.0245786)-0.000090537)/(v*(0.983729*v+0.4329510)+0.238081); }',
  'vec3 gameTone(vec3 c){ c='+_glM3(_ACES_OUT)+'*gtFit('+_glM3(_ACES_IN)+'*(c*'+TONE_EXPOSURE.toFixed(5)+')); c=clamp(c,0.0,1.0);',
  '  float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,1.22); return pow(max(c,vec3(0.0)),vec3(1.32))*1.16; }',
  'vec3 invTone(vec3 d){ vec3 c=pow(max(d,vec3(0.0))/1.16,vec3(1.0/1.32)); float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=max(vec3(l)+(c-vec3(l))/1.22,vec3(0.0));',
  '  vec3 y=clamp('+_glM3(_ACES_OUT_I)+'*c,0.0,0.985); vec3 b=0.0245786-y*0.4329510, a=1.0-y*0.983729, k=0.000090537+y*0.238081;',
  '  return max('+_glM3(_ACES_IN_I)+'*((-b+sqrt(b*b+4.0*a*k))/(2.0*a)),vec3(0.0))/'+TONE_EXPOSURE.toFixed(5)+'; }'].join('\n');
const _itV=new THREE.Vector3();
function invToneColor(c){   // JS-változat a köd színéhez
  const v=_itV.set(Math.pow(c.r/1.16,1/1.32),Math.pow(c.g/1.16,1/1.32),Math.pow(c.b/1.16,1/1.32)), l=v.x*0.2126+v.y*0.7152+v.z*0.0722;
  v.set(Math.max(0,l+(v.x-l)/1.22),Math.max(0,l+(v.y-l)/1.22),Math.max(0,l+(v.z-l)/1.22)).applyMatrix3(_ACES_OUT_I);
  const f=(y)=>{ y=clamp(y,0,0.985); const b=0.0245786-y*0.4329510, a=1-y*0.983729, k=0.000090537+y*0.238081; return (-b+Math.sqrt(b*b+4*a*k))/(2*a); };
  v.set(f(v.x),f(v.y),f(v.z)).applyMatrix3(_ACES_IN_I); return c.setRGB(Math.max(0,v.x)/TONE_EXPOSURE,Math.max(0,v.y)/TONE_EXPOSURE,Math.max(0,v.z)/TONE_EXPOSURE);
}
const HDR_U={value:0};   // 1: a jelenet HDR célba megy -> a kész-színű shaderek (ég, hold, hegyek) az inverz görbével írnak
const HDR_OUT='\n if(uHdr>0.5) gl_FragColor.rgb=invTone(gl_FragColor.rgb);\n';   // a shader végére, a gl_FragColor beállítása után
function hdrDisplayMat(mat){   // beépített (MeshBasic) anyag kész színnel (toneMapped:false)
  mat.onBeforeCompile=(sh)=>{ sh.uniforms.uHdr=HDR_U;
    sh.fragmentShader='uniform float uHdr;\n'+TONE_GLSL+'\n'+sh.fragmentShader.replace('#include <encodings_fragment>',HDR_OUT+'#include <encodings_fragment>'); };
  mat.customProgramCacheKey=()=>'hdr-display'; return mat;
}

const bloomAvail=(function(){ if(!renderer.capabilities.isWebGL2 || !THREE.FullScreenQuad) return false; const gl=renderer.getContext();
  return !!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')); })();
if(!bloomAvail) console.warn('[hdr] nincs lebegőpontos render-cél -> közvetlen renderelés');

/* ===================== HALASZTOTT FÉNYEK + KÉP-TORZÍTÁSOK =====================
   LIT: az effektek fényei. Nem three.js-fények (azok MINDEN anyag shaderét drágítanák), hanem az összerakó pass számolja őket
   a mélységből visszaállított világ-pozícióra: diffúz megvilágítás + térfogati derengés a ködben.
     LIT.pulse(x,y,z,szín,erő,sugár,mp)  – lecsengő villanás          LIT.frame(x,y,z,szín,erő,sugár) – erre a képkockára (tartós forrásokhoz, update()-ből)
   FXD: FXD.shock(x,y,z,sugár,mp,erő) – táguló lökéshullám-lencse     FXD.heat(x,y,z,sugár,erő) – hőlebegés erre a képkockára
        FXD.punch(erő) – rövid sugárirányú "ütés" a kép szélén */
const LIT_MAX=12, SHOCK_MAX=5, HEAT_MAX=6;
const LIT=(function(){
  const N=40, P=[], F=[]; let pi=0, fn=0; const C=new THREE.Color(), order=[];
  for(let i=0;i<N;i++) P.push({x:0,y:0,z:0,r:0,g:0,b:0,i:0,rad:1,life:0,max:1,cur:0,s:0});
  for(let i=0;i<48;i++) F.push({x:0,y:0,z:0,r:0,g:0,b:0,rad:1,cur:0,s:0});
  const pos=[], col=[]; for(let i=0;i<LIT_MAX;i++){ pos.push(new THREE.Vector4()); col.push(new THREE.Vector3()); }
  function pulse(x,y,z,color,inten,rad,dur){ const l=P[pi++%N]; C.set(color).convertSRGBToLinear(); l.x=x; l.y=y; l.z=z; l.r=C.r; l.g=C.g; l.b=C.b; l.i=inten; l.rad=rad; l.life=l.max=dur; }
  function frame(x,y,z,color,inten,rad){ if(fn>=F.length) return; const l=F[fn++]; C.set(color).convertSRGBToLinear(); l.x=x; l.y=y; l.z=z; l.r=C.r; l.g=C.g; l.b=C.b; l.cur=inten; l.rad=rad; }
  function begin(dt){ fn=0; for(const l of P) if(l.life>0) l.life-=dt; }   // update() elején
  function reset(){ fn=0; for(const l of P) l.life=0; }
  // a legfontosabb fények kiválasztása és feltöltése. Ami a képet nem érheti el (a játékos mögött van), nem foglal helyet; ami épp csak belóg, keveset számít.
  // Ha így is több van, mint hely, a leggyengébbek az utolsó kimaradóhoz közeledve elhalványulnak: se fordulás, se séta közben nem ugrik ki-be egyetlen lámpa fénye sem
  function upload(max){ order.length=0; const cx=camera.position.x, cy=camera.position.y, cz=camera.position.z;
    const add=(l)=>{ const d=Math.hypot(l.x-cx,l.y-cy,l.z-cz); if(d-l.rad>70 || l.cur<=0.002) return; const v=RCULL?1+RCULL.inside(l.x,l.y,l.z)/l.rad:1; if(v<=0) return; l.s=l.cur*l.rad/(6+d)*Math.min(1,v); order.push(l); };
    for(const l of P) if(l.life>0){ const k=l.life/l.max; l.cur=l.i*k*k*(3-2*k); add(l); }
    for(let i=0;i<fn;i++) add(F[i]);
    if(order.length>max) order.sort((a,b)=>b.s-a.s);
    const n=Math.min(max,order.length), cut=order.length>max?order[max].s:0; for(let i=0;i<n;i++){ const l=order[i], k=l.cur*(cut?Math.min(1,(l.s/cut-1)*1.6):1); pos[i].set(l.x,l.y,l.z,l.rad); col[i].set(l.r*k,l.g*k,l.b*k); } return n; }
  return { pulse, frame, begin, reset, upload, pos, col };
})();
const FXD=(function(){
  const S=[], H=[]; let si=0, hn=0; const v=new THREE.Vector3(), st={punch:0};
  for(let i=0;i<10;i++) S.push({x:0,y:0,z:0,r:1,life:0,max:1,k:1});
  for(let i=0;i<24;i++) H.push({x:0,y:0,z:0,r:1,k:1,s:0});
  const shockU=[], heatU=[]; for(let i=0;i<SHOCK_MAX;i++) shockU.push(new THREE.Vector4()); for(let i=0;i<HEAT_MAX;i++) heatU.push(new THREE.Vector4());
  function shock(x,y,z,r,dur,k){ const s=S[si++%S.length]; s.x=x; s.y=y; s.z=z; s.r=r; s.life=s.max=dur; s.k=k==null?1:k; }
  function heat(x,y,z,r,k){ if(hn>=H.length) return; const h=H[hn++]; h.x=x; h.y=y; h.z=z; h.r=r; h.k=k==null?1:k; }
  function punch(k){ st.punch=Math.max(st.punch,k); }
  function begin(dt){ hn=0; for(const s of S) if(s.life>0) s.life-=dt; st.punch*=Math.pow(0.0006,dt); if(st.punch<0.003) st.punch=0; }
  function reset(){ hn=0; st.punch=0; for(const s of S) s.life=0; }
  // vetítés képernyőre: (u, v, sugár kép-magasságban, erő); a kamera mögötti kimarad
  function proj(o,r,k,out){ v.set(o.x,o.y,o.z).applyMatrix4(camera.matrixWorldInverse); const d=-v.z; if(d<0.6) return false;
    const f=1/Math.tan(camera.fov*Math.PI/360); out.set(0.5+0.5*v.x*f/(d*camera.aspect),0.5+0.5*v.y*f/d,0.5*r*f/d,k); return out.x>-0.8&&out.x<1.8&&out.y>-0.8&&out.y<1.8; }
  function upload(u){ let n=0; for(const s of S){ if(n>=SHOCK_MAX) break; if(s.life<=0) continue; const k=s.life/s.max; if(proj(s,s.r*(1-k*k),s.k*k*k,shockU[n])) n++; }
    u.uShockN.value=n; let m=0; for(let i=0;i<hn&&m<HEAT_MAX;i++){ const h=H[i]; if(proj(h,h.r,h.k,heatU[m])){ heatU[m].w*=clamp(heatU[m].z*7,0,1); m++; } } u.uHeatN.value=m; u.uPunch.value=st.punch; }
  return { shock, heat, punch, begin, reset, upload, shockU, heatU };
})();

/* ===================== PASSOK ===================== */
const FXS={ hurt:0, focus:0, tintK:0, lowHp:0, t:0, tint:new THREE.Color(0,0,0) };   // élő paraméterek (update() írja)
const HDR=bloomAvail ? (function(){
  const VS='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
  const HF=THREE.HalfFloatType, LF=THREE.LinearFilter;
  const rtOpt={minFilter:LF,magFilter:LF,format:THREE.RGBAFormat,type:HF,depthBuffer:false,stencilBuffer:false};
  const mk=(fs,uniforms,defines,opt)=>new THREE.ShaderMaterial(Object.assign({vertexShader:VS,fragmentShader:fs,uniforms,defines:defines||{},depthTest:false,depthWrite:false,toneMapped:false,fog:false},opt||{}));
  const quad=new THREE.FullScreenQuad(null);
  // csempézhető zaj a ködhöz és a hőlebegéshez
  const NOISE=(function(){ const S=128, d=new Uint8Array(S*S*4), g=[8,16,32].map(p=>{ const a=new Float32Array(p*p*2); for(let i=0;i<a.length;i++) a[i]=Math.random(); return {p,a}; });
    for(let y=0;y<S;y++) for(let x=0;x<S;x++) for(let ch=0;ch<2;ch++){ let v=0, w=0.55; for(const o of g){ const fx=x/S*o.p, fy=y/S*o.p, xi=fx|0, yi=fy|0; let tx=fx-xi, ty=fy-yi; tx=tx*tx*(3-2*tx); ty=ty*ty*(3-2*ty);
        const at=(i,j)=>o.a[(((j%o.p)*o.p)+(i%o.p))*2+ch]; v+=w*(at(xi,yi)*(1-tx)*(1-ty)+at(xi+1,yi)*tx*(1-ty)+at(xi,yi+1)*(1-tx)*ty+at(xi+1,yi+1)*tx*ty); w*=0.5; }
      const k=(y*S+x)*4; d[k+ch]=Math.round(clamp((v/0.9625-0.5)*1.5+0.5,0,1)*255); d[k+3]=255; }
    const t=new THREE.DataTexture(d,S,S,THREE.RGBAFormat); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.minFilter=t.magFilter=LF; t.needsUpdate=true; return t; })();
  const DEPTH='uniform sampler2D tDepth; uniform float uNear,uFar; float viewZ(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }\n';   // pozitív távolság a kamera síkjától
  const IGN='float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }\n';
  const cam={ uNear:{value:0.05}, uFar:{value:400}, uTan:{value:new THREE.Vector2()} };

  // --- AO: spirál-mintás, távolság-korlátos kontakt-árnyék (R: takarás, G: mélység a szélérzékeny elmosáshoz) ---
  const aoMat=mk(DEPTH+IGN+'uniform vec2 uTan,uTexel; varying vec2 vUv;'+
    'vec3 vp(vec2 uv){ uv=(floor(uv/uTexel)+0.5)*uTexel; float z=viewZ(texture2D(tDepth,uv).r); return vec3((uv*2.0-1.0)*uTan*z,-z); }'+
    'void main(){ vec2 c0=vUv+0.25*uTexel; vec3 P=vp(c0); if(-P.z>70.0||-P.z<0.9){ gl_FragColor=vec4(1.0,-P.z,0.0,1.0); return; }'+
    ' vec3 l=P-vp(c0-vec2(uTexel.x,0.0)), r=vp(c0+vec2(uTexel.x,0.0))-P, d=P-vp(c0-vec2(0.0,uTexel.y)), u=vp(c0+vec2(0.0,uTexel.y))-P;'+
    ' vec3 dx=abs(l.z)<abs(r.z)?l:r, dy=abs(d.z)<abs(u.z)?d:u; vec3 N=normalize(cross(dx,dy));'+
    ' float R=0.75, pr=clamp(R/(uTan.y*2.0*-P.z),0.004,0.16); vec2 g=mod(floor(gl_FragCoord.xy),4.0); float a0=(g.x*4.0+mod(g.y*7.0+g.x*2.0,16.0)*1.0)/16.0*6.2832, s=0.0;'+   // 4x4-es ismétlődő minta: a 4x4-es elmosás maradék nélkül kioltja
    ' for(int i=0;i<9;i++){ float f=(float(i)+0.5)/9.0, a=a0+float(i)*2.39996; vec2 o=vec2(cos(a),sin(a))*pr*sqrt(f); o.x*=uTan.y/uTan.x;'+
    '  vec3 v=vp(c0+o)-P; float d2=dot(v,v); s+=max(dot(v,N)-0.018*-P.z*0.12-0.012,0.0)/(d2+0.03)*smoothstep(R*R*1.8,0.0,d2); }'+
    ' float ao=clamp(1.0-s*0.30,0.0,1.0); gl_FragColor=vec4(mix(ao,1.0,smoothstep(35.0,70.0,-P.z)),-P.z,0.0,1.0); }',
    {tDepth:{value:null},uTexel:{value:new THREE.Vector2()},uNear:cam.uNear,uFar:cam.uFar,uTan:cam.uTan});

  // 4x4-es, mélység-érzékeny elmosás (a mintázat periódusa)
  const aoBlurMat=mk('uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv; void main(){ vec2 c=texture2D(tSrc,vUv).rg; float a=0.0,w=0.0;'+
    'for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec2 s=texture2D(tSrc,vUv+(vec2(float(x),float(y))-1.5)*uTexel).rg; float k=0.02+exp(-abs(s.y-c.y)*2.0/(0.3+c.y*0.05)); a+=s.x*k; w+=k; } gl_FragColor=vec4(a/w,c.y,0.0,1.0); }',
    {tSrc:{value:null},uTexel:{value:new THREE.Vector2()}});

  // --- HOLD-SUGARAK: a szabad égbolt fénye a hold képernyő-pozíciója felé elmosva ---
  const raysMat=mk('uniform sampler2D tDepth; uniform vec2 uMoon; uniform float uAspect; varying vec2 vUv;'+IGN+
    'float sky(vec2 u){ if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0) return 0.0; vec2 q=(u-uMoon)*vec2(uAspect,1.0); return step(0.99999,texture2D(tDepth,u).r)*exp(-dot(q,q)*9.0); }'+
    'void main(){ vec2 d=(uMoon-vUv)/26.0; vec2 q=vUv+d*ign(gl_FragCoord.xy); float s=0.0, w=1.0; for(int i=0;i<26;i++){ s+=sky(q)*w; q+=d; w*=0.965; } gl_FragColor=vec4(vec3(s/17.0),1.0); }',
    {tDepth:{value:null},uMoon:{value:new THREE.Vector2()},uAspect:{value:1}});

  // --- BLOOM: 13 mintás lefelé, 9 mintás sátor-szűrő felfelé (Jimenez); az első lépés küszöböl és elfojtja a magányos "szentjánosbogár" pixeleket ---
  const dnMat=mk('uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst,uThr; varying vec2 vUv;'+
    'vec3 s(float x,float y){ vec3 c=min(texture2D(tSrc,vUv+vec2(x,y)*uTexel).rgb,vec3(24.0)); return max(c,vec3(0.0)); }'+
    'vec3 k(vec3 c){ if(uFirst<0.5) return c; float b=max(c.r,max(c.g,c.b)), q=clamp(b-uThr+0.35,0.0,0.7); q=q*q/1.4; return c*max(q,b-uThr)/max(b,1e-4); }'+
    'float w(vec3 c){ return uFirst<0.5?1.0:1.0/(1.0+max(c.r,max(c.g,c.b))); }'+
    'void main(){ vec3 a=s(-2.,2.),b=s(0.,2.),c=s(2.,2.),d=s(-2.,0.),e=s(0.,0.),f=s(2.,0.),g=s(-2.,-2.),h=s(0.,-2.),i=s(2.,-2.),j=s(-1.,1.),l=s(1.,1.),m=s(-1.,-1.),n=s(1.,-1.);'+
    ' vec3 q0=(j+l+m+n)*0.25,q1=(a+b+d+e)*0.25,q2=(b+c+e+f)*0.25,q3=(d+e+g+h)*0.25,q4=(e+f+h+i)*0.25;'+
    ' float w0=w(q0)*0.5,w1=w(q1)*0.125,w2=w(q2)*0.125,w3=w(q3)*0.125,w4=w(q4)*0.125;'+
    ' vec3 o=(k(q0)*w0+k(q1)*w1+k(q2)*w2+k(q3)*w3+k(q4)*w4)/(w0+w1+w2+w3+w4); if(!(o.r+o.g+o.b<1e5)) o=vec3(0.0); gl_FragColor=vec4(o,1.0); }',
    {tSrc:{value:null},uTexel:{value:new THREE.Vector2()},uFirst:{value:0},uThr:{value:0.85}});
  const upMat=mk('uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uK; varying vec2 vUv; vec3 s(float x,float y){ return texture2D(tSrc,vUv+vec2(x,y)*uTexel).rgb; }'+
    'void main(){ vec3 c=s(0.,0.)*4.0+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.0+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.); gl_FragColor=vec4(c/16.0*uK,1.0); }',
    {tSrc:{value:null},uTexel:{value:new THREE.Vector2()},uK:{value:1}},{},{transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendEquation:THREE.AddEquation});

  // --- ÖSSZERAKÁS ---
  const cu={ tScene:{value:null}, tDepth:{value:null}, tBloom:{value:null}, tRays:{value:null}, tAO:{value:null}, tNoise:{value:NOISE},
    uNear:cam.uNear, uFar:cam.uFar, uTan:cam.uTan, uCamM:{value:new THREE.Matrix4()}, uCamP:{value:new THREE.Vector3()}, uMoonD:{value:MOON_DIR.clone()},
    uTime:{value:0}, uBloom:{value:0.1}, uRays:{value:0}, uFog:{value:1}, uAspect:{value:1}, uAOT:{value:new THREE.Vector2()},
    uLitN:{value:0}, uLitP:{value:LIT.pos}, uLitC:{value:LIT.col}, uShockN:{value:0}, uShock:{value:FXD.shockU}, uHeatN:{value:0}, uHeat:{value:FXD.heatU}, uPunch:{value:0},
    uHurt:{value:0}, uFocus:{value:0}, uTint:{value:FXS.tint}, uTintK:{value:0}, uLowHp:{value:0} };
  const compFS=DEPTH+IGN+TONE_GLSL+[
    '','uniform sampler2D tScene,tBloom,tRays,tAO,tNoise; uniform mat4 uCamM; uniform vec3 uCamP,uMoonD,uTint; uniform vec2 uTan,uAOT;',
    'uniform float uTime,uBloom,uRays,uFog,uAspect,uPunch,uHurt,uFocus,uTintK,uLowHp; uniform int uLitN,uShockN,uHeatN;',
    'uniform vec4 uLitP[LIT_MAX]; uniform vec3 uLitC[LIT_MAX]; uniform vec4 uShock[SHOCK_MAX]; uniform vec4 uHeat[HEAT_MAX]; varying vec2 vUv;',
    'float gh(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }',
    'vec3 wpos(vec2 uv,float z){ return uCamP+mat3(uCamM)*vec3((uv*2.0-1.0)*uTan*z,-z); }',
    'void main(){',
    '  vec2 c=vUv-0.5; float r2=dot(c,c); vec2 uv=vUv, asp=vec2(uAspect,1.0); float rim=0.0;',
    '  for(int i=0;i<SHOCK_MAX;i++){ if(i>=uShockN) break; vec4 s=uShock[i]; vec2 q=(vUv-s.xy)*asp; float d=length(q)+1e-4, w=max(s.z*0.22,0.012), k=(d-s.z)/w; float g=exp(-k*k)*s.w;',   // lencse-gyűrű: a front mögött összehúz, előtte kitol
    '    uv-=q/d/asp*g*k*min(0.045,s.z*0.16+0.004); rim+=g*exp(-k*k*3.0); }',
    '  for(int i=0;i<HEAT_MAX;i++){ if(i>=uHeatN) break; vec4 h=uHeat[i]; vec2 q=(vUv-h.xy)*asp/vec2(h.z,h.z*1.7); float g=smoothstep(1.0,0.15,length(q))*h.w;',
    '    if(g>0.001){ vec2 n=texture2D(tNoise,vUv*asp*vec2(2.6,1.7)-vec2(0.0,uTime*0.62)).rg-0.5; uv+=n*g*0.011; } }',
    '  if(viewZ(texture2D(tDepth,vUv).r)<1.7||viewZ(texture2D(tDepth,uv).r)<1.7) uv=vUv;',   // az íj és a kéz nem hajlik el a hőtől / lökéshullámtól
    '  float ca=(0.0007+uHurt*0.0075+uFocus*0.0009+uPunch*0.010)*r2*3.0;',                       // kromatikus szél: a kép peremén, sebzéskor / ütéskor erősebb
    '  vec3 col=vec3(texture2D(tScene,uv+c*ca).r, texture2D(tScene,uv).g, texture2D(tScene,uv-c*ca).b);',
    '  if(uPunch>0.01){ vec3 z=vec3(0.0); float j=ign(gl_FragCoord.xy); for(int i=0;i<6;i++) z+=min(texture2D(tScene,uv-c*(float(i)+j)/6.0*uPunch*0.16).rgb,vec3(8.0)); col=mix(col,z/6.0,smoothstep(0.02,0.22,r2)); }',
    '  float dz=texture2D(tDepth,uv).r, z=viewZ(dz); bool sky=dz>0.99999; vec3 P=wpos(uv,z), ray=P-uCamP; float T=length(ray); ray/=T; float dith=ign(gl_FragCoord.xy+fract(uTime)*37.0);',
    '#ifdef USE_AO_PASS',
    '  if(!sky){ float a=0.0,w=1e-4; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-0.5:0.5,(i==0||i==2)?-0.5:0.5); vec2 s=texture2D(tAO,uv+o*uAOT).rg; float k=exp(-abs(s.y-z)*2.2/(0.4+z*0.06)); a+=s.x*k; w+=k; }',
    '    float ao=w>0.01?a/w:1.0; float l=max(col.r,max(col.g,col.b)); col*=mix(vec3(ao*ao*0.55+ao*0.45)*vec3(1.0,1.0,1.0)+(1.0-ao)*vec3(0.02,0.05,0.10),vec3(1.0),smoothstep(0.7,1.6,l)); }',
    '#endif',
    // halasztott fények: diffúz (fél-Lambert, a felület színét a képből becsülve) + térfogati derengés (1/d² zárt integrálja a látósugár mentén)
    '  vec3 lit=vec3(0.0), vol=vec3(0.0); if(uLitN>0){ vec3 N=vec3(0.0,1.0,0.0); float cf=0.0; float zn=viewZ(texture2D(tDepth,vUv).r); vec3 Pn=wpos(vUv,zn), gx=dFdx(Pn), gy=dFdy(Pn); if(!sky){ cf=smoothstep(0.10,0.03,fwidth(zn)/zn); vec3 cr=cross(gx,gy); float cl=length(cr); N=cl>1e-9?cr/cl:N; }',
    '    float Tv=sky?120.0:T; for(int i=0;i<LIT_MAX;i++){ if(i>=uLitN) break; vec4 lp=uLitP[i]; vec3 L=lp.xyz-P; float d2=dot(L,L), R2=lp.w*lp.w;',
    '      if(!sky&&d2<R2){ float a=1.0-d2/R2; a=a*a/(1.0+d2*0.22); float nl=dot(N,L)/sqrt(d2+1e-4)*0.5+0.5; lit+=uLitC[i]*a*mix(0.42,nl*nl*0.9+0.1,cf); }',
    '      vec3 q=uCamP-lp.xyz; float b=dot(ray,q), h2=max(dot(q,q)-b*b,0.0); if(h2<R2){ float s=1.0/sqrt(h2+0.35), f=1.0-h2/R2; vol+=uLitC[i]*s*(atan((Tv+b)*s)-atan(b*s))*f*f; } }',
    '    lit*=mix(0.30,1.0,smoothstep(0.6,2.5,z))/(1.0+max(lit.r,max(lit.g,lit.b))*0.30);\n'+
    '    float l=dot(col,vec3(0.2126,0.7152,0.0722)); col+=col/(l+0.055)*0.30*lit*smoothstep(3.0,0.6,l)+lit*0.010; }',
    // talajköd: rövid sugár-menetelés a talaj fölötti rétegben, sodródó zajjal; a hold felé nézve világosabb
    '  { float H=3.6, y0=uCamP.y, dy=ray.y, t0=0.0, t1=sky?75.0:min(T,75.0); if(abs(dy)>1e-4){ float a=(H-y0)/dy, b=(-0.2-y0)/dy; t0=max(t0,min(a,b)); t1=min(t1,max(a,b)); } else if(y0>H) t1=0.0;',
    '    if(t1>t0){ float st=(t1-t0)/float(FOG_STEPS), dens=0.0; for(int i=0;i<FOG_STEPS;i++){ float t=t0+(float(i)+dith)*st; vec3 p=uCamP+ray*t; float h=clamp(1.0-p.y/H,0.0,1.0);',
    '        float n=texture2D(tNoise,p.xz*0.018+vec2(uTime*0.006,uTime*0.0035)).r*0.65+texture2D(tNoise,p.zx*0.055-vec2(uTime*0.011,0.0)).g*0.35; dens+=h*h*smoothstep(0.30,0.85,n)*smoothstep(1.5,9.0,t); }',
    '      float f=1.0-exp(-dens*st*0.050*uFog); float ph=pow(max(dot(ray,uMoonD),0.0),6.0); col=mix(col,vec3(0.050,0.088,0.150)*(1.0+ph*2.2)+lit*0.05,f*0.85); } }',
    '  vol/=1.0+max(vol.r,max(vol.g,vol.b))*0.055; col+=vol*0.011;',
    '  if(uRays>0.001) col+=vec3(0.34,0.50,0.86)*texture2D(tRays,uv).r*uRays;',
    '  col+=texture2D(tBloom,uv).rgb*uBloom; col+=col*rim*0.55+rim*vec3(0.010,0.014,0.020);',
    '  col=mix(col, col*(0.42+uTint*0.85)+uTint*0.006, uTintK);',                                  // VIHAR / elem-villanás színezés (tónusgörbe ELŐTT: nem ég ki)
    '  col=gameTone(col);',
    '  float l=dot(col,vec3(0.2126,0.7152,0.0722));',
    '  col*=mix(vec3(0.90,0.98,1.12), vec3(1.07,1.01,0.93), smoothstep(0.02,0.55,l));',   // split-tone: hideg árnyék, meleg csúcsfény
    '  col=mix(col, vec3(l)*vec3(1.25,0.55,0.50), uLowHp*0.35*smoothstep(0.08,0.4,r2));',   // alacsony élet: a perem vörösesre fakul
    '  col*=1.0-smoothstep(0.10,0.62,r2)*(0.42+uFocus*0.30);',                            // vignetta (célzáskor szűkül)
    '  col=mix(col*12.92, 1.055*pow(max(col,vec3(0.0)),vec3(1.0/2.4))-0.055, step(0.0031308,col));',
    '  col+=(gh(vUv*vec2(1920.0,1080.0)+fract(uTime)*71.0)-0.5)*0.018;',                   // filmzaj (a sávosodást is feltöri)
    '  gl_FragColor=vec4(col,1.0); }'].join('\n');
  const compMat=mk(compFS,cu,{LIT_MAX,SHOCK_MAX,HEAT_MAX,FOG_STEPS:6},{extensions:{derivatives:true}});
  // 5) FELNAGYÍTÓ: ha a dinamikus felbontás miatt a kép kisebb a vászonnál, éles köbös szűrő viszi fel (a böngésző saját nagyítása elmosná). 9 olvasás + a 4 legközelebbi képpont közé szorítás: nincs fénykör az élek körül
  const finMat=mk(['uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv; vec3 T(float x,float y){ return texture2D(tSrc,vec2(x,y)).rgb; }',
    'void main(){ vec2 p=vUv/uTexel-0.5, i=floor(p), f=p-i, f2=f*f, f3=f2*f, w0=2.0*f2-f-f3, w3=f3-f2, w=1.0+f-f2;',
    '  vec2 b=(i+0.5)*uTexel, n=b+uTexel, a=b-uTexel, d=n+uTexel, m=b+uTexel*(f+f2-f3)/w;',
    '  vec3 c=(T(a.x,a.y)*w0.x+T(m.x,a.y)*w.x+T(d.x,a.y)*w3.x)*w0.y+(T(a.x,m.y)*w0.x+T(m.x,m.y)*w.x+T(d.x,m.y)*w3.x)*w.y+(T(a.x,d.y)*w0.x+T(m.x,d.y)*w.x+T(d.x,d.y)*w3.x)*w3.y;',
    '  vec3 q0=T(b.x,b.y), q1=T(n.x,b.y), q2=T(b.x,n.y), q3=T(n.x,n.y), lo=min(min(q0,q1),min(q2,q3)), hi=max(max(q0,q1),max(q2,q3)), r=(hi-lo)*0.1;',
    '  gl_FragColor=vec4(clamp(c,lo-r,hi+r),1.0); }'].join('\n'),{ tSrc:{value:null}, uTexel:{value:new THREE.Vector2()} });

  // --- célok ---
  const LEVELS=6, mips=[]; let sceneRT=null, aoRT=null, raysRT=null, hq=true, W=0, H=0;
  for(let i=0;i<LEVELS;i++) mips.push(new THREE.WebGLRenderTarget(4,4,rtOpt));
  raysRT=new THREE.WebGLRenderTarget(4,4,rtOpt); aoRT=new THREE.WebGLRenderTarget(4,4,rtOpt); const aoRT2=new THREE.WebGLRenderTarget(4,4,rtOpt);
  const outRT=new THREE.WebGLRenderTarget(4,4,Object.assign({},rtOpt,{type:THREE.UnsignedByteType})); outRT.texture.encoding=renderer.outputEncoding; let up=false, upWarm=false;   // azonos kimeneti kódolás a vászonnal: az összerakó pass ugyanazzal a shaderrel rajzol ide is
  function buildScene(){ if(sceneRT) sceneRT.dispose(); const o=Object.assign({},rtOpt,{depthBuffer:true});
    sceneRT=(hq && THREE.WebGLMultisampleRenderTarget) ? new THREE.WebGLMultisampleRenderTarget(W,H,o) : new THREE.WebGLRenderTarget(W,H,o); if(hq) sceneRT.samples=4;
    sceneRT.depthTexture=new THREE.DepthTexture(W,H,THREE.UnsignedIntType); }
  function setQuality(high){ if(hq===high && sceneRT) return; hq=high; compMat.defines.FOG_STEPS=high?6:4; if(high) compMat.defines.USE_AO_PASS=1; else delete compMat.defines.USE_AO_PASS; compMat.needsUpdate=true; if(W) buildScene(); }
  function setSize(w,h){ w=Math.max(8,w|0); h=Math.max(8,h|0); up=w<renderer.domElement.width-1; outRT.setSize(up?w:4,up?h:4); if(w===W && h===H && sceneRT) return; W=w; H=h; buildScene();
    aoRT.setSize(W>>1,H>>1); aoRT2.setSize(W>>1,H>>1); raysRT.setSize(W>>2,H>>2); for(let i=0;i<LEVELS;i++) mips[i].setSize(Math.max(2,W>>(i+1)),Math.max(2,H>>(i+1))); }
  function pass(mat,rt){ quad.material=mat; renderer.setRenderTarget(rt); quad.render(renderer); }
  const mv=new THREE.Vector3();
  function render(){
    renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene,camera);
    const auto=renderer.autoClear; renderer.autoClear=false; const dt=sceneRT.depthTexture, t=Math.tan(camera.fov*Math.PI/360); cam.uNear.value=camera.near; cam.uFar.value=camera.far; cam.uTan.value.set(t*camera.aspect,t);
    if(hq){ aoMat.uniforms.tDepth.value=dt; aoMat.uniforms.uTexel.value.set(1/W,1/H); pass(aoMat,aoRT); aoBlurMat.uniforms.tSrc.value=aoRT.texture; aoBlurMat.uniforms.uTexel.value.set(1/aoRT.width,1/aoRT.height); pass(aoBlurMat,aoRT2); cu.tAO.value=aoRT2.texture; cu.uAOT.value.set(1/aoRT.width,1/aoRT.height); }
    // hold a képernyőn: csak ha nagyjából arra nézünk
    mv.copy(MOON_DIR).transformDirection(camera.matrixWorldInverse); let rk=0;
    if(mv.z<-0.12){ const f=1/t, mx=0.5+0.5*mv.x*f/(-mv.z*camera.aspect), my=0.5+0.5*mv.y*f/-mv.z; rk=clamp(1.75-Math.max(Math.abs(mx-0.5),Math.abs(my-0.5))*1.55,0,1)*clamp((-mv.z-0.12)*3,0,1);
      if(rk>0.01){ raysMat.uniforms.tDepth.value=dt; raysMat.uniforms.uMoon.value.set(mx,my); raysMat.uniforms.uAspect.value=camera.aspect; pass(raysMat,raysRT); cu.tRays.value=raysRT.texture; } }
    // bloom: le, majd additívan vissza
    let src=sceneRT.texture, sw=W, sh=H; for(let i=0;i<LEVELS;i++){ const u=dnMat.uniforms; u.tSrc.value=src; u.uTexel.value.set(1/sw,1/sh); u.uFirst.value=i===0?1:0; pass(dnMat,mips[i]); src=mips[i].texture; sw=mips[i].width; sh=mips[i].height; }
    for(let i=LEVELS-1;i>0;i--){ const u=upMat.uniforms; u.tSrc.value=mips[i].texture; u.uTexel.value.set(1/mips[i].width,1/mips[i].height); u.uK.value=0.92; pass(upMat,mips[i-1]); }
    cu.tScene.value=sceneRT.texture; cu.tDepth.value=dt; cu.tBloom.value=mips[0].texture; cu.uCamM.value.copy(camera.matrixWorld); cu.uCamP.value.setFromMatrixPosition(camera.matrixWorld);
    cu.uTime.value=FXS.t%600; cu.uRays.value=rk*HDR_K.rays; cu.uBloom.value=HDR_K.bloom; cu.uFog.value=HDR_K.fog; cu.uAspect.value=camera.aspect;
    cu.uHurt.value=FXS.hurt; cu.uFocus.value=FXS.focus; cu.uTintK.value=FXS.tintK; cu.uLowHp.value=FXS.lowHp;
    cu.uLitN.value=LIT.upload(hq?LIT_MAX:7); FXD.upload(cu);
    const fu=finMat.uniforms; if(!upWarm){ upWarm=true; fu.tSrc.value=mips[0].texture; fu.uTexel.value.set(1/mips[0].width,1/mips[0].height); pass(finMat,null); }   // a bemelegítés alatt fordul le, ne az első felbontás-váltáskor
    pass(compMat,up?outRT:null); if(up){ fu.tSrc.value=outRT.texture; fu.uTexel.value.set(1/W,1/H); pass(finMat,null); }
    renderer.autoClear=auto;
  }
  // a menetek shadereinek fordítását indítja el (27-frame-warmup.js), és visszaadja az anyagaikat
  function compile(){ const L=[[raysMat,raysRT],[dnMat,mips[0]],[upMat,mips[0]],[finMat,null],[compMat,up?outRT:null]]; if(hq) L.push([aoMat,aoRT],[aoBlurMat,aoRT2]);
    for(const [mat,rt] of L){ quad.material=mat; renderer.setRenderTarget(rt); renderer.compile(quad._mesh,camera); } renderer.setRenderTarget(null); return L.map(l=>l[0]); }
  return { render, compile, setSize, setQuality, get target(){ return sceneRT; }, thr:dnMat.uniforms.uThr };
})() : null;
const HDR_K={ bloom:0.16, rays:0.34, fog:1 };   // hangoló-értékek (#dev: __MR.HDR_K)

// a HDR-lánc be-/kikapcsolása: a tónusgörbe helye (anyagonként <-> a lánc végén) is ezzel vált
function setHdr(on){ bloomOn=!!on && bloomAvail; HDR_U.value=bloomOn?1:0; renderer.toneMapping=bloomOn?THREE.NoToneMapping:THREE.CustomToneMapping; syncFogColor(); syncRenderSize(); }

// egyetlen belépési pont: a frame() és a warmup is ezt hívja
let _shadowT=0;
// TELJESÍTMÉNY: a világ-mátrixokat képkockánként EGYSZER frissítjük (renderFrame elején), nem minden render-passban újra
scene.autoUpdate=false;
function renderFrame(){
  if(skyGroup) skyGroup.position.copy(camera.position);   // az ég a kamerával utazik (nincs parallaxis)
  scene.updateMatrixWorld();
  // a mozgók árnyéka minden képkockán frissül, 100 Hz fölötti kijelzőn elég minden másodikon (12-render-cull.js)
  const now=performance.now(); if(now-_shadowT>=9){ _shadowT=now; renderer.shadowMap.needsUpdate=true; }
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); if(RCULL) RCULL.update();   // csak az megy a GPU-ra, ami a képen van (12-render-cull.js)
  if(!bloomOn){ renderer.render(scene, camera); return; }
  HDR.render();
}
