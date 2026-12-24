# src/game — a játék magja (egy közös hatókör)

Az itteni `NN-név.js` fájlok **nem** önálló ES modulok. A build (`build/concat-modules.js`)
a fájlnév szerinti sorrendben egyetlen modullá fűzi őket (`virtual:game`), pontosan úgy,
ahogy régen egymás után álltak a `mohas-roham.html` nagy függvényében.

Szabályok:

- **Közös hatókör, kimondott határokkal.** Nincs `import` / `export`, a fájlok egymás felső szintű
  `const`/`let`/`function` neveit közvetlenül használják, de csak azt, amit a másik kiad. Ezt minden fájl
  az elején sorolja fel; ami nincs a listán, az a saját belső ügye:

  ```js
  /* KIAD: clamp, rand, tr        amit a többi fájl olvashat vagy hívhat
     ÍRHATÓ: lang, booted */      aminek más fájl értéket is adhat
  ```

  A build és a `tests/modules.test.mjs` megáll, ha egy fájl más belső nevét használja, ha egy név sehol nincs
  (elgépelés) vagy kétszer van, ha egy lista elavult, ha egy nevet senki nem használ, és ha valami betöltés
  közben olyan `const`-ot olvasna, amelyik csak később jön létre (ettől állna meg a játék a töltőképernyőn).
  `node build/module-map.js 24-carnage` kiírja, hogy a fájl mit ad kinek, és mit vesz át kitől.
- **A sorrend a fájlnév.** A felső szintű kód (jelenet-építés, `const` értékek) fentről lefelé
  fut le. Egy `const`-ot csak olyan fájl használhat *betöltéskor*, amelyik utána jön; függvény
  belsejében (futásidőben) bármelyik hivatkozhat bármelyikre.
- **Új fájl:** válassz olyan számot, hogy a helyére kerüljön (pl. `23-…` és `24-…` közé ne kelljen
  átszámozni: használd a következő szabad nevet a csoporton belül, vagy nevezd át a szomszédokat).
- **Hiba nem tűnhet el nyomtalanul.** Ami elromolhat, de a játék mehet tovább, az `logErr('hely', e)`: egyszer kiírja a
  konzolra, számolja, és az FPS-kijelző mutatja a darabszámot. Üres `catch` nincs (`tests/source-lint.test.mjs`);
  ahol a „nem” is rendes válasz (pl. a böngésző nem adja az egeret), ott `.catch(ignore)` áll.
- **Ami a co-op szervernek is kell** (számok, pályaterv, troll-ész, farkas, falból kitolás), az a `src/shared/` alatt van,
  és itt `SHARED.név` alakban látszik.
- A `src/trollgen/` ugyanígy működik (`virtual:trollgen`), `const global = window;` előtaggal.

A tesztek (`tests/source.cjs`) ugyanígy fűzik össze a fájlokat, így a szöveges jelölőkkel
kivágott kódrészek akkor is működnek, ha egy függvény fájlhatáron átnyúlik.

