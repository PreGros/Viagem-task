# Zápisník

Průběžné poznámky k řešení úkolu: jak jsem postupoval, co jsem zjistil, jak jsem se rozhodoval a proč.
Záznamy přibývají chronologicky, rozhodnutí jsou shrnutá v samostatné sekci níže.

---

## Výchozí situace

- S mapovými aplikacemi a geodaty jsem podobným způsobem dosud nepracoval.
- První část času jsem věnoval průzkumu dat a domény.
- Celé řešení jsem vypracovával s cílem plynulosti aplikace. Další plány projektu snaží toto zdokonalit.

---

## Časový log

| Datum | Čas (cca) | Činnost |
|---|---|---|
| 16. 12. | 0,5 h | Rozbor zadání, sepsání požadavků a otevřených otázek |
| 17. 12. | 3 h | Studium základních pojmů (rastr vs. vektor, WMS/WMTS/WFS, souřadnicové systémy), průzkum zdrojů ČÚZK v QGISu (INSPIRE CP, CPX, RÚIAN VFR), ověření dat pomocí QGIS |
| 17. 12. | 2,5 h | Návrh prostředí a importu, hledání postupu vhodného pro čisté php, upřesnění zobrazení parcel (zoom, WMTS, shlukování) a úvahy o škálování  |
| 17. 12. | 4 h | Docker Compose (PostGIS, GDAL), schéma DB, import číselníků (PHP CLI), Import přes staging, importní a resetovací skript, nginx + PHP-FPM, API |
| 19. 12. | 2 h | Frontend (MapLibre), **aplikace splňuje podmínky zadání** |
| 19. 12. | 1 h | Skript pro stažení dat, atribuce a licence|
| 19. 12. | 0,5 h | Mobilní úpravy UI, možnosti nasazení |
| 20. 12. | 1 h | Práh zobrazení podle plochy výřezu, klik jen při zobrazených parcelách, rate limiting |
| 20. 12. | 1 h | README a dokončení zápisníku |
| **Celkem** | **~16 h** | |

Odhad zadání byl 4–12 h. Povinná část se do něj vešla.

---

## Průzkum

### Co rozhodlo o směru
- **Souřadnice:** ČÚZK má data v S-JTSK / Křovák (EPSG:5514), webová mapa kreslí ve Web Mercatoru (EPSG:3857), GeoJSON chce WGS84 (EPSG:4326). Mercator u nás zvětšuje plochy zhruba 2,4×.
- **Živé WFS nestačí:** jeden dotaz na parcely je omezený na 30 000 prvků a 10 000 ha. Okres Jičín má kolem 88 000 ha, takže celý okres živě načíst nejde.
- **Rastrová katastrální mapa (WMTS)** je ve Web Mercatoru až od zoomu 17. Pro pohled na okres nepoužitelná, proto oddáleně ukazuji hranice k.ú. z vlastní databáze.

### Porovnání zdrojů
Stejné parcely (k.ú. 635561, mj. st. 7882) jsem porovnal ve všech zdrojích.

| | INSPIRE CP | RÚIAN VFR (UKSH za obec) |
|---|---|---|
| Dělení | po k.ú. | po obcích |
| Aktualizace | denně | k poslednímu dni měsíce |
| Polygon, číslo, výměra | ano | ano |
| Druh pozemku, způsob využití | **ne** | **ano** (jako kódy) |
| Budovy, adresy | ne | ano |

- **RÚIAN má všechno v jednom souboru**, atributy jsou ale kódy, takže potřebuji i číselníky (ST_UCIS).
- **ID parcely je mezi zdroji shodné** (`CP.3553039705` = `Id 3553039705`, výměra 445 m² v obou). Ověřeno na konkrétní parcele, zdroje by šly spojit.
- **Vlastníci** v otevřených datech nejsou (jen Nahlížení do KN), do aplikace je nedávám.
- **Katastrální území leží vždy celé v jedné obci**, takže stažení po obcích pokryje vybraná k.ú. beze zbytku. Obec Jičín sama obsahuje k.ú. Jičín + 4 další, tedy povinné minimum.

