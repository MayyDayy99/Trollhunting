/* ===================== FÉNYSZÁMÍTÁS KÉPPONTONKÉNT: UGYANAZ A KÉP, FELE MUNKA =====================
   A three.js közös shader-darabjait cseréljük, ezért egyszerre hat minden megvilágított anyagra: talaj, fák, kövek, trollok, farkas.
     1. ÁRNYÉK: 16-17 egyenként kicsomagolt minta helyett a videókártya saját árnyék-mintavevője dolgozik (sampler2DShadow). Egy olvasása négy szomszédos pontot hasonlít össze és
        átlagol, így négy olvasás pontosan a legjobb fokozat eddigi 4x4-es, lágy szűrőjét adja, és ezt minden fokozat megkapja. Ehhez az árnyéktérkép valódi mélység-textúra (12-render-cull.js).
     2. Kimarad, ami itt mindig nulla: a fénypróba és a tükröződő környezet (a játékban egyik sincs).
     3. CSILLOGÁS: ugyanaz a GGX-képlet közös részekkel, a felezővektor kiszámítása nélkül; a pontfények csökkenése hatványozás nélkül (a kitevő a játékban mindig 2).
   WebGL1-en az árnyék a régi marad. A darabok szövegét a tests/light-shader.test.cjs futtatja és veti össze az eredeti képletekkel. */
/* KIAD: HW_SHADOW */
const HW_SHADOW=renderer.capabilities.isWebGL2;
(function(C){
  const sub=(k,a,b)=>{ const s=C[k].replace(a,()=>b); if(s===C[k]) logErr('fény-shader',new Error(k+': nincs meg a cserélendő rész')); C[k]=s; };
  if(HW_SHADOW){
    sub('shadowmap_pars_fragment','uniform sampler2D directionalShadowMap[','uniform highp sampler2DShadow directionalShadowMap[');
    sub('shadowmap_pars_fragment','float getShadow( sampler2D shadowMap,',`float getShadow( highp sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		vec3 c = shadowCoord.xyz / shadowCoord.w; float z = c.z + shadowBias, sx = shadowMapSize.x, sy = shadowMapSize.y;
		if ( abs( c.x - 0.5 ) > 0.5 || abs( c.y - 0.5 ) > 0.5 || z > 1.0 ) return 1.0;
		float ux = c.x * sx + 0.5, uy = c.y * sy + 0.5, fx = fract( ux ), fy = fract( uy ), ax = 2.0 - fx, ay = 2.0 - fy, bx = 1.0 + fx, by = 1.0 + fy;
		float x0 = ( ux - fx - 1.5 + 1.0 / ax ) / sx, x1 = ( ux - fx + 0.5 + fx / bx ) / sx, y0 = ( uy - fy - 1.5 + 1.0 / ay ) / sy, y1 = ( uy - fy + 0.5 + fy / by ) / sy;
		return ( ay * ( ax * textureLod( shadowMap, vec3( x0, y0, z ), 0.0 ) + bx * textureLod( shadowMap, vec3( x1, y0, z ), 0.0 ) ) + by * ( ax * textureLod( shadowMap, vec3( x0, y1, z ), 0.0 ) + bx * textureLod( shadowMap, vec3( x1, y1, z ), 0.0 ) ) ) / 9.0;
	}
	float getShadow( sampler2D shadowMap,`); }
  sub('lights_fragment_begin','irradiance += getLightProbeIrradiance( lightProbe, geometry );','');
  sub('lights_physical_pars_fragment',/#define RE_IndirectSpecular\s+RE_IndirectSpecular_Physical/,'#ifdef USE_ENVMAP\n#define RE_IndirectSpecular RE_IndirectSpecular_Physical\n#endif');
  // |n|=|l|=|v|=1, ezért a felezővektorral vett szorzatok n·l, n·v és l·v-ből is megvannak; a GGX, a Smith- és a Schlick-tag egyetlen osztással áll össze
  sub('lights_physical_pars_fragment',/reflectedLight\.directSpecular \+= \( 1\.0 - clearcoatDHR \) \* irradiance \* BRDF_Specular_GGX\( directLight, geometry\.viewDir, geometry\.normal,[^;]*;/,`
		float nl = dot( geometry.normal, directLight.direction ), nv = dot( geometry.normal, geometry.viewDir ), lv = dot( directLight.direction, geometry.viewDir ), rough = material.specularRoughness;
		float s = max( 2.0 + 2.0 * lv, 0.0001 ), t = max( nl + nv, 0.0 ), a2 = rough * rough * rough * rough, q = t * t * ( a2 - 1.0 ) + s, cv = saturate( nv );
		float g = max( dotNL * sqrt( a2 + ( 1.0 - a2 ) * cv * cv ) + cv * sqrt( a2 + ( 1.0 - a2 ) * dotNL * dotNL ), EPSILON ), lh = 0.5 * sqrt( s ), fr = exp2( ( -5.55473 * lh - 6.98316 ) * lh );
		float dg = 0.5 * RECIPROCAL_PI * a2 * s * s / ( q * q * g );
		reflectedLight.directSpecular += ( 1.0 - clearcoatDHR ) * irradiance * dg * ( material.specularColor * ( 1.0 - fr ) + fr );`);
  sub('bsdfs','return pow( saturate( -lightDistance / cutoffDistance + 1.0 ), decayExponent );','float k = saturate( 1.0 - lightDistance / cutoffDistance ); return k * k;');
})(THREE.ShaderChunk);