| Fájl | Tartalom |
| --- | --- |
| 00-core | alap konstansok, hibanapló (`logErr`), mentett értékek (`stGet` / `stSet`), eszköz-felismerés, feliratok (HU/EN) |
| 01-settings-stats | mentett beállítások, futam-statisztika |
| 02-render-hdr | renderer, HDR képlánc (1 fölötti érték = ragyogás), éles felnagyító pass csökkentett belső felbontáshoz, `renderFrame`; az alacsony fokozat közvetlenül a képernyőre rajzol |
| 03-light-shader | a fénnyel rajzolt anyagok közös képpont-számítása olcsóbban, ugyanazzal a képpel: az árnyékot a videókártya mintavevője szűri (4 olvasás a 16-17 helyett), rövidebb csillogás-képlet |
| 03-textures-lights-gfx | procedurális textúrák, fények, grafikai fokozatok, dinamikus felbontás (60 FPS-re szabályoz: `dynResTick`, `syncRenderSize`) |
| 04-materials, 05-model-kit | anyagok, modell-készlet (sziklák, fák, menhirek) |
| 06–11 | aréna, látványelemek, erdő, növényzet, égbolt, környezet |
| 07-level-plan | pályaterv (`LEVEL`): ösvények, patak, tájegységek; a csapdák helyét és a hullám-terveket a `src/shared/level.js` adja — a talaj, a fű, a díszlet és a troll-MI közös forrása |
| 11-level-props, 11-tactic-props, 11-water | a négy tájegység díszlete; a taktikai tárgyak modelljei és ütközői; vízesés, patak, tó |
| 07-troll-idol | generált glTF tereptárgy (kőtroll-bálvány) betöltése, `PROPS_READY` |
| 12-camera-collision | kamera, ütközés, hidak, fakunyhó, barlangok |
| 12-sweep | sepert (folytonos) ütközés nyílhoz, ellenséges lövedékhez, rálátáshoz: `flyShot`, `sightBlocked`; a testek itt a látható alakjukkal szerepelnek |
| 12-render-cull | kevesebb rajzolás, ugyanaz a kép (`RCULL`): csúcs-összevonás, egyszer elkészített álló árnyékok, a mozgók árnyéka képkockánként (csak ami látszik, és csak a nyomuk áll vissza), a növényzet kiválogatása, a trollok távoli indexlistái |
| 12-world-batch | a kész statikus világ összevonása anyagonként + 24 m-es cellánként (draw-call) — utolsó világ-építő lépés, ezért fut a 12-camera-collision után |
| 13-bow, 13-hands, 14-arrows | íj nézet-modell a bal kézben, a két kéz az íjon (a jobb simogatja a farkast is), nyíl-pool |
| 15-fire-burst | Blender adat-atlasz betöltő (`loadDataAtlas`), flipbook-gyár (`makeFlipbook`: egy instanced háló + egy közös shader) és a négy Blender flipbook: tűz-robbanás (`FIREBURST`), talajon fekvő méregtócsa (`POISONPOOL`, talaj-mód), porfelhő (`DUSTPOOF`), villám-csillag (`ZAPBURST`) |
| 15-vfx | effekt-rétegek és VFX-készlet; az `SMK` füst a Blender füstpamacs-atlaszból rajzol |
| 16-elements, 17-freeze-reactions | elemi rendszer, fagyás, zónák, reakciók |
| 17-tactics | elem-taktika (csak egyjátékos): reakció-jutalom, elemi lánc, elemi páncél, hullám-ómen, jégfal (Blender-tüskék), kataklizma, reakció-robbanások, elemi jelek, sima nyíl ébredése (szellemnyilak: koszorú, eső, vihar), taktika-HUD |
| 17-level-tactics | pálya-taktika (`LTAC`): spóragömb, szurok, rönkcsapda, rúnakő, víz, ugrógomba, drótkötél, hullám-irányok, kőhajítás |
| 18-gravhand | a szabad, jobb kéz gravitációs kombója (a közelharc helyett, SP): felemelés → döngölés → ellökés kombó, Blender-kéz a kamerán + óriás varázskéz |
| 18-rune-hand | elemváltás: a jobb kéz elemenként más mozdulata, körülötte rúnakör és az elem effektjei; a fény átszáll az íjba (csak látvány, a lövést nem lassítja); húzott varázslatnál ugyanilyen kör gyúl ki a nyíl hegyénél (`charm`) |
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
| 26-troll-wits | troll-ész (`WITS`): a `src/shared/brain.js` döntéseit köti be és teszi láthatóvá (bekerítés, fedezék, jégpajzs, düh, villámugrás, pánik) |
| 26-wolf, 26-wolf-model, 26-wolf-pose | a farkas társ (`WOLF`): viselkedés a `src/shared/pet.js` szerint, modell, mozgás |
| 27-frame-warmup | képkocka-ciklus, shader-előmelegítés |
| 28-dev-shot | `?shot=1` fejlesztői képernyőkép-mód |
| 28-perf-test | teljesítménymérés a Beállításokban (`BENCH`): ugyanaz a 20 mp minden gépen, a végén szöveges ítélettel és másolható számokkal |
| 29-coop, 29-coop-fx, 29-coop-avatar | co-op (csak `?room=KÓD` esetén); a szerver eseményeinek látványa és hangja (`COOP_FX`); a társ íjász-figurája: lövés, elemváltás rúnakörrel, íjas ütés |
| 30-game-flow | játékállapot, menü, bolt-logika, `#dev` hook |

Új, folyamatosan mozgó vagy játék közben átírt példány-készletnél a `scatter(..., {live:true})` jelzi, hogy a `12-render-cull` ne válogassa;
új álló tárgyhoz semmi nem kell: betöltéskor magától az álló árnyékok közé kerül, és ha később mégis elmozdul, a figyelő kiveszi onnan.