### Na čem jsem se zasekl a co mě překvapilo
- **Polygony „nebyly“.** RÚIAN varianta „Základní“ (UZSZ) má jen definiční body. Polygony jsou až ve variantě s originálními hranicemi (UKSH). Ani tam je ale QGIS neukázal: vrstva Parcely má tři geometrie (bod, polygon, multipolygon) a QGIS vezme první. Pomohl až `ogrinfo` a převod přes `ogr2ogr` s explicitně vybranou geometrií. Polygony pak přesně sedly na INSPIRE.
- **`ogrinfo -so` ukazuje schéma, ne obsah.** I UZSZ hlásí sloupec s polygony. Že je prázdný, ukázal až výpis konkrétních záznamů.
- **Číselníky GDAL nepřečte**, nejsou to geodata. Import jsem proto napsal v PHP.
- **Databáze byla rychlá, API ne.** Klik trval v databázi 0,2 ms, přes API 60 ms. Viníkem bylo nové spojení do DB při každém požadavku (studená cache, ~35 ms jen na plánování dotazu).
- **Na mobilu byl práh podle zoomu příliš přísný.** Telefon ukazuje na stejném zoomu několikrát menší území. Počet parcel ve výřezu závisí na ploše, ne na zoomu.

---

## Rozhodnutí

### R1: Data stáhnout předem, ne tahat živě z WFS
- Limity WFS neumožní celý okres, každý posun mapy by čekal na ČÚZK a aplikace by na jeho dostupnosti závisela.

### R2: Jediný zdroj: RÚIAN VFR
- Geometrie i atributy v jednom souboru, takže odpadá párování dvou zdrojů. INSPIRE CP nemá druh pozemku a kombinace CP + RÚIAN by fungovala (ID sedí), ale byla by zbytečně složitá.

### R3: PostGIS + PHP API, vektory až po přiblížení
- Data v PostGIS s prostorovým indexem, API vrací parcely ve výřezu a parcelu pod bodem.
- Klik nepotřebuje vektory v prohlížeči: bod jde na server a databáze najde parcelu.
- Vektorové dlaždice (MVT) jsem zvažoval, ale znamenaly by několik nových technologií najednou. Řešení by mělo být připravené na případný přechod (MapLibre MVT umí).

### R4: Data v S-JTSK, transformuje se dotaz
- Data zůstávají v úředním systému. Do 5514 se převádí **dotaz** (bod nebo výřez), ne sloupec, jinak by se nepoužil prostorový index. - Výstup se převádí do 4326 jen pro parcely ve výřezu.

### R5: Číselníky v databázi
- Druh pozemku a způsob využití jako tabulky z ČÚZK: jeden zdroj pravdy, aktualizují se stejně jako data.

### R6: Docker Compose: PostGIS, PHP-FPM, nginx, GDAL
- Import přes `ogr2ogr` v kontejneru, aby šel spustit kdekoli s Dockerem. Pro vlastní parser nebyl důvod.
- nginx před PHP-FPM servíruje frontend a dá se v něm řešit komprese, cache i limity.
- QGIS slouží jen ke kontrole dat, není součástí aplikace.

### R7: Aktuálnost dat
- Stav k poslednímu dni měsíce by mělo pro potřebu zadání stačit. Import umí aktualizovat bez mazání DB (upsert + smazání parcel, které ve zdroji už nejsou).

### R8: Oddáleně hranice k.ú., přiblíženě parcely, nic mezi tím
- Hranic k.ú. je za celý okres jen pár stovek, takže se načtou naráz.
- Shlukování do „bublin“ s počtem jsem zavrhl: hodí se pro řídké body, parcely ale pokrývají celé území a bublina by byla všude.
- Práh je nakonec podle plochy výřezu (R17).

### R9: Import přes staging tabulky
- `ogr2ogr` nahraje data do dočasných tabulek, SQL je převede do finálních. Schéma mám pod kontrolou já, ne nástroj.
- Převod běží v jedné transakci (upsert k.ú. → smazání zrušených parcel → upsert parcel). Při chybě se vrátí všechno, což jsem si nechtěně ověřil, když chyběla staging tabulka.
- Mazání zrušených parcel jen v k.ú. právě importované obce, aby se nesmazaly ostatní.

### R10: Číselníky importuje PHP
- GDAL je nepřečte. `xpath()` přímo v PostgreSQL by byl méně čitelný a natvrdo zapsané hodnoty by šly proti R5.

