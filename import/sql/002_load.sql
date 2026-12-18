-- Převod dat ze staging tabulek (naplněných ogr2ogr) do finálních tabulek.
-- Idempotentní: upsert + smazání parcel, které ve zdroji už nejsou.
-- Předpoklad: číselníky jsou naimportované (bin/import-ciselniky.php).

BEGIN;

-- Katastrální území
INSERT INTO katastr.katastralni_uzemi (kod, nazev, obec_kod, geom)
SELECT kod, nazev, obeckod, ST_Multi(originalnihranice)
FROM katastr.stg_katastralni_uzemi
ON CONFLICT (kod) DO UPDATE
SET nazev    = EXCLUDED.nazev,
    obec_kod = EXCLUDED.obec_kod,
    geom     = EXCLUDED.geom;

-- Parcely, které v importovaných k.ú. už ve zdroji nejsou (zrušené, sloučené)
DELETE FROM katastr.parcela p
WHERE p.katastralni_uzemi_kod IN (SELECT kod FROM katastr.stg_katastralni_uzemi)
  AND NOT EXISTS (SELECT 1 FROM katastr.stg_parcela s WHERE s.id = p.id);

-- Parcely
INSERT INTO katastr.parcela (
    id, katastralni_uzemi_kod, druh_cislovani_kod, kmenove_cislo,
    pododdeleni_cisla, vymera_parcely, druh_pozemku_kod, zpusob_vyuziti_kod, geom
)
SELECT id, katastralniuzemikod, druhcislovanikod, kmenovecislo,
       pododdelenicisla, vymeraparcely, druhpozemkukod, zpusobyvyuzitipozemku,
       ST_Multi(originalnihranice)
FROM katastr.stg_parcela
ON CONFLICT (id) DO UPDATE
SET katastralni_uzemi_kod = EXCLUDED.katastralni_uzemi_kod,
    druh_cislovani_kod    = EXCLUDED.druh_cislovani_kod,
    kmenove_cislo         = EXCLUDED.kmenove_cislo,
    pododdeleni_cisla     = EXCLUDED.pododdeleni_cisla,
    vymera_parcely        = EXCLUDED.vymera_parcely,
    druh_pozemku_kod      = EXCLUDED.druh_pozemku_kod,
    zpusob_vyuziti_kod    = EXCLUDED.zpusob_vyuziti_kod,
    geom                  = EXCLUDED.geom;

DROP TABLE katastr.stg_parcela;
DROP TABLE katastr.stg_katastralni_uzemi;

COMMIT;