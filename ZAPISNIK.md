# Zápisník

Průběžné poznámky k řešení úkolu: jak jsem postupoval, co jsem zjistil, jak jsem se rozhodoval a proč.
Záznamy přibývají chronologicky, rozhodnutí jsou shrnutá v samostatné sekci níže.

---

## Výchozí situace

- S mapovými aplikacemi a geodaty jsem dosud nepracoval, PHP jsem naposledy používal před více než 3 lety.
- První část času jsem věnoval průzkumu dat a domény, ne psaní kódu.
- Jako hlavní technický problém zadání vnímám požadavek na plynulost i při zobrazení celého okresu.

---

## Časový log

| Datum | Čas (cca) | Činnost |
|---|---|---|
| 16. 12. | 0,5 h | Rozbor zadání, sepsání požadavků a otevřených otázek |
| 17. 12. | 1 h | Studium základních pojmů (rastr vs. vektor, WMS/WMTS/WFS, souřadnicové systémy) |
| 17. 12. | 1,5 h | Průzkum zdrojů ČÚZK v QGISu (INSPIRE CP, CPX, RÚIAN VFR), ověření dat |
| 17. 12. | 0,5 h | Návrh prostředí a importu, založení repozitáře |
| 17. 12. | 0,5 h | Upřesnění zobrazení parcel (zoom, WMTS, shlukování) a úvahy o škálování |

---

## Průzkum: co jsem zjistil

### Základní pojmy
- **WMS/WMTS** vrací rastrové obrázky (dlaždice). Parcela na nich nejde „kliknout“, protože obrázek nenese informaci o tom, co je kde. (Výjimkou je WMS GetFeatureInfo, ten ale znamená dotaz na server ČÚZK při každém kliknutí.)
- **WFS** vrací vektorová data (GML) s geometrií i atributy.
- **Souřadnicové systémy:** ČÚZK používá S-JTSK Křovák (**EPSG:5514**), webové mapy Web Mercator (**EPSG:3857**), GeoJSON standardně WGS84 (**EPSG:4326**).
  - Web Mercator v naší zeměpisné šířce zvětšuje délky cca 1,5× a plochy cca 2,4×. Pro **zobrazení** to nevadí, pro **měření** ano. Výměru proto nepočítám, zobrazuji úřední hodnotu z dat.
  - Past: pořadí os. EPSG:4326 v GML bývá (lat, lon), GeoJSON a mapové knihovny chtějí (lon, lat).

### WFS služby ČÚZK a jejich limity
- INSPIRE WFS pro parcely nabízí typy CadastralParcel, CadastralBoundary a CadastralZoning.
- Každý dotaz je omezený počtem prvků **i plochou**: CadastralParcel max. 30 000 prvků / 10 000 ha, CadastralBoundary 80 000 / 10 000 ha, CadastralZoning 1 000 / 400 000 ha.
- **Důsledek:** okres Jičín má zhruba 88 000 ha, takže živý dotaz na parcely celého okresu přes WFS neprojde.
- QGIS se mi s WFS 2.0 od ČÚZK nepodařilo spolehlivě připojit (nenačetl capabilities). Pro průzkum jsem proto použil předgenerované soubory ke stažení.

### WMTS katastrální mapa
- ČÚZK nabízí katastrální mapu jako rastrové dlaždice (WMTS), mimo jiné ve Web Mercatoru, tedy přímo kompatibilní s OSM.
- Ve Web Mercatoru je ale k dispozici **až od zoomu 17** (cca 1 : 4 265). Při pohledu na celý okres (zoom cca 10–11) nezobrazí nic.
- **Důsledek:** jako „lehký podklad při oddálení“ se nehodí. Na to použiji hranice k.ú. z vlastní databáze (viz R8).

### Porovnání zdrojů dat
Porovnával jsem stejné parcely (k.ú. 635561, mj. st. 7882) ve všech zdrojích.

