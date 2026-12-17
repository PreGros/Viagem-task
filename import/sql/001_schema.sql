-- Schéma pro katastrální data z RÚIAN.
-- Idempotentní: lze spouštět opakovaně.

CREATE SCHEMA IF NOT EXISTS katastr;

-- Číselník druhů pozemku (RÚIAN, speciální VFR číselníků ST_UCIS)
CREATE TABLE IF NOT EXISTS katastr.druh_pozemku (
    kod   smallint PRIMARY KEY,
    nazev text     NOT NULL
);

-- Číselník způsobů využití pozemku (RÚIAN, ST_UCIS)
CREATE TABLE IF NOT EXISTS katastr.zpusob_vyuziti (
    kod   smallint PRIMARY KEY,
    nazev text     NOT NULL
);

-- Katastrální území (RÚIAN, vrstva KatastralniUzemi, geometrie OriginalniHranice)
CREATE TABLE IF NOT EXISTS katastr.katastralni_uzemi (
    kod      integer PRIMARY KEY,
    nazev    text    NOT NULL,
    obec_kod integer NOT NULL,
    geom     geometry(MultiPolygon, 5514) NOT NULL
);

CREATE INDEX IF NOT EXISTS katastralni_uzemi_geom_gix
    ON katastr.katastralni_uzemi USING GIST (geom);

-- Parcely (RÚIAN, vrstva Parcely, geometrie OriginalniHranice)
CREATE TABLE IF NOT EXISTS katastr.parcela (
    id                    bigint   PRIMARY KEY,                 -- ID parcely z RÚIAN/ISKN
    katastralni_uzemi_kod integer  NOT NULL
                          REFERENCES katastr.katastralni_uzemi (kod),
    druh_cislovani_kod    smallint NOT NULL
                          CHECK (druh_cislovani_kod IN (1, 2)), -- 1 = stavební, 2 = pozemková
    kmenove_cislo         integer  NOT NULL,
    pododdeleni_cisla     integer,                              -- většina parcel nemá
    vymera_parcely        bigint   NOT NULL,                    -- m², úřední výměra
    druh_pozemku_kod      smallint NOT NULL
                          REFERENCES katastr.druh_pozemku (kod),
    zpusob_vyuziti_kod    smallint
                          REFERENCES katastr.zpusob_vyuziti (kod), -- u stavebních parcel často chybí
    geom                  geometry(MultiPolygon, 5514) NOT NULL,

    -- Přirozený klíč parcely v rámci k.ú. (např. „st. 2371“ vs. „2371“)
    CONSTRAINT parcela_cislo_uq
        UNIQUE NULLS NOT DISTINCT
        (katastralni_uzemi_kod, druh_cislovani_kod, kmenove_cislo, pododdeleni_cisla)
);

CREATE INDEX IF NOT EXISTS parcela_geom_gix
    ON katastr.parcela USING GIST (geom);

CREATE INDEX IF NOT EXISTS parcela_katastralni_uzemi_kod_idx
    ON katastr.parcela (katastralni_uzemi_kod);