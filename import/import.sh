#!/usr/bin/env bash
# Import dat RÚIAN do PostGIS.
# Spouštět z kořene repozitáře: ./import/import.sh
#
# Očekává ve složce data/:
#   - <datum>_ST_UCIS.xml          (číselníky, bere se nejnovější)
#   - <datum>_OB_<kód>_UKSH.xml    (jedna nebo více obcí)

set -euo pipefail
shopt -s nullglob

DATA_DIR=data

# Spustí SQL soubor v DB kontejneru (přihlašovací údaje bere z proměnných kontejneru)
psql_file() {
    docker compose exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$1"
}

psql_cmd() {
    docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' _ "$1"
}

ucis_files=("$DATA_DIR"/*_ST_UCIS.xml)
obec_files=("$DATA_DIR"/*_OB_*_UKSH.xml)

if (( ${#ucis_files[@]} == 0 )); then
    echo "Chybí soubor číselníků *_ST_UCIS.xml v $DATA_DIR/" >&2
    exit 1
fi
if (( ${#obec_files[@]} == 0 )); then
    echo "Chybí soubory obcí *_OB_*_UKSH.xml v $DATA_DIR/" >&2
    exit 1
fi

echo "==> Spouštím databázi"
docker compose up -d --wait db

echo "==> 1/4 Schéma"
psql_file import/sql/001_schema.sql

ucis=$(printf '%s\n' "${ucis_files[@]}" | sort | tail -n 1)
echo "==> 2/4 Číselníky ($ucis)"
docker compose run --rm -T php php bin/import-ciselniky.php "$ucis"

echo "==> 3/4 Obce (${#obec_files[@]})"
for file in "${obec_files[@]}"; do
    name=$(basename "$file")
    echo "    $name"

    docker compose run --rm -T gdal ogr2ogr -f PostgreSQL PG: "$name" KatastralniUzemi \
        -nln katastr.stg_katastralni_uzemi -overwrite \
        -select Kod,Nazev,ObecKod,OriginalniHranice \
        -lco SPATIAL_INDEX=NONE

    docker compose run --rm -T gdal ogr2ogr -f PostgreSQL PG: "$name" Parcely \
        -nln katastr.stg_parcela -overwrite \
        -select Id,KatastralniUzemiKod,DruhCislovaniKod,KmenoveCislo,PododdeleniCisla,VymeraParcely,DruhPozemkuKod,ZpusobyVyuzitiPozemku,OriginalniHranice \
        -lco SPATIAL_INDEX=NONE

    psql_file import/sql/002_load.sql
done

echo "==> 4/4 Statistiky pro plánovač dotazů a souhrn"
psql_cmd "ANALYZE katastr.katastralni_uzemi; ANALYZE katastr.parcela;"
psql_cmd "SELECT k.nazev AS katastralni_uzemi, count(p.id) AS parcel
          FROM katastr.katastralni_uzemi k
          LEFT JOIN katastr.parcela p ON p.katastralni_uzemi_kod = k.kod
          GROUP BY k.nazev ORDER BY k.nazev;"