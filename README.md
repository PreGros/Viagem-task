# Parcely okresu Jičín

Webová aplikace, která zobrazuje katastrální parcely na mapě. Po kliknutí na parcelu ukáže její detail (číslo, výměru, druh pozemku, způsob využití, katastrální území).

Řešení úlohy v rámci interview. Průběh práce, rozhodnutí a jejich zdůvodnění jsou v [ZAPISNIK.md](ZAPISNIK.md).

## Moje zhodnocení

Pro mě to byl projekt plný nových věcí, a proto jsem první část času věnoval průzkumu, ne psaní kódu.

- **Čisté PHP:** backend bez frameworku jsem stavěl poprvé. Celkový princip API a toho, jak spolu backend a frontend komunikují, mi je jasný. Jak do sebe zapadají jednotlivé části bez frameworku (front controller, router, rozdělení do tříd, autoload přes Composer), si ale pořád skládám v hlavě.
- **Prostorová data:** s geodaty jsem dosud pracoval jen teoreticky ve škole a tady jsem se s nimi poprvé setkal v praxi. Souřadnicové systémy, formáty ČÚZK, PostGIS a prostorové indexy pro mě byly nové a hodně jsem se při nich naučil.
- **MapLibre:** mapovou knihovnu jsem také používal poprvé.

Kde jsem si jistý, je postup: data jsem nejdřív prozkoumal a ověřil, rozhodnutí podložil měřením a aplikaci postupně upravoval podle toho, co jsem zjistil při testování. Průběh i všechna rozhodnutí jsou v [ZAPISNIK.md](ZAPISNIK.md).

## Rychlý start

**Požadavky:** Docker s Compose v2, bash, curl, unzip (testováno na Ubuntu).

```bash
cp .env.example .env
./scripts/reset.sh
```

Skript stáhne data z ČÚZK, postaví kontejnery, naimportuje data a spustí aplikaci na **http://localhost:8080**.

Při opakovaném spuštění se zeptá, zda smazat databázi.

## Co aplikace umí

- **Oddálená mapa:** hranice katastrálních území.
- **Přiblížená mapa:** parcely ve výřezu, barevně podle druhu pozemku, s legendou. Načítají se po každém posunu mapy. Zobrazí se, jakmile je vidět dostatečně malé území.
- **Klik na parcelu:** detail (číslo, katastrální území, druh parcely, druh pozemku, způsob využití, výměra) a zvýraznění parcely. Funguje, když jsou parcely zobrazené.
- **Stavový řádek:** počet načtených parcel a doba načtení.
- **Mobil:** mapa nahoře, panel s detailem dole, panel jde sbalit.

## Rozsah dat

Obec **Jičín** (kód 572659), která obsahuje katastrální území **Jičín, Hubálov, Moravčice, Popovice u Jičína a Robousy**.

| Katastrální území | Parcel |
|---|---|
| Jičín | 12 307 |
| Robousy | 2 451 |
| Popovice u Jičína | 1 475 |
| Moravčice | 467 |
| Hubálov | 280 |
| **Celkem** | **16 980** |

Data jsou ke dni **30. 11. 2026**.

**Více obcí:** další obec se přidá řádkem v `scripts/download-data.sh` (pole `FILES`), import zpracuje všechny soubory obcí ve složce `data/`. Ověřené je to jen s obcí Jičín. Zkušebně jsem přidal i obec Zlín, ale chování s více soubory obcí (import, výkon, hranice mezi obcemi, aktualizace) jsem netestoval.

## Architektura

```
prohlížeč (MapLibre GL)
   │  GeoJSON přes HTTP
   ▼
nginx ── statické soubory (index.html, app.js, style.css)
   │  FastCGI
   ▼
PHP-FPM (čisté PHP 8.4, PDO) ── API
   │  SQL
   ▼
PostgreSQL + PostGIS (data v EPSG:5514)
```

| Služba | Image | Účel |
|---|---|---|
| `db` | `postgis/postgis:17-3.5` | databáze, port `127.0.0.1:5433` |
| `php` | vlastní (`php:8.4-fpm` + `pdo_pgsql` + Composer) | backend API, import číselníků |
| `nginx` | `nginx:1.28-alpine` | webový server, port `127.0.0.1:8080` |
| `gdal` | `ghcr.io/osgeo/gdal:ubuntu-small-3.12.0` | import geodat (jen přes `docker compose run`) |