| | INSPIRE CP | INSPIRE CPX | RÚIAN VFR (UKSH za obec) |
|---|---|---|---|
| Dělení souborů | po k.ú. | po k.ú. | po obcích |
| Aktualizace | denně | denně | stav k poslednímu dni měsíce (+ denní změnové soubory) |
| Polygon parcely | ano | v mém souboru parcely nebyly | ano (`OriginalniHranice`) |
| Číslo parcely, výměra | ano | – | ano |
| Druh pozemku, způsob využití | **ne** | – | **ano** (jako kódy) |
| Budovy, adresy | ne | kartografické značky budov | ano (StavebniObjekty, AdresniMista vč. polygonů budov) |

Zjištění:
- **CP** má jen základ: číslo parcely (`label`), výměru, národní identifikátor (`k.ú.-číslo`), definiční bod. Chybí druh pozemku a využití.
- **CPX** obsahoval v mém souboru jen rozšiřující vrstvy (Building, OtherBuilding, PlanimetrySupplement, ProtectedZonePoint, TopographicalName), tedy hlavně kartografické značky. Pro zadání jsem ho vyřadil.
- **RÚIAN** obsahuje všechno potřebné. Atributy jsou ale **kódy** (např. druh pozemku 13), takže k nim potřebuji číselníky (speciální VFR ST_UCIS).
- **ID parcely je mezi zdroji shodné:** `CP.3553039705` v INSPIRE = `Id 3553039705` v RÚIAN, výměra 445 m² sedí v obou. Ověřeno na konkrétní parcele.
- RÚIAN má celý řetězec vazeb: **parcela ← stavební objekt** (přes identifikační parcelu) **← adresní místo**. Detail parcely tak může ukázat i budovu a adresu a šlo by vyhledávat podle adresy.
- **Vlastníci** (LV) nejsou v žádném otevřeném zdroji, jsou jen v Nahlížení do KN. Do aplikace je nebudu stahovat (osobní údaje, podmínky užití), nanejvýš dám odkaz na Nahlížení.
- **Katastrální území leží vždy celé v jedné obci**, obec se skládá z jednoho nebo více celých k.ú. Stažení dat po obcích proto pokryje vybraná k.ú. beze zbytku a vazba k.ú. → obec je přímo ve VFR.

### Překvapení a slepé uličky
- **Kód k.ú. ≠ kód obce.** Hledal jsem ve VDP obec pod kódem k.ú. (635561) a nenašel ji. INSPIRE data jsou dělená po k.ú., RÚIAN po obcích.
- **RÚIAN „Základní“ (UZSZ) obsahuje jen definiční body**, žádné polygony. Polygony jsou až ve variantě „Zákl. + Orig. hran.“ (UKSH).
- **Ani UKSH nezobrazil QGIS jako polygony.** Vrstvy ve VFR mají víc geometrických sloupců najednou (Parcely: `DefinicniBod` – Point, `OriginalniHranice` – Polygon, `OriginalniHraniceOmpv` – MultiPolygon) a QGIS vezme jen první, tedy bod. Teprve `ogrinfo` ukázal, že polygony v souboru jsou.
- Vyřešil jsem to převodem přes `ogr2ogr` do GeoPackage s explicitně vybranou geometrií (`-select Id,KmenoveCislo,OriginalniHranice`). **Polygony RÚIAN přesně sedí na INSPIRE CP.**
- → Při importu je nutné geometrický sloupec **vybrat explicitně**, jinak nástroje vezmou bod.
- Otevření 13MB GML v QGISu trvalo 5–10 s. GML je upovídané XML bez prostorového indexu a parsuje se při každém otevření. To podporuje rozhodnutí data jednou naimportovat do databáze s indexem.
- **WMTS katastr nezobrazí nic na nízkých zoomech** (dostupný až od zoomu 17). Původně jsem s ním počítal jako s podkladem při oddálení.

---

