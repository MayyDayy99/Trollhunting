/* ===================== KEZEK AZ ÍJON (első személy) =====================
   Ugyanabból a csontozott kéz-modellből készül, mint a varázsló kéz (left_hand.glb): a BAL kéz a markolatot fogja, a JOBB kéz hozza fel a nyilat,
   három ujjal a húrba akaszkodik, és azzal együtt húz hátra. Ugyanez a jobb kéz simogatja a farkast is (place): lapos, laza tenyérrel végigsimít
   a feje búbján, hátra a tarkójáig. Itt minden az ARMS csoport tükörképében van (13-bow.js): a húzó kéz a modell maga, balról jön; a képen jobbról.
   A tartások állandók, ezért betöltéskor egyszer kiszámoljuk a csontozott háló alakját, és sima hálóként rajzoljuk: nincs új shader,
   és nincs képkockánkénti csontszámítás. Kéz-tér: ujjak -z, hüvelyk +y, tenyér +x felé, az alkar +z irányban fut hátra. */
/* KIAD: BOWHANDS */
const BOWHANDS=(function(){
  const url=window.GAME_ASSETS && window.GAME_ASSETS.leftHand, FINGERS=['Index','Middle','Ring','Pinky'];
  const mat=std({color:0xffffff, vertexColors:true, roughness:0.72});
  const grip=new THREE.Group(), pull=new THREE.Group(), pat=new THREE.Group(); grip.visible=false; pull.visible=false; pat.visible=false; bow.add(grip); ARMS.add(pull,pat);
  const _q=new THREE.Quaternion(), _p=new THREE.Quaternion(), _y=new THREE.Vector3(), _d=new THREE.Vector3(), HOOK=new THREE.Vector3(0.022,0.0235,-0.150);   // HOOK: a húr helye a behajlított ujjak között (kéz-térben)
  function aim(rig, b, x, y, z){ rig.updateMatrixWorld(true); b.parent.getWorldQuaternion(_p); _d.set(x,y,z).normalize().applyQuaternion(_p.invert());   // a csont hossztengelye (+y) a megadott kéz-térbeli irányba áll
    _y.set(0,1,0).applyQuaternion(b.quaternion); b.quaternion.premultiply(_q.setFromUnitVectors(_y,_d)); }
  const POSES={
    // markolás: az ujjak a markolat túlsó oldalán körbeérnek, a hüvelyk az innenső oldalon zárja a fogást
    grip(rig,B){ FINGERS.forEach((f,i)=>{ const k=i*0.05; aim(rig,B[f+'1'],0.62-k*0.4,-0.10-k,-0.78); aim(rig,B[f+'2'],0.98,-0.10-k*0.5,0.22); aim(rig,B[f+'3'],0.10,-0.06,0.99); });
      aim(rig,B.Thumb1,0.42,0.40,-0.80); aim(rig,B.Thumb2,0.88,-0.05,-0.42); aim(rig,B.Thumb3,0.72,-0.22,-0.66); },
    // húrfogás: három ujj a húr elé akad (a mutatóujj a nyíl fölött, kettő alatta), a kisujj a tenyérbe simul, a hüvelyk lazán a tenyér előtt
    hook(rig,B){ FINGERS.forEach((f,i)=>{ if(i===3){ aim(rig,B[f+'1'],0.72,-0.22,-0.66); aim(rig,B[f+'2'],0.80,0,0.60); aim(rig,B[f+'3'],-0.15,0,0.99); return; }
        const s=[0.13,0,-0.06][i]; aim(rig,B[f+'1'],0.30,s,-0.95); aim(rig,B[f+'2'],0.97,s*0.4,-0.10); aim(rig,B[f+'3'],0.42,0,0.90); });
      aim(rig,B.Thumb1,0.34,0.46,-0.82); aim(rig,B.Thumb2,0.36,-0.12,-0.92); aim(rig,B.Thumb3,0.24,-0.34,-0.91);
      rig.updateMatrixWorld(true); const a=new THREE.Vector3(), b=new THREE.Vector3(); HOOK.set(0,0,0);
      for(const f of ['Index','Middle','Ring']){ B[f+'2'].getWorldPosition(a); B[f+'3'].getWorldPosition(b); HOOK.add(a.add(b).multiplyScalar(0.5)); } HOOK.multiplyScalar(1/3); HOOK.x+=0.001; HOOK.z+=0.0115;   // ujjbegy-vastagság: a húr az ujjak belső oldalán fekszik
      B.Index2.getWorldPosition(a); B.Middle2.getWorldPosition(b); HOOK.y=(a.y+b.y)/2; },   // a nyíl vége a mutató- és a középső ujj között
    // simogatás: lapos tenyér, az ujjak enyhén szétnyílva a fej ívére hajlanak
    pat(rig,B){ FINGERS.forEach((f,i)=>{ const s=[0.13,0.03,-0.07,-0.19][i]; aim(rig,B[f+'1'],0.12,s,-0.98); aim(rig,B[f+'2'],0.36,s*0.7,-0.92); aim(rig,B[f+'3'],0.55,s*0.5,-0.83); });
      aim(rig,B.Thumb1,0.22,0.70,-0.68); aim(rig,B.Thumb2,0.30,0.42,-0.86); aim(rig,B.Thumb3,0.38,0.24,-0.89); } };
  function bake(rig, pose){   // csontozott háló -> sima geometria az adott tartásban
    const B={}, keep=[]; let skin=null; rig.traverse(o=>{ if(o.isBone){ B[o.name]=o; keep.push([o,o.quaternion.clone()]); } if(o.isSkinnedMesh && !/rune/i.test(o.name)) skin=o; });
    POSES[pose](rig,B); rig.updateMatrixWorld(true); skin.skeleton.update();
    const G=skin.geometry.attributes, n=G.position.count, P=new Float32Array(n*3), N=new Float32Array(n*3), C=new Float32Array(n*3), c=G.color, div=c && c.normalized?(c.array instanceof Uint16Array?65535:255):1;
    const M=skin.skeleton.bones.map((b,i)=>new THREE.Matrix4().multiplyMatrices(b.matrixWorld,skin.skeleton.boneInverses[i]).multiply(skin.bindMatrix)), m=new THREE.Matrix4(), v=new THREE.Vector3(), nm=new THREE.Matrix3(), get=['getX','getY','getZ','getW'];
    for(let i=0;i<n;i++){ const e=m.elements; e.fill(0); for(const g of get){ const w=G.skinWeight[g](i); if(!w) continue; const s=M[G.skinIndex[g](i)].elements; for(let j=0;j<16;j++) e[j]+=s[j]*w; }
      v.fromBufferAttribute(G.position,i).applyMatrix4(m).toArray(P,i*3); nm.setFromMatrix4(m); v.fromBufferAttribute(G.normal,i).applyMatrix3(nm).normalize().toArray(N,i*3);
      if(c){ C[i*3]=c.getX(i)/div; C[i*3+1]=c.getY(i)/div; C[i*3+2]=c.getZ(i)/div; } else C.fill(1,i*3,i*3+3); }
    const out=new THREE.BufferGeometry(); out.setAttribute('position',new THREE.BufferAttribute(P,3)); out.setAttribute('normal',new THREE.BufferAttribute(N,3)); out.setAttribute('color',new THREE.BufferAttribute(C,3)); if(skin.geometry.index) out.setIndex(skin.geometry.index.clone());
    for(const [o,q] of keep) o.quaternion.copy(q); rig.updateMatrixWorld(true); return out;
  }
  // ruhaujj: a karvédő végétől a kép széléig (sötét mohazöld vászon, redőkkel, szegett széllel)
  function sleeve(){ const g=new THREE.LatheGeometry([[0.030,0.170],[0.041,0.174],[0.047,0.184],[0.044,0.198],[0.048,0.24],[0.046,0.29],[0.053,0.36],[0.056,0.46],[0.062,0.62]].map(p=>new THREE.Vector2(p[0],p[1])),18);
    g.rotateX(Math.PI/2); g.deleteAttribute('uv'); g.computeVertexNormals();
    return vcolAttr(g,(x,y,z)=>{ const hem=z<0.192, k=hem?0.55:0.80+0.20*Math.sin(z*70+Math.atan2(y,x)*3); return hem?[0.105*k*1.6,0.066*k*1.6,0.030*k*1.6]:[0.046*k,0.082*k,0.050*k]; }); }
  function add(host, geo){ for(const g of [geo, sleeve()]){ const m=new THREE.Mesh(g,mat); m.frustumCulled=false; m.castShadow=false; m.receiveShadow=true; host.add(m); } }
  const S=1/0.9; grip.scale.setScalar(S); grip.position.set(-0.036*S,-0.018,0.080*S);   // a tenyér a markolathoz simul
  const _t=new THREE.Vector3(), _x=new THREE.Vector3(), _z=new THREE.Vector3(), _m=new THREE.Matrix4(), ELBOW0=new THREE.Vector3(-0.12,-0.44,-0.14), ELBOW1=new THREE.Vector3(0.02,-0.36,0.24); let rel=1;
  const ready=(!url || !THREE.GLTFLoader) ? Promise.resolve() : new Promise(res=>{ new THREE.GLTFLoader().load(url, gltf=>{ try{ add(grip,bake(gltf.scene,'grip')); add(pull,bake(gltf.scene,'hook')); add(pat,bake(gltf.scene,'pat')); pat.children[1].scale.set(0.86,0.86,1.9); pat.children[1].position.z=-0.153; grip.visible=true; }catch(e){ logErr('íjas kezek',e); } res(); }, undefined, e=>{ logErr('íjas kezek',e); res(); }); });
  /* a húzó kéz: a nyíl végével együtt jön fel, a húrral hátramegy; elengedéskor továbblendül hátra és kicsúszik a képből. Az íj végleges állása UTÁN hívandó. */
  function update(dt, holding, k, busy){
    if(holding){ rel=0; bow.updateMatrix(); if(drawNockIn<1) _t.set(0,0,0.775).applyEuler(nockArrow.rotation).add(nockArrow.position); else _t.copy(nock.position); _t.applyMatrix4(bow.matrix); }
    else rel=Math.min(1,rel+dt*5.5);
    pull.visible=grip.visible && rel<1 && !busy && !PAT.at; if(!pull.visible) return;
    _z.copy(ELBOW0).lerp(ELBOW1,k).sub(_t).normalize(); _y.setFromMatrixColumn(bow.matrix,1); _x.crossVectors(_y,_z).normalize(); _y.crossVectors(_z,_x);   // az alkar a könyök felé néz, a hüvelyk a húr mentén felfelé
    pull.quaternion.setFromRotationMatrix(_m.makeBasis(_x,_y,_z));
    pull.position.copy(HOOK).applyQuaternion(pull.quaternion).negate().add(_t); pull.position.x+=rel*0.05; pull.position.y-=rel*rel*0.42; pull.position.z+=rel*0.20;
  }
  /* a simogató kéz: oldalról, a fej fölött keresztben fekszik fel (a pofa látszik), és a homloktól a tarkóig simít; visszafelé kissé megemelkedik.
     PAT.at: a fej búbja a világban (null: nincs simogatás). A kamera végleges állása UTÁN hívandó. */
  const PAT={at:null,k:0,t:0}, _P=new THREE.Vector3(), _F=new THREE.Vector3(), PALM=new THREE.Vector3(0.030,0,-0.070), ELBOW=new THREE.Vector3(-0.52,-0.42,-0.50), ease=x=>{ x=clamp(x,0,1); return x*x*(3-2*x); };
  function place(dt){ const on=!!PAT.at; PAT.k+=((on?1:0)-PAT.k)*(1-Math.exp(-dt*(on?6:9))); pat.visible=grip.visible && PAT.k>0.02; if(!pat.visible){ if(!on) PAT.k=PAT.t=0; return; }
    PAT.t+=dt; if(on) _P.copy(PAT.at); camera.updateMatrixWorld(true); const c=(PAT.t*0.80)%1, down=c<0.64, u=down?ease(c/0.64):1-ease((c-0.64)/0.36), s=-0.045+0.145*u, up=(down?0:0.045*Math.sin(Math.PI*(c-0.64)/0.36))-1.6*s*s+(1-PAT.k)*0.22;
    _F.set(_P.x-camera.position.x,0,_P.z-camera.position.z).normalize(); _t.set(_P.x+_F.x*s,_P.y+up,_P.z+_F.z*s); _m.copy(ARMS.matrixWorld).invert(); _t.applyMatrix4(_m);   // a tenyér közepe az ARMS terében
    _y.set(0,1,0).transformDirection(_m); _z.copy(ELBOW).sub(_t).normalize(); _z.addScaledVector(_y,clamp(_z.dot(_y),-0.12,0.16)-_z.dot(_y)).normalize();   // az alkar közel vízszintes, és oldalt, lent fut ki a képből
    _x.copy(_y).negate().addScaledVector(_z,_y.dot(_z)).normalize(); _d.crossVectors(_z,_x);   // a tenyér (+x) lefelé néz
    pat.quaternion.setFromRotationMatrix(_m.makeBasis(_x,_d,_z)); pat.position.copy(PALM).applyQuaternion(pat.quaternion).negate().add(_t); pat.position.x-=(1-PAT.k)*0.30; }
  return { ready, update, place, grip, pull, pat, PAT, warm(){ pull.visible=pat.visible=true; }, reset(){ rel=1; pull.visible=pat.visible=false; PAT.at=null; PAT.k=0; } };
})();
