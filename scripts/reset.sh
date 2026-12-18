#!/usr/bin/env bash
# Kompletní reset: smaže databázi (včetně dat ve volume), znovu sestaví
# image a naimportuje všechna data z data/.
# Spouštět z kořene repozitáře.

set -euo pipefail

if [[ "${1:-}" != "--yes" ]]; then
    read -r -p "Smazat databázi včetně všech dat a naimportovat znovu? [y/N] " answer
    if [[ ! "$answer" =~ ^[yY]$ ]]; then
        echo "Zrušeno."
        exit 0
    fi
fi

echo "==> Zastavuji kontejnery a mažu volume s daty"
docker compose --profile tools down -v --remove-orphans

echo "==> Sestavuji image"
docker compose build

echo "==> Import dat"
./import/import.sh