## Rozhodnutí

### R1: Data předem stáhnout, ne tahat živě z WFS
- **Proč:** limity WFS (30 000 parcel / 10 000 ha na dotaz) neumožní zobrazit celý okres. Každý posun mapy by čekal na ČÚZK a parsování XML. Aplikace by byla závislá na dostupnosti ČÚZK (i při společném spuštění na pohovoru).
- **Cena:** data nejsou živá. Za zadání to považuji za přijatelné (viz R7).

### R2: Jediný zdroj dat: RÚIAN VFR (UKSH za obec)
- **Proč:** jeden soubor obsahuje geometrii i všechny atributy (druh pozemku, využití, výměra, budovy, adresy). Odpadá druhý import i párování dvou zdrojů.
- **Zavržené alternativy:**
  - *INSPIRE CP:* chybí druh pozemku a využití.
  - *CP (geometrie) + RÚIAN (atributy) spojené přes ID:* funkční, ID ověřeno, ale zbytečně složité, když RÚIAN má polygony sám.
  - *CPX:* neobsahoval data potřebná pro zadání.
- **Důsledek:** data stahuji po obcích, zadání mluví o k.ú. To nevadí: k.ú. leží vždy celé v jedné obci, takže stažením obce získám vybraná k.ú. kompletně a navíc i ostatní k.ú. dané obce. Celý okres = seznam všech jeho obcí.

### R3: Architektura: prostorová databáze + PHP API, vektory od určitého přiblížení
- Data v PostGIS s prostorovým indexem. PHP API vrací parcely ve výřezu mapy a parcelu pod kliknutým bodem.
- Vektory parcel se načítají až od určitého zoomu. Při oddálení se zobrazí jen hranice k.ú. (viz R8).
- **Klíčový postřeh:** kliknutí nepotřebuje mít vektory v prohlížeči. Bod se pošle na server a databáze najde parcelu, takže klik funguje při jakémkoli přiblížení, i nad celým okresem.
- **Zvažovaná alternativa, vektorové dlaždice (MVT):** plynulejší a s vektory na všech zoomech, ale znamená několik nových technologií najednou. Řešení stavím tak, aby přechod na MVT znamenal výměnu jednoho endpointu a jedné mapové vrstvy.

### R4: Geometrie uložená v původním S-JTSK (5514), transformace při dotazu
- **Proč:** data zůstávají v úředním systému, nic se neztrácí ani neduplikuje. Výpočty (pokud nějaké) dávají správné hodnoty.
- **Výkon:** transformuje se **dotaz** (kliknutý bod / obdélník výřezu) do 5514, ne sloupec v tabulce. Jinak by databáze nemohla použít prostorový index. Výstupní geometrie se převádí do 4326 pro GeoJSON, ale jen u parcel ve výřezu (stovky až tisíce, ne celý okres). Mapová knihovna si je pak sama převede do 3857, ve kterém kreslí OSM. Při rozsahu jednoho výřezu by to měly být jednotky až desítky ms. Ověřím měřením.
- **Do budoucna:** pokud by se transformace ukázala jako úzké hrdlo, nebo u varianty s MVT (ve 3857), může dávat smysl předpočítaný sloupec v cílovém systému (paměť za rychlost).

### R5: Číselníky v databázi
- Druh pozemku a způsob využití jako samostatné tabulky naimportované z ČÚZK (ST_UCIS).
- **Proč:** čistší, aktualizovatelné stejně jako data, jeden zdroj pravdy.

### R6: Prostředí: Docker Compose (PostGIS + PHP-FPM + nginx + GDAL pro import)
- **PostGIS** (PostgreSQL s prostorovým rozšířením): standard pro tento typ dat.
- **PHP-FPM + nginx:** produkčně obvyklá kombinace. nginx navíc umí cachovat odpovědi a servírovat statický frontend, což je dobrý základ i pro případnou variantu s MVT.
- **Import přes `ogr2ogr` (GDAL) v Docker kontejneru:** import musí jít spustit podle README na jakémkoli stroji s Dockerem, bez instalace GDALu/QGISu. Vlastní parser VFR v PHP jsem zavrhl jako neúměrně pracný a náchylný k chybám vzhledem k rozsahu úkolu.
- **QGIS** používám jen jako kontrolní nástroj (ověření importu, ladění), není součástí aplikace.