## Struktura projektu

```
bin/import-ciselniky.php     import číselníků
docker/                      Dockerfile pro PHP, konfigurace nginx
import/import.sh             import dat do DB
import/sql/001_schema.sql    schéma databáze
import/sql/002_load.sql      převod ze staging tabulek do finálních
public/                      frontend (index.html, app.js, style.css) a front controller index.php
scripts/download-data.sh     stažení dat z ČÚZK
scripts/reset.sh             kompletní reset: stažení, build, import, spuštění
src/Database.php             připojení k DB
src/Http/                    router, JSON odpovědi, chyby vstupu
src/Parcel/                  endpointy, SQL dotazy, formát čísla parcely, výřez mapy
```

## API

| Endpoint | Odpověď |
|---|---|
| `GET /api/katastralni-uzemi` | hranice katastrálních území (GeoJSON FeatureCollection, zjednodušené na 5 m) |
| `GET /api/parcely?bbox=minLon,minLat,maxLon,maxLat` | parcely ve výřezu (GeoJSON, max. 5 000 parcel, max. výřez 0,1°) |
| `GET /api/parcely/bod?lon=…&lat=…` | detail parcely pod bodem (GeoJSON Feature), 404 pokud tam parcela není |

Souřadnice jsou ve WGS84 (EPSG:4326). Neplatný vstup vrací 400 s popisem chyby, interní chyby 500 bez technických detailů. API je chráněné omezením počtu požadavků v nginx (10 požadavků/s na IP adresu, krátké špičky do 20), nad limit vrací 429.

```bash
curl "http://localhost:8080/api/parcely/bod?lon=15.3517&lat=50.4366"
```

## Skripty

| Skript | Co dělá |
|---|---|
| `scripts/reset.sh [--yes]` | smaže DB, stáhne data, sestaví image, nainstaluje závislosti, naimportuje a spustí aplikaci |
| `scripts/download-data.sh` | stáhne pevně dané soubory z VDP ČÚZK (při nedostupnosti z archivu VFR) do `data/` |
| `import/import.sh` | naimportuje data z `data/` do běžící DB bez mazání (upsert dat) |

## Výkon

Měřeno lokálně (Ubuntu, Docker), data obce Jičín, nejhustší místo (centrum Jičína). Zátěžové testy proběhly před zapnutím omezení počtu požadavků.

| Měření | Hodnota |
|---|---|
| DB: parcely ve výřezu | prostorový index (`Bitmap Index Scan`), ~19 ms |
| DB: parcela pod bodem | prostorový index (`Index Scan`), 0,2 ms |
| Parcely ve výřezu, Full HD, zoom 17 | 2 721 parcel |
| Parcely ve výřezu, Full HD, zoom 16 (limit 5 000 parcel) | 357 kB (gzip, nekomprimovaně 2,4 MB), ~300 ms |
| Klik (detail parcely) | 5 kB |
| Klik, 20 souběžných klientů (`ab`) | ~2 200 req/s, medián 9 ms, p95 10 ms |

## Použití AI

Při práci jsem používal AI asistenta (Claude):

- **research:** orientace v doméně, ve službách a datech ČÚZK (WFS, WMTS, INSPIRE, RÚIAN) a v souřadnicových systémech,
- **návrh a průzkum možností:** porovnání variant řešení (živá data vs. import, zdroje dat, mapové knihovny, vektorové dlaždice),
- **návrh databáze:** schéma, indexy a import přes staging tabulky,
- **psaní kódu:** skripty (import, reset, stažení dat), SQL, PHP API a frontend. Kód jsem procházel, upravoval a doplňoval po krocích.

Rozhodnutí, jejich zdůvodnění a co jsem zjistil při testování a měření, jsou v [ZAPISNIK.md](ZAPISNIK.md). Všechno jsem lokálně spouštěl, testoval a ověřoval na datech.

## Zdroje dat a licence

- **Katastrální data:** RÚIAN, [ČÚZK](https://cuzk.gov.cz), výměnný formát VFR z [Veřejného dálkového přístupu](https://vdp.cuzk.gov.cz), licence [CC BY 4.0](https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx). Zdroj: ČÚZK, 2026.
- **Mapový podklad:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Dlaždice z `tile.openstreetmap.org`.