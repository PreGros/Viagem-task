#!/usr/bin/env bash
# Stažení dat RÚIAN z ČÚZK do data/.
# Spouštět z kořene repozitáře: ./scripts/download-data.sh
#
# Soubory jsou záměrně pevně dané (konkrétní datum), aby aplikace běžela
# vždy nad stejnými daty, na kterých byla otestovaná a změřená.
#
# Zdroje:
#   1. Veřejný dálkový přístup (VDP) – aktuální měsíc
#   2. Archiv stavových VFR – sem se starší měsíce přesouvají, až VDP
#      vystaví novější stav (adresář RRRRMM podle data v názvu souboru)
#
# Vyžaduje: bash, curl, unzip.
set -euo pipefail

VDP_URL=${VDP_URL:-https://vdp.cuzk.gov.cz/vymenny_format}
ARCHIVE_URL=${ARCHIVE_URL:-https://services.cuzk.gov.cz/vfr}
DATA_DIR=data

# Cesta v rámci VDP (podadresář/soubor)
FILES=(
    "soucasna/20261130_OB_572659_UKSH.xml.zip"   # obec Jičín, k.ú. Jičín + 4 další
    "specialni/20261203_ST_UCIS.xml.zip"         # číselníky (druh pozemku, způsob využití)
)

for cmd in curl unzip; do
    if ! command -v "$cmd" >/dev/null; then
        echo "Chybí program: $cmd" >&2
        exit 1
    fi
done

mkdir -p "$DATA_DIR"

# Stáhne URL do zadaného souboru. Vrací 1, pokud soubor na serveru není.
fetch() {
    local url=$1 target=$2
    if curl -fsL --retry 3 -o "$target.part" "$url"; then
        mv "$target.part" "$target"
        return 0
    fi
    rm -f "$target.part"
    return 1
}

for path in "${FILES[@]}"; do
    name=$(basename "$path")
    zip="$DATA_DIR/$name"
    xml="${zip%.zip}"

    if [[ -f "$xml" ]]; then
        echo "už staženo: $(basename "$xml")"
        continue
    fi

    month=${name:0:6}   # RRRRMM z data na začátku názvu

    if fetch "$VDP_URL/$path" "$zip"; then
        source="VDP"
    elif fetch "$ARCHIVE_URL/$month/$name" "$zip"; then
        source="archiv VFR"
    else
        echo "Soubor $name se nepodařilo stáhnout z VDP ani z archivu" >&2
        exit 1
    fi

    unzip -oq "$zip" -d "$DATA_DIR"
    rm "$zip"
    echo "staženo ($source): $(basename "$xml")"
done

echo "Hotovo, data jsou v $DATA_DIR/"