### R7: Aktuálnost dat
- RÚIAN stavová data jsou k poslednímu dni měsíce. Pro účel zadání to stačí.
- V README uvedu, k jakému datu data jsou. Aktualizaci řeší „co dál“: měsíční reimport (jednoduché) nebo aplikace denních změnových souborů (aktuálnější, složitější).

### R8: Zobrazení podle přiblížení: hranice k.ú. → parcely, bez mezistupně
- **Oddáleno:** hranice katastrálních území z vlastní DB. Za celý okres jde jen o stovky polygonů, takže se mohou načíst naráz.
- **Přiblíženo (nad prahem zoomu):** parcely ve výřezu mapy jako vektorová vrstva přes OSM. Obrys a poloprůhledná výplň, aby byl vidět podklad, a zvýraznění vybrané parcely po kliknutí.
- **Bez mezistupně (shlukování do „bublin“ s počtem parcel):** shlukování se hodí pro řídké body, parcely ale pokrývají celé území bez mezer. Bublina s počtem by byla všude a nenesla by užitečnou informaci.
- **WMTS katastr neimplementuji:** na úrovni okresu nic nezobrazí a při přiblížení ho nahrazují vlastní vektory.
- Práh zoomu určím měřením (počet parcel ve výřezu, čas načtení a vykreslení).

---

## Otevřené otázky

- [ ] Co přesně obsahuje geometrie `OriginalniHraniceOmpv` (dokumentace „Struktura a popis VFR“, kapitola Parcela)?
- [ ] Od jakého zoomu zobrazovat vektory parcel? Určím měřením.
- [ ] Mapová knihovna (Leaflet / OpenLayers / MapLibre GL).
- [ ] PHP: čisté PHP s Composerem (PSR-4), nebo lehký framework?
- [ ] Automatizace stahování dat z VDP (názvy souborů obsahují datum, které se mění).

---

## Co bych dělal s více časem

- Vektorové dlaždice (MVT) generované PostGISem, cachované v nginx, frontend v MapLibre GL (viz R3).
- Aktualizace dat ze změnových souborů RÚIAN.
- Detail parcely rozšířený o budovu a adresu (vazby v RÚIAN jsou připravené).
- Vyhledávání parcely podle adresy nebo čísla parcely.
- Barevné rozlišení parcel podle druhu pozemku (data jsou k dispozici).
- **Škálování pro více uživatelů:**
  - Při desítkách až stovkách současných uživatelů by řešení mělo stačit (dotaz s indexem trvá jednotky až desítky ms). Frontend posílá dotaz až po zastavení mapy (debounce), ne při každém pohybu.
  - Při tisících by škrtil spíš počet PHP-FPM workerů, spojení do DB a velikost odpovědí než samotná transformace souřadnic.
  - Největší úlevu by přinesla cache. Dotazy na libovolný výřez se cachovat nedají (každý je jiný), dlaždice ano (pevná mřížka, stejná pro všechny uživatele). To je hlavní výhoda MVT: nginx vrací hotové dlaždice a databáze se téměř neptá.
  - Dále předpočítaný sloupec v cílovém souřadnicovém systému, pooling spojení do DB, škálování do šířky.
  - Ověřit zátěžovým testem (např. `ab` nebo k6) a čísla uvést v README.

---

## Další krok

Prostředí (Docker Compose) a import RÚIAN do PostGIS. Ověřím počet parcel v DB proti `ogrinfo` a geometrii v QGISu připojeném k PostGIS.