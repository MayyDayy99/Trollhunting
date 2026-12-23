# src/game — a játék magja (egy közös hatókör)

Az itteni `NN-név.js` fájlok **nem** önálló ES modulok. A build (`build/concat-modules.js`)
a fájlnév szerinti sorrendben egyetlen modullá fűzi őket (`virtual:game`), pontosan úgy,
ahogy régen egymás után álltak a `mohas-roham.html` nagy függvényében.

Szabályok:

- **Közös hatókör.** Minden fájl látja a többi fájl felső szintű `const`/`let`/`function`
  deklarációit. Nincs `import` / `export`.
- **A sorrend a fájlnév.** A felső szintű kód (jelenet-építés, `const` értékek) fentről lefelé
  fut le. Egy `const`-ot csak olyan fájl használhat *betöltéskor*, amelyik utána jön; függvény
  belsejében (futásidőben) bármelyik hivatkozhat bármelyikre.
- **Új fájl:** válassz olyan számot, hogy a helyére kerüljön (pl. `23-…` és `24-…` közé ne kelljen
  átszámozni: használd a következő szabad nevet a csoporton belül, vagy nevezd át a szomszédokat).
- A `src/trollgen/` ugyanígy működik (`virtual:trollgen`), `const global = window;` előtaggal.

A tesztek (`tests/source.cjs`) ugyanígy fűzik össze a fájlokat, így a szöveges jelölőkkel
kivágott kódrészek akkor is működnek, ha egy függvény fájlhatáron átnyúlik.

| Fájl | Tartalom |
| --- | --- |
| 00-core | alap konstansok, eszköz-felismerés, feliratok (HU/EN) |
| 01-settings-stats | mentett beállítások, futam-statisztika |
| 02-render-hdr | renderer, HDR képlánc (1 fölötti érték = ragyogás), éles felnagyító pass csökkentett belső felbontáshoz, `renderFrame`; az alacsony fokozat közvetlenül a képernyőre rajzol |
| 03-textures-lights-gfx | procedurális textúrák, fények, grafikai fokozatok, dinamikus felbontás (60 FPS-re szabályoz: `dynResTick`, `syncRenderSize`) |
| 04-materials, 05-model-kit | anyagok, modell-készlet (sziklák, fák, menhirek) |
| 06–11 | aréna, látványelemek, erdő, növényzet, égbolt, környezet |
| 07-level-plan | pályaterv (`LEVEL`): ösvények, patak, tájegységek, csapdák helye — a talaj, a fű, a díszlet és a troll-MI közös forrása |
| 11-level-props, 11-tactic-props, 11-water | a négy tájegység díszlete; a taktikai tárgyak modelljei és ütközői; vízesés, patak, tó |
| 07-troll-idol | generált glTF tereptárgy (kőtroll-bálvány) betöltése, `PROPS_READY` |
| 12-camera-collision | kamera, ütközés, hidak, fakunyhó, barlangok |
| 12-sweep | sepert (folytonos) ütközés nyílhoz, ellenséges lövedékhez, rálátáshoz: `flyShot`, `sightBlocked`; a testek itt a látható alakjukkal szerepelnek |
| 12-render-cull | kevesebb rajzolás, ugyanaz a kép (`RCULL`): csúcs-összevonás, egyszer elkészített álló árnyékok, a növényzet kiválogatása, a trollok távoli indexlistái |
| 12-world-batch | a kész statikus világ összevonása anyagonként + 24 m-es cellánként (draw-call) — utolsó világ-építő lépés, ezért fut a 12-camera-collision után |
| 13-bow, 13-hands, 14-arrows | íj nézet-modell, a két kéz az íjon, nyíl-pool |
| 15-fire-burst | Blender adat-atlasz betöltő (`loadDataAtlas`), flipbook-gyár (`makeFlipbook`: egy instanced háló + egy közös shader) és a négy Blender flipbook: tűz-robbanás (`FIREBURST`), talajon fekvő méregtócsa (`POISONPOOL`, talaj-mód), porfelhő (`DUSTPOOF`), villám-csillag (`ZAPBURST`) |
| 15-vfx | effekt-rétegek és VFX-készlet; az `SMK` füst a Blender füstpamacs-atlaszból rajzol |
| 16-elements, 17-freeze-reactions | elemi rendszer, fagyás, zónák, reakciók |
| 17-tactics | elem-taktika (csak egyjátékos): reakció-jutalom, elemi lánc, elemi páncél, hullám-ómen, jégfal (Blender-tüskék), kataklizma, reakció-robbanások, elemi jelek, sima nyíl ébredése (szellemnyilak: koszorú, eső, vihar), taktika-HUD |
| 17-level-tactics | pálya-taktika (`LTAC`): spóragömb, szurok, rönkcsapda, rúnakő, víz, ugrógomba, drótkötél, hullám-irányok, kőhajítás |
| 18-gravhand | gravitációs bal kéz (a közelharc helyett, SP): felemelés → döngölés → ellökés kombó, Blender-kéz a kamerán + óriás varázskéz |
| 18-level-life | élő pálya (`LIFE`): jelző lámpások, hollók, békák, halak, lepkék, levelek, tábortűz, malomkerék |
| 18-troll-projectiles, 19-troll-looks | troll-lövedékek, sámán, HP-csíkok, troll-megjelenés, `makeMonster` |
| 20-audio-input | hang, bemenet: egér, billentyű (fizikai gomb szerint), görgő / érintőpad, érintés; felület-lépték (`--u` mobil, `--hz` nagy asztali kijelző) |
| 21-hud-mechanics | HUD, kitérés, kontroller (játékban és a menükben), érintő-gombok, Troll Király veszélyzónái |
| 22-radar | minitérkép |
| 23-waves-shop-spells | hullámok, bolt, íjak, Elemi Ébredés varázslatok |
| 24-carnage | hentelés (csak egyjátékos): kivégzés-fajták, darabolás, cafatok, vérszomj, vérdíj, falkák |
| 24-damage-kills | élet-gömbök, sebzés, `killMonster` |
| 25-main-loop | `update()` |
| 26-troll-ai, 26-troll-flail | troll AI és animáció; láncos buzogány (inga) |
| 27-frame-warmup | képkocka-ciklus, shader-előmelegítés |
| 28-dev-shot | `?shot=1` fejlesztői képernyőkép-mód |
| 29-coop, 29-coop-avatar | co-op (csak `?room=KÓD` esetén), a társ íjász-figurája |
| 30-game-flow | játékállapot, menü, bolt-logika, `#dev` hook |

Új, folyamatosan mozgó vagy játék közben átírt példány-készletnél a `scatter(..., {live:true})` jelzi, hogy a `12-render-cull` ne válogassa;
új álló tárgyhoz semmi nem kell: betöltéskor magától az álló árnyékok közé kerül, és ha később mégis elmozdul, a figyelő kiveszi onnan.