### R11: Schéma
- `geometry(MultiPolygon, 5514)`: MultiPolygon kvůli vícedílným geometriím, SRID v typu jako pojistka proti špatnému souřadnicovému systému.
- Přirozený klíč parcely (k.ú., druh číslování, číslo, poddělení) hlídá `UNIQUE NULLS NOT DISTINCT`, protože poddělení bývá NULL.

### R12: Backend v čistém PHP
- PHP 8.4 + Composer (PSR-4) + PDO, bez frameworku.
- Front controller `public/index.php`, nginx spustí jen ten. Zbytek kódu není z webu dostupný.
- **GeoJSON skládá PostGIS**, PHP ho jen přeposílá. U tisíců polygonů odpadá dekódování a kódování v PHP.
- Pojistky na serveru: max. 5 000 parcel a max. velikost výřezu.
- Chybný vstup -> 400 s popisem, interní chyba -> 500 bez technických detailů.

### R13: Frontend s MapLibre GL JS
- WebGL zvládne tisíce polygonů plynule a MapLibre umí vektorové dlaždice, takže pro MVT by nebyla potřeba jiná knihovna.
- Parcely se načítají po posunu mapy s debounce a neaktuální požadavek se ruší, aby pomalejší stará odpověď nepřepsala novou.
- Barvy podle druhu pozemku a legenda jsou ze stejné tabulky. Detail se vkládá přes `textContent`.

### R14: Stažení dat skriptem, pevně dané soubory
- Pevné soubory místo „vždy nejnovějších“: aplikace běží nad stejnými daty, na kterých jsem ji testoval a měřil.
- VDP drží jen aktuální měsíc, proto skript při nedostupnosti sáhne do archivu ČÚZK.
- `reset.sh` udělá všechno jedním příkazem (stažení -> build -> import -> spuštění). Ověřeno na čistém klonu.

### R15: Optimalizace podle měření
| Úprava | Před | Po |
|---|---|---|
| Persistentní spojení do DB (klik, 20 souběžně) | 66 req/s, medián 295 ms | ~2 200 req/s, medián 9 ms |
| gzip v nginx (výřez 5 000 parcel) | 2 436 kB | 357 kB |
| Práh zobrazení (centrum, Full HD) | zoom 16: 7 767 parcel, nad limitem | zoom 17: 2 721 parcel |

Velký výřez je teď omezený výpočtem GeoJSONu (~300 ms pro 5 000 parcel). Další krok by byly vektorové dlaždice s cache.

### R16: Atribuce a licence
ČÚZK (CC BY 4.0) chce zdroj ve tvaru „ČÚZK, rok“ a odkaz na podmínky, OSM „© OpenStreetMap contributors“. Obojí je v mapě i v README.

### R17: Práh podle plochy výřezu, ne zoomu
Zoom 17 byl změřený na monitoru a telefon by na něm ukazoval zbytečně málo. Parcely se proto načítají, když má výřez max. určitou velikost.

### R18: Detail jen při zobrazených parcelách
Klik by technicky fungoval na jakémkoli zoomu, ale oddáleně by uživatel vybral parcelu, kterou nevidí. Kontroluje se stejnou podmínkou jako načítání parcel, při kliknutí, ne přidáváním a odebíráním handleru (žádný stav navíc a uživatel dostane hlášku).

### R19: Omezení počtu požadavků
- Kontrola ve frontendu není ochrana, API jde volat napřímo.
- nginx `limit_req`: 10 požadavků/s na IP, krátké špičky do 20, nad limit 429.

### R20: Mobil
Mapa nahoře, sbalitelný panel dole. Na mobilu začíná sbalený a po kliknutí na parcelu se rozbalí. Atribuce je sbalená do „i“ a obsah zůstává dostupný.

---

## Náměty na další vývoj

- **Vektorové dlaždice (MVT)** z PostGIS, cachované v nginx. Největší posun ve výkonu i v tom, kdy se parcely zobrazí.
- **Mezikrok bez dlaždic:** server si řekne o jednu parcelu navíc nad limit a pozná, že se výsledek nevešel. Frontend by pak „přibližte mapu“ ukázal jen tam, kde je parcel opravdu moc.
- Aktualizace dat ze změnových souborů RÚIAN.
- Detail parcely s budovou a adresou (vazby v RÚIAN jsou), vyhledávání podle adresy nebo čísla parcely.
- Přepínač podkladu mapa / ortofoto (jak hranice sedí na skutečnost).
- Unit testy (formát čísla parcely, validace výřezu, router) a CI.